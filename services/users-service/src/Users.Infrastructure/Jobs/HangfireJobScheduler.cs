using Hangfire;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces.Jobs;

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
}
