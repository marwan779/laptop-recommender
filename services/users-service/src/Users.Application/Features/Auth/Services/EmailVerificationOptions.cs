namespace Users.Application.Features.Auth.Services;

public sealed class EmailVerificationOptions
{
    public const string SectionName = "EmailVerification";

    public string PublicBaseUrl { get; set; } = "https://lappick.site";
    public int TokenExpiryMinutes { get; set; } = 30;
    public List<string> AllowedBaseUrls { get; set; } =
    [
        "https://lappick.site",
        "https://www.lappick.site",
        "http://localhost",
        "http://localhost:3000",
        "http://127.0.0.1",
        "http://127.0.0.1:3000",
    ];

    public string ResolveSafeBaseUrl(string? candidateOrigin)
    {
        if (!string.IsNullOrWhiteSpace(candidateOrigin)
            && Uri.TryCreate(candidateOrigin.Trim(), UriKind.Absolute, out var candidateUri))
        {
            var normalizedCandidate = $"{candidateUri.Scheme}://{candidateUri.Authority}".TrimEnd('/');
            foreach (var allowed in AllowedBaseUrls)
            {
                if (Uri.TryCreate(allowed.Trim(), UriKind.Absolute, out var allowedUri))
                {
                    var normalizedAllowed = $"{allowedUri.Scheme}://{allowedUri.Authority}".TrimEnd('/');
                    if (string.Equals(normalizedCandidate, normalizedAllowed, StringComparison.OrdinalIgnoreCase))
                    {
                        return normalizedAllowed;
                    }
                }
            }
        }

        return PublicBaseUrl.TrimEnd('/');
    }
}
