namespace Users.Infrastructure.Slack;

public sealed class SlackOptions
{
    public const string SectionName = "Slack";

    public bool Enabled { get; set; }
    public string WebhookUrl { get; set; } = string.Empty;
    public int TimeoutSeconds { get; set; } = 5;
}
