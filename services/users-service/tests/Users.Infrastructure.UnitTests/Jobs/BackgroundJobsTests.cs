using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using NSubstitute;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Infrastructure.Jobs;
using Users.Infrastructure.Logging;
using Users.Infrastructure.Messaging;
using Users.Infrastructure.Time;

namespace Users.Infrastructure.UnitTests.Jobs;

public sealed class BackgroundJobsAndMiscTests
{
    [Fact]
    public async Task SendFeedbackEmailJob_PublishesAdminAlertAndReviewedEmails()
    {
        var publisher = Substitute.For<INotificationEventPublisher>();
        var job = new SendFeedbackEmailJob(publisher, NullLogger<SendFeedbackEmailJob>.Instance);

        var alertPayload = new FeedbackAdminAlertEmailPayload(
            "admin@example.com",
            "Admin",
            Guid.NewGuid(),
            "WRONG_PRICE",
            "Bad price",
            "Desc",
            "user@example.com",
            "Legion 5");
        await job.ExecuteAdminAlertAsync(alertPayload);
        await publisher.Received(1).PublishEmailAsync(Arg.Any<SendEmailNotificationCommand>(), Arg.Any<CancellationToken>());

        var reviewedPayload = new FeedbackReviewedEmailPayload(
            "user@example.com",
            "User",
            "en",
            Guid.NewGuid(),
            "WRONG_PRICE",
            "Bad price",
            "RESOLVED",
            "Fixed it",
            "Legion 5");
        await job.ExecuteReviewedAsync(reviewedPayload);
        await publisher.Received(2).PublishEmailAsync(Arg.Any<SendEmailNotificationCommand>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task SendProsConsEmailJob_PublishesReviewedEmail()
    {
        var publisher = Substitute.For<INotificationEventPublisher>();
        var job = new SendProsConsEmailJob(publisher, NullLogger<SendProsConsEmailJob>.Instance);

        var payload = new ProsConsReviewedEmailPayload(
            "user@example.com",
            "User",
            "en",
            Guid.NewGuid(),
            "c1",
            "Legion 5",
            "PRO",
            "Good cooling",
            "ACCEPTED",
            "Good cooling",
            "تبريد ممتاز",
            "Nice");
        await job.ExecuteReviewedAsync(payload);

        await publisher.Received(1).PublishEmailAsync(Arg.Any<SendEmailNotificationCommand>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task SlackAlertJobs_PublishSlackCommands()
    {
        var publisher = Substitute.For<INotificationEventPublisher>();
        var fbSlack = new SendFeedbackSlackAlertJob(publisher, NullLogger<SendFeedbackSlackAlertJob>.Instance);
        await fbSlack.ExecuteAsync(new FeedbackSlackAlertPayload(
            "feedback_created",
            Guid.NewGuid(),
            "WRONG_PRICE",
            "Wrong price",
            "Desc",
            "OPEN",
            "u@example.com",
            "Legion 5",
            null,
            null));

        var pcSlack = new SendProsConsSlackAlertJob(publisher, NullLogger<SendProsConsSlackAlertJob>.Instance);
        await pcSlack.ExecuteAsync(new ProsConsSlackAlertPayload(
            Guid.NewGuid(),
            "c1",
            "Legion 5",
            "PRO",
            "Quiet fan",
            "Owned 6 months",
            "u@example.com"));

        await publisher.Received(2).PublishSlackAsync(Arg.Any<SendSlackNotificationCommand>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task CommunityProConAndVerificationJobs_PublishToRespectivePublishers()
    {
        var ccPublisher = Substitute.For<ICommunityProConEventPublisher>();
        var ccJob = new PublishCommunityProConApprovedJob(ccPublisher, NullLogger<PublishCommunityProConApprovedJob>.Instance);
        var ccPayload = new CommunityProConApprovedEventPayload(Guid.NewGuid(), "c1", "PRO", "Good", "جيد");
        await ccJob.ExecuteAsync(ccPayload);
        await ccPublisher.Received(1).PublishApprovedAsync(ccPayload, Arg.Any<CancellationToken>());

        var notifPublisher = Substitute.For<INotificationEventPublisher>();
        var evJob = new SendEmailVerificationJob(notifPublisher, NullLogger<SendEmailVerificationJob>.Instance);
        await evJob.ExecuteAsync(new EmailVerificationEmailJobPayload("u@example.com", "User", "en", "https://lappick.site/verify?t=1", 30));
        await notifPublisher.Received(1).PublishEmailAsync(Arg.Any<SendEmailNotificationCommand>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task RabbitMqCommunityProConPublisher_WhenDisabled_SkipsPublish()
    {
        var publisher = new RabbitMqCommunityProConPublisher(
            Options.Create(new RabbitMqOptions { Enabled = false }),
            NullLogger<RabbitMqCommunityProConPublisher>.Instance);

        await publisher.PublishApprovedAsync(
            new CommunityProConApprovedEventPayload(Guid.NewGuid(), "c1", "PRO", "Good", "جيد"));
    }

    [Fact]
    public void SystemDateTimeProvider_AndGlobalLogger_Work()
    {
        var clock = new SystemDateTimeProvider();
        Assert.Equal(DateTimeKind.Utc, clock.UtcNow.Kind);

        var factory = LoggerFactory.Create(builder => builder.AddGlobalLogger(
            new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build()));
        var logger = factory.CreateLogger("test");
        logger.LogInformation("hello world");
    }
}
