namespace Users.Application.Common.Interfaces.Messaging;

public sealed record SendEmailNotificationCommand(
    string ToEmail,
    string ToName,
    string TemplateId,
    object TemplateData,
    string? CorrelationId = null);

public sealed record SendSlackNotificationCommand(
    string TemplateId,
    object TemplateData,
    string? CorrelationId = null);

public interface INotificationEventPublisher
{
    Task PublishEmailAsync(
        SendEmailNotificationCommand command,
        CancellationToken cancellationToken = default);

    Task PublishSlackAsync(
        SendSlackNotificationCommand command,
        CancellationToken cancellationToken = default);
}
