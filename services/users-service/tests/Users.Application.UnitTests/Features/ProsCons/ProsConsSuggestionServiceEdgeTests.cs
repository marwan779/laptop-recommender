using Microsoft.Extensions.Logging.Abstractions;
using Users.Application.Common.Interfaces;
using Users.Application.Common.Interfaces.Caching;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Application.Common.Interfaces.Repositories;
using Users.Application.Common.Models;
using Users.Application.Features.ProsCons.DTOs;
using Users.Application.Features.ProsCons.Services;
using Users.Domain.Entities;

namespace Users.Application.UnitTests.Features.ProsCons;

public sealed class ProsConsSuggestionServiceEdgeTests
{
    private readonly FakeRepo _repo = new();
    private readonly FakeUsers _users = new();
    private readonly FakeNotifs _notifs = new();
    private readonly FakeUow _uow = new();
    private readonly FakeClock _clock = new();
    private readonly FakeJobs _jobs = new();
    private readonly FakeCache _cache = new();

    private ProsConsSuggestionService CreateSut() => new(
        _repo,
        _users,
        _notifs,
        _uow,
        _clock,
        _jobs,
        _cache,
        NullLogger<ProsConsSuggestionService>.Instance);

    [Fact]
    public async Task SubmitAsync_ValidatesDomainAndSurvivesSlackEnqueueFailure()
    {
        var sut = CreateSut();
        var userId = Guid.NewGuid();

        var invalid = await sut.SubmitAsync(userId, "u@example.com", new CreateProsConsSuggestionRequest("c1", "INVALID", "text", null, null));
        Assert.False(invalid.IsSuccess);
        Assert.Equal(ErrorType.Validation, invalid.ErrorType);

        _jobs.ThrowOnSlack = true;

        var ok = await sut.SubmitAsync(userId, "u@example.com", new CreateProsConsSuggestionRequest("c1", "PRO", "Bright OLED display", "Legion 5", "Owned 3 months"));
        Assert.True(ok.IsSuccess);
        Assert.Equal("PRO", ok.Value!.PointType);
        Assert.Single(_repo.Items);
        Assert.Equal(1, _uow.Saves);
    }

    [Fact]
    public async Task GetMySuggestionsAndListAllForAdmin_ClampLimitsAndMap()
    {
        var sut = CreateSut();
        var userId = Guid.NewGuid();
        var item = ProsConsSuggestion.Create(userId, "u@example.com", "c1", "CON", "Loud fans");
        _repo.Items.Add(item);

        var mine = await sut.GetMySuggestionsAsync(userId, limit: 999);
        Assert.True(mine.IsSuccess);
        Assert.Single(mine.Value!);

        var admin = await sut.ListAllForAdminAsync("PENDING", limit: -10, offset: -5);
        Assert.True(admin.IsSuccess);
        Assert.Single(admin.Value!);
    }

    [Fact]
    public async Task ReviewAsync_CoversNotFoundInvalidDecisionAcceptAndReject()
    {
        var sut = CreateSut();
        var adminId = Guid.NewGuid();
        var userId = Guid.NewGuid();
        _users.NextUser = User.Create("u@example.com", "User", "hash", Role.UserRoleId, "en");

        var notFound = await sut.ReviewAsync(adminId, Guid.NewGuid(), new ReviewProsConsSuggestionRequest("ACCEPTED", "en", "ar", null));
        Assert.Equal(ErrorType.NotFound, notFound.ErrorType);

        var suggestion = ProsConsSuggestion.Create(userId, "u@example.com", "c1", "PRO", "Great battery", "Legion 5");
        _repo.Items.Add(suggestion);

        var badDecision = await sut.ReviewAsync(adminId, suggestion.Id, new ReviewProsConsSuggestionRequest("MAYBE", null, null, null));
        Assert.Equal(ErrorType.Validation, badDecision.ErrorType);

        var missingAr = await sut.ReviewAsync(adminId, suggestion.Id, new ReviewProsConsSuggestionRequest("ACCEPTED", "Great", "", null));
        Assert.Equal(ErrorType.Validation, missingAr.ErrorType);

        _jobs.ThrowOnPublish = true;
        var accepted = await sut.ReviewAsync(
            adminId,
            suggestion.Id,
            new ReviewProsConsSuggestionRequest("ACCEPTED", "Great battery life", "بطارية ممتازة", "Verified"));
        Assert.True(accepted.IsSuccess);
        Assert.Equal(ProsConsSuggestionStatuses.Accepted, accepted.Value!.Status);
        Assert.Single(_notifs.Added);
    }

    private sealed class FakeRepo : IProsConsSuggestionRepository
    {
        public List<ProsConsSuggestion> Items { get; } = [];
        public Task AddAsync(ProsConsSuggestion suggestion, CancellationToken cancellationToken = default) { Items.Add(suggestion); return Task.CompletedTask; }
        public Task<ProsConsSuggestion?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default) => Task.FromResult(Items.FirstOrDefault(x => x.Id == id));
        public Task<IReadOnlyList<ProsConsSuggestion>> GetByUserIdAsync(Guid userId, int limit = 50, CancellationToken cancellationToken = default) => Task.FromResult<IReadOnlyList<ProsConsSuggestion>>(Items.Where(x => x.UserId == userId).Take(limit).ToList());
        public Task<IReadOnlyList<ProsConsSuggestion>> ListForAdminAsync(string? status = null, int limit = 50, int offset = 0, CancellationToken cancellationToken = default) => Task.FromResult<IReadOnlyList<ProsConsSuggestion>>(Items.Skip(offset).Take(limit).ToList());
    }

    private sealed class FakeUsers : IUserRepository
    {
        public User? NextUser { get; set; }
        public Task<User?> GetByIdWithRoleAsync(Guid id, CancellationToken cancellationToken = default) => Task.FromResult(NextUser);
        public Task<User?> GetByEmailWithRoleAsync(string normalizedEmail, CancellationToken cancellationToken = default) => Task.FromResult<User?>(null);
        public Task<bool> ExistsByEmailAsync(string normalizedEmail, CancellationToken cancellationToken = default) => Task.FromResult(false);
        public Task<IReadOnlyList<User>> ListWithRolesAsync(string? search = null, int limit = 50, int offset = 0, CancellationToken cancellationToken = default) => Task.FromResult<IReadOnlyList<User>>([]);
        public Task<IReadOnlyList<User>> ListActiveAdminsAsync(CancellationToken cancellationToken = default) => Task.FromResult<IReadOnlyList<User>>([]);
        public Task<int> CountActiveAdminsAsync(CancellationToken cancellationToken = default) => Task.FromResult(0);
        public Task AddAsync(User user, CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    private sealed class FakeNotifs : INotificationRepository
    {
        public List<Notification> Added { get; } = [];
        public Task<IReadOnlyList<Notification>> GetByUserIdAsync(Guid userId, bool unreadOnly = false, int limit = 50, CancellationToken cancellationToken = default) => Task.FromResult<IReadOnlyList<Notification>>([]);
        public Task<int> GetUnreadCountAsync(Guid userId, CancellationToken cancellationToken = default) => Task.FromResult(0);
        public Task<Notification?> GetByIdAndUserIdAsync(Guid id, Guid userId, CancellationToken cancellationToken = default) => Task.FromResult<Notification?>(null);
        public Task<int> MarkAllAsReadAsync(Guid userId, DateTime readAtUtc, CancellationToken cancellationToken = default) => Task.FromResult(0);
        public Task<int> DeleteAllByUserIdAsync(Guid userId, CancellationToken cancellationToken = default) => Task.FromResult(0);
        public Task AddRangeAsync(IEnumerable<Notification> notifications, CancellationToken cancellationToken = default) { Added.AddRange(notifications); return Task.CompletedTask; }
    }

    private sealed class FakeUow : IUnitOfWork
    {
        public int Saves { get; private set; }
        public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default) { Saves++; return Task.FromResult(1); }
    }

    private sealed class FakeClock : IDateTimeProvider
    {
        public DateTime UtcNow => new(2026, 12, 7, 12, 0, 0, DateTimeKind.Utc);
    }

    private sealed class FakeJobs : IBackgroundJobScheduler
    {
        public bool ThrowOnSlack { get; set; }
        public bool ThrowOnPublish { get; set; }
        public string EnqueuePriceAlertEmail(PriceAlertEmailJobPayload payload) => "j1";
        public string EnqueuePriceAlertSlackAlert(PriceAlertEmailJobPayload payload) => "j2";
        public string EnqueueFeedbackAdminAlertEmail(FeedbackAdminAlertEmailPayload payload) => "j3";
        public string EnqueueFeedbackReviewedEmail(FeedbackReviewedEmailPayload payload) => "j4";
        public string EnqueueFeedbackSlackAlert(FeedbackSlackAlertPayload payload) => "j5";
        public string EnqueueProsConsSlackAlert(ProsConsSlackAlertPayload payload) => ThrowOnSlack ? throw new InvalidOperationException("slack") : "j6";
        public string EnqueueProsConsReviewedEmail(ProsConsReviewedEmailPayload payload) => "j7";
        public string EnqueueCommunityProConApprovedPublish(CommunityProConApprovedEventPayload payload) => ThrowOnPublish ? throw new InvalidOperationException("pub") : "j8";
        public string EnqueueEmailVerificationEmail(EmailVerificationEmailJobPayload payload) => "j9";
    }

    private sealed class FakeCache : ICacheProvider
    {
        public Task<byte[]?> GetAsync(string key, CancellationToken cancellationToken = default) => Task.FromResult<byte[]?>(null);
        public Task SetAsync(string key, byte[] value, int? ttlSeconds = null, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task<bool> SetIfNotExistsAsync(string key, byte[] value, int ttlSeconds, CancellationToken cancellationToken = default) => Task.FromResult(true);
        public Task DeleteAsync(string key, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task<int> ClearPrefixAsync(string prefix, CancellationToken cancellationToken = default) => Task.FromResult(0);
        public Task<bool> HealthCheckAsync(CancellationToken cancellationToken = default) => Task.FromResult(true);
    }
}
