using HabitAssic.Api.Data;
using HabitAssic.Api.Infrastructure;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Tests;

/// <summary>
/// Read-only checks that the EF Core model matches the existing PostgreSQL schema (tables, columns,
/// enums, arrays, jsonb). Opt-in: set HABIT_DB_TESTS=1 with DATABASE_URL (env or the repository .env).
/// </summary>
public class DbMappingTests
{
    private static AppDbContext? TryCreate()
    {
        if (Environment.GetEnvironmentVariable("HABIT_DB_TESTS") != "1") return null;
        DotEnv.LoadNearest(AppContext.BaseDirectory, maxLevels: 8);
        var url = Environment.GetEnvironmentVariable("DATABASE_URL");
        if (string.IsNullOrWhiteSpace(url)) return null;
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(ConnectionStrings.ToNpgsql(url), AppDbContext.MapEnums)
            .Options;
        return new AppDbContext(options);
    }

    [Fact]
    public async Task Every_table_can_be_read_with_the_mapped_model()
    {
        await using var db = TryCreate();
        if (db is null) return; // no database configured: nothing to verify

        var programs = await db.Programs.AsNoTracking().ToListAsync();
        Assert.All(programs, p => Assert.All(p.ScheduleDays, d => Assert.InRange(d, 1, 7)));
        await db.Users.AsNoTracking().Take(5).ToListAsync();
        await db.Accounts.AsNoTracking().Take(5).ToListAsync();
        await db.Activities.AsNoTracking().OrderByDescending(a => a.Date).Take(20).ToListAsync();
        await db.Logs.AsNoTracking().OrderByDescending(l => l.CreatedAt).Take(20).ToListAsync();
        // Enum comparisons are translated to the PostgreSQL enum types.
        await db.Users.CountAsync(u => u.Role == Api.Domain.Role.Admin && u.IsActive);
        await db.Activities.CountAsync(a => a.Status == Api.Domain.ActivityStatus.Hadir);
        await db.Users.CountAsync(u => u.Role == Api.Domain.Role.SuperUser);
        await db.Groups.AsNoTracking().Include(g => g.Programs).Take(5).ToListAsync();
        await db.Users.AsNoTracking().Include(u => u.Group).Where(u => u.GroupId != null).Take(5).ToListAsync();
    }
}
