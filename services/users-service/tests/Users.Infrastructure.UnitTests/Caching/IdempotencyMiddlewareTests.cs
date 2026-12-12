using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging.Abstractions;
using Users.Api.Middleware;
using Users.Application.Common.Interfaces;
using Users.Infrastructure.Caching;

namespace Users.Infrastructure.UnitTests.Caching;

public sealed class IdempotencyMiddlewareTests
{
    private readonly InMemoryCacheProvider _cache = new(new FixedClock());

    [Fact]
    public async Task Invoke_GetAndMissingHeader_PassThroughWithoutCaching()
    {
        var calls = 0;
        var middleware = CreateMiddleware(context =>
        {
            calls++;
            context.Response.StatusCode = StatusCodes.Status200OK;
            context.Response.ContentType = "application/json";
            return context.Response.WriteAsync($"{{\"calls\":{calls}}}");
        });

        var userId = Guid.NewGuid();
        var get1 = CreateContext(userId, method: HttpMethods.Get, idempotencyKey: "k-get");
        var get2 = CreateContext(userId, method: HttpMethods.Get, idempotencyKey: "k-get");
        await middleware.InvokeAsync(get1);
        await middleware.InvokeAsync(get2);

        var post1 = CreateContext(userId, method: HttpMethods.Post, body: "{\"a\":1}");
        var post2 = CreateContext(userId, method: HttpMethods.Post, body: "{\"a\":1}");
        await middleware.InvokeAsync(post1);
        await middleware.InvokeAsync(post2);

        Assert.Equal(4, calls);
        Assert.False(post2.Response.Headers.ContainsKey("Idempotency-Replayed"));
    }

    [Theory]
    [InlineData("   ")]
    [InlineData("bad\r\nkey")]
    public async Task Invoke_InvalidHeader_Returns400(string badKey)
    {
        var calls = 0;
        var middleware = CreateMiddleware(_ =>
        {
            calls++;
            return Task.CompletedTask;
        });

        var context = CreateContext(Guid.NewGuid(), method: HttpMethods.Post, body: "{}", idempotencyKey: badKey);
        await middleware.InvokeAsync(context);

        Assert.Equal(0, calls);
        Assert.Equal(StatusCodes.Status400BadRequest, context.Response.StatusCode);
    }

    [Fact]
    public async Task Invoke_OverLengthHeader_Returns400()
    {
        var calls = 0;
        var middleware = CreateMiddleware(_ =>
        {
            calls++;
            return Task.CompletedTask;
        });

        var context = CreateContext(
            Guid.NewGuid(),
            method: HttpMethods.Post,
            body: "{}",
            idempotencyKey: new string('a', 256));

        await middleware.InvokeAsync(context);

        Assert.Equal(0, calls);
        Assert.Equal(StatusCodes.Status400BadRequest, context.Response.StatusCode);
    }

    [Fact]
    public async Task Invoke_SecondIdenticalPost_ReplaysCachedResponseWithoutReexecuting()
    {
        var calls = 0;
        var middleware = CreateMiddleware(async context =>
        {
            calls++;
            using var reader = new StreamReader(context.Request.Body, Encoding.UTF8, leaveOpen: true);
            var bodyText = await reader.ReadToEndAsync();
            context.Response.StatusCode = StatusCodes.Status201Created;
            context.Response.ContentType = "application/json";
            context.Response.Headers.Location = $"/api/v1/users/wishlist/{calls}";
            await context.Response.WriteAsync($"{{\"exec\":{calls},\"body\":{bodyText}}}");
        });

        var userId = Guid.NewGuid();
        var first = CreateContext(userId, method: HttpMethods.Post, body: "{\"laptopId\":42}", idempotencyKey: "key-1");
        await middleware.InvokeAsync(first);

        var replay = CreateContext(userId, method: HttpMethods.Post, body: "{\"laptopId\":42}", idempotencyKey: "key-1");
        await middleware.InvokeAsync(replay);

        Assert.Equal(1, calls);
        Assert.Equal(StatusCodes.Status201Created, first.Response.StatusCode);
        Assert.Equal("key-1", first.Response.Headers["Idempotency-Key"]);
        Assert.False(first.Response.Headers.ContainsKey("Idempotency-Replayed"));

        Assert.Equal(StatusCodes.Status201Created, replay.Response.StatusCode);
        Assert.Equal("true", replay.Response.Headers["Idempotency-Replayed"]);
        Assert.Equal("key-1", replay.Response.Headers["Idempotency-Key"]);
        Assert.Equal("/api/v1/users/wishlist/1", replay.Response.Headers["Location"]);
        Assert.Equal("{\"exec\":1,\"body\":{\"laptopId\":42}}", ReadBody(replay));
    }

    [Fact]
    public async Task Invoke_SameKeyDifferentPayload_Returns422()
    {
        var calls = 0;
        var middleware = CreateMiddleware(context =>
        {
            calls++;
            context.Response.StatusCode = StatusCodes.Status200OK;
            return context.Response.WriteAsync("{\"ok\":true}");
        });

        var userId = Guid.NewGuid();
        var first = CreateContext(userId, method: HttpMethods.Post, body: "{\"laptopId\":1}", idempotencyKey: "key-diff");
        await middleware.InvokeAsync(first);

        var second = CreateContext(userId, method: HttpMethods.Post, body: "{\"laptopId\":2}", idempotencyKey: "key-diff");
        await middleware.InvokeAsync(second);

        Assert.Equal(1, calls);
        Assert.Equal(StatusCodes.Status422UnprocessableEntity, second.Response.StatusCode);
    }

    [Fact]
    public async Task Invoke_InProgressKey_Returns409WithRetryAfter()
    {
        var calls = 0;
        var middleware = CreateMiddleware(_ =>
        {
            calls++;
            return Task.CompletedTask;
        });

        var userId = Guid.NewGuid();
        const string path = "/api/v1/users/wishlist";
        const string body = "{\"laptopId\":9}";
        var reqHash = ComputeHash("POST", path, "", Encoding.UTF8.GetBytes(body));
        var storageKey = BuildStorageKey(userId.ToString(), "POST", path, "key-busy");
        var lockBytes = JsonSerializer.SerializeToUtf8Bytes(new { state = "in_progress", request_hash = reqHash });
        await _cache.SetIfNotExistsAsync(storageKey, lockBytes, 60);

        var context = CreateContext(userId, path: path, method: HttpMethods.Post, body: body, idempotencyKey: "key-busy");
        await middleware.InvokeAsync(context);

        Assert.Equal(0, calls);
        Assert.Equal(StatusCodes.Status409Conflict, context.Response.StatusCode);
        Assert.Equal("1", context.Response.Headers["Retry-After"]);
    }

    [Fact]
    public async Task Invoke_5xxAndException_ReleaseLockForRetry()
    {
        var calls = 0;
        var middleware = CreateMiddleware(context =>
        {
            calls++;
            if (calls == 1)
            {
                context.Response.StatusCode = StatusCodes.Status500InternalServerError;
                return context.Response.WriteAsync("{\"error\":\"boom\"}");
            }
            if (calls == 2)
            {
                throw new InvalidOperationException("transient error");
            }

            context.Response.StatusCode = StatusCodes.Status200OK;
            return context.Response.WriteAsync("{\"recovered\":true}");
        });

        var userId = Guid.NewGuid();
        var r500 = CreateContext(userId, method: HttpMethods.Post, body: "{}", idempotencyKey: "key-retry");
        await middleware.InvokeAsync(r500);
        Assert.Equal(StatusCodes.Status500InternalServerError, r500.Response.StatusCode);

        var rExc = CreateContext(userId, method: HttpMethods.Post, body: "{}", idempotencyKey: "key-retry");
        await Assert.ThrowsAsync<InvalidOperationException>(() => middleware.InvokeAsync(rExc));

        var rOk = CreateContext(userId, method: HttpMethods.Post, body: "{}", idempotencyKey: "key-retry");
        await middleware.InvokeAsync(rOk);

        Assert.Equal(3, calls);
        Assert.Equal(StatusCodes.Status200OK, rOk.Response.StatusCode);
        Assert.Equal("{\"recovered\":true}", ReadBody(rOk));
    }

    [Fact]
    public async Task Invoke_DifferentUsers_DoNotShareIdempotencyEntries()
    {
        var calls = 0;
        var middleware = CreateMiddleware(context =>
        {
            calls++;
            context.Response.StatusCode = StatusCodes.Status200OK;
            return context.Response.WriteAsync($"{{\"exec\":{calls}}}");
        });

        var u1 = CreateContext(Guid.NewGuid(), method: HttpMethods.Post, body: "{\"x\":1}", idempotencyKey: "shared");
        var u2 = CreateContext(Guid.NewGuid(), method: HttpMethods.Post, body: "{\"x\":1}", idempotencyKey: "shared");
        await middleware.InvokeAsync(u1);
        await middleware.InvokeAsync(u2);

        Assert.Equal(2, calls);
        Assert.False(u2.Response.Headers.ContainsKey("Idempotency-Replayed"));
        Assert.Equal("{\"exec\":2}", ReadBody(u2));
    }

    private IdempotencyMiddleware CreateMiddleware(RequestDelegate next)
        => new(next, _cache, NullLogger<IdempotencyMiddleware>.Instance);

    private static DefaultHttpContext CreateContext(
        Guid? userId,
        string path = "/api/v1/users/wishlist",
        string method = "POST",
        string body = "",
        string? idempotencyKey = null)
    {
        var context = new DefaultHttpContext();
        context.Request.Method = method;
        context.Request.Path = path;
        context.Request.Scheme = "https";
        context.Request.Host = new HostString("localhost");
        var bodyBytes = Encoding.UTF8.GetBytes(body);
        context.Request.Body = new MemoryStream(bodyBytes);
        context.Request.ContentLength = bodyBytes.Length;
        context.Response.Body = new MemoryStream();

        if (idempotencyKey is not null)
        {
            context.Request.Headers["Idempotency-Key"] = idempotencyKey;
        }

        if (userId is not null)
        {
            context.User = new ClaimsPrincipal(new ClaimsIdentity(
            [
                new Claim(ClaimTypes.NameIdentifier, userId.Value.ToString()),
            ], "TestAuth"));
        }

        return context;
    }

    private static string ReadBody(HttpContext context)
    {
        context.Response.Body.Position = 0;
        using var reader = new StreamReader(context.Response.Body, leaveOpen: true);
        return reader.ReadToEnd();
    }

    private static string ComputeHash(string method, string normalizedPath, string query, byte[] rawBody)
    {
        var prefix = Encoding.UTF8.GetBytes($"{method}:{normalizedPath}?{query}:");
        var payload = new byte[prefix.Length + rawBody.Length];
        Buffer.BlockCopy(prefix, 0, payload, 0, prefix.Length);
        Buffer.BlockCopy(rawBody, 0, payload, prefix.Length, rawBody.Length);
        return Convert.ToHexString(SHA256.HashData(payload)).ToLowerInvariant();
    }

    private static string BuildStorageKey(string actorScope, string method, string normalizedPath, string idempotencyKey)
    {
        var keyDigest = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(idempotencyKey)))
            .ToLowerInvariant();
        return $"idempotency:users:{actorScope}:{method}:{normalizedPath}:{keyDigest}";
    }

    private sealed class FixedClock : IDateTimeProvider
    {
        public DateTime UtcNow => new(2026, 12, 12, 10, 0, 0, DateTimeKind.Utc);
    }
}
