using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces;
using Users.Application.Common.Interfaces.Caching;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Repositories;
using Users.Application.Common.Interfaces.Security;
using Users.Application.Common.Models;
using Users.Application.Features.Auth.DTOs;
using Users.Domain.Common;
using Users.Domain.Entities;

namespace Users.Application.Features.Auth.Services;

public sealed class AuthService(
    IUserRepository userRepository,
    IRoleRepository roleRepository,
    IRefreshTokenRepository refreshTokenRepository,
    IPasswordHasher passwordHasher,
    IJwtTokenGenerator jwtTokenGenerator,
    IDateTimeProvider dateTimeProvider,
    IUnitOfWork unitOfWork,
    ILogger<AuthService> logger,
    ICacheProvider? cacheProvider = null,
    IGoogleTokenVerifier? googleTokenVerifier = null,
    IEmailVerificationTokenRepository? emailVerificationTokenRepository = null,
    IBackgroundJobScheduler? backgroundJobScheduler = null,
    EmailVerificationOptions? emailVerificationOptions = null) : IAuthService
{
    private const int MinPasswordLength = 8;
    private const int MaxPasswordLength = 128;
    private const int MaxFailedLoginAttempts = 5;
    private const int LockoutWindowSeconds = 900;
    private const int ResendCooldownSeconds = 60;
    private const int ResendHourlyCap = 5;

    public async Task<Result<RegisterResponse>> RegisterAsync(
        RegisterRequest request,
        CancellationToken cancellationToken = default,
        string? requestOrigin = null)
    {
        var normalizedEmail = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
        var maskedEmail = MaskEmail(normalizedEmail);

        if (string.IsNullOrWhiteSpace(request.Password)
            || request.Password.Length < MinPasswordLength
            || request.Password.Length > MaxPasswordLength)
        {
            logger.LogWarning(
                "Registration rejected: password length out of bounds [email={Email}]",
                maskedEmail);
            return Result<RegisterResponse>.Validation(
                $"Password must be between {MinPasswordLength} and {MaxPasswordLength} characters.");
        }

        if (await userRepository.ExistsByEmailAsync(normalizedEmail, cancellationToken))
        {
            logger.LogWarning(
                "Registration rejected: email is already registered [email={Email}]",
                maskedEmail);
            return Result<RegisterResponse>.Conflict("An account with this email already exists.");
        }

        var defaultRole = await roleRepository.GetByIdAsync(Role.UserRoleId, cancellationToken);
        var roleName = defaultRole?.Name ?? "User";
        var roleId = defaultRole?.Id ?? Role.UserRoleId;

        User user;
        try
        {
            var passwordHash = passwordHasher.Hash(request.Password);
            user = User.Create(
                normalizedEmail,
                request.FullName,
                passwordHash,
                roleId,
                request.PreferredLanguage);
        }
        catch (DomainException ex)
        {
            logger.LogWarning(
                ex,
                "Registration rejected by account validation [email={Email}]",
                maskedEmail);
            return Result<RegisterResponse>.Validation(ex.Message);
        }

        var now = dateTimeProvider.UtcNow;
        var expiryMinutes = GetVerificationExpiryMinutes();
        var rawToken = GenerateVerificationToken();
        var tokenHash = ComputeSha256Hex(rawToken);
        var verificationToken = EmailVerificationToken.Create(
            user.Id,
            tokenHash,
            now.AddMinutes(expiryMinutes));

        await userRepository.AddAsync(user, cancellationToken);
        if (emailVerificationTokenRepository is not null)
        {
            await emailVerificationTokenRepository.AddAsync(verificationToken, cancellationToken);
        }
        await unitOfWork.SaveChangesAsync(cancellationToken);

        EnqueueVerificationEmail(user, rawToken, expiryMinutes, requestOrigin);

        logger.LogInformation(
            "User registered pending email verification [userId={UserId}, role={Role}]",
            user.Id,
            roleName);

        return Result<RegisterResponse>.Success(
            new RegisterResponse(
                true,
                user.Email,
                "Account created. Please check your email to verify your address before signing in."));
    }

    public async Task<Result<AuthResponse>> LoginAsync(
        LoginRequest request,
        CancellationToken cancellationToken = default)
    {
        var normalizedEmail = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
        var maskedEmail = MaskEmail(normalizedEmail);
        if (string.IsNullOrWhiteSpace(normalizedEmail)
            || string.IsNullOrEmpty(request.Password)
            || request.Password.Length > MaxPasswordLength)
        {
            logger.LogWarning(
                "Login rejected: invalid email or password bounds [email={Email}]",
                maskedEmail);
            return Result<AuthResponse>.Unauthorized("Invalid email or password.");
        }

        var lockoutKey = $"auth:lockout:{normalizedEmail}";
        if (await IsLockedOutAsync(lockoutKey, cancellationToken))
        {
            logger.LogWarning("Login blocked: temporary lockout active [email={Email}]", maskedEmail);
            return Result<AuthResponse>.Forbidden("Too many failed login attempts. Please try again later.");
        }

        var user = await userRepository.GetByEmailWithRoleAsync(normalizedEmail, cancellationToken);
        if (user is null || !passwordHasher.Verify(user.PasswordHash, request.Password))
        {
            await RecordFailedAttemptAsync(lockoutKey, cancellationToken);
            logger.LogWarning(
                "Login failed: invalid credentials [email={Email}]",
                maskedEmail);
            return Result<AuthResponse>.Unauthorized("Invalid email or password.");
        }

        if (!user.IsActive)
        {
            logger.LogWarning(
                "Login blocked: account is inactive [userId={UserId}]",
                user.Id);
            return Result<AuthResponse>.Forbidden("This account has been deactivated.");
        }

        if (!user.EmailVerified)
        {
            logger.LogWarning(
                "Login blocked: email not verified [userId={UserId}]",
                user.Id);
            return Result<AuthResponse>.Forbidden("Please verify your email address before signing in.");
        }

        if (cacheProvider is not null)
        {
            await cacheProvider.DeleteAsync(lockoutKey, cancellationToken);
        }

        var roleName = user.Role?.Name ?? "User";
        var (accessToken, rawRefreshToken, refreshTokenEntity) = IssueTokens(user, roleName);

        await refreshTokenRepository.AddAsync(refreshTokenEntity, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        logger.LogInformation(
            "User logged in [userId={UserId}, role={Role}]",
            user.Id,
            roleName);

        return Result<AuthResponse>.Success(
            ToAuthResponse(user, roleName, accessToken, rawRefreshToken));
    }

    public async Task<Result<AuthResponse>> LoginWithGoogleAsync(
        GoogleAuthRequest request,
        CancellationToken cancellationToken = default)
    {
        if (googleTokenVerifier is null)
        {
            logger.LogWarning("Google login rejected: Google token verifier is not configured.");
            return Result<AuthResponse>.Unauthorized("Google sign-in is not configured.");
        }

        var idToken = (request.IdToken ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(idToken) || idToken.Length > 8192)
        {
            return Result<AuthResponse>.Unauthorized("Invalid Google token.");
        }

        var replayKey = $"auth:google:used:{ComputeSha256Hex(idToken)}";
        if (cacheProvider is not null && await cacheProvider.GetAsync(replayKey, cancellationToken) is not null)
        {
            logger.LogWarning("Google login rejected: ID token replay detected.");
            return Result<AuthResponse>.Unauthorized("Google token has already been used.");
        }

        var googleUser = await googleTokenVerifier.VerifyIdTokenAsync(idToken, cancellationToken);
        if (googleUser is null || !googleUser.EmailVerified || string.IsNullOrWhiteSpace(googleUser.Email))
        {
            logger.LogWarning("Google login rejected: invalid or unverified Google ID token.");
            return Result<AuthResponse>.Unauthorized("Invalid or unverified Google token.");
        }

        var now = dateTimeProvider.UtcNow;
        if (cacheProvider is not null)
        {
            var ttl = googleUser.ExpiresAtUtc.HasValue
                ? (int)Math.Clamp((googleUser.ExpiresAtUtc.Value - now).TotalSeconds, 60, 3600)
                : 3600;
            await cacheProvider.SetAsync(replayKey, [1], ttl, cancellationToken);
        }

        var normalizedEmail = googleUser.Email.Trim().ToLowerInvariant();
        var user = await userRepository.GetByEmailWithRoleAsync(normalizedEmail, cancellationToken);
        var isNewUser = user is null;
        string roleName;

        if (user is null)
        {
            var defaultRole = await roleRepository.GetByIdAsync(Role.UserRoleId, cancellationToken);
            roleName = defaultRole?.Name ?? "User";
            var roleId = defaultRole?.Id ?? Role.UserRoleId;

            var fallbackName = string.IsNullOrWhiteSpace(googleUser.FullName)
                ? normalizedEmail.Split('@')[0]
                : googleUser.FullName.Trim();

            try
            {
                // Generate an unguessable random password hash so password-based login cannot succeed
                // unless the user later sets a password.
                var syntheticPassword = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
                var passwordHash = passwordHasher.Hash(syntheticPassword);
                user = User.Create(
                    normalizedEmail,
                    fallbackName,
                    passwordHash,
                    roleId,
                    request.PreferredLanguage);
                user.VerifyEmail(now);
            }
            catch (DomainException ex)
            {
                logger.LogWarning(
                    ex,
                    "Google login rejected by account validation [email={Email}]",
                    MaskEmail(normalizedEmail));
                return Result<AuthResponse>.Validation(ex.Message);
            }

            await userRepository.AddAsync(user, cancellationToken);
        }
        else
        {
            if (!user.IsActive)
            {
                logger.LogWarning(
                    "Google login blocked: account is inactive [userId={UserId}]",
                    user.Id);
                return Result<AuthResponse>.Forbidden("This account has been deactivated.");
            }

            if (!user.EmailVerified)
            {
                // Defend against pre-account takeover: overwrite unverified password & revoke sessions.
                var resetPassword = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
                user.ResetPasswordHash(passwordHasher.Hash(resetPassword), now);
                user.VerifyEmail(now);
                await refreshTokenRepository.RevokeAllForUserAsync(user.Id, now, cancellationToken);
                logger.LogWarning(
                    "Unverified local account claimed via verified Google login; password reset and existing sessions revoked [userId={UserId}]",
                    user.Id);
            }

            roleName = user.Role?.Name ?? "User";
        }

        var (accessToken, rawRefreshToken, refreshTokenEntity) = IssueTokens(user, roleName);
        await refreshTokenRepository.AddAsync(refreshTokenEntity, cancellationToken);
        try
        {
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }
        catch (Exception ex) when (isNewUser && IsUniqueConstraintViolation(ex))
        {
            logger.LogWarning(
                ex,
                "Concurrent Google account creation conflict [email={Email}]",
                MaskEmail(normalizedEmail));
            return Result<AuthResponse>.Conflict("Account creation is already in progress. Please try again.");
        }

        logger.LogInformation(
            "User authenticated via Google [userId={UserId}, role={Role}]",
            user.Id,
            roleName);

        return Result<AuthResponse>.Success(
            ToAuthResponse(user, roleName, accessToken, rawRefreshToken));
    }

    public async Task<Result<AuthResponse>> VerifyEmailAsync(
        VerifyEmailRequest request,
        CancellationToken cancellationToken = default)
    {
        if (emailVerificationTokenRepository is null)
        {
            return Result<AuthResponse>.Validation("Email verification is not configured.");
        }

        var rawToken = (request.Token ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(rawToken) || rawToken.Length > 512)
        {
            return Result<AuthResponse>.Validation("Invalid or expired verification link.");
        }

        var now = dateTimeProvider.UtcNow;
        var tokenHash = ComputeSha256Hex(rawToken);
        var verificationToken = await emailVerificationTokenRepository.GetByTokenHashAsync(tokenHash, cancellationToken);
        if (verificationToken is null || verificationToken.User is null || !verificationToken.IsActive(now))
        {
            logger.LogWarning("Email verification rejected: token invalid, used, or expired.");
            return Result<AuthResponse>.Validation("Invalid or expired verification link.");
        }

        var user = verificationToken.User;
        if (!user.IsActive)
        {
            logger.LogWarning("Email verification blocked: account is inactive [userId={UserId}]", user.Id);
            return Result<AuthResponse>.Forbidden("This account has been deactivated.");
        }

        verificationToken.MarkUsed(now);
        user.VerifyEmail(now);

        var roleName = user.Role?.Name ?? "User";
        var (accessToken, rawRefreshToken, refreshTokenEntity) = IssueTokens(user, roleName);
        await refreshTokenRepository.AddAsync(refreshTokenEntity, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        logger.LogInformation("Email verified for user [userId={UserId}]", user.Id);

        return Result<AuthResponse>.Success(
            ToAuthResponse(user, roleName, accessToken, rawRefreshToken));
    }

    public async Task<Result> ResendVerificationEmailAsync(
        ResendVerificationRequest request,
        CancellationToken cancellationToken = default,
        string? requestOrigin = null)
    {
        if (emailVerificationTokenRepository is null)
        {
            return Result.Success();
        }

        var normalizedEmail = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(normalizedEmail) || !normalizedEmail.Contains('@'))
        {
            return Result.Success();
        }

        var maskedEmail = MaskEmail(normalizedEmail);
        var cooldownKey = $"auth:verify-resend:cd:{normalizedEmail}";
        var hourlyKey = $"auth:verify-resend:hr:{normalizedEmail}";

        if (cacheProvider is not null)
        {
            if (await cacheProvider.GetAsync(cooldownKey, cancellationToken) is not null)
            {
                logger.LogWarning("Resend verification throttled by cooldown [email={Email}]", maskedEmail);
                return Result.Success();
            }

            var hourlyRaw = await cacheProvider.GetAsync(hourlyKey, cancellationToken);
            if (hourlyRaw is not null
                && int.TryParse(Encoding.UTF8.GetString(hourlyRaw), out var hourlyCount)
                && hourlyCount >= ResendHourlyCap)
            {
                logger.LogWarning("Resend verification throttled by hourly cap [email={Email}]", maskedEmail);
                return Result.Success();
            }
        }

        var user = await userRepository.GetByEmailWithRoleAsync(normalizedEmail, cancellationToken);
        if (user is null || !user.IsActive || user.EmailVerified)
        {
            return Result.Success();
        }

        var now = dateTimeProvider.UtcNow;
        var expiryMinutes = GetVerificationExpiryMinutes();
        var rawToken = GenerateVerificationToken();
        var tokenHash = ComputeSha256Hex(rawToken);
        var newToken = EmailVerificationToken.Create(user.Id, tokenHash, now.AddMinutes(expiryMinutes));

        await emailVerificationTokenRepository.InvalidateAllForUserAsync(user.Id, now, cancellationToken);
        await emailVerificationTokenRepository.AddAsync(newToken, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        if (cacheProvider is not null)
        {
            await cacheProvider.SetAsync(cooldownKey, [1], ResendCooldownSeconds, cancellationToken);
            var hourlyCount = 0;
            var hourlyRaw = await cacheProvider.GetAsync(hourlyKey, cancellationToken);
            if (hourlyRaw is not null && int.TryParse(Encoding.UTF8.GetString(hourlyRaw), out var parsed))
            {
                hourlyCount = parsed;
            }
            await cacheProvider.SetAsync(
                hourlyKey,
                Encoding.UTF8.GetBytes((hourlyCount + 1).ToString()),
                3600,
                cancellationToken);
        }

        EnqueueVerificationEmail(user, rawToken, expiryMinutes, requestOrigin);
        logger.LogInformation("Verification email resent [userId={UserId}]", user.Id);

        return Result.Success();
    }

    public async Task<Result<AuthResponse>> RefreshAsync(
        RefreshTokenRequest request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.RefreshToken))
        {
            logger.LogWarning("Refresh rejected: refresh token is missing.");
            return Result<AuthResponse>.Unauthorized("Refresh token is required.");
        }

        var now = dateTimeProvider.UtcNow;
        var tokenHash = jwtTokenGenerator.HashToken(request.RefreshToken.Trim());
        var existingToken = await refreshTokenRepository.GetByTokenHashAsync(tokenHash, cancellationToken);

        if (existingToken is null || existingToken.User is null)
        {
            logger.LogWarning("Refresh rejected: refresh token was not recognized.");
            return Result<AuthResponse>.Unauthorized("Invalid refresh token.");
        }

        // Token reuse detection: revoked token presented again -> revoke all active sessions.
        if (existingToken.RevokedAtUtc is not null)
        {
            logger.LogError(
                "Refresh token reuse detected; revoking all active sessions [userId={UserId}]",
                existingToken.UserId);
            await refreshTokenRepository.RevokeAllForUserAsync(existingToken.UserId, now, cancellationToken);
            return Result<AuthResponse>.Unauthorized("Refresh token has already been used or revoked.");
        }

        if (existingToken.IsExpired(now))
        {
            logger.LogInformation(
                "Refresh rejected: token expired [userId={UserId}]",
                existingToken.UserId);
            return Result<AuthResponse>.Unauthorized("Refresh token has expired.");
        }

        var user = existingToken.User;
        if (!user.IsActive)
        {
            logger.LogWarning(
                "Refresh blocked: account is inactive [userId={UserId}]",
                user.Id);
            return Result<AuthResponse>.Forbidden("This account has been deactivated.");
        }

        var roleName = user.Role?.Name ?? "User";
        var (accessToken, rawNewRefreshToken, newRefreshTokenEntity) = IssueTokens(user, roleName);

        existingToken.Revoke(now, newRefreshTokenEntity.TokenHash);
        await refreshTokenRepository.AddAsync(newRefreshTokenEntity, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        logger.LogInformation(
            "Refresh token rotated [userId={UserId}, role={Role}]",
            user.Id,
            roleName);

        return Result<AuthResponse>.Success(
            ToAuthResponse(user, roleName, accessToken, rawNewRefreshToken));
    }

    public async Task<Result> LogoutAsync(
        RefreshTokenRequest request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.RefreshToken))
        {
            logger.LogDebug("Logout completed without a refresh token; no session to revoke.");
            return Result.Success();
        }

        var tokenHash = jwtTokenGenerator.HashToken(request.RefreshToken.Trim());
        var existingToken = await refreshTokenRepository.GetByTokenHashAsync(tokenHash, cancellationToken);
        if (existingToken is null)
        {
            logger.LogDebug("Logout completed; refresh token was not found or already revoked.");
            return Result.Success();
        }

        existingToken.Revoke(dateTimeProvider.UtcNow);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        logger.LogInformation(
            "User logged out [userId={UserId}]",
            existingToken.UserId);

        return Result.Success();
    }

    public async Task<Result<UserProfileResponse>> GetProfileAsync(
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        var user = await userRepository.GetByIdWithRoleAsync(userId, cancellationToken);
        if (user is null)
        {
            logger.LogWarning("Profile lookup failed: user not found [userId={UserId}]", userId);
            return Result<UserProfileResponse>.NotFound("User not found.");
        }

        return Result<UserProfileResponse>.Success(new UserProfileResponse(
            user.Id,
            user.Email,
            user.FullName,
            user.Role?.Name ?? "User",
            user.PreferredLanguage,
            user.EmailVerified));
    }

    private (string AccessToken, string RawRefreshToken, RefreshToken Entity) IssueTokens(
        User user,
        string roleName)
    {
        var now = dateTimeProvider.UtcNow;
        var accessToken = jwtTokenGenerator.GenerateAccessToken(user, roleName);
        var rawRefreshToken = jwtTokenGenerator.GenerateRefreshToken();
        var refreshTokenHash = jwtTokenGenerator.HashToken(rawRefreshToken);
        var expiresAt = now.AddDays(jwtTokenGenerator.RefreshTokenExpiryDays);

        var entity = RefreshToken.Create(user.Id, refreshTokenHash, expiresAt);
        return (accessToken, rawRefreshToken, entity);
    }

    private static AuthResponse ToAuthResponse(
        User user,
        string roleName,
        string accessToken,
        string rawRefreshToken) =>
        new(
            accessToken,
            rawRefreshToken,
            user.Id,
            user.Email,
            user.FullName,
            roleName,
            user.PreferredLanguage);

    private async Task<bool> IsLockedOutAsync(string lockoutKey, CancellationToken cancellationToken)
    {
        if (cacheProvider is null)
        {
            return false;
        }

        var raw = await cacheProvider.GetAsync(lockoutKey, cancellationToken);
        if (raw is null)
        {
            return false;
        }

        return int.TryParse(Encoding.UTF8.GetString(raw), out var attempts)
            && attempts >= MaxFailedLoginAttempts;
    }

    private async Task RecordFailedAttemptAsync(string lockoutKey, CancellationToken cancellationToken)
    {
        if (cacheProvider is null)
        {
            return;
        }

        var current = 0;
        var raw = await cacheProvider.GetAsync(lockoutKey, cancellationToken);
        if (raw is not null && int.TryParse(Encoding.UTF8.GetString(raw), out var parsed))
        {
            current = parsed;
        }

        var nextBytes = Encoding.UTF8.GetBytes((current + 1).ToString());
        await cacheProvider.SetAsync(lockoutKey, nextBytes, LockoutWindowSeconds, cancellationToken);
    }

    private static string MaskEmail(string email)
    {
        if (string.IsNullOrWhiteSpace(email))
        {
            return "unknown";
        }

        var at = email.IndexOf('@');
        if (at <= 1)
        {
            return "***";
        }

        return $"{email[0]}***{email[at..]}";
    }

    private static string ComputeSha256Hex(string input)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(input)));

    private static string GenerateVerificationToken()
        => Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
            .Replace('+', '-')
            .Replace('/', '_')
            .TrimEnd('=');

    private int GetVerificationExpiryMinutes()
        => emailVerificationOptions is { TokenExpiryMinutes: > 0 }
            ? emailVerificationOptions.TokenExpiryMinutes
            : 30;

    private void EnqueueVerificationEmail(User user, string rawToken, int expiryMinutes, string? requestOrigin)
    {
        if (backgroundJobScheduler is null)
        {
            return;
        }

        var options = emailVerificationOptions ?? new EmailVerificationOptions();
        var baseUrl = options.ResolveSafeBaseUrl(requestOrigin);
        var verificationUrl = $"{baseUrl}/verify-email?token={Uri.EscapeDataString(rawToken)}";

        backgroundJobScheduler.EnqueueEmailVerificationEmail(
            new EmailVerificationEmailJobPayload(
                user.Email,
                user.FullName,
                user.PreferredLanguage,
                verificationUrl,
                expiryMinutes));
    }

    private static bool IsUniqueConstraintViolation(Exception ex)
    {
        for (var current = ex; current is not null; current = current.InnerException)
        {
            var msg = current.Message;
            if (msg.Contains("23505", StringComparison.OrdinalIgnoreCase)
                || msg.Contains("duplicate key", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }

        return false;
    }
}
