namespace Users.Application.Common.Interfaces.Security;

public sealed record GoogleUserInfo(
    string Subject,
    string Email,
    bool EmailVerified,
    string FullName);

public interface IGoogleTokenVerifier
{
    Task<GoogleUserInfo?> VerifyIdTokenAsync(
        string idToken,
        CancellationToken cancellationToken = default);
}
