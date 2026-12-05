namespace Users.Application.Features.Auth.Services;

public sealed class EmailVerificationOptions
{
    public const string SectionName = "EmailVerification";

    public string PublicBaseUrl { get; set; } = "https://lappick.com";
    public int TokenExpiryMinutes { get; set; } = 30;
}
