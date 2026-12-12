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

public sealed class ProsConsSuggestionServiceTests
{
    private readonly FakeSuggestionRepo _repo = new();
    private readonly FakeUserRepo _userRepo = new();
    private readonly FakeNotificationRepo _notifRepo = new();
    private readonly FakeUnitOfWork _uow = new();
    private readonly FakeClock _clock = new();
    private readonly FakeScheduler _scheduler = new();
    private readonly FakeCache _cache = new();
    private readonly ProsConsSuggestionService _sut;

    public ProsConsSuggestionServiceTests()
    {
        _sut = new ProsConsSuggestionService(
            _repo,
            _userRepo,
            _notifRepo,
            _uow,
            _clock,
            _scheduler,
            _cache,
            NullLogger<ProsConsSuggestionService>.Instance);
    }

    [Fact]
    public async Task SubmitAsync_ValidSuggestion_SavesAndEnqueuesSlackAlert()
    {
        var userId = Guid.NewGuid();
        var result = await _sut.SubmitAsync(
            userId,
            "owner@example.com",
            new CreateProsConsSuggestionRequest(
                "lenovo-loq-15",
                "PRO",
                "Quiet fans in balanced mode",
                "Lenovo LOQ 15",
                "Owned 4 months"));

        Assert.True(result.IsSuccess);
        Assert.Equal("PENDING", result.Value!.Status);
        var slack = Assert.Single(_scheduler.SlackAlerts);
        Assert.Equal("PRO", slack.PointType);
        Assert.Equal("owner@example.com", slack.SubmitterEmail);
    }

    [Fact]
    public async Task ReviewAsync_AcceptedWithoutEditedTexts_ReturnsValidationFailure()
    {
        var suggestion = ProsConsSuggestion.Create(
            Guid.NewGuid(),
            "owner@example.com",
            "lenovo-loq-15",
            "PRO",
            "good battery");
        _repo.Items.Add(suggestion);

        var result = await _sut.ReviewAsync(
            Guid.NewGuid(),
            suggestion.Id,
            new ReviewProsConsSuggestionRequest("ACCEPTED", "", ""));

        Assert.True(result.IsFailure);
        Assert.Equal(ErrorType.Validation, result.ErrorType);
        Assert.Empty(_scheduler.PublishedEvents);
    }

    [Fact]
    public async Task ReviewAsync_Accepted_PublishesRabbitMqEventAndSendsUserEmail()
    {
        var user = User.Create("owner@example.com", "Owner", "hash", Role.UserRoleId, "en");
        _userRepo.Users.Add(user);
        var suggestion = ProsConsSuggestion.Create(
            user.Id,
            user.Email,
            "lenovo-loq-15",
            "PRO",
            "good battery",
            "Lenovo LOQ 15");
        _repo.Items.Add(suggestion);

        var result = await _sut.ReviewAsync(
            Guid.NewGuid(),
            suggestion.Id,
            new ReviewProsConsSuggestionRequest(
                "ACCEPTED",
                "Reliable battery life during light office work",
                "عمر بطارية موثوق أثناء العمل المكتبي الخفيف",
                "Thanks!"));

        Assert.True(result.IsSuccess);
        Assert.Equal("ACCEPTED", result.Value!.Status);
        var mq = Assert.Single(_scheduler.PublishedEvents);
        Assert.Equal(suggestion.Id, mq.SuggestionId);
        Assert.Equal("PRO", mq.PointType);
        Assert.Single(_notifRepo.Items);
        var email = Assert.Single(_scheduler.ReviewedEmails);
        Assert.Equal(user.Email, email.ToEmail);
        Assert.Equal("ACCEPTED", email.Status);
    }

    [Fact]
    public async Task ReviewAsync_Rejected_DoesNotPublishRabbitMqButSendsUserEmail()
    {
        var user = User.Create("owner@example.com", "Owner", "hash", Role.UserRoleId, "en");
        _userRepo.Users.Add(user);
        var suggestion = ProsConsSuggestion.Create(
            user.Id,
            user.Email,
            "lenovo-loq-15",
            "CON",
            "not enough rgb");
        _repo.Items.Add(suggestion);

        var result = await _sut.ReviewAsync(
            Guid.NewGuid(),
            suggestion.Id,
            new ReviewProsConsSuggestionRequest("REJECTED", null, null, "Subjective preference"));

        Assert.True(result.IsSuccess);
        Assert.Equal("REJECTED", result.Value!.Status);
        Assert.Empty(_scheduler.PublishedEvents);
        Assert.Single(_notifRepo.Items);
        var email = Assert.Single(_scheduler.ReviewedEmails);
        Assert.Equal("REJECTED", email.Status);
        Assert.Equal("Subjective preference", email.AdminNotes);
    }

    private sealed class FakeSuggestionRepo : IProsConsSuggestionRepository
    {
        public List<ProsConsSuggestion> Items { get; } = [];
        public Task AddAsync(ProsConsSuggestion suggestion, CancellationToken cancellationToken = default)
        {
            Items.Add(suggestion);
            return Task.CompletedTask;
        }
        public Task<ProsConsSuggestion?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
            => Task.FromResult(Items.FirstOrDefault(x => x.Id == id));
        public Task<IReadOnlyList<ProsConsSuggestion>> GetByUserIdAsync(Guid userId, int limit = 50, CancellationToken cancellationToken = default)
            => Task.FromResult<IReadOnlyList<ProsConsSuggestion>>(Items.Where(x => x.UserId == userId).Take(limit).ToList());
        public Task<IReadOnlyList<ProsConsSuggestion>> ListForAdminAsync(string? status = null, int limit = 50, int offset = 0, CancellationToken cancellationToken = default)
            => Task.FromResult<IReadOnlyList<ProsConsSuggestion>>(Items.Skip(offset).Take(limit).ToList());
    }

    private sealed class FakeUserRepo : IUserRepository
    {
        public List<User> Users { get; } = [];
        public Task<User?> GetByIdWithRoleAsync(Guid id, CancellationToken cancellationToken = default) => Task.FromResult(Users.FirstOrDefault(u => u.Id == id));
        public Task<User?> GetByEmailWithRoleAsync(string normalizedEmail, CancellationToken cancellationToken = default) => Task.FromResult(Users.FirstOrDefault(u => u.Email == normalizedEmail));
        public Task<bool> ExistsByEmailAsync(string normalizedEmail, CancellationToken cancellationToken = default) => Task.FromResult(Users.Any(u => u.Email == normalizedEmail));
        public Task<IReadOnlyList<User>> ListWithRolesAsync(string? search = null, int limit = 50, int offset = 0, CancellationToken cancellationToken = default) => Task.FromResult<IReadOnlyList<User>>(Users);
        public Task<IReadOnlyList<User>> ListActiveAdminsAsync(CancellationToken cancellationToken = default) => Task.FromResult<IReadOnlyList<User>>([]);
        public Task<int> CountActiveAdminsAsync(CancellationToken cancellationToken = default) => Task.FromResult(0);
        public Task AddAsync(User user, CancellationToken cancellationToken = default) { Users.Add(user); return Task.CompletedTask; }
    }

    private sealed class FakeNotificationRepo : INotificationRepository
    {
        public List<Notification> Items { get; } = [];
        public Task<IReadOnlyList<Notification>> GetByUserIdAsync(Guid userId, bool unreadOnly = false, int limit = 50, CancellationToken cancellationToken = default) => Task.FromResult<IReadOnlyList<Notification>>([]);
        public Task<int> GetUnreadCountAsync(Guid userId, CancellationToken cancellationToken = default) => Task.FromResult(0);
        public Task<Notification?> GetByIdAndUserIdAsync(Guid id, Guid userId, CancellationToken cancellationToken = default) => Task.FromResult<Notification?>(null);
        public Task<int> MarkAllAsReadAsync(Guid userId, DateTime readAtUtc, CancellationToken cancellationToken = default) => Task.FromResult(0);
        public Task<int> DeleteAllByUserIdAsync(Guid userId, CancellationToken cancellationToken = default) => Task.FromResult(0);
        public Task AddRangeAsync(IEnumerable<Notification> notifications, CancellationToken cancellationToken = default)
        {
            Items.AddRange(notifications);
            return Task.CompletedTask;
        }
    }

    private sealed class FakeUnitOfWork : IUnitOfWork
    {
        public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default) => Task.FromResult(1);
    }

    private sealed class FakeClock : IDateTimeProvider
    {
        public DateTime UtcNow => new(2026, 12, 2, 10, 0, 0, DateTimeKind.Utc);
    }

    private sealed class FakeCache : ICacheProvider
    {
        public Task<byte[]?> GetAsync(string key, CancellationToken cancellationToken = default) => Task.FromResult<byte[]?>(null);
        public Task SetAsync(string key, byte[] value, int? ttlSeconds = null, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task<bool> SetIfNotExistsAsync(string key, byte[] value, int ttlSeconds, CancellationToken cancellationToken = default) => Task.FromResult(true);
        public Task DeleteAsync(string key, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task<int> ClearPrefixAsync(string prefix, CancellationToken cancellationToken = default) => Task.FromResult(1);
        public Task<bool> HealthCheckAsync(CancellationToken cancellationToken = default) => Task.FromResult(true);
    }

    private sealed class FakeScheduler : IBackgroundJobScheduler
    {
        public List<ProsConsSlackAlertPayload> SlackAlerts { get; } = [];
        public List<ProsConsReviewedEmailPayload> ReviewedEmails { get; } = [];
        public List<CommunityProConApprovedEventPayload> PublishedEvents { get; } = [];

        public string EnqueuePriceAlertEmail(PriceAlertEmailJobPayload payload) => "j1";
        public string EnqueuePriceAlertSlackAlert(PriceAlertEmailJobPayload payload) => "j2";
        public string EnqueueFeedbackAdminAlertEmail(FeedbackAdminAlertEmailPayload payload) => "j3";
        public string EnqueueFeedbackReviewedEmail(FeedbackReviewedEmailPayload payload) => "j4";
        public string EnqueueFeedbackSlackAlert(FeedbackSlackAlertPayload payload) => "j5";
        public string EnqueueProsConsSlackAlert(ProsConsSlackAlertPayload payload) { SlackAlerts.Add(payload); return "j6"; }
        public string EnqueueProsConsReviewedEmail(ProsConsReviewedEmailPayload payload) { ReviewedEmails.Add(payload); return "j7"; }
        public string EnqueueCommunityProConApprovedPublish(CommunityProConApprovedEventPayload payload) { PublishedEvents.Add(payload); return "j8"; }
        public string EnqueueEmailVerificationEmail(EmailVerificationEmailJobPayload payload) => "j9";
    }
}
