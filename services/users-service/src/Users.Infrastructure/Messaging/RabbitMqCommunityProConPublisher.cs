using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using RabbitMQ.Client;
using Users.Application.Common.Interfaces.Messaging;

namespace Users.Infrastructure.Messaging;

public sealed class RabbitMqCommunityProConPublisher(
    IOptions<RabbitMqOptions> options,
    ILogger<RabbitMqCommunityProConPublisher> logger) : ICommunityProConEventPublisher
{
    public const string RoutingKey = "catalog.community_pro_con.approved";

    private readonly RabbitMqOptions _options = options.Value;

    public async Task PublishApprovedAsync(
        CommunityProConApprovedEventPayload payload,
        CancellationToken cancellationToken = default)
    {
        if (!_options.Enabled)
        {
            logger.LogInformation(
                "RabbitMQ is disabled; skipping community pro/con publish [suggestionId={SuggestionId}]",
                payload.SuggestionId);
            return;
        }

        var factory = new ConnectionFactory
        {
            HostName = _options.HostName,
            Port = _options.Port,
            UserName = _options.UserName,
            Password = _options.Password,
            VirtualHost = _options.VirtualHost,
        };

        await using var connection = await factory.CreateConnectionAsync(cancellationToken);
        await using var channel = await connection.CreateChannelAsync(cancellationToken: cancellationToken);

        await channel.ExchangeDeclareAsync(
            exchange: _options.ExchangeName,
            type: ExchangeType.Topic,
            durable: true,
            autoDelete: false,
            cancellationToken: cancellationToken);

        var envelope = new
        {
            event_id = Guid.NewGuid().ToString(),
            event_type = RoutingKey,
            timestamp = DateTime.UtcNow.ToString("O"),
            correlation_id = payload.SuggestionId.ToString(),
            payload = new
            {
                suggestion_id = payload.SuggestionId.ToString(),
                canonical_id = payload.CanonicalId,
                point_type = payload.PointType,
                text_en = payload.TextEn,
                text_ar = payload.TextAr,
            },
        };

        var body = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(envelope));
        var props = new BasicProperties
        {
            ContentType = "application/json",
            DeliveryMode = DeliveryModes.Persistent,
        };

        await channel.BasicPublishAsync(
            exchange: _options.ExchangeName,
            routingKey: RoutingKey,
            mandatory: false,
            basicProperties: props,
            body: body,
            cancellationToken: cancellationToken);

        logger.LogInformation(
            "Published community pro/con approved event [suggestionId={SuggestionId}, canonicalId={CanonicalId}]",
            payload.SuggestionId,
            payload.CanonicalId);
    }
}
