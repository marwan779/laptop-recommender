using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Features.Notifications.Slack;

namespace Users.Application.UnitTests.Notifications;

public sealed class SlackMessageBuilderTests
{
    [Fact]
    public void BuildFeedbackAlert_ForCreatedGuestReport_FormatsHeaderAndBlocks()
    {
        var payload = new FeedbackSlackAlertPayload(
            "CREATED",
            Guid.NewGuid(),
            "WRONG_PRICE",
            "Price is outdated",
            "Store shows 42,000 EGP instead of 45,000 EGP.",
            "OPEN",
            null,
            "ASUS TUF A16",
            "https://laptopguide.eg/laptops/asus-tuf-a16",
            null);

        var msg = SlackMessageBuilder.BuildFeedbackAlert(payload);

        Assert.Contains("New Feedback Report (WRONG_PRICE)", msg.Text);
        Assert.Contains("[Guest]", msg.Text);
        Assert.NotNull(msg.Blocks);
        Assert.Equal(4, msg.Blocks!.Count);
    }

    [Fact]
    public void BuildFeedbackAlert_ForReviewedReport_IncludesAdminNotesBlock()
    {
        var payload = new FeedbackSlackAlertPayload(
            "REVIEWED",
            Guid.NewGuid(),
            "WRONG_SPEC",
            "RAM type mismatch",
            "Listed as DDR4 instead of DDR5.",
            "RESOLVED",
            "user@example.com",
            "Lenovo LOQ 15",
            null,
            "Updated RAM type to DDR5 in catalog.");

        var msg = SlackMessageBuilder.BuildFeedbackAlert(payload);

        Assert.Contains("Feedback Report Updated (RESOLVED)", msg.Text);
        Assert.Contains("[user@example.com]", msg.Text);
        Assert.NotNull(msg.Blocks);
        Assert.Equal(4, msg.Blocks!.Count);
    }

    [Fact]
    public void BuildPriceAlert_FormatsPriceDropAndStore()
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

        var msg = SlackMessageBuilder.BuildPriceAlert(payload);

        Assert.Contains("Price Alert (PRICE_DROP): ASUS TUF A16", msg.Text);
        Assert.Contains("CompuMarts", msg.Text);
        Assert.NotNull(msg.Blocks);
        Assert.Equal(3, msg.Blocks!.Count);
    }
}
