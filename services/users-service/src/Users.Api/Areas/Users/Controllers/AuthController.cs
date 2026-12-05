using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Users.Application.Common.Models;
using Users.Application.Features.Auth.DTOs;
using Users.Application.Features.Auth.Services;
using Users.Infrastructure.Security;

namespace Users.Api.Areas.Users.Controllers;

public sealed class AuthController(
    IAuthService authService,
    IHostEnvironment hostEnvironment,
    IOptions<JwtSettings> jwtOptions,
    ILogger<AuthController> logger) : UsersBaseController
{
    private const string RefreshCookieName = "lr_refresh_token";
    private const string RefreshCookiePath = "/api/v1/users/auth";

    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(typeof(RegisterResponse), StatusCodes.Status202Accepted)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Register(
        [FromBody] RegisterRequest request,
        CancellationToken cancellationToken)
    {
        if (!string.IsNullOrWhiteSpace(request.CompanyWebsite))
        {
            logger.LogWarning(
                "Auth honeypot triggered [endpoint=register, clientIp={ClientIp}]",
                ResolveClientIp());
            return BadRequest(new { detail = "Invalid request." });
        }

        var result = await authService.RegisterAsync(request, cancellationToken, ResolveRequestOrigin());
        if (!result.IsSuccess || result.Value is null)
        {
            return ToActionResult(result);
        }

        return Accepted(result.Value);
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> Login(
        [FromBody] LoginRequest request,
        CancellationToken cancellationToken)
    {
        if (!string.IsNullOrWhiteSpace(request.CompanyWebsite))
        {
            logger.LogWarning(
                "Auth honeypot triggered [endpoint=login, clientIp={ClientIp}]",
                ResolveClientIp());
            return BadRequest(new { detail = "Invalid request." });
        }

        var result = await authService.LoginAsync(request, cancellationToken);
        return ToAuthCookieActionResult(result);
    }

    [HttpPost("google")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> GoogleLogin(
        [FromBody] GoogleAuthRequest request,
        CancellationToken cancellationToken)
    {
        if (!IsSameOriginRequest())
        {
            logger.LogWarning(
                "Google auth rejected: cross-origin request [origin={Origin}, host={Host}, clientIp={ClientIp}]",
                Request.Headers.Origin.ToString(),
                Request.Host.Value,
                ResolveClientIp());
            return Unauthorized();
        }

        if (!string.IsNullOrWhiteSpace(request.CompanyWebsite))
        {
            logger.LogWarning(
                "Auth honeypot triggered [endpoint=google, clientIp={ClientIp}]",
                ResolveClientIp());
            return BadRequest(new { detail = "Invalid request." });
        }

        var result = await authService.LoginWithGoogleAsync(request, cancellationToken);
        return ToAuthCookieActionResult(result);
    }

    [HttpPost("verify-email")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> VerifyEmail(
        [FromBody] VerifyEmailRequest request,
        CancellationToken cancellationToken)
    {
        if (!IsSameOriginRequest())
        {
            logger.LogWarning(
                "Verify email rejected: cross-origin request [origin={Origin}, host={Host}, clientIp={ClientIp}]",
                Request.Headers.Origin.ToString(),
                Request.Host.Value,
                ResolveClientIp());
            return Unauthorized();
        }

        var result = await authService.VerifyEmailAsync(request, cancellationToken);
        return ToAuthCookieActionResult(result);
    }

    [HttpPost("resend-verification")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> ResendVerification(
        [FromBody] ResendVerificationRequest request,
        CancellationToken cancellationToken)
    {
        if (!IsSameOriginRequest())
        {
            logger.LogWarning(
                "Resend verification rejected: cross-origin request [origin={Origin}, host={Host}, clientIp={ClientIp}]",
                Request.Headers.Origin.ToString(),
                Request.Host.Value,
                ResolveClientIp());
            return Unauthorized();
        }

        if (!string.IsNullOrWhiteSpace(request.CompanyWebsite))
        {
            logger.LogWarning(
                "Auth honeypot triggered [endpoint=resend-verification, clientIp={ClientIp}]",
                ResolveClientIp());
            return BadRequest(new { detail = "Invalid request." });
        }

        await authService.ResendVerificationEmailAsync(request, cancellationToken, ResolveRequestOrigin());
        return Ok(new
        {
            message = "If an unverified account exists for that email, a new verification link has been sent.",
        });
    }

    [HttpPost("refresh")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Refresh(
        [FromBody] RefreshTokenRequest? request,
        CancellationToken cancellationToken)
    {
        if (!IsSameOriginRequest())
        {
            logger.LogWarning(
                "Auth refresh rejected: cross-origin request [origin={Origin}, host={Host}, clientIp={ClientIp}]",
                Request.Headers.Origin.ToString(),
                Request.Host.Value,
                ResolveClientIp());
            return Unauthorized();
        }

        var refreshToken = ResolveRefreshToken(request);
        if (string.IsNullOrWhiteSpace(refreshToken))
        {
            logger.LogWarning(
                "Auth refresh rejected: refresh token is missing [clientIp={ClientIp}]",
                ResolveClientIp());
            return Unauthorized();
        }

        var result = await authService.RefreshAsync(new RefreshTokenRequest(refreshToken), cancellationToken);
        if (!result.IsSuccess)
        {
            DeleteRefreshCookie();
            return ToActionResult(result);
        }

        return ToAuthCookieActionResult(result);
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> Logout(
        [FromBody] RefreshTokenRequest? request,
        CancellationToken cancellationToken)
    {
        if (!IsSameOriginRequest())
        {
            logger.LogWarning(
                "Auth logout rejected: cross-origin request [origin={Origin}, host={Host}, clientIp={ClientIp}]",
                Request.Headers.Origin.ToString(),
                Request.Host.Value,
                ResolveClientIp());
            return Unauthorized();
        }

        var refreshToken = ResolveRefreshToken(request);
        DeleteRefreshCookie();

        if (string.IsNullOrWhiteSpace(refreshToken))
        {
            logger.LogDebug(
                "Auth logout completed without an active refresh token [clientIp={ClientIp}]",
                ResolveClientIp());
            return Ok();
        }

        var result = await authService.LogoutAsync(new RefreshTokenRequest(refreshToken), cancellationToken);
        return ToActionResult(result);
    }

    [HttpGet("me")]
    [Authorize]
    [ProducesResponseType(typeof(UserProfileResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Me(CancellationToken cancellationToken)
    {
        var subject = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(subject, out var userId))
        {
            return Unauthorized();
        }

        var result = await authService.GetProfileAsync(userId, cancellationToken);
        return ToActionResult(result);
    }

    private IActionResult ToAuthCookieActionResult(Result<AuthResponse> result)
    {
        if (!result.IsSuccess || result.Value is null)
        {
            return ToActionResult(result);
        }

        AppendRefreshCookie(result.Value.RefreshToken);
        return Ok(result.Value with { RefreshToken = string.Empty });
    }

    private string? ResolveRefreshToken(RefreshTokenRequest? request)
    {
        var cookieToken = Request.Cookies[RefreshCookieName];
        if (!string.IsNullOrWhiteSpace(cookieToken))
        {
            return cookieToken;
        }

        return string.IsNullOrWhiteSpace(request?.RefreshToken) ? null : request.RefreshToken;
    }

    private void AppendRefreshCookie(string refreshToken)
    {
        var days = jwtOptions.Value.RefreshTokenExpiryDays > 0 ? jwtOptions.Value.RefreshTokenExpiryDays : 7;
        Response.Cookies.Append(
            RefreshCookieName,
            refreshToken,
            new CookieOptions
            {
                HttpOnly = true,
                Secure = Request.IsHttps || !hostEnvironment.IsDevelopment(),
                SameSite = SameSiteMode.Lax,
                Path = RefreshCookiePath,
                Expires = DateTimeOffset.UtcNow.AddDays(days),
                IsEssential = true,
            });
    }

    private void DeleteRefreshCookie()
    {
        Response.Cookies.Delete(
            RefreshCookieName,
            new CookieOptions
            {
                HttpOnly = true,
                Secure = Request.IsHttps || !hostEnvironment.IsDevelopment(),
                SameSite = SameSiteMode.Lax,
                Path = RefreshCookiePath,
            });
    }

    private bool IsSameOriginRequest()
    {
        var host = Request.Host.Host;
        if (string.IsNullOrWhiteSpace(host))
        {
            return true;
        }

        var hasRefreshCookie = !string.IsNullOrWhiteSpace(Request.Cookies[RefreshCookieName]);
        var expectedScheme = Request.Scheme;
        var expectedPort = Request.Host.Port ?? (string.Equals(expectedScheme, "https", StringComparison.OrdinalIgnoreCase) ? 443 : 80);

        var origin = Request.Headers.Origin.ToString();
        if (!string.IsNullOrWhiteSpace(origin))
        {
            return Uri.TryCreate(origin, UriKind.Absolute, out var originUri)
                   && string.Equals(originUri.Scheme, expectedScheme, StringComparison.OrdinalIgnoreCase)
                   && string.Equals(originUri.Host, host, StringComparison.OrdinalIgnoreCase)
                   && originUri.Port == expectedPort;
        }

        var referer = Request.Headers.Referer.ToString();
        if (!string.IsNullOrWhiteSpace(referer))
        {
            return Uri.TryCreate(referer, UriKind.Absolute, out var refererUri)
                   && string.Equals(refererUri.Scheme, expectedScheme, StringComparison.OrdinalIgnoreCase)
                   && string.Equals(refererUri.Host, host, StringComparison.OrdinalIgnoreCase)
                   && refererUri.Port == expectedPort;
        }

        // If relying on the HttpOnly cookie without Origin/Referer, reject to prevent CSRF.
        return !hasRefreshCookie;
    }

    private string ResolveClientIp()
        => HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";

    private string? ResolveRequestOrigin()
    {
        var origin = Request.Headers.Origin.ToString();
        if (!string.IsNullOrWhiteSpace(origin))
        {
            return origin;
        }

        if (Request.Host.HasValue)
        {
            return $"{Request.Scheme}://{Request.Host.Value}";
        }

        return null;
    }
}
