using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces;
using Users.Application.Common.Interfaces.Caching;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Application.Common.Interfaces.Repositories;
using Users.Application.Common.Models;
using Users.Application.Features.ProsCons.DTOs;
using Users.Domain.Common;
using Users.Domain.Entities;

namespace Users.Application.Features.ProsCons.Services;

public sealed class ProsConsSuggestionService(
    IProsConsSuggestionRepository suggestionRepository,
    IUserRepository userRepository,
    INotificationRepository notificationRepository,
    IUnitOfWork unitOfWork,
    IDateTimeProvider dateTimeProvider,
    IBackgroundJobScheduler backgroundJobScheduler,
    ICacheProvider cacheProvider,
    ILogger<ProsConsSuggestionService> logger) : IProsConsSuggestionService
{
    public async Task<Result<ProsConsSuggestionResponse>> SubmitAsync(
        Guid userId,
        string submitterEmail,
        CreateProsConsSuggestionRequest request,
        CancellationToken cancellationToken = default)
    {
        ProsConsSuggestion suggestion;
        try
        {
            suggestion = ProsConsSuggestion.Create(
                userId,
                submitterEmail,
                request.CanonicalId,
                request.PointType,
                request.OriginalText,
                request.LaptopTitleSnapshot,
                request.OwnershipNote);
        }
        catch (DomainException ex)
        {
            return Result<ProsConsSuggestionResponse>.Validation(ex.Message);
        }

        await suggestionRepository.AddAsync(suggestion, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        try
        {
            backgroundJobScheduler.EnqueueProsConsSlackAlert(new ProsConsSlackAlertPayload(
                suggestion.Id,
                suggestion.CanonicalId,
                suggestion.LaptopTitleSnapshot,
                suggestion.PointType,
                suggestion.OriginalText,
                suggestion.OwnershipNote,
                suggestion.SubmitterEmail));
        }
        catch (Exception ex)
        {
            logger.LogWarning(
                ex,
                "Failed to enqueue Slack alert for pros/cons suggestion {SuggestionId}",
                suggestion.Id);
        }

        return Result<ProsConsSuggestionResponse>.Success(MapToResponse(suggestion));
    }

    public async Task<Result<IReadOnlyList<ProsConsSuggestionResponse>>> GetMySuggestionsAsync(
        Guid userId,
        int limit = 50,
        CancellationToken cancellationToken = default)
    {
        var clampedLimit = Math.Clamp(limit, 1, 200);
        var items = await suggestionRepository.GetByUserIdAsync(userId, clampedLimit, cancellationToken);
        return Result<IReadOnlyList<ProsConsSuggestionResponse>>.Success(
            items.Select(MapToResponse).ToList());
    }

    public async Task<Result<IReadOnlyList<ProsConsSuggestionResponse>>> ListAllForAdminAsync(
        string? status = null,
        int limit = 50,
        int offset = 0,
        CancellationToken cancellationToken = default)
    {
        var clampedLimit = Math.Clamp(limit, 1, 200);
        var clampedOffset = Math.Max(0, offset);
        var items = await suggestionRepository.ListForAdminAsync(
            status, clampedLimit, clampedOffset, cancellationToken);
        return Result<IReadOnlyList<ProsConsSuggestionResponse>>.Success(
            items.Select(MapToResponse).ToList());
    }

    public async Task<Result<ProsConsSuggestionResponse>> ReviewAsync(
        Guid adminUserId,
        Guid suggestionId,
        ReviewProsConsSuggestionRequest request,
        CancellationToken cancellationToken = default)
    {
        var suggestion = await suggestionRepository.GetByIdAsync(suggestionId, cancellationToken);
        if (suggestion is null)
        {
            return Result<ProsConsSuggestionResponse>.NotFound("Pros/Cons suggestion not found.");
        }

        var normalizedDecision = (request.Decision ?? string.Empty).Trim().ToUpperInvariant();
        try
        {
            if (normalizedDecision == ProsConsSuggestionStatuses.Accepted)
            {
                suggestion.Accept(
                    adminUserId,
                    request.ApprovedTextEn ?? string.Empty,
                    request.ApprovedTextAr ?? string.Empty,
                    request.AdminNotes,
                    dateTimeProvider.UtcNow);
            }
            else if (normalizedDecision == ProsConsSuggestionStatuses.Rejected)
            {
                suggestion.Reject(adminUserId, request.AdminNotes, dateTimeProvider.UtcNow);
            }
            else
            {
                return Result<ProsConsSuggestionResponse>.Validation(
                    "Decision must be ACCEPTED or REJECTED.");
            }
        }
        catch (DomainException ex)
        {
            return Result<ProsConsSuggestionResponse>.Validation(ex.Message);
        }

        await unitOfWork.SaveChangesAsync(cancellationToken);

        if (suggestion.Status == ProsConsSuggestionStatuses.Accepted)
        {
            try
            {
                backgroundJobScheduler.EnqueueCommunityProConApprovedPublish(
                    new CommunityProConApprovedEventPayload(
                        suggestion.Id,
                        suggestion.CanonicalId,
                        suggestion.PointType,
                        suggestion.ApprovedTextEn!,
                        suggestion.ApprovedTextAr!));
            }
            catch (Exception ex)
            {
                logger.LogWarning(
                    ex,
                    "Failed to enqueue RabbitMQ publish for accepted suggestion {SuggestionId}",
                    suggestion.Id);
            }
        }

        await NotifySubmitterAsync(suggestion, cancellationToken);
        return Result<ProsConsSuggestionResponse>.Success(MapToResponse(suggestion));
    }

    private async Task NotifySubmitterAsync(
        ProsConsSuggestion suggestion,
        CancellationToken cancellationToken)
    {
        try
        {
            var submitter = await userRepository.GetByIdWithRoleAsync(suggestion.UserId, cancellationToken);
            var laptopLabel = string.IsNullOrWhiteSpace(suggestion.LaptopTitleSnapshot)
                ? suggestion.CanonicalId
                : suggestion.LaptopTitleSnapshot;

            var isAccepted = suggestion.Status == ProsConsSuggestionStatuses.Accepted;
            var notifTitle = isAccepted
                ? $"Your {suggestion.PointType} suggestion is live!"
                : $"Update on your {suggestion.PointType} suggestion";
            var notifBody = isAccepted
                ? $"Published for {laptopLabel}: {suggestion.ApprovedTextEn}"
                : $"Your suggestion for {laptopLabel} was not accepted." +
                  (string.IsNullOrWhiteSpace(suggestion.AdminNotes) ? string.Empty : $" Reason: {suggestion.AdminNotes}");

            var notification = Notification.Create(
                suggestion.UserId,
                suggestion.CanonicalId,
                notifTitle,
                notifBody,
                $"PROS_CONS_{suggestion.Status}");

            await notificationRepository.AddRangeAsync([notification], cancellationToken);
            await unitOfWork.SaveChangesAsync(cancellationToken);
            await cacheProvider.ClearPrefixAsync($"users:{suggestion.UserId}:notifications:", cancellationToken);

            var recipientEmail = submitter?.Email ?? suggestion.SubmitterEmail;
            if (!string.IsNullOrWhiteSpace(recipientEmail))
            {
                backgroundJobScheduler.EnqueueProsConsReviewedEmail(new ProsConsReviewedEmailPayload(
                    recipientEmail,
                    submitter?.FullName ?? "Contributor",
                    submitter?.PreferredLanguage ?? "en",
                    suggestion.Id,
                    suggestion.CanonicalId,
                    suggestion.LaptopTitleSnapshot,
                    suggestion.PointType,
                    suggestion.OriginalText,
                    suggestion.Status,
                    suggestion.ApprovedTextEn,
                    suggestion.ApprovedTextAr,
                    suggestion.AdminNotes));
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning(
                ex,
                "Failed to notify submitter for pros/cons suggestion {SuggestionId}",
                suggestion.Id);
        }
    }

    private static ProsConsSuggestionResponse MapToResponse(ProsConsSuggestion s) =>
        new(
            s.Id,
            s.UserId,
            s.SubmitterEmail,
            s.CanonicalId,
            s.LaptopTitleSnapshot,
            s.PointType,
            s.OriginalText,
            s.OwnershipNote,
            s.Status,
            s.ApprovedTextEn,
            s.ApprovedTextAr,
            s.AdminNotes,
            s.CreatedAtUtc,
            s.ReviewedAtUtc);
}
