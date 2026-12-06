using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using RabbitMQ.Client;
using Users.Application.Common.Interfaces.Messaging;

namespace Users.Infrastructure.Messaging;

public sealed class RabbitMqNotificationPublisher(
    IOptions<RabbitMqOptions> options,
    ILogger<RabbitMqNotificationPublisher> logger) : INotificationEventPublisher
{
    public const string EmailRoutingKey = "notification.email.send";
    public const string SlackRoutingKey = "notification.slack.send";

    private readonly RabbitMqOptions _options = options.Value;

    public Task PublishEmailAsync(
        SendEmailNotificationCommand command,
        CancellationToken cancellationToken = default)
    {
        var payload = new
        {
            to_email = command.ToEmail,
            to_name = command.ToName,
            template_id = command.TemplateId,
            template_data = command.TemplateData,
        };

        return PublishAsync(
            EmailRoutingKey,
            command.TemplateId,
            command.CorrelationId,
            payload,
            cancellationToken);
    }

    public Task PublishSlackAsync(
        SendSlackNotificationCommand command,
        CancellationToken cancellationToken = default)
    {
        var payload = new
        {
            template_id = command.TemplateId,
            template_data = command.TemplateData,
        };

        return PublishAsync(
            SlackRoutingKey,
            command.TemplateId,
            command.CorrelationId,
            payload,
            cancellationToken);
    }

    private async Task PublishAsync(
        string routingKey,
        string templateId,
        string? correlationId,
        object payload,
        CancellationToken cancellationToken)
    {
        if (!_options.Enabled)
        {
            logger.LogInformation(
                "RabbitMQ is disabled; skipping notification publish [routingKey={RoutingKey}, templateId={TemplateId}]",
                routingKey,
                templateId);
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
            event_type = routingKey,
            timestamp = DateTime.UtcNow.ToString("O"),
            correlation_id = string.IsNullOrWhiteSpace(correlationId) ? Guid.NewGuid().ToString() : correlationId,
            payload,
        };

        var body = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(envelope));
        var props = new BasicProperties
        {
            ContentType = "application/json",
            DeliveryMode = DeliveryModes.Persistent,
        };

        await channel.BasicPublishAsync(
            exchange: _options.ExchangeName,
            routingKey: routingKey,
            mandatory: false,
            basicProperties: props,
            body: body,
            cancellationToken: cancellationToken);

        logger.LogInformation(
            "Published notification event [routingKey={RoutingKey}, templateId={TemplateId}]",
            routingKey,
            templateId);
    }
}
