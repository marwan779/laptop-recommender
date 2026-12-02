namespace Users.Application.Features.ProsCons.DTOs;

public sealed record CreateProsConsSuggestionRequest(
    string CanonicalId,
    string PointType,
    string OriginalText,
    string? LaptopTitleSnapshot = null,
    string? OwnershipNote = null);

public sealed record ReviewProsConsSuggestionRequest(
    string Decision,
    string? ApprovedTextEn = null,
    string? ApprovedTextAr = null,
    string? AdminNotes = null);

public sealed record ProsConsSuggestionResponse(
    Guid Id,
    Guid UserId,
    string SubmitterEmail,
    string CanonicalId,
    string? LaptopTitleSnapshot,
    string PointType,
    string OriginalText,
    string? OwnershipNote,
    string Status,
    string? ApprovedTextEn,
    string? ApprovedTextAr,
    string? AdminNotes,
    DateTime CreatedAtUtc,
    DateTime? ReviewedAtUtc);
