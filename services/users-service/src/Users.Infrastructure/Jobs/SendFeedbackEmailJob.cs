using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Application.Features.Notifications;

namespace Users.Infrastructure.Jobs;

public sealed class SendFeedbackEmailJob(
    INotificationEventPublisher notificationPublisher,
    ILogger<SendFeedbackEmailJob> logger)
{
    [AutomaticRetry(Attempts = 5)]
    public async Task ExecuteAdminAlertAsync(
        FeedbackAdminAlertEmailPayload payload,
        CancellationToken cancellationToken = default)
    {
        var command = NotificationCommandMapper.ToEmailCommand(payload);
        await notificationPublisher.PublishEmailAsync(command, cancellationToken);

        logger.LogInformation(
            "Published feedback admin alert email notification [reportId={ReportId}]",
            payload.ReportId);
    }

    [AutomaticRetry(Attempts = 5)]
    public async Task ExecuteReviewedAsync(
        FeedbackReviewedEmailPayload payload,
        CancellationToken cancellationToken = default)
    {
        var command = NotificationCommandMapper.ToEmailCommand(payload);
        await notificationPublisher.PublishEmailAsync(command, cancellationToken);

        logger.LogInformation(
            "Published feedback reviewed email notification [reportId={ReportId}, status={Status}]",
            payload.ReportId,
            payload.Status);
    }
}
