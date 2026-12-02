using Users.Application.Common.Models;
using Users.Application.Features.ProsCons.DTOs;

namespace Users.Application.Features.ProsCons.Services;

public interface IProsConsSuggestionService
{
    Task<Result<ProsConsSuggestionResponse>> SubmitAsync(
        Guid userId,
        string submitterEmail,
        CreateProsConsSuggestionRequest request,
        CancellationToken cancellationToken = default);

    Task<Result<IReadOnlyList<ProsConsSuggestionResponse>>> GetMySuggestionsAsync(
        Guid userId,
        int limit = 50,
        CancellationToken cancellationToken = default);

    Task<Result<IReadOnlyList<ProsConsSuggestionResponse>>> ListAllForAdminAsync(
        string? status = null,
        int limit = 50,
        int offset = 0,
        CancellationToken cancellationToken = default);

    Task<Result<ProsConsSuggestionResponse>> ReviewAsync(
        Guid adminUserId,
        Guid suggestionId,
        ReviewProsConsSuggestionRequest request,
        CancellationToken cancellationToken = default);
}
