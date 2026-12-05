using Microsoft.EntityFrameworkCore;
using Users.Application.Common.Interfaces.Repositories;
using Users.Domain.Entities;

namespace Users.Infrastructure.Persistence.Repositories;

public sealed class EmailVerificationTokenRepository(UsersDbContext dbContext) : IEmailVerificationTokenRepository
{
    public async Task<EmailVerificationToken?> GetByTokenHashAsync(
        string tokenHash,
        CancellationToken cancellationToken = default)
    {
        return await dbContext.EmailVerificationTokens
            .Include(t => t.User)
            .ThenInclude(u => u!.Role)
            .FirstOrDefaultAsync(t => t.TokenHash == tokenHash, cancellationToken);
    }

    public async Task AddAsync(EmailVerificationToken token, CancellationToken cancellationToken = default)
    {
        await dbContext.EmailVerificationTokens.AddAsync(token, cancellationToken);
    }

    public async Task InvalidateAllForUserAsync(
        Guid userId,
        DateTime utcNow,
        CancellationToken cancellationToken = default)
    {
        await dbContext.EmailVerificationTokens
            .Where(t => t.UserId == userId && t.UsedAtUtc == null)
            .ExecuteUpdateAsync(
                setters => setters
                    .SetProperty(t => t.UsedAtUtc, utcNow)
                    .SetProperty(t => t.UpdatedAtUtc, utcNow),
                cancellationToken);
    }

    public async Task DeleteExpiredAsync(DateTime cutoffUtc, CancellationToken cancellationToken = default)
    {
        await dbContext.EmailVerificationTokens
            .Where(t => t.ExpiresAtUtc < cutoffUtc)
            .ExecuteDeleteAsync(cancellationToken);
    }
}
