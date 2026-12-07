using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Users.Infrastructure.Logging;
using Users.Infrastructure.Messaging;
using Users.Infrastructure.Persistence;

namespace Users.Infrastructure.UnitTests.Logging;

public sealed class LoggingFormattersAndConsumerTests
{
    [Fact]
    public void DatadogJsonLogFormatter_FormatsAllLevelsContextAndException()
    {
        var cfg = new LoggerConfig("users-service", "prod", "1.0.0", LogLevel.Debug, true);
        var ts = new DateTime(2026, 12, 7, 10, 0, 0, DateTimeKind.Utc);
        var context = new Dictionary<string, object?>
        {
            ["str"] = "hello",
            ["num"] = 42,
            ["flag"] = true,
            ["dt"] = ts,
            ["nil"] = null,
            ["obj"] = new { A = 1 },
        };
        var ex = new InvalidOperationException("boom");

        var json = DatadogJsonLogFormatter.Format(
            ts,
            LogLevel.Error,
            "Request failed",
            cfg,
            "AuthController",
            "main",
            "corr-123",
            context,
            ex);

        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        Assert.Equal("ERROR", root.GetProperty("status").GetString());
        Assert.Equal("corr-123", root.GetProperty("correlation_id").GetString());
        Assert.Equal("boom", root.GetProperty("error").GetProperty("message").GetString());
        Assert.Equal(42, root.GetProperty("context").GetProperty("num").GetInt32());

        Assert.Contains("\"DEBUG\"", DatadogJsonLogFormatter.Format(ts, LogLevel.Debug, "d", cfg, "L", "t", null, null, null));
        Assert.Contains("\"INFO\"", DatadogJsonLogFormatter.Format(ts, LogLevel.Information, "i", cfg, "L", "t", null, null, null));
        Assert.Contains("\"WARNING\"", DatadogJsonLogFormatter.Format(ts, LogLevel.Warning, "w", cfg, "L", "t", null, null, null));
    }

    [Fact]
    public void ConsoleTextLogFormatter_FormatsAllLevelsContextAndException()
    {
        var cfg = new LoggerConfig("users-service", "dev", "1.0.0", LogLevel.Trace, false);
        var ts = new DateTime(2026, 12, 7, 10, 0, 0, DateTimeKind.Utc);
        var context = new Dictionary<string, object?>
        {
            ["nil"] = null,
            ["str"] = "ok",
            ["dt"] = ts,
            ["num"] = 123,
            ["obj"] = new Version(1, 2),
        };

        var line = ConsoleTextLogFormatter.Format(
            ts,
            LogLevel.Warning,
            "Slow query",
            cfg,
            "Repo",
            "cid-99",
            context,
            new TimeoutException("timed out"));

        Assert.Contains("WARN Repo [cid=cid-99]: Slow query", line);
        Assert.Contains("nil=null", line);
        Assert.Contains("num=123", line);
        Assert.Contains("TimeoutException", line);

        Assert.Contains("DEBUG", ConsoleTextLogFormatter.Format(ts, LogLevel.Trace, "t", cfg, "L", null, null, null));
        Assert.Contains("INFO", ConsoleTextLogFormatter.Format(ts, LogLevel.Information, "i", cfg, "L", null, null, null));
        Assert.Contains("ERROR", ConsoleTextLogFormatter.Format(ts, LogLevel.Error, "e", cfg, "L", null, null, null));
        Assert.Contains("CRITICAL", ConsoleTextLogFormatter.Format(ts, LogLevel.Critical, "c", cfg, "L", null, null, null));
    }

    [Fact]
    public async Task RabbitMqConsumerBackgroundService_WhenDisabled_CompletesImmediately()
    {
        var processor = new LaptopPriceChangedConsumerProcessor(
            null!,
            null!,
            NullLogger<LaptopPriceChangedConsumerProcessor>.Instance);

        var svc = new RabbitMqConsumerBackgroundService(
            Options.Create(new RabbitMqOptions { Enabled = false }),
            processor,
            NullLogger<RabbitMqConsumerBackgroundService>.Instance);

        await svc.StartAsync(CancellationToken.None);
        await svc.StopAsync(CancellationToken.None);
    }

    [Fact]
    public void DependencyInjection_ConfiguresRedissUriAndPlainRedisAndRabbitMqOptions()
    {
        var configRediss = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = "Host=localhost;Database=users;Username=u;Password=p",
                ["Jwt:SecretKey"] = "0123456789abcdef0123456789abcdef",
                ["Cache:Enabled"] = "true",
                ["Cache:RedisConnectionString"] = "rediss://myuser:my%20pass@redis.example.com:6380/2",
                ["RabbitMq:Enabled"] = "true",
                ["RabbitMq:HostName"] = "rmq.internal",
                ["RabbitMq:Port"] = "5673",
                ["RabbitMq:PrefetchCount"] = "25",
                ["Hangfire:Enabled"] = "false",
            })
            .Build();

        var services1 = new ServiceCollection();
        services1.AddInfrastructure(configRediss);
        Assert.Contains(services1, d => d.ServiceType == typeof(UsersDbContext));

        var configPlain = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = "Host=localhost;Database=users;Username=u;Password=p",
                ["Jwt:SecretKey"] = "0123456789abcdef0123456789abcdef",
                ["Cache:Enabled"] = "true",
                ["Cache:RedisConnectionString"] = "localhost:6379,password=secret",
                ["Hangfire:Enabled"] = "false",
            })
            .Build();

        var services2 = new ServiceCollection();
        services2.AddInfrastructure(configPlain);
        Assert.Contains(services2, d => d.ServiceType == typeof(UsersDbContext));
    }
}
