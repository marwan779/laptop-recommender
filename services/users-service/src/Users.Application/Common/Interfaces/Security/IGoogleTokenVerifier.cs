namespace Users.Application.Common.Interfaces.Security;

public sealed record GoogleUserInfo(
    string Subject,
    string Email,
    bool EmailVerified,
    string FullName,
    DateTime? ExpiresAtUtc = null,
    string? JwtId = null);

public interface IGoogleTokenVerifier
{
    Task<GoogleUserInfo?> VerifyIdTokenAsync(
        string idToken,
        CancellationToken cancellationToken = default);
}
