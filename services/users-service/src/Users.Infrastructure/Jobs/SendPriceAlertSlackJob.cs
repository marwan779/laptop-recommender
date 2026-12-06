using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Application.Features.Notifications;

namespace Users.Infrastructure.Jobs;

public sealed class SendPriceAlertSlackJob(
    INotificationEventPublisher notificationPublisher,
    ILogger<SendPriceAlertSlackJob> logger)
{
    [AutomaticRetry(Attempts = 3)]
    public async Task ExecuteAsync(
        PriceAlertEmailJobPayload payload,
        CancellationToken cancellationToken = default)
    {
        var command = NotificationCommandMapper.ToSlackCommand(payload);
        await notificationPublisher.PublishSlackAsync(command, cancellationToken);

        logger.LogInformation(
            "Published price alert Slack notification [canonicalId={CanonicalId}, changeType={ChangeType}]",
            payload.CanonicalId,
            payload.ChangeType);
    }
}
