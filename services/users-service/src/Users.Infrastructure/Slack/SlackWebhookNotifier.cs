using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Users.Application.Common.Interfaces.Slack;

namespace Users.Infrastructure.Slack;

public sealed class SlackWebhookNotifier(
    HttpClient httpClient,
    IOptions<SlackOptions> options,
    ILogger<SlackWebhookNotifier> logger) : ISlackNotifier
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public async Task SendAsync(SlackAlertMessage message, CancellationToken cancellationToken = default)
    {
        var opts = options.Value;
        if (!opts.Enabled || string.IsNullOrWhiteSpace(opts.WebhookUrl))
        {
            logger.LogDebug("Slack webhook disabled or unconfigured; skipping alert.");
            return;
        }

        if (!Uri.TryCreate(opts.WebhookUrl.Trim(), UriKind.Absolute, out var webhookUri)
            || webhookUri.Scheme != Uri.UriSchemeHttps)
        {
            logger.LogWarning("Slack webhook URL is invalid or non-HTTPS; skipping alert.");
            return;
        }

        var timeout = TimeSpan.FromSeconds(opts.TimeoutSeconds > 0 ? opts.TimeoutSeconds : 5);
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        cts.CancelAfter(timeout);

        try
        {
            var payload = new
            {
                text = message.Text,
                blocks = message.Blocks,
            };

            using var response = await httpClient.PostAsJsonAsync(webhookUri, payload, JsonOptions, cts.Token);
            if (!response.IsSuccessStatusCode)
            {
                var body = await response.Content.ReadAsStringAsync(cts.Token);
                logger.LogWarning(
                    "Slack webhook returned HTTP {StatusCode}: {ResponseBody}",
                    (int)response.StatusCode,
                    body);
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or OperationCanceledException)
        {
            logger.LogWarning(ex, "Failed to post alert to Slack webhook.");
        }
    }
}
