namespace Users.Application.Features.Auth.DTOs;

public sealed record GoogleAuthRequest(
    string IdToken,
    string PreferredLanguage = "ar",
    string? CompanyWebsite = null);
