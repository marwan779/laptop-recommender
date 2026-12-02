using Users.Domain.Common;

namespace Users.Domain.Entities;

public static class ProsConsPointTypes
{
    public const string Pro = "PRO";
    public const string Con = "CON";

    public static readonly HashSet<string> Allowed = new(StringComparer.OrdinalIgnoreCase)
    {
        Pro,
        Con,
    };
}

public static class ProsConsSuggestionStatuses
{
    public const string Pending = "PENDING";
    public const string Accepted = "ACCEPTED";
    public const string Rejected = "REJECTED";

    public static readonly HashSet<string> Allowed = new(StringComparer.OrdinalIgnoreCase)
    {
        Pending,
        Accepted,
        Rejected,
    };
}

public sealed class ProsConsSuggestion : BaseEntity
{
    public Guid UserId { get; private set; }
    public User? User { get; private set; }
    public string SubmitterEmail { get; private set; } = string.Empty;
    public string CanonicalId { get; private set; } = string.Empty;
    public string? LaptopTitleSnapshot { get; private set; }
    public string PointType { get; private set; } = ProsConsPointTypes.Pro;
    public string OriginalText { get; private set; } = string.Empty;
    public string? OwnershipNote { get; private set; }
    public string Status { get; private set; } = ProsConsSuggestionStatuses.Pending;
    public string? ApprovedTextEn { get; private set; }
    public string? ApprovedTextAr { get; private set; }
    public string? AdminNotes { get; private set; }
    public Guid? ReviewedByUserId { get; private set; }
    public DateTime? ReviewedAtUtc { get; private set; }

    private ProsConsSuggestion() { }

    private ProsConsSuggestion(
        Guid userId,
        string submitterEmail,
        string canonicalId,
        string pointType,
        string originalText,
        string? laptopTitleSnapshot,
        string? ownershipNote)
    {
        UserId = userId;
        SubmitterEmail = submitterEmail;
        CanonicalId = canonicalId;
        PointType = pointType;
        OriginalText = originalText;
        LaptopTitleSnapshot = laptopTitleSnapshot;
        OwnershipNote = ownershipNote;
        Status = ProsConsSuggestionStatuses.Pending;
    }

    public static ProsConsSuggestion Create(
        Guid userId,
        string submitterEmail,
        string canonicalId,
        string pointType,
        string originalText,
        string? laptopTitleSnapshot = null,
        string? ownershipNote = null)
    {
        if (userId == Guid.Empty)
        {
            throw new DomainException("Authenticated user ID is required.");
        }

        var cleanEmail = (submitterEmail ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(cleanEmail) || cleanEmail.Length > 256)
        {
            throw new DomainException("Submitter email is required.");
        }

        var cleanCanonicalId = (canonicalId ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(cleanCanonicalId) || cleanCanonicalId.Length > 160)
        {
            throw new DomainException("Laptop canonical ID is required.");
        }

        var normalizedType = (pointType ?? string.Empty).Trim().ToUpperInvariant();
        if (!ProsConsPointTypes.Allowed.Contains(normalizedType))
        {
            throw new DomainException("Point type must be PRO or CON.");
        }

        var cleanOriginal = (originalText ?? string.Empty).Trim();
        if (cleanOriginal.Length < 3 || cleanOriginal.Length > 500)
        {
            throw new DomainException("Suggestion text must be between 3 and 500 characters.");
        }

        return new ProsConsSuggestion(
            userId,
            cleanEmail,
            cleanCanonicalId,
            normalizedType,
            cleanOriginal,
            TrimOrNull(laptopTitleSnapshot, 300),
            TrimOrNull(ownershipNote, 1000));
    }

    public void Accept(
        Guid adminUserId,
        string approvedTextEn,
        string approvedTextAr,
        string? adminNotes,
        DateTime utcNow)
    {
        if (Status != ProsConsSuggestionStatuses.Pending)
        {
            throw new DomainException("Suggestion has already been reviewed.");
        }

        var cleanEn = (approvedTextEn ?? string.Empty).Trim();
        var cleanAr = (approvedTextAr ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(cleanEn) || cleanEn.Length > 300)
        {
            throw new DomainException("Admin-edited English text (1-300 chars) is required to accept.");
        }

        if (string.IsNullOrWhiteSpace(cleanAr) || cleanAr.Length > 300)
        {
            throw new DomainException("Admin-edited Arabic text (1-300 chars) is required to accept.");
        }

        Status = ProsConsSuggestionStatuses.Accepted;
        ApprovedTextEn = cleanEn;
        ApprovedTextAr = cleanAr;
        AdminNotes = TrimOrNull(adminNotes, 1000);
        ReviewedByUserId = adminUserId;
        ReviewedAtUtc = utcNow;
        UpdatedAtUtc = utcNow;
    }

    public void Reject(Guid adminUserId, string? adminNotes, DateTime utcNow)
    {
        if (Status != ProsConsSuggestionStatuses.Pending)
        {
            throw new DomainException("Suggestion has already been reviewed.");
        }

        Status = ProsConsSuggestionStatuses.Rejected;
        AdminNotes = TrimOrNull(adminNotes, 1000);
        ReviewedByUserId = adminUserId;
        ReviewedAtUtc = utcNow;
        UpdatedAtUtc = utcNow;
    }

    private static string? TrimOrNull(string? value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var trimmed = value.Trim();
        return trimmed.Length <= maxLength ? trimmed : trimmed[..maxLength];
    }
}
