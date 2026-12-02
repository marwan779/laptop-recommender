using Users.Domain.Entities;

namespace Users.Application.Common.Interfaces.Repositories;

public interface IProsConsSuggestionRepository
{
    Task AddAsync(ProsConsSuggestion suggestion, CancellationToken cancellationToken = default);
    Task<ProsConsSuggestion?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ProsConsSuggestion>> GetByUserIdAsync(
        Guid userId,
        int limit = 50,
        CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ProsConsSuggestion>> ListForAdminAsync(
        string? status = null,
        int limit = 50,
        int offset = 0,
        CancellationToken cancellationToken = default);
}
