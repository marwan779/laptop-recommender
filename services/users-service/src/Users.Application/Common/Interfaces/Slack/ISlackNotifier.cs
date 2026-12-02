namespace Users.Application.Common.Interfaces.Slack;

public sealed record SlackAlertMessage(
    string Text,
    IReadOnlyList<object>? Blocks = null);

public interface ISlackNotifier
{
    Task SendAsync(SlackAlertMessage message, CancellationToken cancellationToken = default);
}
