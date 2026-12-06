using System.Text.Json.Serialization;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;

namespace Users.Application.Features.Notifications;

public static class NotificationTemplateIds
{
    public const string EmailVerification = "email_verification";
    public const string PriceAlert = "price_alert";
    public const string FeedbackAdminAlert = "feedback_admin_alert";
    public const string FeedbackReviewed = "feedback_reviewed";
    public const string ProsConsReviewed = "pros_cons_reviewed";
    public const string FeedbackAlert = "feedback_alert";
    public const string ProsConsAlert = "pros_cons_alert";
}

public sealed record EmailVerificationTemplateData(
    [property: JsonPropertyName("recipient_name")] string RecipientName,
    [property: JsonPropertyName("preferred_language")] string PreferredLanguage,
    [property: JsonPropertyName("verification_url")] string VerificationUrl,
    [property: JsonPropertyName("expires_in_minutes")] int ExpiresInMinutes);

public sealed record PriceAlertTemplateData(
    [property: JsonPropertyName("full_name")] string FullName,
    [property: JsonPropertyName("preferred_language")] string PreferredLanguage,
    [property: JsonPropertyName("canonical_id")] string CanonicalId,
    [property: JsonPropertyName("laptop_title")] string LaptopTitle,
    [property: JsonPropertyName("change_type")] string ChangeType,
    [property: JsonPropertyName("old_price_egp")] decimal? OldPriceEgp,
    [property: JsonPropertyName("new_price_egp")] decimal? NewPriceEgp,
    [property: JsonPropertyName("cheapest_store")] string? CheapestStore,
    [property: JsonPropertyName("in_stock")] bool InStock);

public sealed record FeedbackAdminAlertTemplateData(
    [property: JsonPropertyName("admin_name")] string AdminName,
    [property: JsonPropertyName("report_id")] string ReportId,
    [property: JsonPropertyName("category")] string Category,
    [property: JsonPropertyName("title")] string Title,
    [property: JsonPropertyName("description")] string Description,
    [property: JsonPropertyName("reporter_email")] string? ReporterEmail,
    [property: JsonPropertyName("laptop_title_snapshot")] string? LaptopTitleSnapshot);

public sealed record FeedbackReviewedTemplateData(
    [property: JsonPropertyName("recipient_name")] string RecipientName,
    [property: JsonPropertyName("preferred_language")] string PreferredLanguage,
    [property: JsonPropertyName("report_id")] string ReportId,
    [property: JsonPropertyName("category")] string Category,
    [property: JsonPropertyName("title")] string Title,
    [property: JsonPropertyName("status")] string Status,
    [property: JsonPropertyName("admin_notes")] string? AdminNotes,
    [property: JsonPropertyName("laptop_title_snapshot")] string? LaptopTitleSnapshot);

public sealed record FeedbackSlackTemplateData(
    [property: JsonPropertyName("event_type")] string EventType,
    [property: JsonPropertyName("report_id")] string ReportId,
    [property: JsonPropertyName("category")] string Category,
    [property: JsonPropertyName("status")] string Status,
    [property: JsonPropertyName("title")] string Title,
    [property: JsonPropertyName("description")] string Description,
    [property: JsonPropertyName("reporter_email")] string? ReporterEmail,
    [property: JsonPropertyName("laptop_title_snapshot")] string? LaptopTitleSnapshot,
    [property: JsonPropertyName("page_url")] string? PageUrl,
    [property: JsonPropertyName("admin_notes")] string? AdminNotes);

public sealed record ProsConsReviewedTemplateData(
    [property: JsonPropertyName("recipient_name")] string RecipientName,
    [property: JsonPropertyName("preferred_language")] string PreferredLanguage,
    [property: JsonPropertyName("suggestion_id")] string SuggestionId,
    [property: JsonPropertyName("canonical_id")] string CanonicalId,
    [property: JsonPropertyName("laptop_title_snapshot")] string? LaptopTitleSnapshot,
    [property: JsonPropertyName("point_type")] string PointType,
    [property: JsonPropertyName("original_text")] string OriginalText,
    [property: JsonPropertyName("status")] string Status,
    [property: JsonPropertyName("approved_text_en")] string? ApprovedTextEn,
    [property: JsonPropertyName("approved_text_ar")] string? ApprovedTextAr,
    [property: JsonPropertyName("admin_notes")] string? AdminNotes);

public sealed record ProsConsSlackTemplateData(
    [property: JsonPropertyName("suggestion_id")] string SuggestionId,
    [property: JsonPropertyName("canonical_id")] string CanonicalId,
    [property: JsonPropertyName("laptop_title_snapshot")] string? LaptopTitleSnapshot,
    [property: JsonPropertyName("point_type")] string PointType,
    [property: JsonPropertyName("original_text")] string OriginalText,
    [property: JsonPropertyName("ownership_note")] string? OwnershipNote,
    [property: JsonPropertyName("submitter_email")] string SubmitterEmail);

public static class NotificationCommandMapper
{
    public static SendEmailNotificationCommand ToEmailCommand(EmailVerificationEmailJobPayload payload) =>
        new(
            payload.ToEmail,
            payload.RecipientName,
            NotificationTemplateIds.EmailVerification,
            new EmailVerificationTemplateData(
                payload.RecipientName,
                payload.PreferredLanguage,
                payload.VerificationUrl,
                payload.ExpiresInMinutes));

    public static SendEmailNotificationCommand ToEmailCommand(PriceAlertEmailJobPayload payload) =>
        new(
            payload.ToEmail,
            payload.FullName,
            NotificationTemplateIds.PriceAlert,
            ToPriceAlertData(payload),
            payload.CanonicalId);

    public static SendSlackNotificationCommand ToSlackCommand(PriceAlertEmailJobPayload payload) =>
        new(
            NotificationTemplateIds.PriceAlert,
            ToPriceAlertData(payload),
            payload.CanonicalId);

    public static SendEmailNotificationCommand ToEmailCommand(FeedbackAdminAlertEmailPayload payload) =>
        new(
            payload.ToEmail,
            payload.AdminName,
            NotificationTemplateIds.FeedbackAdminAlert,
            new FeedbackAdminAlertTemplateData(
                payload.AdminName,
                payload.ReportId.ToString(),
                payload.Category,
                payload.Title,
                payload.Description,
                payload.ReporterEmail,
                payload.LaptopTitleSnapshot),
            payload.ReportId.ToString());

    public static SendEmailNotificationCommand ToEmailCommand(FeedbackReviewedEmailPayload payload) =>
        new(
            payload.ToEmail,
            payload.RecipientName,
            NotificationTemplateIds.FeedbackReviewed,
            new FeedbackReviewedTemplateData(
                payload.RecipientName,
                payload.PreferredLanguage,
                payload.ReportId.ToString(),
                payload.Category,
                payload.Title,
                payload.Status,
                payload.AdminNotes,
                payload.LaptopTitleSnapshot),
            payload.ReportId.ToString());

    public static SendSlackNotificationCommand ToSlackCommand(FeedbackSlackAlertPayload payload) =>
        new(
            NotificationTemplateIds.FeedbackAlert,
            new FeedbackSlackTemplateData(
                payload.EventType,
                payload.ReportId.ToString(),
                payload.Category,
                payload.Status,
                payload.Title,
                payload.Description,
                payload.ReporterEmail,
                payload.LaptopTitleSnapshot,
                payload.PageUrl,
                payload.AdminNotes),
            payload.ReportId.ToString());

    public static SendEmailNotificationCommand ToEmailCommand(ProsConsReviewedEmailPayload payload) =>
        new(
            payload.ToEmail,
            payload.RecipientName,
            NotificationTemplateIds.ProsConsReviewed,
            new ProsConsReviewedTemplateData(
                payload.RecipientName,
                payload.PreferredLanguage,
                payload.SuggestionId.ToString(),
                payload.CanonicalId,
                payload.LaptopTitleSnapshot,
                payload.PointType,
                payload.OriginalText,
                payload.Status,
                payload.ApprovedTextEn,
                payload.ApprovedTextAr,
                payload.AdminNotes),
            payload.SuggestionId.ToString());

    public static SendSlackNotificationCommand ToSlackCommand(ProsConsSlackAlertPayload payload) =>
        new(
            NotificationTemplateIds.ProsConsAlert,
            new ProsConsSlackTemplateData(
                payload.SuggestionId.ToString(),
                payload.CanonicalId,
                payload.LaptopTitleSnapshot,
                payload.PointType,
                payload.OriginalText,
                payload.OwnershipNote,
                payload.SubmitterEmail),
            payload.SuggestionId.ToString());

    private static PriceAlertTemplateData ToPriceAlertData(PriceAlertEmailJobPayload payload) =>
        new(
            payload.FullName,
            payload.PreferredLanguage,
            payload.CanonicalId,
            payload.LaptopTitle,
            payload.ChangeType,
            payload.OldPriceEgp,
            payload.NewPriceEgp,
            payload.CheapestStore,
            payload.InStock);
}
