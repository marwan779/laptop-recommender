using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Slack;
using Users.Application.Features.Notifications.Slack;

namespace Users.Infrastructure.Jobs;

public sealed class SendFeedbackSlackAlertJob(
    ISlackNotifier slackNotifier,
    ILogger<SendFeedbackSlackAlertJob> logger)
{
    [AutomaticRetry(Attempts = 3)]
    public async Task ExecuteAsync(
        FeedbackSlackAlertPayload payload,
        CancellationToken cancellationToken = default)
    {
        var message = SlackMessageBuilder.BuildFeedbackAlert(payload);
        await slackNotifier.SendAsync(message, cancellationToken);

        logger.LogInformation(
            "Processed feedback Slack alert [eventType={EventType}, reportId={ReportId}]",
            payload.EventType,
            payload.ReportId);
    }
}
