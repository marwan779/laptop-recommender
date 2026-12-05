using Users.Domain.Entities;

namespace Users.Application.Common.Interfaces.Repositories;

public interface IEmailVerificationTokenRepository
{
    Task<EmailVerificationToken?> GetByTokenHashAsync(string tokenHash, CancellationToken cancellationToken = default);
    Task AddAsync(EmailVerificationToken token, CancellationToken cancellationToken = default);
    Task InvalidateAllForUserAsync(Guid userId, DateTime utcNow, CancellationToken cancellationToken = default);
    Task DeleteExpiredAsync(DateTime cutoffUtc, CancellationToken cancellationToken = default);
}
