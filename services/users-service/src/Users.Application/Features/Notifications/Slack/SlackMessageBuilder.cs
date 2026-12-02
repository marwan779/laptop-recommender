using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Slack;

namespace Users.Application.Features.Notifications.Slack;

public static class SlackMessageBuilder
{
    public static SlackAlertMessage BuildFeedbackAlert(FeedbackSlackAlertPayload payload)
    {
        var isReviewed = string.Equals(payload.EventType, "REVIEWED", StringComparison.OrdinalIgnoreCase);
        var headerText = isReviewed
            ? $"Feedback Report Updated ({payload.Status})"
            : $"New Feedback Report ({payload.Category})";

        var reporter = string.IsNullOrWhiteSpace(payload.ReporterEmail)
            ? "Guest"
            : payload.ReporterEmail.Trim();

        var laptop = string.IsNullOrWhiteSpace(payload.LaptopTitleSnapshot)
            ? "General / Site-wide"
            : payload.LaptopTitleSnapshot.Trim();

        var fallbackText = $"{headerText}: {payload.Title} [{reporter}]";

        var fields = new List<object>
        {
            new { type = "mrkdwn", text = $"*Category:*\n{EscapeMrkdwn(payload.Category)}" },
            new { type = "mrkdwn", text = $"*Status:*\n{EscapeMrkdwn(payload.Status)}" },
            new { type = "mrkdwn", text = $"*Reporter:*\n{EscapeMrkdwn(reporter)}" },
            new { type = "mrkdwn", text = $"*Laptop:*\n{EscapeMrkdwn(Truncate(laptop, 120))}" },
        };

        var blocks = new List<object>
        {
            new
            {
                type = "header",
                text = new { type = "plain_text", text = Truncate(headerText, 150), emoji = false },
            },
            new
            {
                type = "section",
                text = new
                {
                    type = "mrkdwn",
                    text = $"*{EscapeMrkdwn(Truncate(payload.Title, 200))}*\n{EscapeMrkdwn(Truncate(payload.Description, 600))}",
                },
            },
            new
            {
                type = "section",
                fields,
            },
        };

        if (!string.IsNullOrWhiteSpace(payload.AdminNotes))
        {
            blocks.Add(new
            {
                type = "section",
                text = new
                {
                    type = "mrkdwn",
                    text = $"*Admin Notes:*\n{EscapeMrkdwn(Truncate(payload.AdminNotes.Trim(), 400))}",
                },
            });
        }

        if (!string.IsNullOrWhiteSpace(payload.PageUrl))
        {
            blocks.Add(new
            {
                type = "context",
                elements = new object[]
                {
                    new { type = "mrkdwn", text = $"Report ID: `{payload.ReportId}` | Page: {EscapeMrkdwn(Truncate(payload.PageUrl.Trim(), 200))}" },
                },
            });
        }

        return new SlackAlertMessage(fallbackText, blocks);
    }

    public static SlackAlertMessage BuildPriceAlert(PriceAlertEmailJobPayload payload)
    {
        var store = string.IsNullOrWhiteSpace(payload.CheapestStore) ? "Unknown store" : payload.CheapestStore.Trim();
        var oldPrice = payload.OldPriceEgp.HasValue ? $"{payload.OldPriceEgp.Value:N0} EGP" : "N/A";
        var newPrice = payload.NewPriceEgp.HasValue ? $"{payload.NewPriceEgp.Value:N0} EGP" : "N/A";
        var headerText = $"Price Alert ({payload.ChangeType}): {payload.LaptopTitle}";
        var fallbackText = $"{headerText} | {oldPrice} -> {newPrice} at {store}";

        var blocks = new List<object>
        {
            new
            {
                type = "header",
                text = new { type = "plain_text", text = Truncate(headerText, 150), emoji = false },
            },
            new
            {
                type = "section",
                fields = new object[]
                {
                    new { type = "mrkdwn", text = $"*Change:*\n{EscapeMrkdwn(payload.ChangeType)}" },
                    new { type = "mrkdwn", text = $"*Store:*\n{EscapeMrkdwn(store)}" },
                    new { type = "mrkdwn", text = $"*Price:*\n{oldPrice} → {newPrice}" },
                    new { type = "mrkdwn", text = $"*In Stock:*\n{(payload.InStock ? "Yes" : "No")}" },
                },
            },
            new
            {
                type = "context",
                elements = new object[]
                {
                    new { type = "mrkdwn", text = $"Laptop: `{payload.CanonicalId}` | Subscriber: {EscapeMrkdwn(payload.FullName)}" },
                },
            },
        };

        return new SlackAlertMessage(fallbackText, blocks);
    }

    public static SlackAlertMessage BuildProsConsAlert(ProsConsSlackAlertPayload payload)
    {
        var laptop = string.IsNullOrWhiteSpace(payload.LaptopTitleSnapshot)
            ? payload.CanonicalId
            : payload.LaptopTitleSnapshot.Trim();
        var headerText = $"New Community {payload.PointType} Suggestion";
        var fallbackText = $"{headerText} for {laptop} [{payload.SubmitterEmail}]";

        var blocks = new List<object>
        {
            new
            {
                type = "header",
                text = new { type = "plain_text", text = Truncate(headerText, 150), emoji = false },
            },
            new
            {
                type = "section",
                text = new
                {
                    type = "mrkdwn",
                    text = $"*Suggested {EscapeMrkdwn(payload.PointType)}:*\n{EscapeMrkdwn(Truncate(payload.OriginalText, 500))}",
                },
            },
            new
            {
                type = "section",
                fields = new object[]
                {
                    new { type = "mrkdwn", text = $"*Laptop:*\n{EscapeMrkdwn(Truncate(laptop, 120))}" },
                    new { type = "mrkdwn", text = $"*Contributor:*\n{EscapeMrkdwn(payload.SubmitterEmail)}" },
                },
            },
        };

        if (!string.IsNullOrWhiteSpace(payload.OwnershipNote))
        {
            blocks.Add(new
            {
                type = "section",
                text = new
                {
                    type = "mrkdwn",
                    text = $"*Owner Note:*\n{EscapeMrkdwn(Truncate(payload.OwnershipNote.Trim(), 400))}",
                },
            });
        }

        blocks.Add(new
        {
            type = "context",
            elements = new object[]
            {
                new { type = "mrkdwn", text = $"Suggestion ID: `{payload.SuggestionId}` | Canonical: `{payload.CanonicalId}`" },
            },
        });

        return new SlackAlertMessage(fallbackText, blocks);
    }

    private static string EscapeMrkdwn(string value)
        => value.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;");

    private static string Truncate(string value, int maxLength)
        => value.Length <= maxLength ? value : $"{value[..(maxLength - 3)]}...";
}
