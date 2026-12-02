using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Users.Application.Features.ProsCons.DTOs;
using Users.Application.Features.ProsCons.Services;

namespace Users.Api.Areas.Users.Controllers;

[Authorize]
[Route("api/v1/users/pros-cons-suggestions")]
public sealed class ProsConsSuggestionsController(
    IProsConsSuggestionService suggestionService) : UsersBaseController
{
    [HttpPost]
    [ProducesResponseType(typeof(ProsConsSuggestionResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Submit(
        [FromBody] CreateProsConsSuggestionRequest request,
        CancellationToken cancellationToken)
    {
        var userId = GetCurrentUserId();
        var email = User.FindFirstValue(ClaimTypes.Email) ?? User.FindFirstValue("email");
        if (userId is null || string.IsNullOrWhiteSpace(email))
        {
            return Unauthorized();
        }

        var result = await suggestionService.SubmitAsync(userId.Value, email, request, cancellationToken);
        return ToActionResult(result);
    }

    [HttpGet("mine")]
    [ProducesResponseType(typeof(IReadOnlyList<ProsConsSuggestionResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetMine(
        [FromQuery] int limit = 50,
        CancellationToken cancellationToken = default)
    {
        var userId = GetCurrentUserId();
        if (userId is null)
        {
            return Unauthorized();
        }

        var result = await suggestionService.GetMySuggestionsAsync(userId.Value, limit, cancellationToken);
        return ToActionResult(result);
    }
}
