using Users.Application.Common.Models;
using Users.Application.Features.Auth.DTOs;

namespace Users.Application.Features.Auth.Services;

public interface IAuthService
{
    Task<Result<RegisterResponse>> RegisterAsync(
        RegisterRequest request,
        CancellationToken cancellationToken = default,
        string? requestOrigin = null);
    Task<Result<AuthResponse>> LoginAsync(LoginRequest request, CancellationToken cancellationToken = default);
    Task<Result<AuthResponse>> LoginWithGoogleAsync(GoogleAuthRequest request, CancellationToken cancellationToken = default);
    Task<Result<AuthResponse>> VerifyEmailAsync(VerifyEmailRequest request, CancellationToken cancellationToken = default);
    Task<Result> ResendVerificationEmailAsync(
        ResendVerificationRequest request,
        CancellationToken cancellationToken = default,
        string? requestOrigin = null);
    Task<Result<AuthResponse>> RefreshAsync(RefreshTokenRequest request, CancellationToken cancellationToken = default);
    Task<Result> LogoutAsync(RefreshTokenRequest request, CancellationToken cancellationToken = default);
    Task<Result<UserProfileResponse>> GetProfileAsync(Guid userId, CancellationToken cancellationToken = default);
}
