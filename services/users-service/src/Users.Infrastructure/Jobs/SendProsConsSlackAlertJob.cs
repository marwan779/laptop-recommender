using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Application.Features.Notifications;

namespace Users.Infrastructure.Jobs;

public sealed class SendProsConsSlackAlertJob(
    INotificationEventPublisher notificationPublisher,
    ILogger<SendProsConsSlackAlertJob> logger)
{
    [AutomaticRetry(Attempts = 3)]
    public async Task ExecuteAsync(
        ProsConsSlackAlertPayload payload,
        CancellationToken cancellationToken = default)
    {
        var command = NotificationCommandMapper.ToSlackCommand(payload);
        await notificationPublisher.PublishSlackAsync(command, cancellationToken);

        logger.LogInformation(
            "Published pros/cons suggestion Slack alert notification [suggestionId={SuggestionId}, canonicalId={CanonicalId}]",
            payload.SuggestionId,
            payload.CanonicalId);
    }
}
