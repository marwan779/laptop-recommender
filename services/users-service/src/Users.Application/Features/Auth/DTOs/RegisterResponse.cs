namespace Users.Application.Features.Auth.DTOs;

public sealed record RegisterResponse(
    bool RequiresEmailVerification,
    string Email,
    string Message);
