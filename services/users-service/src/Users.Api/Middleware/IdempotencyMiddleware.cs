using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Users.Application.Common.Interfaces.Caching;

namespace Users.Api.Middleware;

/// <summary>
/// Enforces HTTP idempotency for mutating requests carrying the <c>Idempotency-Key</c> header.
/// Runs after authentication/authorization so cache keys are scoped per authenticated user.
/// </summary>
public sealed class IdempotencyMiddleware(
    RequestDelegate next,
    ICacheProvider cacheProvider,
    ILogger<IdempotencyMiddleware> logger)
{
    private const int MaxKeyLength = 255;
    private const int MaxBodyBytes = 1_048_576; // 1 MiB
    private const int LockTtlSeconds = 60;
    private const int ResultTtlSeconds = 86_400;

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public async Task InvokeAsync(HttpContext context)
    {
        var method = context.Request.Method.ToUpperInvariant();
        if (!IsIdempotentMethod(method))
        {
            await next(context);
            return;
        }

        if (!context.Request.Headers.TryGetValue("Idempotency-Key", out var headerValues))
        {
            await next(context);
            return;
        }

        if (headerValues.Count > 1)
        {
            await WriteJsonErrorAsync(context, StatusCodes.Status400BadRequest, "Multiple Idempotency-Key headers are not allowed.");
            return;
        }

        var rawKey = headerValues.ToString();
        if (string.IsNullOrEmpty(rawKey))
        {
            await next(context);
            return;
        }

        if (IsInvalidKey(rawKey))
        {
            await WriteJsonErrorAsync(context, StatusCodes.Status400BadRequest, "Invalid Idempotency-Key header.");
            return;
        }

        var idempotencyKey = rawKey.Trim();
        if (cacheProvider is null)
        {
            await next(context);
            return;
        }

        if (context.Request.ContentLength > MaxBodyBytes)
        {
            await next(context);
            return;
        }

        var rawBody = await ReadRequestBodyAsync(context.Request);
        if (rawBody is null)
        {
            await next(context);
            return;
        }

        var normalizedPath = NormalizePath(context.Request.Path);
        var query = context.Request.QueryString.HasValue
            ? context.Request.QueryString.Value!.TrimStart('?')
            : string.Empty;
        var actorScope = GetActorScope(context.User);
        var requestHash = ComputeRequestHash(method, normalizedPath, query, rawBody);
        var storageKey = BuildStorageKey(actorScope, method, normalizedPath, idempotencyKey);

        var lockRecord = new IdempotencyRecord
        {
            State = "in_progress",
            RequestHash = requestHash,
        };
        var lockBytes = JsonSerializer.SerializeToUtf8Bytes(lockRecord, JsonOptions);
        var claimed = await cacheProvider.SetIfNotExistsAsync(
            storageKey,
            lockBytes,
            LockTtlSeconds,
            context.RequestAborted);

        if (!claimed)
        {
            await HandleExistingAsync(context, storageKey, requestHash, idempotencyKey);
            return;
        }

        var originalBody = context.Response.Body;
        await using var buffer = new MemoryStream();
        context.Response.Body = buffer;

        try
        {
            await next(context);
        }
        catch
        {
            context.Response.Body = originalBody;
            await cacheProvider.DeleteAsync(storageKey, CancellationToken.None);
            throw;
        }

        try
        {
            buffer.Position = 0;

            if (context.Response.StatusCode >= StatusCodes.Status500InternalServerError)
            {
                await cacheProvider.DeleteAsync(storageKey, CancellationToken.None);
                await buffer.CopyToAsync(originalBody, context.RequestAborted);
                return;
            }

            var responseBytes = buffer.ToArray();
            var preservedHeaders = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (!string.IsNullOrWhiteSpace(context.Response.ContentType))
            {
                preservedHeaders["Content-Type"] = context.Response.ContentType;
            }
            if (context.Response.Headers.TryGetValue("Location", out var locationValue)
                && !string.IsNullOrWhiteSpace(locationValue.ToString()))
            {
                preservedHeaders["Location"] = locationValue.ToString();
            }

            var completedRecord = new IdempotencyRecord
            {
                State = "completed",
                RequestHash = requestHash,
                StatusCode = context.Response.StatusCode,
                MediaType = context.Response.ContentType,
                BodyB64 = Convert.ToBase64String(responseBytes),
                Headers = preservedHeaders,
            };

            var completedBytes = JsonSerializer.SerializeToUtf8Bytes(completedRecord, JsonOptions);
            await cacheProvider.SetAsync(storageKey, completedBytes, ResultTtlSeconds, CancellationToken.None);

            context.Response.Headers["Idempotency-Key"] = idempotencyKey;
            await buffer.CopyToAsync(originalBody, context.RequestAborted);
        }
        finally
        {
            context.Response.Body = originalBody;
        }
    }

    private async Task HandleExistingAsync(
        HttpContext context,
        string storageKey,
        string requestHash,
        string idempotencyKey)
    {
        var rawRecord = await cacheProvider.GetAsync(storageKey, context.RequestAborted);
        if (rawRecord is null)
        {
            await next(context);
            return;
        }

        IdempotencyRecord? stored;
        try
        {
            stored = JsonSerializer.Deserialize<IdempotencyRecord>(rawRecord, JsonOptions);
        }
        catch (JsonException ex)
        {
            logger.LogWarning(ex, "Corrupt idempotency record for key {StorageKey}; failing open.", storageKey);
            await next(context);
            return;
        }

        if (stored is null)
        {
            await next(context);
            return;
        }

        if (!string.Equals(stored.RequestHash, requestHash, StringComparison.Ordinal))
        {
            await WriteJsonErrorAsync(
                context,
                StatusCodes.Status422UnprocessableEntity,
                "Idempotency-Key already used with a different request payload.");
            return;
        }

        if (string.Equals(stored.State, "in_progress", StringComparison.Ordinal))
        {
            context.Response.Headers["Retry-After"] = "1";
            await WriteJsonErrorAsync(
                context,
                StatusCodes.Status409Conflict,
                "A request with this Idempotency-Key is currently in progress.");
            return;
        }

        if (string.Equals(stored.State, "completed", StringComparison.Ordinal)
            && stored.StatusCode is { } statusCode
            && stored.BodyB64 is not null)
        {
            byte[] bodyBytes;
            try
            {
                bodyBytes = Convert.FromBase64String(stored.BodyB64);
            }
            catch (FormatException ex)
            {
                logger.LogWarning(ex, "Malformed completed idempotency body for {StorageKey}; failing open.", storageKey);
                await next(context);
                return;
            }

            context.Response.StatusCode = statusCode;
            if (stored.Headers is not null)
            {
                foreach (var (headerName, headerValue) in stored.Headers)
                {
                    if (string.Equals(headerName, "Content-Type", StringComparison.OrdinalIgnoreCase))
                    {
                        context.Response.ContentType = headerValue;
                    }
                    else
                    {
                        context.Response.Headers[headerName] = headerValue;
                    }
                }
            }
            else if (!string.IsNullOrWhiteSpace(stored.MediaType))
            {
                context.Response.ContentType = stored.MediaType;
            }

            context.Response.Headers["Idempotency-Replayed"] = "true";
            context.Response.Headers["Idempotency-Key"] = idempotencyKey;

            if (bodyBytes.Length > 0)
            {
                await context.Response.Body.WriteAsync(bodyBytes, context.RequestAborted);
            }
            return;
        }

        await next(context);
    }

    private static bool IsIdempotentMethod(string method)
        => HttpMethods.IsPost(method)
            || HttpMethods.IsPut(method)
            || HttpMethods.IsPatch(method)
            || HttpMethods.IsDelete(method);

    private static bool IsInvalidKey(string rawKey)
    {
        var trimmed = rawKey.Trim();
        if (trimmed.Length == 0 || trimmed.Length > MaxKeyLength)
        {
            return true;
        }

        foreach (var ch in rawKey)
        {
            if (ch < 32 || ch == 127)
            {
                return true;
            }
        }

        return false;
    }

    private static async Task<byte[]?> ReadRequestBodyAsync(HttpRequest request)
    {
        request.EnableBuffering();
        using var ms = new MemoryStream();
        var buffer = new byte[8192];
        var total = 0;

        while (true)
        {
            var read = await request.Body.ReadAsync(buffer.AsMemory(0, buffer.Length), request.HttpContext.RequestAborted);
            if (read == 0)
            {
                break;
            }

            total += read;
            if (total > MaxBodyBytes)
            {
                request.Body.Position = 0;
                return null;
            }

            ms.Write(buffer, 0, read);
        }

        request.Body.Position = 0;
        return ms.ToArray();
    }

    private static string NormalizePath(PathString path)
    {
        var trimmed = (path.Value ?? string.Empty).TrimEnd('/');
        return string.IsNullOrEmpty(trimmed) ? "/" : trimmed;
    }

    private static string GetActorScope(ClaimsPrincipal user)
    {
        var subject = user.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? user.FindFirstValue("sub");

        if (string.IsNullOrWhiteSpace(subject))
        {
            return "anon";
        }

        return Guid.TryParse(subject, out var userId)
            ? userId.ToString()
            : subject;
    }

    private static string ComputeRequestHash(string method, string normalizedPath, string query, byte[] rawBody)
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

    private static async Task WriteJsonErrorAsync(HttpContext context, int statusCode, string detail)
    {
        context.Response.StatusCode = statusCode;
        context.Response.ContentType = "application/json; charset=utf-8";
        var bytes = JsonSerializer.SerializeToUtf8Bytes(new { detail }, JsonOptions);
        await context.Response.Body.WriteAsync(bytes, context.RequestAborted);
    }

    private sealed class IdempotencyRecord
    {
        [JsonPropertyName("state")]
        public string State { get; init; } = string.Empty;

        [JsonPropertyName("request_hash")]
        public string RequestHash { get; init; } = string.Empty;

        [JsonPropertyName("status_code")]
        public int? StatusCode { get; init; }

        [JsonPropertyName("media_type")]
        public string? MediaType { get; init; }

        [JsonPropertyName("body_b64")]
        public string? BodyB64 { get; init; }

        [JsonPropertyName("headers")]
        public Dictionary<string, string>? Headers { get; init; }
    }
}
