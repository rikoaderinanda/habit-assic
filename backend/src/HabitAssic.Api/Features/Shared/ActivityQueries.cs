using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;
using HabitAssic.Api.Domain.Rules;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Features.Shared;

public sealed class ActivityQueries(AppDbContext db, IAppClock clock)
{
    public async Task<ActivityView?> GetOnAsync(Guid userId, Guid programId, DateOnly date)
    {
        var a = await db.Activities.AsNoTracking()
            .FirstOrDefaultAsync(x => x.UserId == userId && x.ProgramId == programId && x.Date == date);
        return a is null ? null : ActivityView.From(a);
    }

    public async Task<List<ActivityView>> ListInMonthAsync(Guid userId, Guid programId, MonthRef month)
    {
        var rows = await db.Activities.AsNoTracking()
            .Where(x => x.UserId == userId && x.ProgramId == programId && x.Date >= month.FirstDay && x.Date < month.End)
            .OrderBy(x => x.Date)
            .ToListAsync();
        return rows.Select(ActivityView.From).ToList();
    }

    /// <summary>Monthly statistics for one member and program (BR-4 … BR-7, BR-13).</summary>
    public async Task<(MonthlyStats Stats, List<ActivityView> Activities)> MemberMonthAsync(
        MemberInfo member, HabitProgram program, MonthRef month, DateOnly today)
    {
        var activities = await ListInMonthAsync(member.Id, program.Id, month);
        var stats = AttendanceStats.Compute(month, today, activities, BoundsFor(member, program));
        return (stats, activities);
    }

    /// <summary>
    /// The days a member is expected to report: from their join date and the program start (a personal habit
    /// also from the day it was created — not missed before it existed) to the program end.
    /// </summary>
    public WindowBounds BoundsFor(MemberInfo member, HabitProgram program) =>
        new([clock.DateOf(member.CreatedAt), program.StartDate, program.IsPersonal ? clock.DateOf(program.CreatedAt) : null],
            [program.EndDate], program.ScheduleDays);

    /// <summary>The member's most recent Tadarus reading in a program (where to continue from).</summary>
    public async Task<(DateOnly Date, Reading Reading)?> LastReadingAsync(Guid userId, Guid programId)
    {
        var last = await db.Activities.AsNoTracking()
            .Where(x => x.UserId == userId && x.ProgramId == programId && x.SurahFrom != null)
            .OrderByDescending(x => x.Date)
            .FirstOrDefaultAsync();
        return last?.Reading is { } r ? (last.Date, r) : null;
    }

    /// <summary>Every reading a member has reported in a program, oldest first (for lifetime totals).</summary>
    public async Task<List<Reading>> ListReadingsAsync(Guid userId, Guid programId)
    {
        var rows = await db.Activities.AsNoTracking()
            .Where(x => x.UserId == userId && x.ProgramId == programId && x.SurahFrom != null)
            .OrderBy(x => x.Date)
            .Select(x => new { x.SurahFrom, x.AyahFrom, x.SurahTo, x.AyahTo })
            .ToListAsync();
        return rows.Select(x => Reading.From(x.SurahFrom, x.AyahFrom, x.SurahTo, x.AyahTo))
            .OfType<Reading>().ToList();
    }

    /// <summary>Days reported in a program over the last year (personal habit streaks).</summary>
    public Task<List<DateOnly>> DoneDaysAsync(Guid userId, Guid programId, DateOnly today)
    {
        var from = today.AddDays(-366);
        return db.Activities.AsNoTracking()
            .Where(x => x.UserId == userId && x.ProgramId == programId && x.Date >= from && x.Date <= today)
            .Select(x => x.Date)
            .ToListAsync();
    }

    /// <summary>Current consecutive-JAMAAH streak (looks back up to one year).</summary>
    public async Task<int> JamaahStreakAsync(Guid userId, Guid programId, DateOnly today)
    {
        var from = today.AddDays(-366);
        var rows = await db.Activities.AsNoTracking()
            .Where(x => x.UserId == userId && x.ProgramId == programId && x.Date >= from && x.Date <= today)
            .Select(x => new { x.Date, x.Status })
            .ToListAsync();
        return AttendanceStats.JamaahStreak(rows.Select(r => (r.Date, r.Status)), today);
    }
}
