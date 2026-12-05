namespace Users.Application.Features.Auth.DTOs;

public sealed record ResendVerificationRequest(
    string Email,
    string PreferredLanguage = "ar",
    string? CompanyWebsite = null);
