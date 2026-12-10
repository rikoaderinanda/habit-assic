using HabitAssic.Api.Common;
using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;
using HabitAssic.Api.Domain.Rules;
using HabitAssic.Api.Features.Shared;
using HabitAssic.Api.Infrastructure;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Features.Admin;

public sealed record SetRoleRequest(string? Role);
public sealed record SetActiveRequest(bool? IsActive);

/// <summary>
/// Admin pages. Everything is scoped to one group (<see cref="GroupScope"/>): an ADMIN only ever sees and
/// changes their own group; a SUPER_USER picks the group.
/// </summary>
public static class AdminEndpoints
{
    public static void MapAdminEndpoints(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/api/admin").RequireAdmin();

        admin.MapGet("/dashboard", GetDashboardAsync);
        admin.MapGet("/members", GetMembersAsync);
        admin.MapGet("/members/{id:guid}", GetMemberAsync);
        admin.MapPatch("/members/{id:guid}/role", SetRoleAsync);
        admin.MapPatch("/members/{id:guid}/active", SetActiveAsync);
        admin.MapGet("/export", ExportAsync);
        admin.MapProgramAdminEndpoints();
    }

    private static object RowDto(MonitoringRow r, IAppClock clock) => new
    {
        Member = UserDto.From(r.Member, clock),
        r.Jamaah,
        r.Sendiri,
        r.Hadir,
        r.Ayat,
        r.Missed,
        r.TotalInput,
        r.EffectiveDays,
        r.Percentage,
    };

    /// <summary>
    /// The selected period — one month (?month=, default current) or a range (?from=&amp;to=, at most 12 months):
    /// summary, participation (per day for one month, per month for a range), best and lowest members.
    /// A period ending in the current month also gets today's numbers (Shalat) or the latest session (Tadarus).
    /// </summary>
    private static async Task<IResult> GetDashboardAsync(
        string? program, string? month, string? from, string? to,
        GroupScope scope, ProgramQueries programs, AppDbContext db, IAppClock clock, MonitoringService monitoring)
    {
        var view = await AdminView.ResolveAsync(await scope.GetAsync(), program, to ?? month, programs, db, clock);
        if (view.Program is not { } selected)
            return Results.Ok(new { Group = view.GroupDto, Programs = view.ProgramDtos, Program = (ProgramDto?)null, view.View });

        var today = view.View.Today;
        var isTadarus = selected.Kind == ProgramKind.Tadarus;
        var selectedMonth = view.View.Month; // the period's last month
        var months = MonthRef.Period(to is null ? null : from, selectedMonth, view.View.MinMonth);
        var first = months[0];

        var isCurrent = selectedMonth == view.View.MaxMonth;
        var perMonth = new List<IReadOnlyList<MonitoringRow>>();
        foreach (var m in months) perMonth.Add(await monitoring.RowsAsync(selected, m, today));
        var monthRows = perMonth.Count == 1 ? perMonth[0].ToList() : Monitoring.Combine(perMonth);
        var counted = monthRows.Where(r => r.EffectiveDays > 0).ToList();

        // One month: a bar per day. Several: a bar per month.
        var trend = new List<DailyPoint>();
        if (months.Count == 1) trend = await monitoring.MonthTrendAsync(selected, selectedMonth, today);
        else
            foreach (var m in months)
                trend.Add(Monitoring.SumMonth(m, await monitoring.MonthTrendAsync(selected, m, today)));
        var lowest = Monitoring.Sort(counted, SortKey.Percentage, descending: false).Take(5);
        var best = Monitoring.Sort(counted.Where(r => r.Percentage > 0), SortKey.Percentage, descending: true).Take(3);
        var average = counted.Count > 0 ? DateRules.RoundHalfUp(counted.Average(r => r.Percentage)) : 0;

        return Results.Ok(new
        {
            Group = view.GroupDto,
            Programs = view.ProgramDtos,
            Program = ProgramDto.From(selected),
            view.View,
            Today = isCurrent && !isTadarus ? await monitoring.TodayAsync(selected, today) : null,
            Tadarus = isCurrent && isTadarus ? await monitoring.TadarusAsync(selected, today) : null,
            Month = selectedMonth,
            Period = new { From = first, To = selectedMonth, Months = months.Count },
            Summary = new
            {
                Members = counted.Count,
                Jamaah = counted.Sum(r => r.Jamaah),
                Sendiri = counted.Sum(r => r.Sendiri),
                Hadir = counted.Sum(r => r.Hadir),
                Missed = counted.Sum(r => r.Missed),
                Ayat = counted.Sum(r => r.Ayat),
                EffectiveDays = counted.Sum(r => r.EffectiveDays),
            },
            MonthTrend = trend,
            TrendBy = months.Count == 1 ? "day" : "month",
            Best = best.Select(r => RowDto(r, clock)),
            Lowest = lowest.Select(r => RowDto(r, clock)),
            Average = average,
        });
    }

    private static async Task<IResult> GetMembersAsync(
        string? program, string? month, string? from, string? to, string? q, string? sort, string? dir, string? page, string? status,
        GroupScope scope, ProgramQueries programs, AppDbContext db, IAppClock clock, MonitoringService monitoring)
    {
        var view = await AdminView.ResolveAsync(await scope.GetAsync(), program, to ?? month, programs, db, clock);
        var query = MonitoringQuery.Parse(q, sort, dir, page, status);
        var normalized = new { query.Q, Sort = query.SortCode, Dir = query.DirCode, Status = query.StatusCode };
        if (view.Program is not { } selected)
            return Results.Ok(new { Group = view.GroupDto, Programs = view.ProgramDtos, Program = (ProgramDto?)null, view.View, Query = normalized });

        var months = MonthRef.Period(to is null ? null : from, view.View.Month, view.View.MinMonth);
        var rows = Monitoring.Sort(await PeriodRowsAsync(monitoring, selected, months, view.View.Today, query), query.Sort, query.Descending);
        var (items, current, pageCount, total) = Monitoring.Paginate(rows, query.Page);

        return Results.Ok(new
        {
            Group = view.GroupDto,
            Programs = view.ProgramDtos,
            Program = ProgramDto.From(selected),
            view.View,
            Query = normalized,
            Period = new { From = months[0], To = months[^1], Months = months.Count },
            Rows = items.Select(r => RowDto(r, clock)),
            Page = current,
            PageCount = pageCount,
            Total = total,
            PageSize = Monitoring.PageSize,
        });
    }

    /// <summary>Monitoring rows for every month of a period, summed per member (one month: as is).</summary>
    private static async Task<List<MonitoringRow>> PeriodRowsAsync(
        MonitoringService monitoring, HabitProgram program, IReadOnlyList<MonthRef> months, DateOnly today, MonitoringQuery query)
    {
        var perMonth = new List<IReadOnlyList<MonitoringRow>>();
        foreach (var m in months) perMonth.Add(await monitoring.RowsAsync(program, m, today, query.Q, query.Active));
        return perMonth.Count == 1 ? perMonth[0].ToList() : Monitoring.Combine(perMonth);
    }

    /// <summary>A member's month in one of their group's programs. ADMIN: members of their group only (else 404).</summary>
    private static async Task<IResult> GetMemberAsync(
        Guid id, string? program, string? month, CurrentUser current, GroupScope scope,
        ProgramQueries programs, ActivityQueries activities, AppDbContext db, IAppClock clock)
    {
        var user = await db.Users.AsNoTracking().Include(u => u.Group).FirstOrDefaultAsync(u => u.Id == id);
        if (user is null || !scope.CanManage(user.GroupId)) return ApiError.NotFound("Anggota tidak ditemukan.");

        var view = await AdminView.ResolveAsync(user.Group, program, null, programs, db, clock);
        var member = MemberInfo.From(user);
        var joinMonth = MonthRef.Of(clock.DateOf(user.CreatedAt));
        var resolved = MonthRef.Resolve(month, view.View.MaxMonth, joinMonth);
        var monthView = new MonthView(resolved, joinMonth, view.View.MaxMonth, view.View.Today);
        var baseResult = new
        {
            Member = UserDto.From(member, clock),
            IsSelf = user.Id == current.Required.Id,
            Group = view.GroupDto,
            Programs = view.ProgramDtos,
            View = monthView,
        };

        if (view.Program is not { } selected)
            return Results.Ok(new { baseResult.Member, baseResult.IsSelf, baseResult.Group, baseResult.Programs, Program = (ProgramDto?)null, baseResult.View });

        var (stats, monthActivities) = await activities.MemberMonthAsync(member, selected, resolved, monthView.Today);
        var tadarus = selected.Kind == ProgramKind.Tadarus
            ? new
            {
                MonthAyahs = TadarusRules.SumAyahs(monthActivities.Select(a => a.Reading)),
                Progress = TadarusRules.ComputeProgress(await activities.ListReadingsAsync(user.Id, selected.Id)),
            }
            : null;

        return Results.Ok(new
        {
            baseResult.Member,
            baseResult.IsSelf,
            baseResult.Group,
            baseResult.Programs,
            Program = ProgramDto.From(selected),
            baseResult.View,
            Stats = stats,
            Tadarus = tadarus,
        });
    }

    private static readonly Dictionary<string, string> MemberErrors = new()
    {
        ["NOT_FOUND"] = "Anggota tidak ditemukan.",
        ["SELF_CHANGE"] = "Anda tidak dapat mengubah akun Anda sendiri.",
        ["LAST_SUPER_USER"] = "Harus ada minimal satu super user aktif.",
        ["SUPER_USER_ONLY"] = "Hanya super user yang dapat mengubah akun super user.",
        ["NO_GROUP"] = "Masukkan anggota ini ke sebuah grup terlebih dahulu.",
        ["UNCHANGED"] = "Tidak ada perubahan.",
    };

    public static IResult MemberError(string code) => code switch
    {
        "NOT_FOUND" => ApiError.NotFound(MemberErrors[code]),
        "SUPER_USER_ONLY" => ApiError.Forbidden(MemberErrors[code]),
        _ => ApiError.Conflict(code, MemberErrors[code]),
    };

    /// <summary>Is <paramref name="target"/> the last active SUPER_USER? Then it cannot be demoted or deactivated.</summary>
    public static async Task<bool> IsLastSuperUserAsync(AppDbContext db, User target) =>
        target.IsSuperUser && await db.Users.CountAsync(u => u.Role == Role.SuperUser && u.IsActive) <= 1;

    /// <summary>
    /// Nobody changes their own role. ADMIN: members of their group, USER ⇄ ADMIN only, never a SUPER_USER.
    /// SUPER_USER: any role, but an ADMIN needs a group and the last active SUPER_USER stays (BR-10).
    /// </summary>
    private static async Task<IResult> SetRoleAsync(
        Guid id, SetRoleRequest body, CurrentUser current, GroupScope scope, AppDbContext db, AuditLogger audit)
    {
        if (!EnumCodes.TryParseCode<Role>(body.Role, out var role)) return ApiError.BadRequest();
        var actor = current.Required;
        if (actor.Id == id) return MemberError("SELF_CHANGE");

        Role from;
        await using (var tx = await db.Database.BeginTransactionAsync())
        {
            var target = await db.Users.FirstOrDefaultAsync(u => u.Id == id);
            if (target is null || !scope.CanManage(target.GroupId)) return MemberError("NOT_FOUND");
            if (!actor.IsSuperUser && (role == Role.SuperUser || target.IsSuperUser)) return MemberError("SUPER_USER_ONLY");
            if (target.Role == role) return MemberError("UNCHANGED");
            if (role == Role.Admin && target.GroupId is null) return MemberError("NO_GROUP");
            if (await IsLastSuperUserAsync(db, target)) return MemberError("LAST_SUPER_USER");
            from = target.Role;
            target.Role = role;
            await db.SaveChangesAsync();
            await tx.CommitAsync();
        }

        // Written after commit (see ARCHITECTURE.md §4.1).
        await audit.LogAsync(LogAction.RoleChange, actor.Id, new { targetId = id, from = from.ToCode(), to = role.ToCode() });
        return Results.Ok(new MessageBody(role switch
        {
            Role.SuperUser => "Anggota dijadikan super user.",
            Role.Admin => "Anggota dijadikan admin grup.",
            _ => from == Role.SuperUser ? "Akses super user dicabut." : "Akses admin dicabut.",
        }));
    }

    /// <summary>Deactivated members cannot sign in and drop out of monitoring; history is kept.</summary>
    private static async Task<IResult> SetActiveAsync(
        Guid id, SetActiveRequest body, CurrentUser current, GroupScope scope, AppDbContext db, AuditLogger audit)
    {
        if (body.IsActive is not { } isActive) return ApiError.BadRequest();
        var actor = current.Required;
        if (actor.Id == id) return MemberError("SELF_CHANGE");

        await using (var tx = await db.Database.BeginTransactionAsync())
        {
            var target = await db.Users.FirstOrDefaultAsync(u => u.Id == id);
            if (target is null || !scope.CanManage(target.GroupId)) return MemberError("NOT_FOUND");
            if (!actor.IsSuperUser && target.IsSuperUser) return MemberError("SUPER_USER_ONLY");
            if (target.IsActive == isActive) return MemberError("UNCHANGED");
            if (!isActive && await IsLastSuperUserAsync(db, target)) return MemberError("LAST_SUPER_USER");
            target.IsActive = isActive;
            await db.SaveChangesAsync();
            await tx.CommitAsync();
        }

        await audit.LogAsync(LogAction.UserStatusChange, actor.Id, new { targetId = id, isActive });
        return Results.Ok(new MessageBody(isActive ? "Anggota diaktifkan kembali." : "Anggota dinonaktifkan."));
    }

    /// <summary>GET /api/admin/export?program=&amp;month=&amp;q=&amp;status=&amp;sort=&amp;dir= → the group's monitoring table as CSV.</summary>
    private static async Task<IResult> ExportAsync(
        string? program, string? month, string? from, string? to, string? q, string? sort, string? dir, string? status,
        CurrentUser current, GroupScope scope, ProgramQueries programs, IAppClock clock, MonitoringService monitoring, AuditLogger audit)
    {
        var group = await scope.GetAsync();
        var selected = group is null
            ? null
            : program is not null ? await programs.BySlugAsync(group.Id, program) : (await programs.ListActiveAsync(group.Id)).FirstOrDefault();
        if (group is null || selected is null) return ApiError.NotFound("Program tidak ditemukan.", "PROGRAM_NOT_FOUND");

        var today = clock.Today;
        var resolved = MonthRef.Resolve(to ?? month, MonthRef.Of(today));
        var months = MonthRef.Period(to is null ? null : from, resolved);
        var periodKey = months.Count == 1 ? resolved.Key : $"{months[0].Key}_{resolved.Key}";
        var query = MonitoringQuery.Parse(q, sort, dir, null, status);
        var rows = Monitoring.Sort(await PeriodRowsAsync(monitoring, selected, months, today, query), query.Sort, query.Descending);

        var csv = selected.Kind == ProgramKind.Tadarus
            ? Csv.Build(rows.Select(r => new object?[] { r.Member.Name ?? "", r.Member.Email, r.Hadir, r.Missed, r.EffectiveDays, r.Ayat, r.Percentage })
                .Prepend(["Nama", "Email", "Sesi Hadir", "Belum Isi", "Sesi Terjadwal", "Jumlah Ayat", "Persentase Kehadiran (%)"]))
            : Csv.Build(rows.Select(r => new object?[] { r.Member.Name ?? "", r.Member.Email, r.Jamaah, r.Sendiri, r.Missed, r.TotalInput, r.EffectiveDays, r.Percentage })
                .Prepend(["Nama", "Email", "Jumlah Jamaah", "Jumlah Sendiri", "Belum Isi", "Total Input", "Hari Terhitung", "Persentase (%)"]));

        await audit.LogAsync(LogAction.ExportCsv, current.Required.Id, new { groupId = group.Id, program = selected.Slug, month = periodKey, rows = rows.Count });

        return Results.File(System.Text.Encoding.UTF8.GetBytes(csv), "text/csv; charset=utf-8", $"{selected.Slug}-{periodKey}.csv");
    }
}
