using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Application.Features.Notifications;

namespace Users.Infrastructure.Jobs;

public sealed class SendProsConsEmailJob(
    INotificationEventPublisher notificationPublisher,
    ILogger<SendProsConsEmailJob> logger)
{
    [AutomaticRetry(Attempts = 5)]
    public async Task ExecuteReviewedAsync(
        ProsConsReviewedEmailPayload payload,
        CancellationToken cancellationToken = default)
    {
        var command = NotificationCommandMapper.ToEmailCommand(payload);
        await notificationPublisher.PublishEmailAsync(command, cancellationToken);

        logger.LogInformation(
            "Published pros/cons reviewed email notification [to={ToEmail}, suggestionId={SuggestionId}, status={Status}]",
            payload.ToEmail,
            payload.SuggestionId,
            payload.Status);
    }
}
