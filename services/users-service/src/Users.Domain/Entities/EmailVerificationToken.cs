using Users.Domain.Common;

namespace Users.Domain.Entities;

public sealed class EmailVerificationToken : BaseEntity
{
    public Guid UserId { get; private set; }
    public User? User { get; private set; }
    public string TokenHash { get; private set; } = string.Empty;
    public DateTime ExpiresAtUtc { get; private set; }
    public DateTime? UsedAtUtc { get; private set; }

    private EmailVerificationToken() { }

    private EmailVerificationToken(Guid userId, string tokenHash, DateTime expiresAtUtc)
    {
        UserId = userId;
        TokenHash = tokenHash;
        ExpiresAtUtc = expiresAtUtc;
    }

    public static EmailVerificationToken Create(Guid userId, string tokenHash, DateTime expiresAtUtc)
    {
        if (userId == Guid.Empty)
        {
            throw new DomainException("UserId is required for an email verification token.");
        }

        if (string.IsNullOrWhiteSpace(tokenHash))
        {
            throw new DomainException("TokenHash cannot be empty.");
        }

        return new EmailVerificationToken(userId, tokenHash.Trim(), expiresAtUtc);
    }

    public bool IsExpired(DateTime utcNow) => utcNow >= ExpiresAtUtc;

    public bool IsActive(DateTime utcNow) => UsedAtUtc is null && !IsExpired(utcNow);

    public void MarkUsed(DateTime utcNow)
    {
        if (UsedAtUtc is not null)
        {
            return;
        }

        UsedAtUtc = utcNow;
        TouchUpdatedAt(utcNow);
    }
}
