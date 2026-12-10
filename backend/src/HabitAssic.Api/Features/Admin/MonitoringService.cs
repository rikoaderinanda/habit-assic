using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;
using HabitAssic.Api.Domain.Rules;
using HabitAssic.Api.Features.Shared;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Features.Admin;

public sealed record SessionReport(UserDto Member, Reading? Reading, string? Notes, DateTime ReportedAt);

public sealed record SessionPoint(DateOnly Date, int Members, int Hadir, int Ayat);

public sealed record TodayOverview(
    int TotalMembers,
    int Reported,
    int NotReported,
    int Jamaah,
    int Sendiri,
    IReadOnlyList<UserDto> PendingMembers,
    IReadOnlyList<DailyPoint> Trend);

public sealed record TadarusSessionOverview(
    DateOnly? Session, // latest scheduled day on or before today
    DateOnly? NextSession, // next scheduled day after today (while the program is open)
    int TotalMembers,
    IReadOnlyList<SessionReport> Reported,
    IReadOnlyList<UserDto> PendingMembers,
    int TotalAyahs,
    IReadOnlyList<SessionPoint> Recent); // up to the last 8 sessions, oldest first

/// <summary>
/// Admin numbers for one group: its program and its current members. Computed in the app (one query for
/// members, one for the activities) so they share the exact rules of the member pages. Comfortable for a
/// few thousand members (BR-11: active members with role USER only). The group comes from the program.
/// </summary>
public sealed class MonitoringService(AppDbContext db, IAppClock clock)
{
    private async Task<List<MemberInfo>> MembersAsync(Guid groupId, bool active, string? search = null)
    {
        // Only members (role USER) are monitored: the group's admins and super users run it, they are not in it.
        var query = db.Users.AsNoTracking().Where(u => u.GroupId == groupId && u.IsActive == active && u.Role == Role.User);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = $"%{EscapeLike(search.Trim())}%";
            query = query.Where(u => EF.Functions.ILike(u.Name ?? "", pattern, "\\") || EF.Functions.ILike(u.Email, pattern, "\\"));
        }
        var users = await query.ToListAsync();
        return users.Select(MemberInfo.From).ToList();
    }

    /// <summary>Monitoring covers group programs only; personal habits are never passed here.</summary>
    private static Guid GroupOf(HabitProgram program) =>
        program.GroupId ?? throw new InvalidOperationException("Monitoring covers group programs only.");

    private static string EscapeLike(string value) =>
        value.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");

    public async Task<List<MonitoringRow>> RowsAsync(HabitProgram program, MonthRef month, DateOnly today, string? search = null, bool active = true)
    {
        var members = await MembersAsync(GroupOf(program), active, search);
        if (members.Count == 0) return [];

        var ids = members.Select(m => m.Id).ToList();
        var activities = await db.Activities.AsNoTracking()
            .Where(a => a.ProgramId == program.Id && a.Date >= month.FirstDay && a.Date < month.End && ids.Contains(a.UserId))
            .Select(a => new { a.UserId, a.Date, a.Status, a.SurahFrom, a.AyahFrom, a.SurahTo, a.AyahTo })
            .ToListAsync();

        return Monitoring.BuildRows(members,
            activities.Select(a => new MemberActivity(a.UserId, a.Date, a.Status, Reading.From(a.SurahFrom, a.AyahFrom, a.SurahTo, a.AyahTo))),
            month, today, program.Window, clock);
    }

    /// <summary>
    /// Participation per day of <paramref name="month"/> (up to today for the current month). Days outside the
    /// program's window or schedule have Members = 0.
    /// </summary>
    public async Task<List<DailyPoint>> MonthTrendAsync(HabitProgram program, MonthRef month, DateOnly today)
    {
        var last = month.LastDay < today ? month.LastDay : today;
        if (last < month.FirstDay) return [];
        var members = await MembersAsync(GroupOf(program), active: true);
        var activities = (await db.Activities.AsNoTracking()
            .Where(a => a.ProgramId == program.Id && a.Date >= month.FirstDay && a.Date <= last
                && a.User!.IsActive && a.User.GroupId == program.GroupId && a.User.Role == Role.User)
            .Select(a => new { a.UserId, a.Date, a.Status })
            .ToListAsync())
            .Select(a => new MemberActivity(a.UserId, a.Date, a.Status, null));
        var days = last.DayNumber - month.FirstDay.DayNumber + 1;
        return Monitoring.DailyParticipation(last, days, members, activities, program.Window, clock);
    }

    /// <summary>Admin dashboard for Shalat: today's numbers + the last 14 days.</summary>
    public async Task<TodayOverview> TodayAsync(HabitProgram program, DateOnly today)
    {
        const int trendDays = 14;
        var members = await MembersAsync(GroupOf(program), active: true);
        var from = today.AddDays(-(trendDays - 1));
        var activities = (await db.Activities.AsNoTracking()
            .Where(a => a.ProgramId == program.Id && a.Date >= from && a.Date <= today && a.User!.IsActive && a.User.GroupId == program.GroupId && a.User.Role == Role.User)
            .Select(a => new { a.UserId, a.Date, a.Status })
            .ToListAsync())
            .Select(a => new MemberActivity(a.UserId, a.Date, a.Status, null))
            .ToList();

        var reportedToday = activities.Where(a => a.Date == today).ToDictionary(a => a.UserId, a => a.Status);
        var jamaah = reportedToday.Values.Count(s => s == ActivityStatus.Jamaah);
        var pending = members.Where(m => !reportedToday.ContainsKey(m.Id)).ToList();
        pending.Sort(Monitoring.CompareNames);

        return new TodayOverview(
            members.Count,
            reportedToday.Count,
            pending.Count,
            jamaah,
            reportedToday.Count - jamaah,
            pending.Select(m => UserDto.From(m, clock)).ToList(),
            Monitoring.DailyParticipation(today, trendDays, members, activities, program.Window, clock));
    }

    /// <summary>Admin dashboard for Tadarus: the latest session (who read what) + recent sessions.</summary>
    public async Task<TadarusSessionOverview> TadarusAsync(HabitProgram program, DateOnly today)
    {
        const int recentCount = 8;
        var window = program.Window;
        var sessions = new List<DateOnly>();
        for (var cursor = today; sessions.Count < recentCount;)
        {
            if (window.LastScheduledDay(cursor) is not { } day) break;
            sessions.Add(day);
            cursor = day.AddDays(-1);
        }
        DateOnly? session = sessions.Count > 0 ? sessions[0] : null;
        var nextSession = window.NextOpenDay(today.AddDays(1));

        var members = await MembersAsync(GroupOf(program), active: true);
        var activities = sessions.Count == 0
            ? []
            : await db.Activities.AsNoTracking()
                .Where(a => a.ProgramId == program.Id && sessions.Contains(a.Date) && a.User!.IsActive && a.User.GroupId == program.GroupId && a.User.Role == Role.User)
                .Select(a => new { a.UserId, a.Date, a.Notes, a.CreatedAt, a.SurahFrom, a.AyahFrom, a.SurahTo, a.AyahTo })
                .ToListAsync();

        var joined = members.ToDictionary(m => m.Id, m => clock.DateOf(m.CreatedAt));
        List<MemberInfo> Eligible(DateOnly day) => members.Where(m => joined[m.Id] <= day).ToList();

        var recent = sessions.Select(day =>
        {
            var rows = activities.Where(a => a.Date == day).ToList();
            return new SessionPoint(day, Eligible(day).Count, rows.Count,
                rows.Sum(a => Reading.From(a.SurahFrom, a.AyahFrom, a.SurahTo, a.AyahTo)?.Length ?? 0));
        }).Reverse().ToList();

        if (session is not { } current)
            return new TadarusSessionOverview(null, nextSession, 0, [], [], 0, recent);

        var inSession = activities.Where(a => a.Date == current).ToDictionary(a => a.UserId);
        var sessionMembers = Eligible(current);
        // Anyone who reported counts, even if they "joined" after the session (clock skew at sign-up).
        var reported = members.Where(m => inSession.ContainsKey(m.Id)).ToList();
        reported.Sort(Monitoring.CompareNames);
        var reports = reported.Select(m =>
        {
            var a = inSession[m.Id];
            return new SessionReport(UserDto.From(m, clock), Reading.From(a.SurahFrom, a.AyahFrom, a.SurahTo, a.AyahTo), a.Notes, a.CreatedAt);
        }).ToList();
        var pending = sessionMembers.Where(m => !inSession.ContainsKey(m.Id)).ToList();
        pending.Sort(Monitoring.CompareNames);

        return new TadarusSessionOverview(
            current,
            nextSession,
            sessionMembers.Select(m => m.Id).Concat(inSession.Keys).Distinct().Count(),
            reports,
            pending.Select(m => UserDto.From(m, clock)).ToList(),
            reports.Sum(r => r.Reading?.Length ?? 0),
            recent);
    }
}
