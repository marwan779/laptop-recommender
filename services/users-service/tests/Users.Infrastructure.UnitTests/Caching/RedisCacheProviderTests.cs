using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using NSubstitute;
using NSubstitute.ExceptionExtensions;
using StackExchange.Redis;
using Users.Infrastructure.Caching;

namespace Users.Infrastructure.UnitTests.Caching;

public sealed class RedisCacheProviderEdgeTests
{
    [Fact]
    public async Task NullMultiplexer_ReturnsSafeDefaultsWithoutThrowing()
    {
        var provider = new RedisCacheProvider(
            connectionMultiplexer: null,
            Options.Create(new CacheOptions { Enabled = true }),
            NullLogger<RedisCacheProvider>.Instance);

        Assert.Null(await provider.GetAsync("k1"));
        await provider.SetAsync("k1", [1, 2, 3], ttlSeconds: 60);
        await provider.DeleteAsync("k1");
        Assert.Equal(0, await provider.ClearPrefixAsync(""));
        Assert.Equal(0, await provider.ClearPrefixAsync("pref:"));
        Assert.False(await provider.HealthCheckAsync());
    }

    [Fact]
    public async Task MockedMultiplexer_HandlesSuccessAndRedisFailuresGracefully()
    {
        var mux = Substitute.For<IConnectionMultiplexer>();
        var db = Substitute.For<IDatabase>();
        mux.GetDatabase(Arg.Any<int>(), Arg.Any<object?>()).Returns(db);
        mux.GetServers().Returns([]);

        var provider = new RedisCacheProvider(
            mux,
            Options.Create(new CacheOptions { Enabled = true, ScanPageSize = 50 }),
            NullLogger<RedisCacheProvider>.Instance);

        db.PingAsync(Arg.Any<CommandFlags>()).Returns(TimeSpan.FromMilliseconds(1));
        Assert.True(await provider.HealthCheckAsync());
        Assert.Equal(0, await provider.ClearPrefixAsync("users:"));

        // Simulate Redis timeout failure across all operations
        db.StringGetAsync(Arg.Any<RedisKey>(), Arg.Any<CommandFlags>())
            .ThrowsAsync(new TimeoutException("redis timeout"));
        db.StringSetAsync(Arg.Any<RedisKey>(), Arg.Any<RedisValue>(), Arg.Any<TimeSpan?>(), Arg.Any<When>(), Arg.Any<CommandFlags>())
            .ThrowsAsync(new TimeoutException("redis timeout"));
        db.KeyDeleteAsync(Arg.Any<RedisKey>(), Arg.Any<CommandFlags>())
            .ThrowsAsync(new TimeoutException("redis timeout"));
        db.PingAsync(Arg.Any<CommandFlags>())
            .ThrowsAsync(new TimeoutException("redis timeout"));

        Assert.Null(await provider.GetAsync("k1"));
        await provider.SetAsync("k1", [1, 2], ttlSeconds: 30);
        await provider.DeleteAsync("k1");
        Assert.False(await provider.HealthCheckAsync());
    }
}
