using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Application.Features.Notifications;

namespace Users.Infrastructure.Jobs;

public sealed class SendFeedbackSlackAlertJob(
    INotificationEventPublisher notificationPublisher,
    ILogger<SendFeedbackSlackAlertJob> logger)
{
    [AutomaticRetry(Attempts = 3)]
    public async Task ExecuteAsync(
        FeedbackSlackAlertPayload payload,
        CancellationToken cancellationToken = default)
    {
        var command = NotificationCommandMapper.ToSlackCommand(payload);
        await notificationPublisher.PublishSlackAsync(command, cancellationToken);

        logger.LogInformation(
            "Published feedback Slack alert notification [eventType={EventType}, reportId={ReportId}]",
            payload.EventType,
            payload.ReportId);
    }
}
