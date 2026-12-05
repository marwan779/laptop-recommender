using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Email;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Features.Notifications.Email;

namespace Users.Infrastructure.Jobs;

public sealed class SendEmailVerificationJob(
    IEmailSender emailSender,
    ILogger<SendEmailVerificationJob> logger)
{
    [AutomaticRetry(Attempts = 5)]
    public async Task ExecuteAsync(
        EmailVerificationEmailJobPayload payload,
        CancellationToken cancellationToken = default)
    {
        var subject = EmailBodyBuilder.BuildEmailVerificationSubject(payload);
        var htmlBody = EmailBodyBuilder.BuildEmailVerificationHtml(payload);
        var plainTextBody = EmailBodyBuilder.BuildEmailVerificationPlainText(payload);

        var message = new EmailMessage(
            payload.ToEmail,
            payload.RecipientName,
            subject,
            htmlBody,
            plainTextBody);

        await emailSender.SendAsync(message, cancellationToken);

        logger.LogInformation("Completed background email verification job.");
    }
}
