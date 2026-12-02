using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Slack;
using Users.Application.Features.Notifications.Slack;

namespace Users.Infrastructure.Jobs;

public sealed class SendPriceAlertSlackJob(
    ISlackNotifier slackNotifier,
    ILogger<SendPriceAlertSlackJob> logger)
{
    [AutomaticRetry(Attempts = 3)]
    public async Task ExecuteAsync(
        PriceAlertEmailJobPayload payload,
        CancellationToken cancellationToken = default)
    {
        var message = SlackMessageBuilder.BuildPriceAlert(payload);
        await slackNotifier.SendAsync(message, cancellationToken);

        logger.LogInformation(
            "Processed price alert Slack notification [canonicalId={CanonicalId}, changeType={ChangeType}]",
            payload.CanonicalId,
            payload.ChangeType);
    }
}
