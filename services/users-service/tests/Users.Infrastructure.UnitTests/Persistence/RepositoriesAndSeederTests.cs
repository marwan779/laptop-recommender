using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Users.Application.Common.Interfaces;
using Users.Application.Common.Interfaces.Security;
using Users.Domain.Entities;
using Users.Infrastructure.Persistence;
using Users.Infrastructure.Persistence.Repositories;
using Users.Infrastructure.Persistence.Seeding;
using Users.Infrastructure.Security;

namespace Users.Infrastructure.UnitTests.Persistence;

public sealed class RepositoriesAndSeederTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly UsersDbContext _db;

    public RepositoriesAndSeederTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();

        var options = new DbContextOptionsBuilder<UsersDbContext>()
            .UseSqlite(_connection)
            .Options;

        _db = new UsersDbContext(options);
        _db.Database.EnsureCreated();
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }

    private async Task SeedRolesAsync()
    {
        if (!await _db.Roles.AnyAsync())
        {
            var userRole = Role.Create("User", "Standard user", Role.UserRoleId);
            var adminRole = Role.Create("Admin", "Administrator", Role.AdminRoleId);
            await _db.Roles.AddRangeAsync(userRole, adminRole);
            await _db.SaveChangesAsync();
        }
    }

    [Fact]
    public async Task RoleRepository_QueriesByIdNameAndListsAll()
    {
        await SeedRolesAsync();
        var repo = new RoleRepository(_db);

        var byId = await repo.GetByIdAsync(Role.AdminRoleId);
        Assert.NotNull(byId);
        Assert.Equal("Admin", byId!.Name);

        var byName = await repo.GetByNameAsync("USER");
        Assert.NotNull(byName);
        Assert.Equal(Role.UserRoleId, byName!.Id);

        var all = await repo.ListAllAsync();
        Assert.Equal(2, all.Count);
        Assert.Equal(["Admin", "User"], all.Select(r => r.Name).ToArray());
    }

    [Fact]
    public async Task UserRepository_CrudSearchAndAdminQueriesWork()
    {
        await SeedRolesAsync();
        var repo = new UserRepository(_db);

        var u1 = User.Create("alice@example.com", "Alice Smith", "hash1", Role.UserRoleId, "en");
        var u2 = User.Create("admin@example.com", "Super Admin", "hash2", Role.AdminRoleId, "en");
        var u3 = User.Create("inactive-admin@example.com", "Old Admin", "hash3", Role.AdminRoleId, "ar");
        u3.Deactivate(DateTime.UtcNow);

        await repo.AddAsync(u1);
        await repo.AddAsync(u2);
        await repo.AddAsync(u3);
        await _db.SaveChangesAsync();

        Assert.True(await repo.ExistsByEmailAsync("alice@example.com"));
        Assert.False(await repo.ExistsByEmailAsync("missing@example.com"));

        var loadedById = await repo.GetByIdWithRoleAsync(u1.Id);
        Assert.Equal("User", loadedById?.Role?.Name);

        var loadedByEmail = await repo.GetByEmailWithRoleAsync("admin@example.com");
        Assert.Equal("Admin", loadedByEmail?.Role?.Name);

        var filtered = await repo.ListWithRolesAsync("alice", limit: 10, offset: -5);
        Assert.Single(filtered);
        Assert.Equal("alice@example.com", filtered[0].Email);

        var all = await repo.ListWithRolesAsync(null, limit: 500, offset: 0);
        Assert.Equal(3, all.Count);

        var activeAdmins = await repo.ListActiveAdminsAsync();
        Assert.Single(activeAdmins);
        Assert.Equal(u2.Id, activeAdmins[0].Id);
        Assert.Equal(1, await repo.CountActiveAdminsAsync());
    }

    [Fact]
    public async Task RefreshTokenAndEmailVerificationRepositories_WorkEndToEnd()
    {
        await SeedRolesAsync();
        var user = User.Create("tok@example.com", "Tok User", "hash", Role.UserRoleId, "en");
        await _db.Users.AddAsync(user);
        await _db.SaveChangesAsync();

        var rtRepo = new RefreshTokenRepository(_db);
        var now = new DateTime(2026, 12, 7, 10, 0, 0, DateTimeKind.Utc);
        var rt = RefreshToken.Create(user.Id, "rt-hash-1", now.AddDays(7));
        await rtRepo.AddAsync(rt);
        await _db.SaveChangesAsync();

        var foundRt = await rtRepo.GetByTokenHashAsync("rt-hash-1");
        Assert.NotNull(foundRt);
        Assert.Equal("User", foundRt!.User?.Role?.Name);

        await rtRepo.RevokeAllForUserAsync(user.Id, now);
        _db.ChangeTracker.Clear();
        var revokedRt = await rtRepo.GetByTokenHashAsync("rt-hash-1");
        Assert.Equal(now, revokedRt!.RevokedAtUtc);

        var evRepo = new EmailVerificationTokenRepository(_db);
        var activeEv = EmailVerificationToken.Create(user.Id, "ev-hash-active", now.AddHours(24));
        var expiredEv = EmailVerificationToken.Create(user.Id, "ev-hash-expired", now.AddHours(-2));
        await evRepo.AddAsync(activeEv);
        await evRepo.AddAsync(expiredEv);
        await _db.SaveChangesAsync();

        var foundEv = await evRepo.GetByTokenHashAsync("ev-hash-active");
        Assert.NotNull(foundEv);
        Assert.Equal("User", foundEv!.User?.Role?.Name);

        await evRepo.InvalidateAllForUserAsync(user.Id, now);
        await evRepo.DeleteExpiredAsync(now);
        _db.ChangeTracker.Clear();

        Assert.Null(await evRepo.GetByTokenHashAsync("ev-hash-expired"));
        var usedEv = await evRepo.GetByTokenHashAsync("ev-hash-active");
        Assert.Equal(now, usedEv!.UsedAtUtc);
    }

    [Fact]
    public async Task WishlistAndNotificationAndInboxRepositories_WorkEndToEnd()
    {
        await SeedRolesAsync();
        var activeUser = User.Create("wish@example.com", "Wisher", "h", Role.UserRoleId, "en");
        var inactiveUser = User.Create("off@example.com", "Off", "h", Role.UserRoleId, "en");
        inactiveUser.Deactivate(DateTime.UtcNow);
        await _db.Users.AddRangeAsync(activeUser, inactiveUser);
        await _db.SaveChangesAsync();

        var wishlistRepo = new WishlistRepository(_db);
        var w1 = WishlistItem.Create(activeUser.Id, "lenovo-legion-5", "Legion 5", 55000m);
        var w2 = WishlistItem.Create(inactiveUser.Id, "lenovo-legion-5", "Legion 5", 55000m);
        await wishlistRepo.AddAsync(w1);
        await wishlistRepo.AddAsync(w2);
        await _db.SaveChangesAsync();

        Assert.True(await wishlistRepo.ExistsAsync(activeUser.Id, "lenovo-legion-5"));
        Assert.Single(await wishlistRepo.GetByUserIdAsync(activeUser.Id));
        Assert.NotNull(await wishlistRepo.GetByUserAndCanonicalIdAsync(activeUser.Id, "lenovo-legion-5"));

        var subscribers = await wishlistRepo.GetSubscribersByCanonicalIdAsync("lenovo-legion-5");
        Assert.Single(subscribers);
        Assert.Equal(activeUser.Id, subscribers[0].UserId);

        wishlistRepo.Remove(w1);
        await _db.SaveChangesAsync();
        Assert.False(await wishlistRepo.ExistsAsync(activeUser.Id, "lenovo-legion-5"));

        var notifRepo = new NotificationRepository(_db);
        var n1 = Notification.Create(activeUser.Id, "lenovo-legion-5", "Legion 5", "Price dropped", "PRICE_DROP", 60000m, 55000m, "sigma");
        var n2 = Notification.Create(activeUser.Id, "asus-tuf", "ASUS TUF", "Price dropped", "PRICE_DROP", 50000m, 45000m, "elbadr");
        await notifRepo.AddRangeAsync([n1, n2]);
        await _db.SaveChangesAsync();

        Assert.Equal(2, await notifRepo.GetUnreadCountAsync(activeUser.Id));
        Assert.Equal(2, (await notifRepo.GetByUserIdAsync(activeUser.Id, unreadOnly: true)).Count);
        Assert.NotNull(await notifRepo.GetByIdAndUserIdAsync(n1.Id, activeUser.Id));

        var now = new DateTime(2026, 12, 7, 11, 0, 0, DateTimeKind.Utc);
        Assert.Equal(2, await notifRepo.MarkAllAsReadAsync(activeUser.Id, now));
        Assert.Equal(0, await notifRepo.GetUnreadCountAsync(activeUser.Id));
        Assert.Equal(2, await notifRepo.DeleteAllByUserIdAsync(activeUser.Id));

        var inboxRepo = new InboxRepository(_db);
        var msg = InboxMessage.Create("msg-1", "laptop.price_changed", DateTime.UtcNow);
        await inboxRepo.AddAsync(msg);
        await _db.SaveChangesAsync();
        Assert.True(await inboxRepo.ExistsAsync("msg-1"));
        Assert.False(await inboxRepo.ExistsAsync("msg-2"));
    }

    [Fact]
    public async Task FeedbackAndProsConsRepositories_FilterAndPaginate()
    {
        await SeedRolesAsync();
        var user = User.Create("fb@example.com", "FB", "h", Role.UserRoleId, "en");
        await _db.Users.AddAsync(user);
        await _db.SaveChangesAsync();

        var fbRepo = new FeedbackRepository(_db);
        var f1 = FeedbackReport.Create(user.Id, "fb@example.com", FeedbackCategories.WrongPrice, "Price off", "Desc", "c1");
        var f2 = FeedbackReport.Create(user.Id, "fb@example.com", FeedbackCategories.UiBug, "Layout", "Desc2", "c2");
        await fbRepo.AddAsync(f1);
        await fbRepo.AddAsync(f2);
        await _db.SaveChangesAsync();

        Assert.Equal(2, (await fbRepo.GetByUserIdAsync(user.Id)).Count);
        Assert.NotNull(await fbRepo.GetByIdAsync(f1.Id));
        var filteredFb = await fbRepo.ListAsync(FeedbackStatuses.Open, FeedbackCategories.WrongPrice);
        Assert.Single(filteredFb);

        var pcRepo = new ProsConsSuggestionRepository(_db);
        var p1 = ProsConsSuggestion.Create(user.Id, "c1", "Legion 5", ProsConsPointTypes.Pro, "Great screen", "شاشة ممتازة");
        await pcRepo.AddAsync(p1);
        await _db.SaveChangesAsync();

        Assert.NotNull(await pcRepo.GetByIdAsync(p1.Id));
        Assert.Single(await pcRepo.GetByUserIdAsync(user.Id));
        Assert.Single(await pcRepo.ListForAdminAsync(ProsConsSuggestionStatuses.Pending));
    }

    [Fact]
    public async Task DatabaseHealthCheckService_ReturnsTrueWhenConnectedAndFalseOnError()
    {
        var svc = new DatabaseHealthCheckService(_db, NullLogger<DatabaseHealthCheckService>.Instance);
        Assert.True(await svc.CanConnectToDatabaseAsync());

        _db.Dispose();
        Assert.False(await svc.CanConnectToDatabaseAsync());
    }

    [Fact]
    public async Task AdminSeederHostedService_CoversDisabledMissingEmailShortPasswordCreateAndPromote()
    {
        var services = new ServiceCollection();
        services.AddSingleton(_db);
        services.AddSingleton<IPasswordHasher, PasswordHasher>();
        services.AddSingleton<IDateTimeProvider>(new FixedClock(new DateTime(2026, 12, 7, 12, 0, 0, DateTimeKind.Utc)));
        using var sp = services.BuildServiceProvider();
        var scopeFactory = sp.GetRequiredService<IServiceScopeFactory>();

        // 1. Disabled
        var disabled = new AdminSeederHostedService(
            scopeFactory,
            Options.Create(new AdminSeedOptions { Enabled = false }),
            NullLogger<AdminSeederHostedService>.Instance);
        await disabled.StartAsync(CancellationToken.None);
        await disabled.StopAsync(CancellationToken.None);

        // 2. Empty email
        var noEmail = new AdminSeederHostedService(
            scopeFactory,
            Options.Create(new AdminSeedOptions { Enabled = true, Email = "   " }),
            NullLogger<AdminSeederHostedService>.Instance);
        await noEmail.StartAsync(CancellationToken.None);

        // 3. Short password still seeds roles
        var shortPw = new AdminSeederHostedService(
            scopeFactory,
            Options.Create(new AdminSeedOptions { Enabled = true, Email = "seed@example.com", Password = "short" }),
            NullLogger<AdminSeederHostedService>.Instance);
        await shortPw.StartAsync(CancellationToken.None);
        Assert.Equal(2, await _db.Roles.CountAsync());
        Assert.Equal(0, await _db.Users.CountAsync());

        // 4. Valid config creates new admin user
        var createSvc = new AdminSeederHostedService(
            scopeFactory,
            Options.Create(new AdminSeedOptions { Enabled = true, Email = "Admin@Example.com", Password = "StrongPassword123!", FullName = "Root Admin" }),
            NullLogger<AdminSeederHostedService>.Instance);
        await createSvc.StartAsync(CancellationToken.None);
        var created = await _db.Users.SingleAsync(u => u.Email == "admin@example.com");
        Assert.Equal(Role.AdminRoleId, created.RoleId);
        Assert.True(created.EmailVerified);

        // 5. Existing non-admin inactive/unverified user gets promoted
        var regular = User.Create("promote@example.com", "Reg", "h", Role.UserRoleId, "en");
        regular.Deactivate(DateTime.UtcNow);
        await _db.Users.AddAsync(regular);
        await _db.SaveChangesAsync();

        var promoteSvc = new AdminSeederHostedService(
            scopeFactory,
            Options.Create(new AdminSeedOptions { Enabled = true, Email = "promote@example.com", Password = "StrongPassword123!" }),
            NullLogger<AdminSeederHostedService>.Instance);
        await promoteSvc.StartAsync(CancellationToken.None);
        Assert.Equal(Role.AdminRoleId, regular.RoleId);
        Assert.True(regular.IsActive);
        Assert.True(regular.EmailVerified);
    }

    private sealed class FixedClock(DateTime utcNow) : IDateTimeProvider
    {
        public DateTime UtcNow => utcNow;
    }
}
