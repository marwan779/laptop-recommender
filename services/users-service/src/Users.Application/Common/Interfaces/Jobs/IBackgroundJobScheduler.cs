using Users.Application.Common.Interfaces.Messaging;

namespace Users.Application.Common.Interfaces.Jobs;

public sealed record PriceAlertEmailJobPayload(
    string ToEmail,
    string FullName,
    string PreferredLanguage,
    string CanonicalId,
    string LaptopTitle,
    string ChangeType,
    decimal? OldPriceEgp,
    decimal? NewPriceEgp,
    string? CheapestStore,
    bool InStock);

public sealed record FeedbackAdminAlertEmailPayload(
    string ToEmail,
    string AdminName,
    Guid ReportId,
    string Category,
    string Title,
    string Description,
    string? ReporterEmail,
    string? LaptopTitleSnapshot);

public sealed record FeedbackReviewedEmailPayload(
    string ToEmail,
    string RecipientName,
    string PreferredLanguage,
    Guid ReportId,
    string Category,
    string Title,
    string Status,
    string? AdminNotes,
    string? LaptopTitleSnapshot);

public sealed record FeedbackSlackAlertPayload(
    string EventType,
    Guid ReportId,
    string Category,
    string Title,
    string Description,
    string Status,
    string? ReporterEmail,
    string? LaptopTitleSnapshot,
    string? PageUrl,
    string? AdminNotes);

public sealed record ProsConsSlackAlertPayload(
    Guid SuggestionId,
    string CanonicalId,
    string? LaptopTitleSnapshot,
    string PointType,
    string OriginalText,
    string? OwnershipNote,
    string SubmitterEmail);

public sealed record ProsConsReviewedEmailPayload(
    string ToEmail,
    string RecipientName,
    string PreferredLanguage,
    Guid SuggestionId,
    string CanonicalId,
    string? LaptopTitleSnapshot,
    string PointType,
    string OriginalText,
    string Status,
    string? ApprovedTextEn,
    string? ApprovedTextAr,
    string? AdminNotes);

public sealed record EmailVerificationEmailJobPayload(
    string ToEmail,
    string RecipientName,
    string PreferredLanguage,
    string VerificationUrl,
    int ExpiresInMinutes);

public interface IBackgroundJobScheduler
{
    string EnqueuePriceAlertEmail(PriceAlertEmailJobPayload payload);
    string EnqueuePriceAlertSlackAlert(PriceAlertEmailJobPayload payload);
    string EnqueueFeedbackAdminAlertEmail(FeedbackAdminAlertEmailPayload payload);
    string EnqueueFeedbackReviewedEmail(FeedbackReviewedEmailPayload payload);
    string EnqueueFeedbackSlackAlert(FeedbackSlackAlertPayload payload);
    string EnqueueProsConsSlackAlert(ProsConsSlackAlertPayload payload);
    string EnqueueProsConsReviewedEmail(ProsConsReviewedEmailPayload payload);
    string EnqueueCommunityProConApprovedPublish(CommunityProConApprovedEventPayload payload);
    string EnqueueEmailVerificationEmail(EmailVerificationEmailJobPayload payload);
}
