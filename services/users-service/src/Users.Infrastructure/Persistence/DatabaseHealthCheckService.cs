using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces;

namespace Users.Infrastructure.Persistence;

public sealed class DatabaseHealthCheckService(
    UsersDbContext dbContext,
    ILogger<DatabaseHealthCheckService> logger) : IHealthCheckService
{
    public async Task<bool> CanConnectToDatabaseAsync(CancellationToken cancellationToken = default)
    {
        try
        {
            var canConnect = await dbContext.Database.CanConnectAsync(cancellationToken);
            if (!canConnect)
            {
                logger.LogWarning("Database connectivity check failed: CanConnectAsync returned false.");
            }

            return canConnect;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Database connectivity check failed with an exception.");
            return false;
        }
    }
}
