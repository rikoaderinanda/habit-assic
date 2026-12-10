using HabitAssic.Api.Domain;
using HabitAssic.Api.Domain.Rules;
using HabitAssic.Api.Features.Shared;
using HabitAssic.Api.Infrastructure;

namespace HabitAssic.Api.Features.Member;

public static class MemberEndpoints
{
    public static void MapMemberEndpoints(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api").RequireMember();

        api.MapGet("/me", (CurrentUser current, IAppClock clock) => new
        {
            User = UserDto.From(current.Required, clock),
            Today = clock.Today,
            TimeZone = clock.TimeZone.Id,
        });

        api.MapGet("/home", GetHomeAsync);
        api.MapGet("/programs/active", GetActiveProgramsAsync);
        api.MapGet("/report/{slug}", GetReportAsync);
        api.MapGet("/me/overview", GetOverviewAsync);
        api.MapPost("/activities", SubmitActivity.HandleAsync);
    }

    /// <summary>Beranda: today's state per active program, month summary + streak for the primary Shalat program.</summary>
    private static async Task<IResult> GetHomeAsync(CurrentUser current, IAppClock clock, ProgramQueries programs, ActivityQueries activities)
    {
        var user = current.Required;
        var member = MemberInfo.From(user);
        var today = clock.Today;
        var active = await programs.ListActiveAsync();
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

        return Results.Ok(new { Today = today, Primary = primaryCard, Tadarus = tadarus, Others = others });
    }

    /// <summary>"Lapor" tab: the active programs, with whether each one is open today.</summary>
    private static async Task<IResult> GetActiveProgramsAsync(CurrentUser current, IAppClock clock, ProgramQueries programs, ActivityQueries activities)
    {
        var today = clock.Today;
        var list = new List<object>();
        foreach (var p in await programs.ListActiveAsync())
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
        var program = await programs.BySlugAsync(slug);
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

    /// <summary>Statistik & Riwayat: selected program + month, full per-day stats and program-specific extras.</summary>
    private static async Task<IResult> GetOverviewAsync(string? program, string? month, CurrentUser current, IAppClock clock, ProgramQueries programs, ActivityQueries activities)
    {
        var user = current.Required;
        var member = MemberInfo.From(user);
        var today = clock.Today;
        var list = await programs.ListForUserAsync(user.Id);
        var selected = list.FirstOrDefault(p => p.Slug == program) ?? list.FirstOrDefault();

        var maxMonth = MonthRef.Of(today);
        var minMonth = MonthRef.Of(clock.DateOf(user.CreatedAt));
        var resolved = MonthRef.Resolve(month, maxMonth, minMonth);
        var view = new MonthView(resolved, minMonth, maxMonth, today);
        var programDtos = list.Select(ProgramDto.From).ToList();

        if (selected is null)
            return Results.Ok(new { Programs = programDtos, Program = (ProgramDto?)null, View = view });

        var (stats, monthActivities) = await activities.MemberMonthAsync(member, selected, resolved, today);

        if (selected.Kind == ProgramKind.Tadarus)
        {
            var readings = await activities.ListReadingsAsync(user.Id, selected.Id);
            return Results.Ok(new
            {
                Programs = programDtos,
                Program = ProgramDto.From(selected),
                View = view,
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

        return Results.Ok(new
        {
            Programs = programDtos,
            Program = ProgramDto.From(selected),
            View = view,
            Stats = stats,
            Shalat = new
            {
                Streak = await activities.JamaahStreakAsync(user.Id, selected.Id, today),
                Weekly = AttendanceStats.WeeklyBuckets(stats),
            },
        });
    }
}
