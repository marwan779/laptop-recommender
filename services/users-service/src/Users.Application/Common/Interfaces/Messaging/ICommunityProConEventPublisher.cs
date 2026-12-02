namespace Users.Application.Common.Interfaces.Messaging;

public sealed record CommunityProConApprovedEventPayload(
    Guid SuggestionId,
    string CanonicalId,
    string PointType,
    string TextEn,
    string TextAr);

public interface ICommunityProConEventPublisher
{
    Task PublishApprovedAsync(
        CommunityProConApprovedEventPayload payload,
        CancellationToken cancellationToken = default);
}
