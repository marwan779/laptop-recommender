using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Slack;
using Users.Application.Features.Notifications.Slack;

namespace Users.Infrastructure.Jobs;

public sealed class SendProsConsSlackAlertJob(
    ISlackNotifier slackNotifier,
    ILogger<SendProsConsSlackAlertJob> logger)
{
    [AutomaticRetry(Attempts = 3)]
    public async Task ExecuteAsync(
        ProsConsSlackAlertPayload payload,
        CancellationToken cancellationToken = default)
    {
        var message = SlackMessageBuilder.BuildProsConsAlert(payload);
        await slackNotifier.SendAsync(message, cancellationToken);

        logger.LogInformation(
            "Sent pros/cons suggestion Slack alert [suggestionId={SuggestionId}, canonicalId={CanonicalId}]",
            payload.SuggestionId,
            payload.CanonicalId);
    }
}
