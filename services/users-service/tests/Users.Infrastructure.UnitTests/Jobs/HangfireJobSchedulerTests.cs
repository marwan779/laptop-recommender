using Hangfire;
using Hangfire.Common;
using Hangfire.States;
using Microsoft.Extensions.Logging.Abstractions;
using NSubstitute;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Infrastructure.Jobs;

namespace Users.Infrastructure.UnitTests.Jobs;

public sealed class HangfireJobSchedulerTests
{
    [Fact]
    public void EnqueueMethods_DelegateAllNineJobsToHangfireClient()
    {
        var client = Substitute.For<IBackgroundJobClient>();
        client.Create(Arg.Any<Job>(), Arg.Any<IState>()).Returns("job-123");

        var sut = new HangfireJobScheduler(client, NullLogger<HangfireJobScheduler>.Instance);

        var pricePayload = new PriceAlertEmailJobPayload(
            "u@lappick.site", "Omar", "ar", "lap-1", "LOQ", "PRICE_DROP", 50000m, 45000m, "Sigma", true);
        var fbAdmin = new FeedbackAdminAlertEmailPayload(
            "a@lappick.site", "Admin", Guid.NewGuid(), "BUG", "Title", "Desc", "u@lappick.site", "LOQ");
        var fbReviewed = new FeedbackReviewedEmailPayload(
            "u@lappick.site", "Omar", "en", Guid.NewGuid(), "BUG", "Title", "RESOLVED", "Fixed", "LOQ");
        var fbSlack = new FeedbackSlackAlertPayload(
            "CREATED", Guid.NewGuid(), "BUG", "Title", "Desc", "OPEN", "u@lappick.site", "LOQ", null, null);
        var pcSlack = new ProsConsSlackAlertPayload(
            Guid.NewGuid(), "lap-1", "LOQ", "PRO", "Quiet fans", "Notes", "u@lappick.site");
        var pcEmail = new ProsConsReviewedEmailPayload(
            "u@lappick.site", "Omar", "en", Guid.NewGuid(), "lap-1", "LOQ", "PRO", "Quiet", "APPROVED", "Quiet", "هادئة", null);
        var pcApproved = new CommunityProConApprovedEventPayload(
            Guid.NewGuid(), "lap-1", "PRO", "Quiet", "هادئة");
        var verifyEmail = new EmailVerificationEmailJobPayload(
            "u@lappick.site", "Omar", "en", "https://lappick.site/verify?token=abc", 30);

        Assert.Equal("job-123", sut.EnqueuePriceAlertEmail(pricePayload));
        Assert.Equal("job-123", sut.EnqueuePriceAlertSlackAlert(pricePayload));
        Assert.Equal("job-123", sut.EnqueueFeedbackAdminAlertEmail(fbAdmin));
        Assert.Equal("job-123", sut.EnqueueFeedbackReviewedEmail(fbReviewed));
        Assert.Equal("job-123", sut.EnqueueFeedbackSlackAlert(fbSlack));
        Assert.Equal("job-123", sut.EnqueueProsConsSlackAlert(pcSlack));
        Assert.Equal("job-123", sut.EnqueueProsConsReviewedEmail(pcEmail));
        Assert.Equal("job-123", sut.EnqueueCommunityProConApprovedPublish(pcApproved));
        Assert.Equal("job-123", sut.EnqueueEmailVerificationEmail(verifyEmail));

        client.Received(9).Create(Arg.Any<Job>(), Arg.Any<IState>());
    }
}
