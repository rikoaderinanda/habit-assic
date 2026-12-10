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

    private static async Task<IResult> GetDashboardAsync(
        string? program, ProgramQueries programs, AppDbContext db, IAppClock clock, MonitoringService monitoring)
    {
        var view = await AdminView.ResolveAsync(program, null, programs, db, clock);
        if (view.Program is not { } selected)
            return Results.Ok(new { Programs = view.ProgramDtos, Program = (ProgramDto?)null, view.View });

        var today = view.View.Today;
        var isTadarus = selected.Kind == ProgramKind.Tadarus;
        var currentMonth = view.View.MaxMonth;
        var monthRows = await monitoring.RowsAsync(selected, currentMonth, today);
        var lowest = Monitoring.Sort(monthRows.Where(r => r.EffectiveDays > 0), SortKey.Percentage, descending: false).Take(5);
        var average = monthRows.Count > 0 ? DateRules.RoundHalfUp(monthRows.Average(r => r.Percentage)) : 0;

        return Results.Ok(new
        {
            Programs = view.ProgramDtos,
            Program = ProgramDto.From(selected),
            view.View,
            Today = isTadarus ? null : await monitoring.TodayAsync(selected, today),
            Tadarus = isTadarus ? await monitoring.TadarusAsync(selected, today) : null,
            Month = currentMonth,
            Lowest = lowest.Select(r => RowDto(r, clock)),
            Average = average,
        });
    }

    private static async Task<IResult> GetMembersAsync(
        string? program, string? month, string? q, string? sort, string? dir, string? page, string? status,
        ProgramQueries programs, AppDbContext db, IAppClock clock, MonitoringService monitoring)
    {
        var view = await AdminView.ResolveAsync(program, month, programs, db, clock);
        var query = MonitoringQuery.Parse(q, sort, dir, page, status);
        var normalized = new { query.Q, Sort = query.SortCode, Dir = query.DirCode, Status = query.StatusCode };
        if (view.Program is not { } selected)
            return Results.Ok(new { Programs = view.ProgramDtos, Program = (ProgramDto?)null, view.View, Query = normalized });

        var rows = Monitoring.Sort(
            await monitoring.RowsAsync(selected, view.View.Month, view.View.Today, query.Q, query.Active),
            query.Sort, query.Descending);
        var (items, current, pageCount, total) = Monitoring.Paginate(rows, query.Page);

        return Results.Ok(new
        {
            Programs = view.ProgramDtos,
            Program = ProgramDto.From(selected),
            view.View,
            Query = normalized,
            Rows = items.Select(r => RowDto(r, clock)),
            Page = current,
            PageCount = pageCount,
            Total = total,
            PageSize = Monitoring.PageSize,
        });
    }

    private static async Task<IResult> GetMemberAsync(
        Guid id, string? program, string? month, CurrentUser current,
        ProgramQueries programs, ActivityQueries activities, AppDbContext db, IAppClock clock)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == id);
        if (user is null) return ApiError.NotFound("Anggota tidak ditemukan.");

        var view = await AdminView.ResolveAsync(program, null, programs, db, clock);
        var member = MemberInfo.From(user);
        var joinMonth = MonthRef.Of(clock.DateOf(user.CreatedAt));
        var resolved = MonthRef.Resolve(month, view.View.MaxMonth, joinMonth);
        var monthView = new MonthView(resolved, joinMonth, view.View.MaxMonth, view.View.Today);
        var baseResult = new { Member = UserDto.From(member, clock), IsSelf = user.Id == current.Required.Id, Programs = view.ProgramDtos, View = monthView };

        if (view.Program is not { } selected)
            return Results.Ok(new { baseResult.Member, baseResult.IsSelf, baseResult.Programs, Program = (ProgramDto?)null, baseResult.View });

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
        ["LAST_ADMIN"] = "Harus ada minimal satu admin aktif.",
        ["UNCHANGED"] = "Tidak ada perubahan.",
    };

    private static IResult MemberError(string code) => code == "NOT_FOUND"
        ? ApiError.NotFound(MemberErrors[code])
        : ApiError.Conflict(code, MemberErrors[code]);

    /// <summary>Admins cannot change their own role, and the last active admin cannot be demoted (BR-10).</summary>
    private static async Task<IResult> SetRoleAsync(Guid id, SetRoleRequest body, CurrentUser current, AppDbContext db, AuditLogger audit)
    {
        if (!EnumCodes.TryParseCode<Role>(body.Role, out var role)) return ApiError.BadRequest();
        var actor = current.Required;
        if (actor.Id == id) return MemberError("SELF_CHANGE");

        Role from;
        await using (var tx = await db.Database.BeginTransactionAsync())
        {
            var target = await db.Users.FirstOrDefaultAsync(u => u.Id == id);
            if (target is null) return MemberError("NOT_FOUND");
            if (target.Role == role) return MemberError("UNCHANGED");
            if (target.Role == Role.Admin && await db.Users.CountAsync(u => u.Role == Role.Admin && u.IsActive) <= 1)
                return MemberError("LAST_ADMIN");
            from = target.Role;
            target.Role = role;
            await db.SaveChangesAsync();
            await tx.CommitAsync();
        }

        // Written after commit (see ARCHITECTURE.md §4.1).
        await audit.LogAsync(LogAction.RoleChange, actor.Id, new { targetId = id, from = from.ToCode(), to = role.ToCode() });
        return Results.Ok(new MessageBody(role == Role.Admin ? "Anggota dijadikan admin." : "Akses admin dicabut."));
    }

    /// <summary>Deactivated members cannot sign in and drop out of monitoring; history is kept.</summary>
    private static async Task<IResult> SetActiveAsync(Guid id, SetActiveRequest body, CurrentUser current, AppDbContext db, AuditLogger audit)
    {
        if (body.IsActive is not { } isActive) return ApiError.BadRequest();
        var actor = current.Required;
        if (actor.Id == id) return MemberError("SELF_CHANGE");

        await using (var tx = await db.Database.BeginTransactionAsync())
        {
            var target = await db.Users.FirstOrDefaultAsync(u => u.Id == id);
            if (target is null) return MemberError("NOT_FOUND");
            if (target.IsActive == isActive) return MemberError("UNCHANGED");
            if (!isActive && target.Role == Role.Admin && await db.Users.CountAsync(u => u.Role == Role.Admin && u.IsActive) <= 1)
                return MemberError("LAST_ADMIN");
            target.IsActive = isActive;
            await db.SaveChangesAsync();
            await tx.CommitAsync();
        }

        await audit.LogAsync(LogAction.UserStatusChange, actor.Id, new { targetId = id, isActive });
        return Results.Ok(new MessageBody(isActive ? "Anggota diaktifkan kembali." : "Anggota dinonaktifkan."));
    }

    /// <summary>GET /api/admin/export?program=&amp;month=&amp;q=&amp;status=&amp;sort=&amp;dir= → the monitoring table as CSV.</summary>
    private static async Task<IResult> ExportAsync(
        string? program, string? month, string? q, string? sort, string? dir, string? status,
        CurrentUser current, ProgramQueries programs, IAppClock clock, MonitoringService monitoring, AuditLogger audit)
    {
        var selected = program is not null ? await programs.BySlugAsync(program) : (await programs.ListActiveAsync()).FirstOrDefault();
        if (selected is null) return ApiError.NotFound("Program tidak ditemukan.", "PROGRAM_NOT_FOUND");

        var today = clock.Today;
        var resolved = MonthRef.Resolve(month, MonthRef.Of(today));
        var query = MonitoringQuery.Parse(q, sort, dir, null, status);
        var rows = Monitoring.Sort(await monitoring.RowsAsync(selected, resolved, today, query.Q, query.Active), query.Sort, query.Descending);

        var csv = selected.Kind == ProgramKind.Tadarus
            ? Csv.Build(rows.Select(r => new object?[] { r.Member.Name ?? "", r.Member.Email, r.Hadir, r.Missed, r.EffectiveDays, r.Ayat, r.Percentage })
                .Prepend(["Nama", "Email", "Sesi Hadir", "Belum Isi", "Sesi Terjadwal", "Jumlah Ayat", "Persentase Kehadiran (%)"]))
            : Csv.Build(rows.Select(r => new object?[] { r.Member.Name ?? "", r.Member.Email, r.Jamaah, r.Sendiri, r.Missed, r.TotalInput, r.EffectiveDays, r.Percentage })
                .Prepend(["Nama", "Email", "Jumlah Jamaah", "Jumlah Sendiri", "Belum Isi", "Total Input", "Hari Terhitung", "Persentase (%)"]));

        await audit.LogAsync(LogAction.ExportCsv, current.Required.Id, new { program = selected.Slug, month = resolved.Key, rows = rows.Count });

        return Results.File(System.Text.Encoding.UTF8.GetBytes(csv), "text/csv; charset=utf-8", $"{selected.Slug}-{resolved.Key}.csv");
    }
}
