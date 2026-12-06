using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Application.Features.Notifications;

namespace Users.Infrastructure.Jobs;

public sealed class SendEmailVerificationJob(
    INotificationEventPublisher notificationPublisher,
    ILogger<SendEmailVerificationJob> logger)
{
    [AutomaticRetry(Attempts = 5)]
    public async Task ExecuteAsync(
        EmailVerificationEmailJobPayload payload,
        CancellationToken cancellationToken = default)
    {
        var command = NotificationCommandMapper.ToEmailCommand(payload);
        await notificationPublisher.PublishEmailAsync(command, cancellationToken);

        logger.LogInformation("Completed background email verification notification publish.");
    }
}
