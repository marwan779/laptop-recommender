using Users.Domain.Common;
using Users.Domain.Entities;

namespace Users.Domain.UnitTests;

public sealed class FeedbackWishlistNotificationValidationTests
{
    [Fact]
    public void RoleCreate_ValidName_Succeeds()
    {
        var role = Role.Create("  Moderator  ", "Reviews community content");
        Assert.Equal("Moderator", role.Name);
        Assert.Equal("Reviews community content", role.Description);
    }

    [Fact]
    public void FeedbackReport_ValidatesAllInputsAndReviewTransitions()
    {
        Assert.Throws<DomainException>(() => FeedbackReport.Create(null, null, "INVALID_CAT", "T", "D"));
        Assert.Throws<DomainException>(() => FeedbackReport.Create(null, null, FeedbackCategories.UiBug, "  ", "D"));
        Assert.Throws<DomainException>(() => FeedbackReport.Create(null, null, FeedbackCategories.UiBug, "T", "  "));
        Assert.Throws<DomainException>(() => FeedbackReport.Create(null, "not-an-email", FeedbackCategories.UiBug, "T", "D"));
        Assert.Throws<DomainException>(() => FeedbackReport.Create(null, null, FeedbackCategories.UiBug, "T", "D", pageUrl: "javascript:alert(1)"));
        Assert.Throws<DomainException>(() => FeedbackReport.Create(null, null, FeedbackCategories.UiBug, "T", "D", pageUrl: "//evil.com"));

        var longId = new string('c', 200);
        var longTitle = new string('t', 350);
        var longUrl = "/" + new string('p', 520);
        var report = FeedbackReport.Create(
            Guid.Empty,
            "  Reporter@Example.com  ",
            FeedbackCategories.UiBug,
            "Title",
            "Desc",
            longId,
            longTitle,
            longUrl);

        Assert.Null(report.UserId);
        Assert.Equal("reporter@example.com", report.ReporterEmail);
        Assert.Equal(160, report.CanonicalId!.Length);
        Assert.Equal(300, report.LaptopTitleSnapshot!.Length);
        Assert.Equal(500, report.PageUrl!.Length);

        var now = new DateTime(2026, 12, 7, 10, 0, 0, DateTimeKind.Utc);
        report.UpdateReview(FeedbackStatuses.Resolved, "Fixed", Guid.NewGuid(), now);
        Assert.Equal(FeedbackStatuses.Resolved, report.Status);
        Assert.Equal(now, report.ResolvedAtUtc);
    }

    [Fact]
    public void WishlistItem_ValidatesInputsAndPreferences()
    {
        Assert.Throws<DomainException>(() => WishlistItem.Create(Guid.Empty, "c1", "Title", 1000m));
        Assert.Throws<DomainException>(() => WishlistItem.Create(Guid.NewGuid(), "  ", "Title", 1000m));
        Assert.Throws<DomainException>(() => WishlistItem.Create(Guid.NewGuid(), "c1", "  ", 1000m));
        Assert.Throws<DomainException>(() => WishlistItem.Create(Guid.NewGuid(), "c1", "Title", -1m));
        Assert.Throws<DomainException>(() => WishlistItem.Create(Guid.NewGuid(), "c1", "Title", 1000m, targetPriceEgp: 0m));
        Assert.Throws<DomainException>(() => WishlistItem.Create(Guid.NewGuid(), "c1", "Title", 1000m, thumbnailUrlSnapshot: "ftp://bad/img.png"));

        var item = WishlistItem.Create(
            Guid.NewGuid(),
            "c1",
            new string('a', 350),
            45000m,
            thumbnailUrlSnapshot: "/img/laptop.png",
            targetPriceEgp: 42000m);

        Assert.Equal(300, item.TitleSnapshot.Length);
        Assert.Equal("/img/laptop.png", item.ThumbnailUrlSnapshot);
        Assert.Throws<DomainException>(() => item.UpdatePreferences(0m, true, false, true, DateTime.UtcNow));
    }

    [Fact]
    public void Notification_ValidatesInputs()
    {
        Assert.Throws<DomainException>(() => Notification.Create(Guid.Empty, "c1", "T", "M", "DROP"));
        Assert.Throws<DomainException>(() => Notification.Create(Guid.NewGuid(), "  ", "T", "M", "DROP"));
        Assert.Throws<DomainException>(() => Notification.Create(Guid.NewGuid(), "c1", "  ", "M", "DROP"));
        Assert.Throws<DomainException>(() => Notification.Create(Guid.NewGuid(), "c1", "T", "  ", "DROP"));
        Assert.Throws<DomainException>(() => Notification.Create(Guid.NewGuid(), "c1", "T", "M", "  "));
        Assert.Throws<DomainException>(() => Notification.Create(Guid.NewGuid(), "c1", "T", "M", "DROP", oldPriceEgp: -1m));
        Assert.Throws<DomainException>(() => Notification.Create(Guid.NewGuid(), "c1", "T", "M", "DROP", newPriceEgp: -1m));

        var n = Notification.Create(
            Guid.NewGuid(),
            "c1",
            new string('t', 320),
            new string('m', 1100),
            "PRICE_DROP",
            50000m,
            45000m,
            "Sigma");
        Assert.Equal(300, n.Title.Length);
        Assert.Equal(1000, n.Message.Length);
    }
}
