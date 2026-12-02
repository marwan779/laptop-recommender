using Users.Domain.Common;
using Users.Domain.Entities;

namespace Users.Domain.UnitTests.Entities;

public sealed class ProsConsSuggestionTests
{
    [Fact]
    public void Create_WithValidInputs_NormalizesTypeAndSetsPending()
    {
        var suggestion = ProsConsSuggestion.Create(
            Guid.NewGuid(),
            "owner@example.com",
            "lenovo-loq-15",
            "pro",
            "Solid hinge after 6 months",
            "Lenovo LOQ 15",
            "Owned since March");

        Assert.Equal("PRO", suggestion.PointType);
        Assert.Equal("PENDING", suggestion.Status);
        Assert.Equal("Solid hinge after 6 months", suggestion.OriginalText);
    }

    [Fact]
    public void Accept_WithoutEditedEnOrArText_ThrowsDomainException()
    {
        var suggestion = ProsConsSuggestion.Create(
            Guid.NewGuid(),
            "owner@example.com",
            "lenovo-loq-15",
            "CON",
            "Gets warm while gaming");

        Assert.Throws<DomainException>(() =>
            suggestion.Accept(Guid.NewGuid(), "", "يسخن أثناء اللعب", null, DateTime.UtcNow));

        Assert.Throws<DomainException>(() =>
            suggestion.Accept(Guid.NewGuid(), "Runs warm under gaming load", "   ", null, DateTime.UtcNow));
    }

    [Fact]
    public void Accept_WithEditedEnAndAr_SetsAcceptedAndPreventsDoubleReview()
    {
        var suggestion = ProsConsSuggestion.Create(
            Guid.NewGuid(),
            "owner@example.com",
            "lenovo-loq-15",
            "PRO",
            "hinge is very good");

        var now = new DateTime(2026, 12, 2, 10, 0, 0, DateTimeKind.Utc);
        suggestion.Accept(
            Guid.NewGuid(),
            "Solid hinge durability over extended daily use",
            "متانة عالية للمفصلة مع الاستخدام اليومي",
            "Polished wording",
            now);

        Assert.Equal("ACCEPTED", suggestion.Status);
        Assert.Equal("Solid hinge durability over extended daily use", suggestion.ApprovedTextEn);
        Assert.Equal("متانة عالية للمفصلة مع الاستخدام اليومي", suggestion.ApprovedTextAr);
        Assert.Equal(now, suggestion.ReviewedAtUtc);

        Assert.Throws<DomainException>(() =>
            suggestion.Reject(Guid.NewGuid(), "Too late", now));
    }
}
