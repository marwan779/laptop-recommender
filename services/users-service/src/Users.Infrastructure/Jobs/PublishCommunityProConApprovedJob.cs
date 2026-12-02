using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Messaging;

namespace Users.Infrastructure.Jobs;

public sealed class PublishCommunityProConApprovedJob(
    ICommunityProConEventPublisher publisher,
    ILogger<PublishCommunityProConApprovedJob> logger)
{
    [AutomaticRetry(Attempts = 5)]
    public async Task ExecuteAsync(
        CommunityProConApprovedEventPayload payload,
        CancellationToken cancellationToken = default)
    {
        await publisher.PublishApprovedAsync(payload, cancellationToken);

        logger.LogInformation(
            "Completed RabbitMQ publish job for community pro/con [suggestionId={SuggestionId}]",
            payload.SuggestionId);
    }
}
