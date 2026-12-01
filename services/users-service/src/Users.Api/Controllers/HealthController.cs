using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using Users.Application.Common.Interfaces;

namespace Users.Api.Controllers;

[ApiController]
[Route("health")]
public sealed class HealthController(
    IHealthCheckService healthCheckService,
    ILogger<HealthController> logger) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        var dbHealthy = await healthCheckService.CanConnectToDatabaseAsync(cancellationToken);
        var payload = new
        {
            service = "users-service",
            status = dbHealthy ? "ok" : "degraded",
            database = dbHealthy ? "ok" : "unreachable",
        };

        if (!dbHealthy)
        {
            logger.LogWarning("Health check degraded: the users database is unreachable.");
            return StatusCode(StatusCodes.Status503ServiceUnavailable, payload);
        }

        return Ok(payload);
    }
}
