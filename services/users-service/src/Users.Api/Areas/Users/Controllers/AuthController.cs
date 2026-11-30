using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Users.Application.Common.Models;
using Users.Application.Features.Auth.DTOs;
using Users.Application.Features.Auth.Services;
using Users.Infrastructure.Security;

namespace Users.Api.Areas.Users.Controllers;

public sealed class AuthController(
    IAuthService authService,
    IHostEnvironment hostEnvironment,
    IOptions<JwtSettings> jwtOptions) : UsersBaseController
{
    private const string RefreshCookieName = "lr_refresh_token";
    private const string RefreshCookiePath = "/api/v1/users/auth";

    [HttpPost("register")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Register(
        [FromBody] RegisterRequest request,
        CancellationToken cancellationToken)
    {
        if (!string.IsNullOrWhiteSpace(request.CompanyWebsite))
        {
            return BadRequest(new { detail = "Invalid request." });
        }

        var result = await authService.RegisterAsync(request, cancellationToken);
        return ToAuthCookieActionResult(result);
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> Login(
        [FromBody] LoginRequest request,
        CancellationToken cancellationToken)
    {
        if (!string.IsNullOrWhiteSpace(request.CompanyWebsite))
        {
            return BadRequest(new { detail = "Invalid request." });
        }

        var result = await authService.LoginAsync(request, cancellationToken);
        return ToAuthCookieActionResult(result);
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
            return Unauthorized();
        }

        var refreshToken = ResolveRefreshToken(request);
        if (string.IsNullOrWhiteSpace(refreshToken))
        {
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
            return Unauthorized();
        }

        var refreshToken = ResolveRefreshToken(request);
        DeleteRefreshCookie();

        if (string.IsNullOrWhiteSpace(refreshToken))
        {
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

        var origin = Request.Headers.Origin.ToString();
        if (!string.IsNullOrWhiteSpace(origin))
        {
            return Uri.TryCreate(origin, UriKind.Absolute, out var originUri)
                   && string.Equals(originUri.Host, host, StringComparison.OrdinalIgnoreCase);
        }

        var referer = Request.Headers.Referer.ToString();
        if (!string.IsNullOrWhiteSpace(referer))
        {
            return Uri.TryCreate(referer, UriKind.Absolute, out var refererUri)
                   && string.Equals(refererUri.Host, host, StringComparison.OrdinalIgnoreCase);
        }

        return true;
    }
}
