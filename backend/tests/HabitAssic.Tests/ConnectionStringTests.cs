using HabitAssic.Api.Data;

using Npgsql;

namespace HabitAssic.Tests;

/// <summary>DATABASE_URL accepts Prisma/libpq URLs (Supabase, Neon) and plain Npgsql strings.</summary>
public class ConnectionStringTests
{
    private static NpgsqlConnectionStringBuilder Parse(string value) => new(ConnectionStrings.ToNpgsql(value));

    [Fact]
    public void Neon_url_keeps_tls_and_channel_binding_required()
    {
        var b = Parse("postgresql://habit_owner:p%40ss@ep-cool-1.ap-southeast-1.aws.neon.tech/habit_assic?sslmode=require&channel_binding=require");
        Assert.Equal("ep-cool-1.ap-southeast-1.aws.neon.tech", b.Host);
        Assert.Equal(5432, b.Port);
        Assert.Equal("habit_assic", b.Database);
        Assert.Equal("habit_owner", b.Username);
        Assert.Equal("p@ss", b.Password);
        Assert.Equal(SslMode.Require, b.SslMode);
        Assert.Equal(ChannelBinding.Require, b.ChannelBinding);
        Assert.False(b.NoResetOnClose);
    }

    [Theory]
    [InlineData("postgresql://u:p@ep-cool-1-pooler.ap-southeast-1.aws.neon.tech/habit_assic?sslmode=require")]
    [InlineData("postgresql://u:p@ep-cool-1-pooler.ap-southeast-1.aws.neon.tech/habit_assic")]
    [InlineData("Host=ep-cool-1-pooler.ap-southeast-1.aws.neon.tech;Database=habit_assic;Username=u;Password=p")]
    public void Neon_pooler_endpoint_gets_transaction_pooler_rules_and_tls(string value)
    {
        var b = Parse(value);
        Assert.Equal(0, b.MaxAutoPrepare);
        Assert.True(b.NoResetOnClose);
        Assert.Equal(SslMode.Require, b.SslMode);
    }

    [Fact]
    public void Supabase_pooler_url_disables_prepared_statements_and_limits_the_pool()
    {
        var b = Parse("postgresql://postgres.ref:pw@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=5");
        Assert.Equal(6543, b.Port);
        Assert.Equal(0, b.MaxAutoPrepare);
        Assert.True(b.NoResetOnClose);
        Assert.Equal(5, b.MaxPoolSize);
        Assert.Equal(SslMode.Require, b.SslMode);
    }

    [Fact]
    public void Plain_npgsql_string_is_kept()
    {
        var b = Parse("Host=ep-x.neon.tech;Database=habit_assic;Username=u;Password=p;SSL Mode=Require;Maximum Pool Size=5");
        Assert.Equal("ep-x.neon.tech", b.Host);
        Assert.Equal(SslMode.Require, b.SslMode);
        Assert.Equal(5, b.MaxPoolSize);
    }

    [Theory]
    [InlineData("postgresql://u:p@localhost:5432/db")]
    [InlineData("Host=localhost;Database=db;Username=u;Password=p")]
    public void Gss_negotiation_is_off_by_default(string value) =>
        Assert.Equal(GssEncryptionMode.Disable, Parse(value).GssEncryptionMode);

    [Fact]
    public void Explicit_gss_setting_wins() =>
        Assert.Equal(GssEncryptionMode.Require,
            Parse("Host=localhost;Database=db;Username=u;Password=p;Gss Encryption Mode=Require").GssEncryptionMode);
}
