using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Application.Features.Notifications;

namespace Users.Infrastructure.Jobs;

public sealed class SendPriceAlertEmailJob(
    INotificationEventPublisher notificationPublisher,
    ILogger<SendPriceAlertEmailJob> logger)
{
    [AutomaticRetry(Attempts = 5)]
    public async Task ExecuteAsync(PriceAlertEmailJobPayload payload, CancellationToken cancellationToken = default)
    {
        var command = NotificationCommandMapper.ToEmailCommand(payload);
        await notificationPublisher.PublishEmailAsync(command, cancellationToken);

        logger.LogInformation(
            "Completed background price alert email notification publish [canonicalId={CanonicalId}, changeType={ChangeType}]",
            payload.CanonicalId,
            payload.ChangeType);
    }
}
