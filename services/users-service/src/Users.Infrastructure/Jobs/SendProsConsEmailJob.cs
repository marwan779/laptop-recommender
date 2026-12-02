using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Email;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Features.Notifications.Email;

namespace Users.Infrastructure.Jobs;

public sealed class SendProsConsEmailJob(
    IEmailSender emailSender,
    ILogger<SendProsConsEmailJob> logger)
{
    [AutomaticRetry(Attempts = 5)]
    public async Task ExecuteReviewedAsync(
        ProsConsReviewedEmailPayload payload,
        CancellationToken cancellationToken = default)
    {
        var subject = EmailBodyBuilder.BuildProsConsReviewedSubject(payload);
        var htmlBody = EmailBodyBuilder.BuildProsConsReviewedHtml(payload);

        await emailSender.SendAsync(
            new EmailMessage(payload.ToEmail, payload.RecipientName, subject, htmlBody, payload.AdminNotes),
            cancellationToken);

        logger.LogInformation(
            "Sent pros/cons reviewed email [to={ToEmail}, suggestionId={SuggestionId}, status={Status}]",
            payload.ToEmail,
            payload.SuggestionId,
            payload.Status);
    }
}
