using Microsoft.Extensions.Logging.Abstractions;
using Users.Application.Common.Interfaces;
using Users.Application.Common.Interfaces.Caching;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Application.Common.Interfaces.Repositories;
using Users.Application.Common.Interfaces.Security;
using Users.Application.Common.Models;
using Users.Application.Features.Auth.DTOs;
using Users.Application.Features.Auth.Services;
using Users.Domain.Entities;

namespace Users.Application.UnitTests.Features.Auth;

public sealed class AuthServiceTests
{
    private readonly FakeUserRepository _users = new();
    private readonly FakeRoleRepository _roles = new();
    private readonly FakeRefreshTokenRepository _tokens;
    private readonly FakeEmailVerificationTokenRepository _verificationTokens;
    private readonly FakeBackgroundJobScheduler _jobs = new();
    private readonly FakeCacheProvider _cache = new();
    private readonly FakePasswordHasher _hasher = new();
    private readonly FakeJwtTokenGenerator _jwt = new();
    private readonly FakeClock _clock = new(new DateTime(2026, 11, 26, 19, 0, 0, DateTimeKind.Utc));
    private readonly FakeUnitOfWork _uow = new();
    private readonly AuthService _sut;

    public AuthServiceTests()
    {
        _tokens = new FakeRefreshTokenRepository(_users);
        _verificationTokens = new FakeEmailVerificationTokenRepository(_users);
        _sut = new AuthService(
            _users,
            _roles,
            _tokens,
            _hasher,
            _jwt,
            _clock,
            _uow,
            NullLogger<AuthService>.Instance,
            cacheProvider: _cache,
            emailVerificationTokenRepository: _verificationTokens,
            backgroundJobScheduler: _jobs,
            emailVerificationOptions: new EmailVerificationOptions
            {
                PublicBaseUrl = "https://lappick.site",
                TokenExpiryMinutes = 30,
            });
    }

    private async Task<AuthResponse> RegisterAndVerifyAsync(
        string email,
        string fullName,
        string password,
        string lang = "ar")
    {
        var reg = await _sut.RegisterAsync(new RegisterRequest(email, fullName, password, lang));
        Assert.True(reg.IsSuccess);
        var payload = _jobs.SentVerificationEmails.Last();
        var rawToken = Uri.UnescapeDataString(payload.VerificationUrl.Split("token=")[1]);
        var verified = await _sut.VerifyEmailAsync(new VerifyEmailRequest(rawToken));
        Assert.True(verified.IsSuccess);
        return verified.Value!;
    }

    [Fact]
    public async Task RegisterAsync_CreatesUnverifiedUserAndEnqueuesVerificationEmail()
    {
        var result = await _sut.RegisterAsync(
            new RegisterRequest("  Alice@Example.com ", "Alice Doe", "StrongPass123!", "en"));

        Assert.True(result.IsSuccess);
        Assert.NotNull(result.Value);
        Assert.True(result.Value!.RequiresEmailVerification);
        Assert.Equal("alice@example.com", result.Value.Email);
        Assert.Equal(1, _uow.SaveCount);
        Assert.Single(_users.Items);
        Assert.False(_users.Items[0].EmailVerified);
        Assert.Empty(_tokens.Items);
        Assert.Single(_verificationTokens.Items);
        Assert.Single(_jobs.SentVerificationEmails);
        Assert.StartsWith("https://lappick.site/verify-email?token=", _jobs.SentVerificationEmails[0].VerificationUrl);
    }

    [Fact]
    public async Task RegisterAsync_DuplicateEmail_ReturnsConflict()
    {
        await _sut.RegisterAsync(new RegisterRequest("alice@example.com", "Alice", "StrongPass123!"));

        var duplicate = await _sut.RegisterAsync(new RegisterRequest("ALICE@example.com", "Alice 2", "StrongPass123!"));

        Assert.True(duplicate.IsFailure);
        Assert.Equal(ErrorType.Conflict, duplicate.ErrorType);
    }

    [Fact]
    public async Task RegisterAsync_ShortPassword_ReturnsValidation()
    {
        var result = await _sut.RegisterAsync(new RegisterRequest("alice@example.com", "Alice", "short"));

        Assert.True(result.IsFailure);
        Assert.Equal(ErrorType.Validation, result.ErrorType);
    }

    [Fact]
    public async Task LoginAsync_BlocksUnverifiedEmail()
    {
        await _sut.RegisterAsync(new RegisterRequest("bob@example.com", "Bob", "Secret1234"));

        var result = await _sut.LoginAsync(new LoginRequest("bob@example.com", "Secret1234"));

        Assert.True(result.IsFailure);
        Assert.Equal(ErrorType.Forbidden, result.ErrorType);
        Assert.Empty(_tokens.Items);
    }

    [Fact]
    public async Task LoginAsync_ValidCredentials_ReturnsTokens()
    {
        await RegisterAndVerifyAsync("bob@example.com", "Bob", "Secret1234");

        var result = await _sut.LoginAsync(new LoginRequest("BOB@example.com", "Secret1234"));

        Assert.True(result.IsSuccess);
        Assert.Equal("bob@example.com", result.Value!.Email);
        Assert.Equal(2, _tokens.Items.Count);
    }

    [Fact]
    public async Task LoginAsync_WrongPassword_ReturnsUnauthorized()
    {
        await RegisterAndVerifyAsync("bob@example.com", "Bob", "Secret1234");

        var result = await _sut.LoginAsync(new LoginRequest("bob@example.com", "WrongPass"));

        Assert.True(result.IsFailure);
        Assert.Equal(ErrorType.Unauthorized, result.ErrorType);
    }

    [Fact]
    public async Task LoginAsync_DeactivatedUser_ReturnsForbidden()
    {
        var auth = await RegisterAndVerifyAsync("bob@example.com", "Bob", "Secret1234");
        _users.Items.Single(u => u.Id == auth.UserId).Deactivate(_clock.UtcNow);

        var result = await _sut.LoginAsync(new LoginRequest("bob@example.com", "Secret1234"));

        Assert.True(result.IsFailure);
        Assert.Equal(ErrorType.Forbidden, result.ErrorType);
    }

    [Fact]
    public async Task VerifyEmailAsync_MarksEmailVerifiedAndIssuesTokens()
    {
        await _sut.RegisterAsync(new RegisterRequest("verify@example.com", "Verify User", "Secret1234", "en"));
        var rawToken = Uri.UnescapeDataString(_jobs.SentVerificationEmails.Single().VerificationUrl.Split("token=")[1]);

        var result = await _sut.VerifyEmailAsync(new VerifyEmailRequest(rawToken));

        Assert.True(result.IsSuccess);
        Assert.True(_users.Items.Single().EmailVerified);
        Assert.NotNull(_verificationTokens.Items.Single().UsedAtUtc);
        Assert.Single(_tokens.Items);
    }

    [Fact]
    public async Task VerifyEmailAsync_RejectsReusedOrExpiredToken()
    {
        await _sut.RegisterAsync(new RegisterRequest("verify2@example.com", "Verify Two", "Secret1234", "en"));
        var rawToken = Uri.UnescapeDataString(_jobs.SentVerificationEmails.Single().VerificationUrl.Split("token=")[1]);

        var first = await _sut.VerifyEmailAsync(new VerifyEmailRequest(rawToken));
        var second = await _sut.VerifyEmailAsync(new VerifyEmailRequest(rawToken));
        Assert.True(first.IsSuccess);
        Assert.True(second.IsFailure);
        Assert.Equal(ErrorType.Validation, second.ErrorType);

        await _sut.RegisterAsync(new RegisterRequest("expired@example.com", "Expired", "Secret1234", "en"));
        var expiredRawToken = Uri.UnescapeDataString(_jobs.SentVerificationEmails.Last().VerificationUrl.Split("token=")[1]);
        _clock.UtcNow = _clock.UtcNow.AddMinutes(31);
        var expiredResult = await _sut.VerifyEmailAsync(new VerifyEmailRequest(expiredRawToken));
        Assert.True(expiredResult.IsFailure);
        Assert.Equal(ErrorType.Validation, expiredResult.ErrorType);
    }

    [Fact]
    public async Task ResendVerificationEmailAsync_EnforcesCooldownAndAntiEnumeration()
    {
        var unknownResult = await _sut.ResendVerificationEmailAsync(new ResendVerificationRequest("missing@example.com"));
        Assert.True(unknownResult.IsSuccess);
        Assert.Empty(_jobs.SentVerificationEmails);

        await _sut.RegisterAsync(new RegisterRequest("resend@example.com", "Resend User", "Secret1234", "en"));
        Assert.Single(_jobs.SentVerificationEmails);

        var resend1 = await _sut.ResendVerificationEmailAsync(new ResendVerificationRequest("resend@example.com", "en"));
        Assert.True(resend1.IsSuccess);
        Assert.Equal(2, _jobs.SentVerificationEmails.Count);
        Assert.NotNull(_verificationTokens.Items[0].UsedAtUtc);

        // Second immediate resend within 60s cooldown succeeds silently without sending another email
        var resend2 = await _sut.ResendVerificationEmailAsync(new ResendVerificationRequest("resend@example.com", "en"));
        Assert.True(resend2.IsSuccess);
        Assert.Equal(2, _jobs.SentVerificationEmails.Count);
    }

    [Fact]
    public async Task RegisterAsync_UsesAllowlistedRequestOriginAndRejectsUntrustedOrigin()
    {
        await _sut.RegisterAsync(
            new RegisterRequest("local@example.com", "Local Dev", "Secret1234", "en"),
            requestOrigin: "http://localhost:3000");
        Assert.StartsWith("http://localhost:3000/verify-email?token=", _jobs.SentVerificationEmails.Last().VerificationUrl);

        await _sut.RegisterAsync(
            new RegisterRequest("evil@example.com", "Evil Test", "Secret1234", "en"),
            requestOrigin: "https://evil.com");
        Assert.StartsWith("https://lappick.site/verify-email?token=", _jobs.SentVerificationEmails.Last().VerificationUrl);
    }

    [Fact]
    public async Task RefreshAsync_ValidToken_RotatesToken()
    {
        var reg = await RegisterAndVerifyAsync("carol@example.com", "Carol", "Secret1234");
        var oldRefresh = reg.RefreshToken;

        _clock.UtcNow = _clock.UtcNow.AddHours(1);
        var refreshed = await _sut.RefreshAsync(new RefreshTokenRequest(oldRefresh));

        Assert.True(refreshed.IsSuccess);
        Assert.NotEqual(oldRefresh, refreshed.Value!.RefreshToken);
        Assert.Equal(2, _tokens.Items.Count);
        Assert.NotNull(_tokens.Items[0].RevokedAtUtc);
        Assert.True(_tokens.Items[1].IsActive(_clock.UtcNow));
    }

    [Fact]
    public async Task RefreshAsync_ReusedRevokedToken_RevokesAllUserTokens()
    {
        var reg = await RegisterAndVerifyAsync("carol@example.com", "Carol", "Secret1234");
        var stolenOldToken = reg.RefreshToken;
        await _sut.RefreshAsync(new RefreshTokenRequest(stolenOldToken));

        var reuseAttempt = await _sut.RefreshAsync(new RefreshTokenRequest(stolenOldToken));

        Assert.True(reuseAttempt.IsFailure);
        Assert.Equal(ErrorType.Unauthorized, reuseAttempt.ErrorType);
        Assert.All(_tokens.Items, t => Assert.NotNull(t.RevokedAtUtc));
    }

    [Fact]
    public async Task LogoutAsync_RevokesProvidedToken()
    {
        var reg = await RegisterAndVerifyAsync("dave@example.com", "Dave", "Secret1234");

        var logout = await _sut.LogoutAsync(new RefreshTokenRequest(reg.RefreshToken));

        Assert.True(logout.IsSuccess);
        Assert.NotNull(_tokens.Items.Single().RevokedAtUtc);
    }

    [Fact]
    public async Task GetProfileAsync_ReturnsProfileOrNotFound()
    {
        var reg = await RegisterAndVerifyAsync("eve@example.com", "Eve", "Secret1234", "ar");

        var found = await _sut.GetProfileAsync(reg.UserId);
        var missing = await _sut.GetProfileAsync(Guid.NewGuid());

        Assert.True(found.IsSuccess);
        Assert.Equal("eve@example.com", found.Value!.Email);
        Assert.True(missing.IsFailure);
        Assert.Equal(ErrorType.NotFound, missing.ErrorType);
    }

    private sealed class FakeUserRepository : IUserRepository
    {
        public List<User> Items { get; } = [];

        public Task<User?> GetByIdWithRoleAsync(Guid id, CancellationToken cancellationToken = default) =>
            Task.FromResult(Items.FirstOrDefault(u => u.Id == id));

        public Task<User?> GetByEmailWithRoleAsync(string normalizedEmail, CancellationToken cancellationToken = default) =>
            Task.FromResult(Items.FirstOrDefault(u => u.Email == normalizedEmail));

        public Task<bool> ExistsByEmailAsync(string normalizedEmail, CancellationToken cancellationToken = default) =>
            Task.FromResult(Items.Any(u => u.Email == normalizedEmail));

        public Task<IReadOnlyList<User>> ListWithRolesAsync(string? search = null, int limit = 50, int offset = 0, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<User>>(Items);

        public Task<IReadOnlyList<User>> ListActiveAdminsAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<User>>(Items.Where(u => u.IsActive && u.RoleId == Role.AdminRoleId).ToList());

        public Task<int> CountActiveAdminsAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(Items.Count(u => u.IsActive && u.RoleId == Role.AdminRoleId));

        public Task AddAsync(User user, CancellationToken cancellationToken = default)
        {
            Items.Add(user);
            return Task.CompletedTask;
        }
    }

    private sealed class FakeRoleRepository : IRoleRepository
    {
        private readonly List<Role> _roles =
        [
            Role.Create("User", "Standard user", Role.UserRoleId),
            Role.Create("Admin", "Admin user", Role.AdminRoleId),
        ];

        public Task<Role?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default) =>
            Task.FromResult(_roles.FirstOrDefault(r => r.Id == id));

        public Task<Role?> GetByNameAsync(string name, CancellationToken cancellationToken = default) =>
            Task.FromResult(_roles.FirstOrDefault(r => r.Name == name));

        public Task<IReadOnlyList<Role>> ListAllAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<Role>>(_roles);
    }

    private sealed class FakeRefreshTokenRepository(FakeUserRepository? users = null) : IRefreshTokenRepository
    {
        private readonly FakeUserRepository? _users = users;
        public List<RefreshToken> Items { get; } = [];

        public Task<RefreshToken?> GetByTokenHashAsync(string tokenHash, CancellationToken cancellationToken = default)
        {
            var token = Items.FirstOrDefault(t => t.TokenHash == tokenHash);
            if (token is not null && token.User is null && _users is not null)
            {
                var user = _users.Items.FirstOrDefault(u => u.Id == token.UserId);
                typeof(RefreshToken).GetProperty(nameof(RefreshToken.User))!.SetValue(token, user);
            }
            return Task.FromResult(token);
        }

        public Task AddAsync(RefreshToken refreshToken, CancellationToken cancellationToken = default)
        {
            Items.Add(refreshToken);
            return Task.CompletedTask;
        }

        public Task RevokeAllForUserAsync(Guid userId, DateTime utcNow, CancellationToken cancellationToken = default)
        {
            foreach (var token in Items.Where(t => t.UserId == userId && t.RevokedAtUtc is null))
            {
                token.Revoke(utcNow);
            }
            return Task.CompletedTask;
        }
    }

    private sealed class FakePasswordHasher : IPasswordHasher
    {
        public string Hash(string password) => $"HASH::{password}";
        public bool Verify(string passwordHash, string providedPassword) => passwordHash == $"HASH::{providedPassword}";
    }

    private sealed class FakeJwtTokenGenerator : IJwtTokenGenerator
    {
        private int _counter;
        public int RefreshTokenExpiryDays => 7;
        public string GenerateAccessToken(User user, string roleName) => $"jwt-{user.Id}-{roleName}";
        public string GenerateRefreshToken() => $"refresh-{++_counter}";
        public string HashToken(string rawToken) => $"sha256-{rawToken}";
    }

    private sealed class FakeClock(DateTime initialUtc) : IDateTimeProvider
    {
        public DateTime UtcNow { get; set; } = initialUtc;
    }

    private sealed class FakeUnitOfWork : IUnitOfWork
    {
        public int SaveCount { get; private set; }
        public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
        {
            SaveCount++;
            return Task.FromResult(1);
        }
    }

    private sealed class FakeGoogleTokenVerifier(GoogleUserInfo? result) : IGoogleTokenVerifier
    {
        public Task<GoogleUserInfo?> VerifyIdTokenAsync(string idToken, CancellationToken cancellationToken = default) =>
            Task.FromResult(result);
    }

    private sealed class FakeCacheProvider : ICacheProvider
    {
        private readonly Dictionary<string, byte[]> _store = [];

        public Task<byte[]?> GetAsync(string key, CancellationToken cancellationToken = default) =>
            Task.FromResult(_store.TryGetValue(key, out var val) ? val : null);

        public Task SetAsync(
            string key,
            byte[] value,
            int? ttlSeconds = null,
            CancellationToken cancellationToken = default)
        {
            _store[key] = value;
            return Task.CompletedTask;
        }

        public Task<bool> SetIfNotExistsAsync(
            string key,
            byte[] value,
            int ttlSeconds,
            CancellationToken cancellationToken = default)
            => Task.FromResult(_store.TryAdd(key, value));

        public Task DeleteAsync(string key, CancellationToken cancellationToken = default)
        {
            _store.Remove(key);
            return Task.CompletedTask;
        }

        public Task<int> ClearPrefixAsync(string prefix, CancellationToken cancellationToken = default) =>
            Task.FromResult(0);

        public Task<bool> HealthCheckAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(true);
    }

    [Fact]
    public async Task LoginWithGoogleAsync_CreatesVerifiedUserAndIssuesTokens_WhenUserIsNew()
    {
        var sut = new AuthService(
            _users,
            _roles,
            _tokens,
            _hasher,
            _jwt,
            _clock,
            _uow,
            NullLogger<AuthService>.Instance,
            googleTokenVerifier: new FakeGoogleTokenVerifier(
                new GoogleUserInfo("sub-123", "NewGoogle@Example.com", true, "Google User")));

        var result = await sut.LoginWithGoogleAsync(new GoogleAuthRequest("valid-google-id-token", "en"));

        Assert.True(result.IsSuccess);
        Assert.NotNull(result.Value);
        Assert.Equal("newgoogle@example.com", result.Value!.Email);
        Assert.Equal("Google User", result.Value.FullName);
        Assert.Single(_users.Items);
        Assert.True(_users.Items[0].EmailVerified);
        Assert.Single(_tokens.Items);
    }

    [Fact]
    public async Task LoginWithGoogleAsync_LinksExistingUserAndMarksEmailVerified()
    {
        await _sut.RegisterAsync(new RegisterRequest("existing@example.com", "Existing User", "StrongPass123!", "ar"));
        Assert.False(_users.Items[0].EmailVerified);

        var sut = new AuthService(
            _users,
            _roles,
            _tokens,
            _hasher,
            _jwt,
            _clock,
            _uow,
            NullLogger<AuthService>.Instance,
            googleTokenVerifier: new FakeGoogleTokenVerifier(
                new GoogleUserInfo("sub-456", "existing@example.com", true, "Existing User")));

        var result = await sut.LoginWithGoogleAsync(new GoogleAuthRequest("valid-google-id-token", "ar"));

        Assert.True(result.IsSuccess);
        Assert.Single(_users.Items);
        Assert.True(_users.Items[0].EmailVerified);
    }

    [Fact]
    public async Task LoginWithGoogleAsync_RejectsUnverifiedGoogleToken()
    {
        var sut = new AuthService(
            _users,
            _roles,
            _tokens,
            _hasher,
            _jwt,
            _clock,
            _uow,
            NullLogger<AuthService>.Instance,
            googleTokenVerifier: new FakeGoogleTokenVerifier(
                new GoogleUserInfo("sub-789", "unverified@example.com", false, "Unverified")));

        var result = await sut.LoginWithGoogleAsync(new GoogleAuthRequest("unverified-token", "en"));

        Assert.False(result.IsSuccess);
        Assert.Equal(ErrorType.Unauthorized, result.ErrorType);
        Assert.Empty(_users.Items);
    }

    [Fact]
    public async Task LoginWithGoogleAsync_UnverifiedLocalAccount_ResetsPasswordAndRevokesExistingRefreshTokens()
    {
        var regResult = await _sut.RegisterAsync(
            new RegisterRequest("victim@example.com", "PreRegistered", "AttackerPass123!", "en"));
        Assert.True(regResult.IsSuccess);
        Assert.False(_users.Items[0].EmailVerified);

        var sut = new AuthService(
            _users,
            _roles,
            _tokens,
            _hasher,
            _jwt,
            _clock,
            _uow,
            NullLogger<AuthService>.Instance,
            googleTokenVerifier: new FakeGoogleTokenVerifier(
                new GoogleUserInfo("sub-victim", "victim@example.com", true, "Real Victim")));

        var googleResult = await sut.LoginWithGoogleAsync(new GoogleAuthRequest("valid-google-token", "en"));

        Assert.True(googleResult.IsSuccess);
        Assert.True(_users.Items[0].EmailVerified);

        var attackerLoginResult = await _sut.LoginAsync(new LoginRequest("victim@example.com", "AttackerPass123!"));
        Assert.False(attackerLoginResult.IsSuccess);
        Assert.Equal(ErrorType.Unauthorized, attackerLoginResult.ErrorType);
    }

    [Fact]
    public async Task LoginWithGoogleAsync_RejectsReplayedIdToken()
    {
        var cache = new FakeCacheProvider();
        var sut = new AuthService(
            _users,
            _roles,
            _tokens,
            _hasher,
            _jwt,
            _clock,
            _uow,
            NullLogger<AuthService>.Instance,
            cacheProvider: cache,
            googleTokenVerifier: new FakeGoogleTokenVerifier(
                new GoogleUserInfo(
                    "sub-replay",
                    "replay@example.com",
                    true,
                    "Replay User",
                    _clock.UtcNow.AddMinutes(30),
                    "jti-1")));

        var first = await sut.LoginWithGoogleAsync(new GoogleAuthRequest("same-id-token", "en"));
        var second = await sut.LoginWithGoogleAsync(new GoogleAuthRequest("same-id-token", "en"));

        Assert.True(first.IsSuccess);
        Assert.False(second.IsSuccess);
        Assert.Equal(ErrorType.Unauthorized, second.ErrorType);
    }

    private sealed class FakeEmailVerificationTokenRepository(FakeUserRepository users)
        : IEmailVerificationTokenRepository
    {
        public List<EmailVerificationToken> Items { get; } = [];

        public Task<EmailVerificationToken?> GetByTokenHashAsync(
            string tokenHash,
            CancellationToken cancellationToken = default)
        {
            var token = Items.FirstOrDefault(t => t.TokenHash == tokenHash);
            if (token is not null)
            {
                var user = users.Items.FirstOrDefault(u => u.Id == token.UserId);
                typeof(EmailVerificationToken).GetProperty(nameof(EmailVerificationToken.User))!.SetValue(token, user);
            }
            return Task.FromResult(token);
        }

        public Task AddAsync(EmailVerificationToken token, CancellationToken cancellationToken = default)
        {
            Items.Add(token);
            return Task.CompletedTask;
        }

        public Task InvalidateAllForUserAsync(Guid userId, DateTime utcNow, CancellationToken cancellationToken = default)
        {
            foreach (var token in Items.Where(t => t.UserId == userId && t.UsedAtUtc is null))
            {
                token.MarkUsed(utcNow);
            }
            return Task.CompletedTask;
        }

        public Task DeleteExpiredAsync(DateTime cutoffUtc, CancellationToken cancellationToken = default) =>
            Task.CompletedTask;
    }

    private sealed class FakeBackgroundJobScheduler : IBackgroundJobScheduler
    {
        public List<EmailVerificationEmailJobPayload> SentVerificationEmails { get; } = [];

        public string EnqueuePriceAlertEmail(PriceAlertEmailJobPayload payload) => "job";
        public string EnqueuePriceAlertSlackAlert(PriceAlertEmailJobPayload payload) => "job";
        public string EnqueueFeedbackAdminAlertEmail(FeedbackAdminAlertEmailPayload payload) => "job";
        public string EnqueueFeedbackReviewedEmail(FeedbackReviewedEmailPayload payload) => "job";
        public string EnqueueFeedbackSlackAlert(FeedbackSlackAlertPayload payload) => "job";
        public string EnqueueProsConsSlackAlert(ProsConsSlackAlertPayload payload) => "job";
        public string EnqueueProsConsReviewedEmail(ProsConsReviewedEmailPayload payload) => "job";
        public string EnqueueCommunityProConApprovedPublish(CommunityProConApprovedEventPayload payload) => "job";
        public string EnqueueEmailVerificationEmail(EmailVerificationEmailJobPayload payload)
        {
            SentVerificationEmails.Add(payload);
            return "job-verify";
        }
    }
}
