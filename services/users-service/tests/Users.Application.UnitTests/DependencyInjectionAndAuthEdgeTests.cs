using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Users.Application;
using Users.Application.Common.Interfaces;
using Users.Application.Common.Interfaces.Caching;
using Users.Application.Common.Interfaces.Repositories;
using Users.Application.Common.Interfaces.Security;
using Users.Application.Common.Models;
using Users.Application.Features.Auth.DTOs;
using Users.Application.Features.Auth.Services;
using Users.Domain.Entities;

namespace Users.Application.UnitTests;

public sealed class DependencyInjectionAndAuthEdgeTests
{
    [Fact]
    public void AddApplication_RegistersCoreFeatureServices()
    {
        var services = new ServiceCollection();
        services.AddApplication();

        Assert.Contains(services, d => d.ServiceType == typeof(IAuthService));
    }

    [Fact]
    public async Task AuthService_GoogleLoginProfileAndLogoutBranches_WorkAsExpected()
    {
        var users = new MemUsers();
        var roles = new MemRoles();
        var tokens = new MemRefreshTokens();
        var hasher = new StubHasher();
        var jwt = new StubJwt();
        var clock = new FixedClock(new DateTime(2026, 12, 7, 10, 0, 0, DateTimeKind.Utc));
        var uow = new NoopUow();
        var cache = new MemCache();
        var verifier = new StubGoogleVerifier();

        var sutNoGoogle = new AuthService(users, roles, tokens, hasher, jwt, clock, uow, NullLogger<AuthService>.Instance);
        var unconfigured = await sutNoGoogle.LoginWithGoogleAsync(new GoogleAuthRequest("tok"));
        Assert.Equal(ErrorType.Unauthorized, unconfigured.ErrorType);

        var sut = new AuthService(
            users, roles, tokens, hasher, jwt, clock, uow,
            NullLogger<AuthService>.Instance,
            cacheProvider: cache,
            googleTokenVerifier: verifier);

        // New Google user
        verifier.NextUser = new GoogleUserInfo("g-1", "omar@gmail.com", true, "Omar Ali", clock.UtcNow.AddHours(1), "jti-1");
        var firstLogin = await sut.LoginWithGoogleAsync(new GoogleAuthRequest("valid-google-token-1", "en"));
        Assert.True(firstLogin.IsSuccess);
        Assert.Single(users.Items);
        Assert.True(users.Items[0].EmailVerified);

        // Replay of the exact same token blocked
        var replay = await sut.LoginWithGoogleAsync(new GoogleAuthRequest("valid-google-token-1", "en"));
        Assert.Equal(ErrorType.Unauthorized, replay.ErrorType);

        // Existing unverified local user claimed by verified Google resets password hash and revokes refresh tokens
        var unverifiedLocal = User.Create("victim@gmail.com", "Victim", "old-hash", Role.UserRoleId);
        users.Items.Add(unverifiedLocal);
        verifier.NextUser = new GoogleUserInfo("g-2", "victim@gmail.com", true, "Victim", clock.UtcNow.AddHours(1), "jti-2");
        var claimed = await sut.LoginWithGoogleAsync(new GoogleAuthRequest("valid-google-token-2"));
        Assert.True(claimed.IsSuccess);
        Assert.True(unverifiedLocal.EmailVerified);
        Assert.NotEqual("old-hash", unverifiedLocal.PasswordHash);

        // Profile found vs not found
        var prof = await sut.GetProfileAsync(unverifiedLocal.Id);
        Assert.True(prof.IsSuccess);
        var missingProf = await sut.GetProfileAsync(Guid.NewGuid());
        Assert.Equal(ErrorType.NotFound, missingProf.ErrorType);

        // Logout with missing vs existing token
        Assert.True((await sut.LogoutAsync(new RefreshTokenRequest("unknown"))).IsSuccess);
        Assert.True((await sut.LogoutAsync(new RefreshTokenRequest(claimed.Value!.RefreshToken))).IsSuccess);
    }

    private sealed class MemUsers : IUserRepository
    {
        public List<User> Items { get; } = [];
        public Task<User?> GetByIdWithRoleAsync(Guid id, CancellationToken ct = default) => Task.FromResult(Items.FirstOrDefault(u => u.Id == id));
        public Task<User?> GetByEmailWithRoleAsync(string email, CancellationToken ct = default) => Task.FromResult(Items.FirstOrDefault(u => u.Email == email));
        public Task<bool> ExistsByEmailAsync(string email, CancellationToken ct = default) => Task.FromResult(Items.Any(u => u.Email == email));
        public Task<IReadOnlyList<User>> ListWithRolesAsync(string? s = null, int l = 50, int o = 0, CancellationToken ct = default) => Task.FromResult<IReadOnlyList<User>>(Items);
        public Task<IReadOnlyList<User>> ListActiveAdminsAsync(CancellationToken ct = default) => Task.FromResult<IReadOnlyList<User>>([]);
        public Task<int> CountActiveAdminsAsync(CancellationToken ct = default) => Task.FromResult(0);
        public Task AddAsync(User user, CancellationToken ct = default) { Items.Add(user); return Task.CompletedTask; }
    }

    private sealed class MemRoles : IRoleRepository
    {
        private readonly Role _user = Role.Create("User");
        public Task<Role?> GetByIdAsync(Guid id, CancellationToken ct = default) => Task.FromResult<Role?>(_user);
        public Task<Role?> GetByNameAsync(string name, CancellationToken ct = default) => Task.FromResult<Role?>(_user);
        public Task<IReadOnlyList<Role>> ListAllAsync(CancellationToken ct = default) => Task.FromResult<IReadOnlyList<Role>>([_user]);
    }

    private sealed class MemRefreshTokens : IRefreshTokenRepository
    {
        public List<RefreshToken> Items { get; } = [];
        public Task<RefreshToken?> GetByTokenHashAsync(string hash, CancellationToken ct = default) => Task.FromResult(Items.FirstOrDefault(t => t.TokenHash == hash));
        public Task AddAsync(RefreshToken token, CancellationToken ct = default) { Items.Add(token); return Task.CompletedTask; }
        public Task RevokeAllForUserAsync(Guid userId, DateTime utcNow, CancellationToken ct = default)
        {
            foreach (var t in Items.Where(x => x.UserId == userId)) t.Revoke(utcNow);
            return Task.CompletedTask;
        }
    }

    private sealed class StubHasher : IPasswordHasher
    {
        public string Hash(string password) => $"H:{password}";
        public bool Verify(string hash, string password) => hash == $"H:{password}";
    }

    private sealed class StubJwt : IJwtTokenGenerator
    {
        private int _c;
        public int RefreshTokenExpiryDays => 7;
        public string GenerateAccessToken(User user, string roleName) => $"jwt-{user.Id}";
        public string GenerateRefreshToken() => $"rt-{++_c}";
        public string HashToken(string raw) => $"h:{raw}";
    }

    private sealed class FixedClock(DateTime utcNow) : IDateTimeProvider { public DateTime UtcNow => utcNow; }
    private sealed class NoopUow : IUnitOfWork { public Task<int> SaveChangesAsync(CancellationToken ct = default) => Task.FromResult(1); }

    private sealed class MemCache : ICacheProvider
    {
        private readonly Dictionary<string, byte[]> _d = new();
        public Task<byte[]?> GetAsync(string key, CancellationToken cancellationToken = default) => Task.FromResult(_d.TryGetValue(key, out var v) ? v : null);
        public Task SetAsync(string key, byte[] value, int? ttlSeconds = null, CancellationToken cancellationToken = default) { _d[key] = value; return Task.CompletedTask; }
        public Task<bool> SetIfNotExistsAsync(string key, byte[] value, int ttlSeconds, CancellationToken cancellationToken = default) => Task.FromResult(_d.TryAdd(key, value));
        public Task DeleteAsync(string key, CancellationToken cancellationToken = default) { _d.Remove(key); return Task.CompletedTask; }
        public Task<int> ClearPrefixAsync(string prefix, CancellationToken cancellationToken = default) => Task.FromResult(0);
        public Task<bool> HealthCheckAsync(CancellationToken cancellationToken = default) => Task.FromResult(true);
    }

    private sealed class StubGoogleVerifier : IGoogleTokenVerifier
    {
        public GoogleUserInfo? NextUser { get; set; }
        public Task<GoogleUserInfo?> VerifyIdTokenAsync(string idToken, CancellationToken ct = default) => Task.FromResult(NextUser);
    }
}
