using Microsoft.EntityFrameworkCore;
using Users.Application.Common.Interfaces.Repositories;
using Users.Domain.Entities;

namespace Users.Infrastructure.Persistence.Repositories;

public sealed class ProsConsSuggestionRepository(UsersDbContext dbContext) : IProsConsSuggestionRepository
{
    public async Task AddAsync(ProsConsSuggestion suggestion, CancellationToken cancellationToken = default)
    {
        await dbContext.ProsConsSuggestions.AddAsync(suggestion, cancellationToken);
    }

    public async Task<ProsConsSuggestion?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        return await dbContext.ProsConsSuggestions.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
    }

    public async Task<IReadOnlyList<ProsConsSuggestion>> GetByUserIdAsync(
        Guid userId,
        int limit = 50,
        CancellationToken cancellationToken = default)
    {
        var clampedLimit = Math.Clamp(limit, 1, 200);
        return await dbContext.ProsConsSuggestions
            .AsNoTracking()
            .Where(x => x.UserId == userId)
            .OrderByDescending(x => x.CreatedAtUtc)
            .Take(clampedLimit)
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<ProsConsSuggestion>> ListForAdminAsync(
        string? status = null,
        int limit = 50,
        int offset = 0,
        CancellationToken cancellationToken = default)
    {
        var clampedLimit = Math.Clamp(limit, 1, 200);
        var clampedOffset = Math.Max(0, offset);

        var query = dbContext.ProsConsSuggestions.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(status))
        {
            var normalizedStatus = status.Trim().ToUpperInvariant();
            query = query.Where(x => x.Status == normalizedStatus);
        }

        return await query
            .OrderByDescending(x => x.CreatedAtUtc)
            .Skip(clampedOffset)
            .Take(clampedLimit)
            .ToListAsync(cancellationToken);
    }
}
