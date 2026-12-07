using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Users.Application.Common.Interfaces;
using Users.Application.Common.Interfaces.Jobs;
using Users.Application.Common.Interfaces.Messaging;
using Users.Application.Common.Interfaces.Repositories;
using Users.Application.Common.Interfaces.Security;
using Users.Infrastructure.Messaging;
using Users.Infrastructure.Persistence;

namespace Users.Infrastructure.UnitTests;

public sealed class DependencyInjectionAndDbContextTests
{
    [Fact]
    public void AddInfrastructure_ThrowsWhenDefaultConnectionMissing()
    {
        var services = new ServiceCollection();
        var config = new ConfigurationBuilder().Build();

        Assert.Throws<InvalidOperationException>(() => services.AddInfrastructure(config));
    }

    [Fact]
    public void AddInfrastructure_RegistersServicesAndBuildsFullEfModel()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = "Host=localhost;Database=users_test;Username=u;Password=p",
                ["AdminSeed:Enabled"] = "true",
                ["AdminSeed:Email"] = "admin@lappick.site",
                ["Jwt:SecretKey"] = "super-secret-jwt-key-at-least-32-chars-long!",
                ["GoogleAuth:ClientId"] = "client-123",
                ["EmailVerification:PublicBaseUrl"] = "https://lappick.site",
                ["EmailVerification:TokenExpiryMinutes"] = "45",
                ["Cache:Enabled"] = "false",
                ["Cache:RedisConnectionString"] = "redis://user:pass@localhost:6379/2",
                ["RabbitMq:Enabled"] = "false",
                ["RabbitMq:HostName"] = "rabbitmq",
                ["RabbitMq:Port"] = "5672",
                ["Hangfire:Enabled"] = "false",
            })
            .Build();

        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSingleton(NSubstitute.Substitute.For<Hangfire.IBackgroundJobClient>());
        services.AddInfrastructure(config);

        using var provider = services.BuildServiceProvider();
        using var scope = provider.CreateScope();

        Assert.NotNull(scope.ServiceProvider.GetRequiredService<IUserRepository>());
        Assert.NotNull(scope.ServiceProvider.GetRequiredService<IRoleRepository>());
        Assert.NotNull(scope.ServiceProvider.GetRequiredService<IWishlistRepository>());
        Assert.NotNull(scope.ServiceProvider.GetRequiredService<IBackgroundJobScheduler>());
        Assert.NotNull(scope.ServiceProvider.GetRequiredService<IJwtTokenGenerator>());
        Assert.NotNull(scope.ServiceProvider.GetRequiredService<IGoogleTokenVerifier>());
        Assert.NotNull(scope.ServiceProvider.GetRequiredService<IHealthCheckService>());

        var db = scope.ServiceProvider.GetRequiredService<UsersDbContext>();
        var entityTypes = db.Model.GetEntityTypes().Select(e => e.ClrType.Name).ToList();
        Assert.Contains("User", entityTypes);
        Assert.Contains("EmailVerificationToken", entityTypes);
        Assert.Contains("ProsConsSuggestion", entityTypes);
        Assert.Contains("FeedbackReport", entityTypes);
        Assert.Contains("WishlistItem", entityTypes);
        Assert.Contains("Notification", entityTypes);
        Assert.Contains("InboxMessage", entityTypes);
        Assert.Contains("RefreshToken", entityTypes);
        Assert.Contains("Role", entityTypes);
    }

    [Fact]
    public async Task RabbitMqPublishers_WhenDisabled_SkipCleanly()
    {
        var opts = Options.Create(new RabbitMqOptions { Enabled = false });

        var notifPub = new RabbitMqNotificationPublisher(opts, NullLogger<RabbitMqNotificationPublisher>.Instance);
        await notifPub.PublishEmailAsync(new SendEmailNotificationCommand("u@lappick.site", "Omar", "email_verification", new { a = 1 }));
        await notifPub.PublishSlackAsync(new SendSlackNotificationCommand("price_alert", new { a = 1 }));

        var pcPub = new RabbitMqCommunityProConPublisher(opts, NullLogger<RabbitMqCommunityProConPublisher>.Instance);
        await pcPub.PublishApprovedAsync(new CommunityProConApprovedEventPayload(
            Guid.NewGuid(), "lap-1", "PRO", "Good", "جيد"));
    }
}
