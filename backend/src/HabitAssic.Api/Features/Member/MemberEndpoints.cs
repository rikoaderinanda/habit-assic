using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;
using HabitAssic.Api.Domain.Rules;
using HabitAssic.Api.Features.Shared;
using HabitAssic.Api.Infrastructure;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Features.Member;

public static class MemberEndpoints
{
    public static void MapMemberEndpoints(this IEndpointRouteBuilder app)
    {
        // Works without a group: the SPA reads `group` to show the "join with an invite code" page.
        app.MapGet("/api/me", (CurrentUser current, IAppClock clock) =>
        {
            var user = current.Required;
            return new
            {
                User = UserDto.From(user, clock),
                Group = user.Group is { } g ? GroupDto.From(g) : null,
                Today = clock.Today,
                TimeZone = clock.TimeZone.Id,
            };
        }).RequireMember();

        // Statistik & Riwayat also cover personal habits, so they work without a group.
        app.MapGet("/api/me/overview", GetOverviewAsync).RequireMember();

        var api = app.MapGroup("/api").RequireGroupMember();

        api.MapGet("/home", GetHomeAsync);
        api.MapGet("/programs/active", GetActiveProgramsAsync);
        api.MapGet("/report/{slug}", GetReportAsync);
        api.MapPost("/activities", SubmitActivity.HandleAsync);
    }

    /// <summary>
    /// Beranda: today's state per active program, month summary + streak for the primary Shalat program,
    /// and who in the group has not reported yet today (so members can remind each other).
    /// </summary>
    private static async Task<IResult> GetHomeAsync(CurrentUser current, IAppClock clock, ProgramQueries programs, ActivityQueries activities, AppDbContext db)
    {
        var user = current.Required;
        var member = MemberInfo.From(user);
        var today = clock.Today;
        var active = await programs.ListActiveAsync(current.RequiredGroup.Id);
        var shalat = active.Where(p => p.Kind == ProgramKind.Shalat).ToList();
        var primary = shalat.FirstOrDefault();

        object? primaryCard = null;
        if (primary is not null)
        {
            var todayActivity = await activities.GetOnAsync(user.Id, primary.Id, today);
            var (stats, _) = await activities.MemberMonthAsync(member, primary, MonthRef.Of(today), today);
            var streak = await activities.JamaahStreakAsync(user.Id, primary.Id, today);
            primaryCard = new
            {
                Program = ProgramDto.From(primary),
                TodayActivity = todayActivity,
                IsOpenToday = primary.Window.IsOpenOn(today),
                Stats = StatsSummary.From(stats),
                Streak = streak,
            };
        }

        var tadarus = new List<object>();
        foreach (var program in active.Where(p => p.Kind == ProgramKind.Tadarus))
        {
            var window = program.Window;
            var isOpenToday = window.IsOpenOn(today);
            tadarus.Add(new
            {
                Program = ProgramDto.From(program),
                TodayActivity = await activities.GetOnAsync(user.Id, program.Id, today),
                IsOpenToday = isOpenToday,
                NextSession = isOpenToday ? today : window.NextOpenDay(today.AddDays(1)),
                Progress = TadarusRules.ComputeProgress(await activities.ListReadingsAsync(user.Id, program.Id)),
            });
        }

        var others = new List<object>();
        foreach (var program in shalat.Skip(1))
        {
            others.Add(new
            {
                Program = ProgramDto.From(program),
                TodayActivity = await activities.GetOnAsync(user.Id, program.Id, today),
                IsOpenToday = program.Window.IsOpenOn(today),
            });
        }

        var reminders = await RemindersAsync(current.RequiredGroup, active.Where(p => p.Window.IsOpenOn(today)).ToList(), today, user.Id, db, clock);

        return Results.Ok(new { Today = today, Group = GroupDto.From(current.RequiredGroup), Primary = primaryCard, Tadarus = tadarus, Others = others, Reminders = reminders });
    }

    /// <summary>
    /// Per program open today: the group's active members (role USER, as in monitoring) who have not reported yet (name + photo only,
    /// never anything from another group). Members who joined the app after today are not expected yet.
    /// </summary>
    private static async Task<List<object>> RemindersAsync(
        Group group, List<HabitProgram> openToday, DateOnly today, Guid selfId, AppDbContext db, IAppClock clock)
    {
        if (openToday.Count == 0) return [];
        var members = (await db.Users.AsNoTracking().Where(u => u.GroupId == group.Id && u.IsActive && u.Role == Role.User).ToListAsync())
            .Select(MemberInfo.From)
            .Where(m => clock.DateOf(m.CreatedAt) <= today)
            .ToList();
        members.Sort(Monitoring.CompareNames);

        var programIds = openToday.Select(p => p.Id).ToList();
        var reported = (await db.Activities.AsNoTracking()
                .Where(a => programIds.Contains(a.ProgramId) && a.Date == today)
                .Select(a => new { a.ProgramId, a.UserId })
                .ToListAsync())
            .ToLookup(a => a.ProgramId, a => a.UserId);

        return openToday.Select(program =>
        {
            var done = reported[program.Id].ToHashSet();
            var pending = members.Where(m => !done.Contains(m.Id)).ToList();
            return (object)new
            {
                Program = ProgramDto.From(program),
                Total = members.Count,
                Reported = members.Count - pending.Count,
                Pending = pending.Select(m => new { Member = UserDto.From(m, clock), IsSelf = m.Id == selfId }),
            };
        }).ToList();
    }

    /// <summary>"Lapor" tab: the active programs, with whether each one is open today.</summary>
    private static async Task<IResult> GetActiveProgramsAsync(CurrentUser current, IAppClock clock, ProgramQueries programs, ActivityQueries activities)
    {
        var today = clock.Today;
        var list = new List<object>();
        foreach (var p in await programs.ListActiveAsync(current.RequiredGroup.Id))
        {
            list.Add(new
            {
                Program = ProgramDto.From(p),
                IsOpenToday = p.Window.IsOpenOn(today),
                Reported = await activities.GetOnAsync(current.Required.Id, p.Id, today) is not null,
            });
        }
        return Results.Ok(new { Today = today, Programs = list });
    }

    private static async Task<IResult> GetReportAsync(string slug, CurrentUser current, IAppClock clock, ProgramQueries programs, ActivityQueries activities)
    {
        var program = await programs.BySlugAsync(current.RequiredGroup.Id, slug);
        if (program is null) return ApiError.NotFound("Program tidak ditemukan.");

        var user = current.Required;
        var today = clock.Today;
        var window = program.Window;
        var isTadarus = program.Kind == ProgramKind.Tadarus;
        var activity = await activities.GetOnAsync(user.Id, program.Id, today);
        var last = isTadarus ? await activities.LastReadingAsync(user.Id, program.Id) : null;

        // Active and in its window, just not a scheduled day (e.g. Tadarus on a Wednesday).
        var offSchedule = program.Active && window.IsInWindow(today) && !window.IsScheduledOn(today);
        var state = window.IsOpenOn(today) ? "OPEN" : offSchedule ? "OFF_SCHEDULE" : "CLOSED";

        return Results.Ok(new
        {
            Program = ProgramDto.From(program),
            Today = today,
            Activity = activity,
            State = state,
            NextDay = offSchedule ? window.NextOpenDay(today.AddDays(1)) : null,
            Last = last is { } l ? new { l.Date, l.Reading } : null,
            Start = last is { } x ? Quran.NextAyah(x.Reading) : new AyahRef(1, 1),
        });
    }

    /// <summary>
    /// Statistik & Riwayat: selected program + month, full per-day stats and program-specific extras. The group's
    /// programs (with an active group) and the member's own habits.
    /// </summary>
    private static async Task<IResult> GetOverviewAsync(string? program, string? month, string? from, string? to, CurrentUser current, IAppClock clock, ProgramQueries programs, ActivityQueries activities)
    {
        var user = current.Required;
        var member = MemberInfo.From(user);
        var today = clock.Today;
        var groupId = user.Group is { IsActive: true } g ? g.Id : (Guid?)null;
        var list = await programs.ListForUserAsync(user.Id, groupId);
        var selected = list.FirstOrDefault(p => p.Slug == program) ?? list.FirstOrDefault();

        var maxMonth = MonthRef.Of(today);
        var minMonth = MonthRef.Of(clock.DateOf(user.CreatedAt));
        var resolved = MonthRef.Resolve(to ?? month, maxMonth, minMonth);
        var months = MonthRef.Period(to is null ? null : from, resolved, minMonth);
        var view = new MonthView(resolved, minMonth, maxMonth, today);
        var programDtos = list.Select(ProgramDto.From).ToList();

        if (selected is null)
            return Results.Ok(new { Programs = programDtos, Program = (ProgramDto?)null, View = view });

        // A range sums its months; the per-month numbers feed the "per bulan" chart.
        var perMonth = new List<MonthlyStats>();
        var monthActivities = new List<ActivityView>();
        foreach (var m in months)
        {
            var (monthStats, inMonth) = await activities.MemberMonthAsync(member, selected, m, today);
            perMonth.Add(monthStats);
            monthActivities.AddRange(inMonth);
        }
        var stats = AttendanceStats.Combine(perMonth);
        var period = new
        {
            From = months[0],
            To = resolved,
            Months = months.Count,
            PerMonth = perMonth.Select(m => new
            {
                Stats = StatsSummary.From(m),
                Ayat = TadarusRules.SumAyahs(monthActivities.Where(a => MonthRef.Of(a.Date) == m.Month).Select(a => a.Reading)),
            }),
        };

        if (selected.Kind == ProgramKind.Tadarus)
        {
            var readings = await activities.ListReadingsAsync(user.Id, selected.Id);
            return Results.Ok(new
            {
                Programs = programDtos,
                Program = ProgramDto.From(selected),
                View = view,
                Period = period,
                Stats = stats,
                Tadarus = new
                {
                    MonthAyahs = TadarusRules.SumAyahs(monthActivities.Select(a => a.Reading)),
                    Progress = TadarusRules.ComputeProgress(readings),
                    Sessions = monthActivities.Where(a => a.Reading is not null)
                        .Select(a => new { a.Date, a.Reading, Ayat = a.Reading!.Value.Length }),
                },
            });
        }

        if (selected.Kind == ProgramKind.Habit)
        {
            var doneDays = await activities.DoneDaysAsync(user.Id, selected.Id, today);
            return Results.Ok(new
            {
                Programs = programDtos,
                Program = ProgramDto.From(selected),
                View = view,
                Period = period,
                Stats = stats,
                Habit = new
                {
                    Streak = selected.Active
                        ? AttendanceStats.HabitStreak(doneDays, selected.ScheduleDays, today, clock.DateOf(selected.CreatedAt))
                        : 0,
                },
            });
        }

        return Results.Ok(new
        {
            Programs = programDtos,
            Program = ProgramDto.From(selected),
            View = view,
            Period = period,
            Stats = stats,
            Shalat = new
            {
                Streak = await activities.JamaahStreakAsync(user.Id, selected.Id, today),
                Weekly = AttendanceStats.WeeklyBuckets(stats),
            },
        });
    }
}
