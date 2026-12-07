using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using NSubstitute;
using Users.Api.Areas.Users.Controllers;
using Users.Api.Controllers;
using Users.Application.Common.Interfaces;
using Users.Application.Common.Models;
using Users.Application.Features.Admin.DTOs;
using Users.Application.Features.Admin.Services;
using Users.Application.Features.Auth.DTOs;
using Users.Application.Features.Auth.Services;
using Users.Application.Features.Feedback.DTOs;
using Users.Application.Features.Feedback.Services;
using Users.Application.Features.Notifications.DTOs;
using Users.Application.Features.Notifications.Services;
using Users.Application.Features.ProsCons.DTOs;
using Users.Application.Features.ProsCons.Services;
using Users.Application.Features.Wishlist.DTOs;
using Users.Application.Features.Wishlist.Services;
using Users.Infrastructure.Security;

namespace Users.Infrastructure.UnitTests.Api;

public sealed class ControllersTests
{
    private static ControllerContext CreateContext(
        Guid? userId = null,
        string? email = null,
        string origin = "https://lappick.site",
        string host = "lappick.site",
        string scheme = "https",
        string? refreshCookie = null)
    {
        var http = new DefaultHttpContext();
        http.Request.Scheme = scheme;
        http.Request.Host = new HostString(host);
        if (!string.IsNullOrEmpty(origin))
        {
            http.Request.Headers.Origin = origin;
        }
        if (!string.IsNullOrEmpty(refreshCookie))
        {
            http.Request.Headers.Cookie = $"lr_refresh_token={refreshCookie}";
        }

        if (userId.HasValue)
        {
            var claims = new List<Claim> { new(ClaimTypes.NameIdentifier, userId.Value.ToString()) };
            if (!string.IsNullOrEmpty(email))
            {
                claims.Add(new Claim(ClaimTypes.Email, email));
            }
            http.User = new ClaimsPrincipal(new ClaimsIdentity(claims, "Test"));
        }

        return new ControllerContext { HttpContext = http };
    }

    [Fact]
    public async Task HealthController_Returns200WhenHealthy_And503WhenUnreachable()
    {
        var svc = Substitute.For<IHealthCheckService>();
        var sut = new HealthController(svc, NullLogger<HealthController>.Instance);

        svc.CanConnectToDatabaseAsync(Arg.Any<CancellationToken>()).Returns(true);
        var ok = await sut.Get(CancellationToken.None);
        Assert.IsType<OkObjectResult>(ok);

        svc.CanConnectToDatabaseAsync(Arg.Any<CancellationToken>()).Returns(false);
        var degraded = await sut.Get(CancellationToken.None) as ObjectResult;
        Assert.Equal(StatusCodes.Status503ServiceUnavailable, degraded!.StatusCode);
    }

    [Fact]
    public async Task AuthController_CoversAllEndpointsOriginChecksAndCookies()
    {
        var authSvc = Substitute.For<IAuthService>();
        var env = Substitute.For<IHostEnvironment>();
        env.EnvironmentName.Returns(Environments.Production);
        var jwtOpts = Options.Create(new JwtSettings { RefreshTokenExpiryDays = 7 });
        var sut = new AuthController(authSvc, env, jwtOpts, NullLogger<AuthController>.Instance);

        var uid = Guid.NewGuid();
        var authResp = new AuthResponse("acc", "ref-secret", uid, "u@lappick.site", "Omar", "User", "ar");

        // Register honeypot + success
        sut.ControllerContext = CreateContext();
        Assert.IsType<BadRequestObjectResult>(
            await sut.Register(new RegisterRequest("u@lappick.site", "Omar", "Pass1234!", "en", "bot"), CancellationToken.None));

        authSvc.RegisterAsync(Arg.Any<RegisterRequest>(), Arg.Any<CancellationToken>(), Arg.Any<string?>())
            .Returns(Result<RegisterResponse>.Success(new RegisterResponse(true, "u@lappick.site", "Verify")));
        Assert.IsType<AcceptedResult>(
            await sut.Register(new RegisterRequest("u@lappick.site", "Omar", "Pass1234!", "en"), CancellationToken.None));

        // Login honeypot + success sets cookie & scrubs RefreshToken from body
        Assert.IsType<BadRequestObjectResult>(
            await sut.Login(new LoginRequest("u@lappick.site", "Pass1234!", "bot"), CancellationToken.None));
        authSvc.LoginAsync(Arg.Any<LoginRequest>(), Arg.Any<CancellationToken>())
            .Returns(Result<AuthResponse>.Success(authResp));
        var loginRes = await sut.Login(new LoginRequest("u@lappick.site", "Pass1234!"), CancellationToken.None) as OkObjectResult;
        var bodyAuth = Assert.IsType<AuthResponse>(loginRes!.Value);
        Assert.Equal(string.Empty, bodyAuth.RefreshToken);
        Assert.Contains("lr_refresh_token=ref-secret", sut.Response.Headers.SetCookie.ToString());

        // GoogleLogin cross-origin -> 401, honeypot -> 400, same-origin -> 200
        sut.ControllerContext = CreateContext(origin: "https://evil.com", host: "lappick.site");
        Assert.IsType<UnauthorizedResult>(await sut.GoogleLogin(new GoogleAuthRequest("tok"), CancellationToken.None));

        sut.ControllerContext = CreateContext();
        Assert.IsType<BadRequestObjectResult>(
            await sut.GoogleLogin(new GoogleAuthRequest("tok", CompanyWebsite: "bot"), CancellationToken.None));
        authSvc.LoginWithGoogleAsync(Arg.Any<GoogleAuthRequest>(), Arg.Any<CancellationToken>())
            .Returns(Result<AuthResponse>.Success(authResp));
        Assert.IsType<OkObjectResult>(await sut.GoogleLogin(new GoogleAuthRequest("tok"), CancellationToken.None));

        // VerifyEmail & ResendVerification
        authSvc.VerifyEmailAsync(Arg.Any<VerifyEmailRequest>(), Arg.Any<CancellationToken>())
            .Returns(Result<AuthResponse>.Success(authResp));
        Assert.IsType<OkObjectResult>(await sut.VerifyEmail(new VerifyEmailRequest("t"), CancellationToken.None));
        Assert.IsType<OkObjectResult>(await sut.ResendVerification(new ResendVerificationRequest("u@lappick.site"), CancellationToken.None));

        // Refresh missing token -> 401, valid cookie -> 200
        sut.ControllerContext = CreateContext(refreshCookie: null);
        Assert.IsType<UnauthorizedResult>(await sut.Refresh(null, CancellationToken.None));
        sut.ControllerContext = CreateContext(refreshCookie: "cookie-rt");
        authSvc.RefreshAsync(Arg.Any<RefreshTokenRequest>(), Arg.Any<CancellationToken>())
            .Returns(Result<AuthResponse>.Success(authResp));
        Assert.IsType<OkObjectResult>(await sut.Refresh(null, CancellationToken.None));

        // Logout with no token -> 200, with token -> delegates
        sut.ControllerContext = CreateContext(refreshCookie: null);
        Assert.IsType<OkResult>(await sut.Logout(null, CancellationToken.None));
        sut.ControllerContext = CreateContext(refreshCookie: "cookie-rt");
        authSvc.LogoutAsync(Arg.Any<RefreshTokenRequest>(), Arg.Any<CancellationToken>()).Returns(Result.Success());
        Assert.IsType<OkResult>(await sut.Logout(null, CancellationToken.None));

        // Me unauthenticated -> 401, authenticated -> 200
        sut.ControllerContext = CreateContext(userId: null);
        Assert.IsType<UnauthorizedResult>(await sut.Me(CancellationToken.None));
        sut.ControllerContext = CreateContext(userId: uid);
        authSvc.GetProfileAsync(uid, Arg.Any<CancellationToken>())
            .Returns(Result<UserProfileResponse>.Success(new UserProfileResponse(uid, "u@lappick.site", "Omar", "User", "ar", true)));
        Assert.IsType<OkObjectResult>(await sut.Me(CancellationToken.None));

        // Referer same-origin fallback + Refresh failure deletes cookie
        var refCtx = CreateContext(origin: "", host: "lappick.site", refreshCookie: "bad-rt");
        refCtx.HttpContext.Request.Headers.Referer = "https://lappick.site/login";
        sut.ControllerContext = refCtx;
        authSvc.RefreshAsync(Arg.Any<RefreshTokenRequest>(), Arg.Any<CancellationToken>())
            .Returns(Result<AuthResponse>.Unauthorized("expired"));
        var failedRefresh = await sut.Refresh(null, CancellationToken.None) as ObjectResult;
        Assert.Equal(StatusCodes.Status401Unauthorized, failedRefresh!.StatusCode);
    }

    [Fact]
    public async Task WishlistNotificationsFeedbackProsConsAndAdminControllers_WorkAndMapErrors()
    {
        var uid = Guid.NewGuid();
        var ctx = CreateContext(userId: uid, email: "u@lappick.site");
        var anonCtx = CreateContext(userId: null);

        // Wishlist + UsersBaseController error status mapping (400, 401, 403, 404, 409)
        var wlSvc = Substitute.For<IWishlistService>();
        var wl = new WishlistController(wlSvc) { ControllerContext = anonCtx };
        Assert.IsType<UnauthorizedResult>(await wl.GetMyWishlist(CancellationToken.None));
        wl.ControllerContext = ctx;
        wlSvc.GetMyWishlistAsync(uid, Arg.Any<CancellationToken>())
            .Returns(Result<IReadOnlyList<WishlistItemResponse>>.Success([]));
        Assert.IsType<OkObjectResult>(await wl.GetMyWishlist(CancellationToken.None));

        wlSvc.AddAsync(uid, Arg.Any<AddWishlistItemRequest>(), Arg.Any<CancellationToken>())
            .Returns(Result<WishlistItemResponse>.Conflict("dup"));
        var conflict = await wl.Add(new AddWishlistItemRequest("c1", "T", 45000m, null), CancellationToken.None) as ObjectResult;
        Assert.Equal(StatusCodes.Status409Conflict, conflict!.StatusCode);

        wlSvc.UpdatePreferencesAsync(uid, "c1", Arg.Any<UpdateWishlistPreferencesRequest>(), Arg.Any<CancellationToken>())
            .Returns(Result<WishlistItemResponse>.NotFound("missing"));
        var notFound = await wl.UpdatePreferences("c1", new UpdateWishlistPreferencesRequest(null, true, true, true), CancellationToken.None) as ObjectResult;
        Assert.Equal(StatusCodes.Status404NotFound, notFound!.StatusCode);

        wlSvc.RemoveByCanonicalIdAsync(uid, "c1", Arg.Any<CancellationToken>()).Returns(Result.Forbidden("no"));
        var forbidden = await wl.Remove("c1", CancellationToken.None) as ObjectResult;
        Assert.Equal(StatusCodes.Status403Forbidden, forbidden!.StatusCode);

        // Notifications
        var notifSvc = Substitute.For<INotificationService>();
        var notif = new NotificationsController(notifSvc) { ControllerContext = ctx };
        notifSvc.GetMyNotificationsAsync(uid, false, 50, Arg.Any<CancellationToken>())
            .Returns(Result<NotificationListResponse>.Success(new NotificationListResponse([], 0)));
        notifSvc.GetUnreadCountAsync(uid, Arg.Any<CancellationToken>())
            .Returns(Result<UnreadCountResponse>.Success(new UnreadCountResponse(0)));
        notifSvc.MarkAsReadAsync(uid, Arg.Any<Guid>(), Arg.Any<CancellationToken>())
            .Returns(Result<NotificationResponse>.Validation("bad"));
        notifSvc.MarkAllAsReadAsync(uid, Arg.Any<CancellationToken>())
            .Returns(Result<MarkAllReadResponse>.Success(new MarkAllReadResponse(0)));
        notifSvc.ClearAllAsync(uid, Arg.Any<CancellationToken>())
            .Returns(Result<ClearAllNotificationsResponse>.Success(new ClearAllNotificationsResponse(0)));
        Assert.IsType<OkObjectResult>(await notif.GetMyNotifications(false, 50, CancellationToken.None));
        Assert.IsType<OkObjectResult>(await notif.GetUnreadCount(CancellationToken.None));
        Assert.Equal(StatusCodes.Status400BadRequest, ((ObjectResult)await notif.MarkAsRead(Guid.NewGuid(), CancellationToken.None)).StatusCode);
        Assert.IsType<OkObjectResult>(await notif.MarkAllAsRead(CancellationToken.None));
        Assert.IsType<OkObjectResult>(await notif.ClearAll(CancellationToken.None));

        // Feedback
        var fbSvc = Substitute.For<IFeedbackService>();
        var fb = new FeedbackController(fbSvc, NullLogger<FeedbackController>.Instance) { ControllerContext = ctx };
        Assert.IsType<AcceptedResult>(await fb.Submit(new CreateFeedbackRequest("BUG", "T", "D", CompanyWebsite: "spam"), CancellationToken.None));
        fbSvc.SubmitAsync(uid, "u@lappick.site", Arg.Any<CreateFeedbackRequest>(), Arg.Any<CancellationToken>())
            .Returns(Result<FeedbackResponse>.Success(new FeedbackResponse(Guid.NewGuid(), uid, "u@lappick.site", "BUG", null, null, "T", "D", null, "OPEN", null, null, null, DateTime.UtcNow, null)));
        Assert.IsType<OkObjectResult>(await fb.Submit(new CreateFeedbackRequest("BUG", "T", "D"), CancellationToken.None));
        fbSvc.GetMyReportsAsync(uid, 50, Arg.Any<CancellationToken>())
            .Returns(Result<IReadOnlyList<FeedbackResponse>>.Success([]));
        Assert.IsType<OkObjectResult>(await fb.GetMyReports(50, CancellationToken.None));

        // ProsConsSuggestions
        var pcSvc = Substitute.For<IProsConsSuggestionService>();
        var pc = new ProsConsSuggestionsController(pcSvc) { ControllerContext = anonCtx };
        Assert.IsType<UnauthorizedResult>(await pc.Submit(new CreateProsConsSuggestionRequest("c1", "PRO", "Good"), CancellationToken.None));
        pc.ControllerContext = ctx;
        pcSvc.SubmitAsync(uid, "u@lappick.site", Arg.Any<CreateProsConsSuggestionRequest>(), Arg.Any<CancellationToken>())
            .Returns(Result<ProsConsSuggestionResponse>.Success(new ProsConsSuggestionResponse(Guid.NewGuid(), uid, "u@lappick.site", "c1", null, "PRO", "Good", null, "PENDING", null, null, null, DateTime.UtcNow, null)));
        pcSvc.GetMySuggestionsAsync(uid, 50, Arg.Any<CancellationToken>())
            .Returns(Result<IReadOnlyList<ProsConsSuggestionResponse>>.Success([]));
        Assert.IsType<OkObjectResult>(await pc.Submit(new CreateProsConsSuggestionRequest("c1", "PRO", "Good"), CancellationToken.None));
        Assert.IsType<OkObjectResult>(await pc.GetMine(50, CancellationToken.None));

        // Admin
        var adminSvc = Substitute.For<IAdminUsersService>();
        var adm = new AdminController(adminSvc, fbSvc, pcSvc) { ControllerContext = ctx };
        adminSvc.ListRolesAsync(Arg.Any<CancellationToken>()).Returns(Result<IReadOnlyList<RoleResponse>>.Success([]));
        adminSvc.ListUsersAsync(null, 50, 0, Arg.Any<CancellationToken>()).Returns(Result<IReadOnlyList<AdminUserResponse>>.Success([]));
        adminSvc.ChangeUserRoleAsync(uid, Arg.Any<Guid>(), Arg.Any<ChangeUserRoleRequest>(), Arg.Any<CancellationToken>())
            .Returns(Result<AdminUserResponse>.Unauthorized("nope"));
        adminSvc.ChangeUserStatusAsync(uid, Arg.Any<Guid>(), Arg.Any<ChangeUserStatusRequest>(), Arg.Any<CancellationToken>())
            .Returns(Result<AdminUserResponse>.NotFound("missing"));
        fbSvc.ListAllForAdminAsync(null, null, 50, 0, Arg.Any<CancellationToken>()).Returns(Result<IReadOnlyList<FeedbackResponse>>.Success([]));
        fbSvc.ReviewAsync(uid, Arg.Any<Guid>(), Arg.Any<UpdateFeedbackStatusRequest>(), Arg.Any<CancellationToken>())
            .Returns(Result<FeedbackResponse>.NotFound("missing"));
        pcSvc.ListAllForAdminAsync(null, 50, 0, Arg.Any<CancellationToken>()).Returns(Result<IReadOnlyList<ProsConsSuggestionResponse>>.Success([]));
        pcSvc.ReviewAsync(uid, Arg.Any<Guid>(), Arg.Any<ReviewProsConsSuggestionRequest>(), Arg.Any<CancellationToken>())
            .Returns(Result<ProsConsSuggestionResponse>.NotFound("missing"));

        Assert.IsType<OkObjectResult>(await adm.ListRoles(CancellationToken.None));
        Assert.IsType<OkObjectResult>(await adm.ListUsers(null, 50, 0, CancellationToken.None));
        Assert.Equal(StatusCodes.Status401Unauthorized, ((ObjectResult)await adm.ChangeUserRole(Guid.NewGuid(), new ChangeUserRoleRequest("Admin"), CancellationToken.None)).StatusCode);
        Assert.Equal(StatusCodes.Status404NotFound, ((ObjectResult)await adm.ChangeUserStatus(Guid.NewGuid(), new ChangeUserStatusRequest(false), CancellationToken.None)).StatusCode);
        Assert.IsType<OkObjectResult>(await adm.ListFeedback(null, null, 50, 0, CancellationToken.None));
        Assert.Equal(StatusCodes.Status404NotFound, ((ObjectResult)await adm.ReviewFeedback(Guid.NewGuid(), new UpdateFeedbackStatusRequest("RESOLVED", null), CancellationToken.None)).StatusCode);
        Assert.IsType<OkObjectResult>(await adm.ListProsConsSuggestions(null, 50, 0, CancellationToken.None));
        Assert.Equal(StatusCodes.Status404NotFound, ((ObjectResult)await adm.ReviewProsConsSuggestion(Guid.NewGuid(), new ReviewProsConsSuggestionRequest("APPROVED", "En", "Ar", null), CancellationToken.None)).StatusCode);
    }
}
