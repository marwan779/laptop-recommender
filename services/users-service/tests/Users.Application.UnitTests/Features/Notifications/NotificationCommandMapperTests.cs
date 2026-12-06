using System.Text.Json;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Features.Notifications;

namespace Users.Application.UnitTests.Features.Notifications;

public sealed class NotificationCommandMapperTests
{
    [Fact]
    public void ToEmailCommand_EmailVerification_MapsSnakeCaseTemplateData()
    {
        var payload = new EmailVerificationEmailJobPayload(
            "user@example.com",
            "Omar",
            "ar",
            "https://laptopguide.eg/verify?token=abc",
            30);

        var cmd = NotificationCommandMapper.ToEmailCommand(payload);

        Assert.Equal("user@example.com", cmd.ToEmail);
        Assert.Equal("Omar", cmd.ToName);
        Assert.Equal(NotificationTemplateIds.EmailVerification, cmd.TemplateId);

        var json = JsonSerializer.Serialize(cmd.TemplateData);
        using var doc = JsonDocument.Parse(json);
        Assert.Equal("Omar", doc.RootElement.GetProperty("recipient_name").GetString());
        Assert.Equal("ar", doc.RootElement.GetProperty("preferred_language").GetString());
        Assert.Equal("https://laptopguide.eg/verify?token=abc", doc.RootElement.GetProperty("verification_url").GetString());
        Assert.Equal(30, doc.RootElement.GetProperty("expires_in_minutes").GetInt32());
    }

    [Fact]
    public void ToEmailCommand_And_ToSlackCommand_PriceAlert_MapAllFields()
    {
        var payload = new PriceAlertEmailJobPayload(
            "buyer@example.com",
            "Marwan",
            "en",
            "laptop_asus_tuf_a16",
            "ASUS TUF A16",
            "PRICE_DROP",
            50000m,
            45000m,
            "CompuMarts",
            true);

        var emailCmd = NotificationCommandMapper.ToEmailCommand(payload);
        var slackCmd = NotificationCommandMapper.ToSlackCommand(payload);

        Assert.Equal(NotificationTemplateIds.PriceAlert, emailCmd.TemplateId);
        Assert.Equal(NotificationTemplateIds.PriceAlert, slackCmd.TemplateId);
        Assert.Equal("laptop_asus_tuf_a16", emailCmd.CorrelationId);

        var json = JsonSerializer.Serialize(slackCmd.TemplateData);
        using var doc = JsonDocument.Parse(json);
        Assert.Equal("ASUS TUF A16", doc.RootElement.GetProperty("laptop_title").GetString());
        Assert.Equal("PRICE_DROP", doc.RootElement.GetProperty("change_type").GetString());
        Assert.Equal(45000m, doc.RootElement.GetProperty("new_price_egp").GetDecimal());
        Assert.True(doc.RootElement.GetProperty("in_stock").GetBoolean());
    }

    [Fact]
    public void ToEmailCommand_And_ToSlackCommand_FeedbackAndProsCons_MapTemplates()
    {
        var reportId = Guid.NewGuid();
        var suggestionId = Guid.NewGuid();

        var adminCmd = NotificationCommandMapper.ToEmailCommand(new FeedbackAdminAlertEmailPayload(
            "admin@example.com", "Admin", reportId, "WRONG_PRICE", "Outdated price", "Desc", null, "Legion 5"));
        var reviewedCmd = NotificationCommandMapper.ToEmailCommand(new FeedbackReviewedEmailPayload(
            "u@example.com", "User", "en", reportId, "WRONG_PRICE", "Outdated price", "RESOLVED", "Fixed", "Legion 5"));
        var feedbackSlack = NotificationCommandMapper.ToSlackCommand(new FeedbackSlackAlertPayload(
            "CREATED", reportId, "WRONG_PRICE", "Outdated price", "Desc", "OPEN", null, "Legion 5", "https://eg/1", null));
        var prosConsEmail = NotificationCommandMapper.ToEmailCommand(new ProsConsReviewedEmailPayload(
            "u@example.com", "User", "en", suggestionId, "c1", "Legion 5", "PRO", "Great screen", "APPROVED", "Great screen", "شاشة ممتازة", null));
        var prosConsSlack = NotificationCommandMapper.ToSlackCommand(new ProsConsSlackAlertPayload(
            suggestionId, "c1", "Legion 5", "CON", "Heavy charger", "Owned 3 months", "u@example.com"));

        Assert.Equal(NotificationTemplateIds.FeedbackAdminAlert, adminCmd.TemplateId);
        Assert.Equal(NotificationTemplateIds.FeedbackReviewed, reviewedCmd.TemplateId);
        Assert.Equal(NotificationTemplateIds.FeedbackAlert, feedbackSlack.TemplateId);
        Assert.Equal(NotificationTemplateIds.ProsConsReviewed, prosConsEmail.TemplateId);
        Assert.Equal(NotificationTemplateIds.ProsConsAlert, prosConsSlack.TemplateId);
    }
}
