using Users.Domain.Common;
using Users.Domain.Entities;

namespace Users.Domain.UnitTests;

public sealed class EmailVerificationTokenTests
{
    [Fact]
    public void Create_RejectsEmptyUserIdAndEmptyHash()
    {
        var exp = DateTime.UtcNow.AddMinutes(30);
        Assert.Throws<DomainException>(() => EmailVerificationToken.Create(Guid.Empty, "hash", exp));
        Assert.Throws<DomainException>(() => EmailVerificationToken.Create(Guid.NewGuid(), "   ", exp));
    }

    [Fact]
    public void Lifecycle_TracksExpiryAndIdempotentUse()
    {
        var now = new DateTime(2026, 12, 7, 9, 0, 0, DateTimeKind.Utc);
        var token = EmailVerificationToken.Create(Guid.NewGuid(), "  abc123  ", now.AddMinutes(30));

        Assert.Equal("abc123", token.TokenHash);
        Assert.True(token.IsActive(now));
        Assert.False(token.IsExpired(now));
        Assert.True(token.IsExpired(now.AddMinutes(30)));

        token.MarkUsed(now.AddMinutes(5));
        var usedAt = token.UsedAtUtc;
        Assert.NotNull(usedAt);
        Assert.False(token.IsActive(now.AddMinutes(6)));

        token.MarkUsed(now.AddMinutes(10));
        Assert.Equal(usedAt, token.UsedAtUtc);
    }

    [Fact]
    public void User_ProfileAndStatusMutations_WorkAndValidate()
    {
        var now = new DateTime(2026, 12, 7, 9, 0, 0, DateTimeKind.Utc);
        Assert.Throws<DomainException>(() => User.Create("u@example.com", "   ", "hash"));
        Assert.Throws<DomainException>(() => User.Create("u@example.com", "Name", "   "));

        var user = User.Create("u@example.com", "Omar", "hash", preferredLanguage: "fr");
        Assert.Equal("ar", user.PreferredLanguage);

        Assert.Throws<DomainException>(() => user.UpdateProfile("  ", "en", now));
        user.UpdateProfile("Omar Updated", "EN", now);
        Assert.Equal("Omar Updated", user.FullName);
        Assert.Equal("en", user.PreferredLanguage);

        user.VerifyEmail(now);
        Assert.True(user.EmailVerified);

        Assert.Throws<DomainException>(() => user.ResetPasswordHash("  ", now));
        user.ResetPasswordHash("new-hash", now);
        Assert.Equal("new-hash", user.PasswordHash);

        user.Deactivate(now);
        Assert.False(user.IsActive);
        user.Activate(now);
        Assert.True(user.IsActive);

        user.ChangeRole(Role.AdminRoleId, now);
        Assert.Equal(Role.AdminRoleId, user.RoleId);
    }
}
