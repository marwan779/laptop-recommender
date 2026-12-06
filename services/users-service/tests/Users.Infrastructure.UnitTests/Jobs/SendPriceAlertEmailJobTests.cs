using Microsoft.Extensions.Logging.Abstractions;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Application.Features.Notifications;
using Users.Infrastructure.Jobs;

namespace Users.Infrastructure.UnitTests.Jobs;

public sealed class SendPriceAlertEmailJobTests
{
    [Fact]
    public async Task ExecuteAsync_PublishesPriceAlertEmailNotification()
    {
        var spyPublisher = new SpyNotificationEventPublisher();
        var job = new SendPriceAlertEmailJob(spyPublisher, NullLogger<SendPriceAlertEmailJob>.Instance);

        var payload = new PriceAlertEmailJobPayload(
            "buyer@example.com",
            "Sara",
            "en",
            "laptop_tuf",
            "ASUS TUF Gaming F16",
            "PRICE_DROP",
            73500m,
            69999m,
            "2B Egypt",
            true);

        await job.ExecuteAsync(payload);

        var sent = Assert.Single(spyPublisher.EmailCommands);
        Assert.Equal("buyer@example.com", sent.ToEmail);
        Assert.Equal("Sara", sent.ToName);
        Assert.Equal(NotificationTemplateIds.PriceAlert, sent.TemplateId);
        Assert.Equal("laptop_tuf", sent.CorrelationId);
        var data = Assert.IsType<PriceAlertTemplateData>(sent.TemplateData);
        Assert.Equal(69999m, data.NewPriceEgp);
    }

    [Fact]
    public async Task SlackJob_ExecuteAsync_PublishesPriceAlertSlackNotification()
    {
        var spyPublisher = new SpyNotificationEventPublisher();
        var job = new SendPriceAlertSlackJob(spyPublisher, NullLogger<SendPriceAlertSlackJob>.Instance);

        var payload = new PriceAlertEmailJobPayload(
            "buyer@example.com",
            "Sara",
            "en",
            "laptop_tuf",
            "ASUS TUF Gaming F16",
            "PRICE_DROP",
            73500m,
            69999m,
            "2B Egypt",
            true);

        await job.ExecuteAsync(payload);

        var sent = Assert.Single(spyPublisher.SlackCommands);
        Assert.Equal(NotificationTemplateIds.PriceAlert, sent.TemplateId);
        Assert.Equal("laptop_tuf", sent.CorrelationId);
    }

    private sealed class SpyNotificationEventPublisher : INotificationEventPublisher
    {
        public List<SendEmailNotificationCommand> EmailCommands { get; } = [];
        public List<SendSlackNotificationCommand> SlackCommands { get; } = [];

        public Task PublishEmailAsync(SendEmailNotificationCommand command, CancellationToken cancellationToken = default)
        {
            EmailCommands.Add(command);
            return Task.CompletedTask;
        }

        public Task PublishSlackAsync(SendSlackNotificationCommand command, CancellationToken cancellationToken = default)
        {
            SlackCommands.Add(command);
            return Task.CompletedTask;
        }
    }
}
