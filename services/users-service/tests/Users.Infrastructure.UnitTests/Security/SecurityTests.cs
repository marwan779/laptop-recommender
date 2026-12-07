using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Users.Application.Common.Interfaces;
using Users.Domain.Entities;
using Users.Infrastructure.Security;

namespace Users.Infrastructure.UnitTests.Security;

public sealed class SecurityTests
{
    [Fact]
    public void PasswordHasher_HashesAndVerifiesPasswords()
    {
        var hasher = new PasswordHasher();
        var hash = hasher.Hash("StrongPass123!");

        Assert.False(string.IsNullOrWhiteSpace(hash));
        Assert.True(hasher.Verify(hash, "StrongPass123!"));
        Assert.False(hasher.Verify(hash, "WrongPass123!"));
    }

    [Fact]
    public void JwtTokenGenerator_GeneratesReadableJwt_RefreshTokens_AndSha256Hashes()
    {
        var fixedNow = new DateTime(2026, 12, 7, 10, 0, 0, DateTimeKind.Utc);
        var clock = new FixedClock(fixedNow);
        var opts = Options.Create(new JwtSettings
        {
            Issuer = "laptop-recommender-users",
            Audience = "laptop-recommender-clients",
            SecretKey = "super-secret-jwt-key-at-least-32-chars-long!",
            AccessTokenExpiryMinutes = 30,
            RefreshTokenExpiryDays = 7,
        });
        var sut = new JwtTokenGenerator(opts, clock);
        var user = User.Create("omar@example.com", "Omar Ali", "hash", Role.AdminRoleId, "en");

        Assert.Equal(7, sut.RefreshTokenExpiryDays);
        var token = sut.GenerateAccessToken(user, "Admin");
        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(token);
        Assert.Equal(user.Id.ToString(), jwt.Subject);
        Assert.Equal("omar@example.com", jwt.Claims.First(c => c.Type == JwtRegisteredClaimNames.Email).Value);
        Assert.Equal("Admin", jwt.Claims.First(c => c.Type == ClaimTypes.Role).Value);
        Assert.Equal("en", jwt.Claims.First(c => c.Type == "lang").Value);

        var rt1 = sut.GenerateRefreshToken();
        var rt2 = sut.GenerateRefreshToken();
        Assert.NotEqual(rt1, rt2);
        Assert.Equal(64, sut.HashToken("abc").Length);
        Assert.Equal(sut.HashToken("abc"), sut.HashToken("abc"));

        var badSut = new JwtTokenGenerator(Options.Create(new JwtSettings { SecretKey = "short" }), clock);
        Assert.Throws<InvalidOperationException>(() => badSut.GenerateAccessToken(user, "User"));
    }

    [Fact]
    public async Task GoogleIdTokenVerifier_ValidatesRsaSignedIdToken_AndRejectsInvalidCases()
    {
        using var rsa = RSA.Create(2048);
        var rsaKey = new RsaSecurityKey(rsa) { KeyId = "kid-1" };
        var jwk = JsonWebKeyConverter.ConvertFromRSASecurityKey(rsaKey);
        var jwksJson = JsonSerializer.Serialize(new { keys = new[] { new { kty = jwk.Kty, use = "sig", kid = jwk.Kid, alg = "RS256", n = jwk.N, e = jwk.E } } });

        var clientId = "google-client-id.apps.googleusercontent.com";
        var handler = new StubHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(jwksJson, Encoding.UTF8, "application/json"),
        });
        using var httpClient = new HttpClient(handler);
        using var sut = new GoogleIdTokenVerifier(
            Options.Create(new GoogleAuthSettings { ClientId = clientId }),
            NullLogger<GoogleIdTokenVerifier>.Instance,
            httpClient);

        // Empty / malformed tokens
        Assert.Null(await sut.VerifyIdTokenAsync("  "));
        Assert.Null(await sut.VerifyIdTokenAsync("not-a-jwt"));

        // Valid signed Google token
        var validJwt = SignGoogleJwt(rsaKey, clientId, azp: clientId, sub: "g-123", email: "ali@gmail.com", emailVerified: "true");
        var verified = await sut.VerifyIdTokenAsync(validJwt);
        Assert.NotNull(verified);
        Assert.Equal("g-123", verified!.Subject);
        Assert.Equal("ali@gmail.com", verified.Email);
        Assert.True(verified.EmailVerified);

        // Mismatched azp rejected
        var badAzpJwt = SignGoogleJwt(rsaKey, clientId, azp: "other-client", sub: "g-123", email: "ali@gmail.com", emailVerified: "true");
        Assert.Null(await sut.VerifyIdTokenAsync(badAzpJwt));

        // Missing ClientId returns null
        using var unconfigured = new GoogleIdTokenVerifier(
            Options.Create(new GoogleAuthSettings { ClientId = "" }),
            NullLogger<GoogleIdTokenVerifier>.Instance,
            new HttpClient(handler));
        Assert.Null(await unconfigured.VerifyIdTokenAsync(validJwt));

        // Unreachable / 500 JWKS returns null
        using var failingJwks = new GoogleIdTokenVerifier(
            Options.Create(new GoogleAuthSettings { ClientId = clientId }),
            NullLogger<GoogleIdTokenVerifier>.Instance,
            new HttpClient(new StubHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.InternalServerError))));
        Assert.Null(await failingJwks.VerifyIdTokenAsync(validJwt));
    }

    private static string SignGoogleJwt(
        RsaSecurityKey key,
        string audience,
        string azp,
        string sub,
        string email,
        string emailVerified)
    {
        var now = DateTime.UtcNow;
        var creds = new SigningCredentials(key, SecurityAlgorithms.RsaSha256);
        var token = new JwtSecurityToken(
            issuer: "https://accounts.google.com",
            audience: audience,
            claims:
            [
                new Claim("sub", sub),
                new Claim("email", email),
                new Claim("email_verified", emailVerified),
                new Claim("name", "Ali Google"),
                new Claim("azp", azp),
                new Claim("jti", Guid.NewGuid().ToString()),
            ],
            notBefore: now.AddMinutes(-1),
            expires: now.AddMinutes(10),
            signingCredentials: creds);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private sealed class FixedClock(DateTime utcNow) : IDateTimeProvider
    {
        public DateTime UtcNow => utcNow;
    }

    private sealed class StubHttpHandler(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => Task.FromResult(responder(request));
    }
}
