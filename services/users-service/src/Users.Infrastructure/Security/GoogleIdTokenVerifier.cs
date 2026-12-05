using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Users.Application.Common.Interfaces.Security;

namespace Users.Infrastructure.Security;

public sealed class GoogleIdTokenVerifier : IGoogleTokenVerifier, IDisposable
{
    private const string GoogleJwksUrl = "https://www.googleapis.com/oauth2/v3/certs";
    private static readonly string[] ValidIssuers = ["accounts.google.com", "https://accounts.google.com"];
    private static readonly TimeSpan JwksCacheDuration = TimeSpan.FromHours(1);

    private readonly IOptions<GoogleAuthSettings> _options;
    private readonly ILogger<GoogleIdTokenVerifier> _logger;
    private readonly HttpClient _httpClient;
    private readonly SemaphoreSlim _jwksLock = new(1, 1);

    private JsonWebKeySet? _cachedJwks;
    private DateTime _jwksFetchedAtUtc = DateTime.MinValue;

    public GoogleIdTokenVerifier(
        IOptions<GoogleAuthSettings> options,
        ILogger<GoogleIdTokenVerifier> logger,
        HttpClient? httpClient = null)
    {
        _options = options;
        _logger = logger;
        _httpClient = httpClient ?? new HttpClient(new SocketsHttpHandler
        {
            PooledConnectionLifetime = TimeSpan.FromMinutes(10),
        })
        {
            Timeout = TimeSpan.FromSeconds(10),
        };
    }

    public async Task<GoogleUserInfo?> VerifyIdTokenAsync(
        string idToken,
        CancellationToken cancellationToken = default)
    {
        var clientId = (_options.Value.ClientId ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(idToken))
        {
            return null;
        }

        var handler = new JwtSecurityTokenHandler();
        if (!handler.CanReadToken(idToken))
        {
            return null;
        }

        var jwt = handler.ReadJwtToken(idToken);
        var kid = jwt.Header.Kid;

        var jwks = await GetJwksAsync(forceRefresh: false, cancellationToken);
        if (jwks is null)
        {
            return null;
        }

        // Refresh once if Google rotated keys and the kid is not yet in cache
        if (!string.IsNullOrWhiteSpace(kid) && jwks.Keys.All(k => !string.Equals(k.Kid, kid, StringComparison.Ordinal)))
        {
            jwks = await GetJwksAsync(forceRefresh: true, cancellationToken);
            if (jwks is null)
            {
                return null;
            }
        }

        var validationParams = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuers = ValidIssuers,
            ValidateAudience = true,
            ValidAudience = clientId,
            ValidateIssuerSigningKey = true,
            IssuerSigningKeys = jwks.GetSigningKeys(),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(2),
            RequireSignedTokens = true,
        };

        try
        {
            var principal = handler.ValidateToken(idToken, validationParams, out _);
            var subject = principal.FindFirst("sub")?.Value
                ?? principal.FindFirst(ClaimTypes.NameIdentifier)?.Value
                ?? string.Empty;
            var email = principal.FindFirst("email")?.Value
                ?? principal.FindFirst(ClaimTypes.Email)?.Value
                ?? string.Empty;
            var emailVerifiedRaw = principal.FindFirst("email_verified")?.Value;
            var emailVerified = string.Equals(emailVerifiedRaw, "true", StringComparison.OrdinalIgnoreCase);
            var fullName = principal.FindFirst("name")?.Value
                ?? principal.FindFirst(ClaimTypes.Name)?.Value
                ?? string.Empty;

            if (string.IsNullOrWhiteSpace(subject) || string.IsNullOrWhiteSpace(email))
            {
                return null;
            }

            return new GoogleUserInfo(subject, email, emailVerified, fullName);
        }
        catch (SecurityTokenException ex)
        {
            _logger.LogWarning(ex, "Google ID token validation failed.");
            return null;
        }
    }

    private async Task<JsonWebKeySet?> GetJwksAsync(bool forceRefresh, CancellationToken cancellationToken)
    {
        if (!forceRefresh && _cachedJwks is not null && DateTime.UtcNow - _jwksFetchedAtUtc < JwksCacheDuration)
        {
            return _cachedJwks;
        }

        await _jwksLock.WaitAsync(cancellationToken);
        try
        {
            if (!forceRefresh && _cachedJwks is not null && DateTime.UtcNow - _jwksFetchedAtUtc < JwksCacheDuration)
            {
                return _cachedJwks;
            }

            using var response = await _httpClient.GetAsync(GoogleJwksUrl, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("Failed to fetch Google JWKS [status={StatusCode}]", (int)response.StatusCode);
                return _cachedJwks;
            }

            var json = await response.Content.ReadAsStringAsync(cancellationToken);
            _cachedJwks = new JsonWebKeySet(json);
            _jwksFetchedAtUtc = DateTime.UtcNow;
            return _cachedJwks;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            _logger.LogWarning(ex, "Error fetching Google JWKS.");
            return _cachedJwks;
        }
        finally
        {
            _jwksLock.Release();
        }
    }

    public void Dispose()
    {
        _jwksLock.Dispose();
        _httpClient.Dispose();
    }
}
