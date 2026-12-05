using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;

namespace Users.Infrastructure.Jobs;

public sealed class HangfireJobScheduler(
    IBackgroundJobClient backgroundJobClient,
    ILogger<HangfireJobScheduler> logger) : IBackgroundJobScheduler
{
    public string EnqueuePriceAlertEmail(PriceAlertEmailJobPayload payload)
    {
        var jobId = backgroundJobClient.Enqueue<SendPriceAlertEmailJob>(
            job => job.ExecuteAsync(payload, CancellationToken.None));
        logger.LogDebug(
            "Enqueued price alert email job [jobId={JobId}, canonicalId={CanonicalId}]",
            jobId,
            payload.CanonicalId);
        return jobId;
    }

    public string EnqueuePriceAlertSlackAlert(PriceAlertEmailJobPayload payload)
    {
        var jobId = backgroundJobClient.Enqueue<SendPriceAlertSlackJob>(
            job => job.ExecuteAsync(payload, CancellationToken.None));
        logger.LogDebug(
            "Enqueued price alert Slack job [jobId={JobId}, canonicalId={CanonicalId}]",
            jobId,
            payload.CanonicalId);
        return jobId;
    }

    public string EnqueueFeedbackAdminAlertEmail(FeedbackAdminAlertEmailPayload payload)
    {
        var jobId = backgroundJobClient.Enqueue<SendFeedbackEmailJob>(
            job => job.ExecuteAdminAlertAsync(payload, CancellationToken.None));
        logger.LogDebug(
            "Enqueued feedback admin alert job [jobId={JobId}, reportId={ReportId}]",
            jobId,
            payload.ReportId);
        return jobId;
    }

    public string EnqueueFeedbackReviewedEmail(FeedbackReviewedEmailPayload payload)
    {
        var jobId = backgroundJobClient.Enqueue<SendFeedbackEmailJob>(
            job => job.ExecuteReviewedAsync(payload, CancellationToken.None));
        logger.LogDebug(
            "Enqueued feedback reviewed email job [jobId={JobId}, reportId={ReportId}]",
            jobId,
            payload.ReportId);
        return jobId;
    }

    public string EnqueueFeedbackSlackAlert(FeedbackSlackAlertPayload payload)
    {
        var jobId = backgroundJobClient.Enqueue<SendFeedbackSlackAlertJob>(
            job => job.ExecuteAsync(payload, CancellationToken.None));
        logger.LogDebug(
            "Enqueued feedback Slack alert job [jobId={JobId}, eventType={EventType}, reportId={ReportId}]",
            jobId,
            payload.EventType,
            payload.ReportId);
        return jobId;
    }

    public string EnqueueProsConsSlackAlert(ProsConsSlackAlertPayload payload)
    {
        var jobId = backgroundJobClient.Enqueue<SendProsConsSlackAlertJob>(
            job => job.ExecuteAsync(payload, CancellationToken.None));
        logger.LogDebug(
            "Enqueued pros/cons Slack alert job [jobId={JobId}, suggestionId={SuggestionId}]",
            jobId,
            payload.SuggestionId);
        return jobId;
    }

    public string EnqueueProsConsReviewedEmail(ProsConsReviewedEmailPayload payload)
    {
        var jobId = backgroundJobClient.Enqueue<SendProsConsEmailJob>(
            job => job.ExecuteReviewedAsync(payload, CancellationToken.None));
        logger.LogDebug(
            "Enqueued pros/cons reviewed email job [jobId={JobId}, suggestionId={SuggestionId}]",
            jobId,
            payload.SuggestionId);
        return jobId;
    }

    public string EnqueueCommunityProConApprovedPublish(CommunityProConApprovedEventPayload payload)
    {
        var jobId = backgroundJobClient.Enqueue<PublishCommunityProConApprovedJob>(
            job => job.ExecuteAsync(payload, CancellationToken.None));
        logger.LogDebug(
            "Enqueued RabbitMQ publish job for community pro/con [jobId={JobId}, suggestionId={SuggestionId}]",
            jobId,
            payload.SuggestionId);
        return jobId;
    }

    public string EnqueueEmailVerificationEmail(EmailVerificationEmailJobPayload payload)
    {
        var jobId = backgroundJobClient.Enqueue<SendEmailVerificationJob>(
            job => job.ExecuteAsync(payload, CancellationToken.None));
        logger.LogDebug(
            "Enqueued email verification job [jobId={JobId}]",
            jobId);
        return jobId;
    }
}
