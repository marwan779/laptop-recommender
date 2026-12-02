using System.Net;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Users.Application.Common.Interfaces.Slack;
using Users.Infrastructure.Slack;

namespace Users.Infrastructure.UnitTests.Slack;

public sealed class SlackWebhookNotifierTests
{
    private sealed class StubHttpMessageHandler(Func<HttpRequestMessage, HttpResponseMessage> responder)
        : HttpMessageHandler
    {
        public int CallCount { get; private set; }
        public string? LastBody { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            CallCount++;
            if (request.Content is not null)
            {
                LastBody = await request.Content.ReadAsStringAsync(cancellationToken);
            }
            return responder(request);
        }
    }

    [Fact]
    public async Task SendAsync_WhenDisabled_DoesNotCallHttp()
    {
        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK));
        var client = new HttpClient(handler);
        var opts = Options.Create(new SlackOptions { Enabled = false, WebhookUrl = "https://hooks.slack.com/services/T/B/X" });
        var notifier = new SlackWebhookNotifier(client, opts, NullLogger<SlackWebhookNotifier>.Instance);

        await notifier.SendAsync(new SlackAlertMessage("Hello"));

        Assert.Equal(0, handler.CallCount);
    }

    [Fact]
    public async Task SendAsync_WhenEnabledWithHttpsUrl_PostsJsonPayload()
    {
        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK));
        var client = new HttpClient(handler);
        var opts = Options.Create(new SlackOptions { Enabled = true, WebhookUrl = "https://hooks.slack.com/services/T/B/X" });
        var notifier = new SlackWebhookNotifier(client, opts, NullLogger<SlackWebhookNotifier>.Instance);

        await notifier.SendAsync(new SlackAlertMessage("Test alert"));

        Assert.Equal(1, handler.CallCount);
        Assert.NotNull(handler.LastBody);
        Assert.Contains("\"text\":\"Test alert\"", handler.LastBody);
    }

    [Fact]
    public async Task SendAsync_WhenWebhookReturns500_DoesNotThrow()
    {
        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.InternalServerError));
        var client = new HttpClient(handler);
        var opts = Options.Create(new SlackOptions { Enabled = true, WebhookUrl = "https://hooks.slack.com/services/T/B/X" });
        var notifier = new SlackWebhookNotifier(client, opts, NullLogger<SlackWebhookNotifier>.Instance);

        await notifier.SendAsync(new SlackAlertMessage("Fail-safe test"));

        Assert.Equal(1, handler.CallCount);
    }
}
