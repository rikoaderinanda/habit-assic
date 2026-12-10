using System.Globalization;

using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;
using HabitAssic.Api.Domain.Rules;
using HabitAssic.Api.Features.Shared;
using HabitAssic.Api.Infrastructure;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Features.Habits;

/// <summary>Create/update payload of a personal habit.</summary>
public sealed record HabitRequest(string? Name, string? Description, string? Icon, string? Color, List<int>? ScheduleDays);

public sealed record SetHabitActiveRequest(bool? Active);

/// <summary>
/// Personal habits ("Habit Pribadi"): programs owned by one member, next to their group's programs. Private —
/// only the owner reads or changes them (admins never see them), and they work without a group. Every query
/// here is scoped to the signed-in member: another member's habit id reads as "not found".
/// </summary>
public static class HabitEndpoints
{
    public static void MapHabitEndpoints(this IEndpointRouteBuilder app)
    {
        var habits = app.MapGroup("/api/me/habits").RequireMember();

        habits.MapGet("", ListAsync);
        habits.MapPost("", CreateAsync);
        habits.MapPut("/{id:guid}", UpdateAsync);
        habits.MapPatch("/{id:guid}/active", SetActiveAsync);
        habits.MapDelete("/{id:guid}", DeleteAsync);
        habits.MapPut("/{id:guid}/days/{date}", (Guid id, string date, CurrentUser current, IAppClock clock, AppDbContext db) =>
            SetDoneAsync(id, date, true, current, clock, db));
        habits.MapDelete("/{id:guid}/days/{date}", (Guid id, string date, CurrentUser current, IAppClock clock, AppDbContext db) =>
            SetDoneAsync(id, date, false, current, clock, db));
    }

    /// <summary>Every habit (active first) with today's and yesterday's state, the current streak and this month's numbers.</summary>
    private static async Task<IResult> ListAsync(CurrentUser current, IAppClock clock, ProgramQueries programs, ActivityQueries activities, AppDbContext db)
    {
        var user = current.Required;
        var member = MemberInfo.From(user);
        var today = clock.Today;
        var yesterday = today.AddDays(-1);
        var month = MonthRef.Of(today);
        var list = await programs.ListPersonalAsync(user.Id);

        // One query for every habit: the last year feeds the streaks, its current month the monthly numbers.
        var ids = list.Select(p => p.Id).ToList();
        var since = today.AddDays(-366);
        var rows = ids.Count == 0 ? [] : await db.Activities.AsNoTracking()
            .Where(a => a.UserId == user.Id && ids.Contains(a.ProgramId) && a.Date >= since && a.Date <= today)
            .Select(a => new { a.ProgramId, a.Date, a.Status, a.Notes, a.CreatedAt })
            .ToListAsync();
        var byProgram = rows.ToLookup(r => r.ProgramId);

        var items = list.Select(p =>
        {
            var createdOn = clock.DateOf(p.CreatedAt);
            var done = byProgram[p.Id].Select(r => r.Date).ToHashSet();
            var inMonth = byProgram[p.Id].Where(r => r.Date >= month.FirstDay)
                .Select(r => new ActivityView(r.Date, r.Status, r.Notes, r.CreatedAt, null));
            var stats = AttendanceStats.Compute(month, today, inMonth, activities.BoundsFor(member, p));
            return new
            {
                Habit = ProgramDto.From(p),
                CreatedOn = createdOn,
                Today = new { CanCheck = HabitRules.CanCheck(p.Window, createdOn, today, today), Done = done.Contains(today) },
                Yesterday = new { CanCheck = HabitRules.CanCheck(p.Window, createdOn, yesterday, today), Done = done.Contains(yesterday) },
                Streak = p.Active ? AttendanceStats.HabitStreak(done, p.ScheduleDays, today, createdOn) : 0,
                Month = StatsSummary.From(stats),
            };
        });

        return Results.Ok(new { Today = today, Yesterday = yesterday, Limit = HabitRules.MaxActive, Habits = items });
    }

    private sealed record ValidHabit(string Name, string? Description, string Icon, string Color, List<int> ScheduleDays);

    private static ValidHabit? Validate(HabitRequest body, FieldErrors errors)
    {
        var name = (body.Name ?? "").Trim();
        errors.When(name.Length < HabitRules.NameMin, "name", $"Nama minimal {HabitRules.NameMin} karakter")
              .When(name.Length > HabitRules.NameMax, "name", $"Nama maksimal {HabitRules.NameMax} karakter");

        var description = (body.Description ?? "").Trim();
        errors.When(description.Length > 200, "description", "Catatan maksimal 200 karakter");

        var icon = (body.Icon ?? "").Trim();
        errors.When(!HabitRules.IsValidIcon(icon), "icon", "Pilih ikon");
        var color = (body.Color ?? "").Trim();
        errors.When(!HabitRules.Colors.Contains(color), "color", "Pilih warna");

        var schedule = ProgramWindow.NormalizeSchedule(body.ScheduleDays);
        errors.When(schedule is null, "scheduleDays", "Pilih hari dalam sepekan");

        return errors.Any ? null : new ValidHabit(name, description.Length == 0 ? null : description, icon, color, schedule!);
    }

    private static IResult LimitReached() =>
        ApiError.Conflict("HABIT_LIMIT", $"Maksimal {HabitRules.MaxActive} habit aktif. Arsipkan habit yang tidak dipakai terlebih dahulu.");

    private static async Task<IResult> CreateAsync(HabitRequest body, CurrentUser current, AppDbContext db, AuditLogger audit)
    {
        var user = current.Required;
        var errors = new FieldErrors();
        var valid = Validate(body, errors);
        if (valid is null) return ApiError.Validation(errors.Errors);

        var owned = await db.Programs.AsNoTracking().Where(p => p.OwnerUserId == user.Id)
            .Select(p => new { p.Slug, p.Active }).ToListAsync();
        if (owned.Count(p => p.Active) >= HabitRules.MaxActive) return LimitReached();

        var habit = new HabitProgram
        {
            OwnerUserId = user.Id,
            Slug = HabitRules.UniqueSlug(HabitRules.Slug(valid.Name), owned.Select(p => p.Slug).ToHashSet()),
            Name = valid.Name,
            Description = valid.Description,
            Kind = ProgramKind.Habit,
            Icon = valid.Icon,
            Color = valid.Color,
            ScheduleDays = valid.ScheduleDays,
        };
        db.Programs.Add(habit);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException error) when (AppDbContext.IsUniqueViolation(error, AppDbContext.UniquePersonalSlug))
        {
            // Two creates with the same name at once: the second one simply retries.
            return ApiError.Conflict("RETRY", "Habit gagal disimpan. Silakan coba lagi.");
        }

        await audit.LogAsync(LogAction.ProgramCreate, user.Id, new { programId = habit.Id, personal = true });
        return Results.Created($"/api/me/habits/{habit.Id}", new { Message = "Habit ditambahkan", Habit = ProgramDto.From(habit) });
    }

    private static Task<HabitProgram?> FindOwnAsync(AppDbContext db, Guid userId, Guid id) =>
        db.Programs.FirstOrDefaultAsync(p => p.Id == id && p.OwnerUserId == userId);

    private static IResult NotFound() => ApiError.NotFound("Habit tidak ditemukan.");

    private static async Task<IResult> UpdateAsync(Guid id, HabitRequest body, CurrentUser current, AppDbContext db, AuditLogger audit)
    {
        var errors = new FieldErrors();
        var valid = Validate(body, errors);
        if (valid is null) return ApiError.Validation(errors.Errors);

        var habit = await FindOwnAsync(db, current.Required.Id, id);
        if (habit is null) return NotFound();

        // The slug stays: it is in bookmarked statistics URLs.
        habit.Name = valid.Name;
        habit.Description = valid.Description;
        habit.Icon = valid.Icon;
        habit.Color = valid.Color;
        habit.ScheduleDays = valid.ScheduleDays;
        await db.SaveChangesAsync();

        await audit.LogAsync(LogAction.ProgramUpdate, current.Required.Id, new { programId = id, personal = true, fields = "details" });
        return Results.Ok(new MessageBody("Habit diperbarui"));
    }

    /// <summary>Archive (keeps the history, frees a slot) or restore (counts against the limit again).</summary>
    private static async Task<IResult> SetActiveAsync(Guid id, SetHabitActiveRequest body, CurrentUser current, AppDbContext db, AuditLogger audit)
    {
        if (body.Active is not { } active) return ApiError.BadRequest();
        var userId = current.Required.Id;
        var habit = await FindOwnAsync(db, userId, id);
        if (habit is null) return NotFound();
        if (habit.Active == active) return Results.Ok(new MessageBody(active ? "Habit aktif" : "Habit diarsipkan"));

        if (active && await db.Programs.CountAsync(p => p.OwnerUserId == userId && p.Active) >= HabitRules.MaxActive)
            return LimitReached();

        habit.Active = active;
        await db.SaveChangesAsync();
        await audit.LogAsync(LogAction.ProgramUpdate, userId, new { programId = id, personal = true, active });
        return Results.Ok(new MessageBody(active ? "Habit diaktifkan kembali" : "Habit diarsipkan"));
    }

    /// <summary>Only a habit without any check: one with history is archived instead (its statistics stay).</summary>
    private static async Task<IResult> DeleteAsync(Guid id, CurrentUser current, AppDbContext db, AuditLogger audit)
    {
        var userId = current.Required.Id;
        var habit = await FindOwnAsync(db, userId, id);
        if (habit is null) return NotFound();
        if (await db.Activities.AnyAsync(a => a.ProgramId == id))
            return ApiError.Conflict("HAS_HISTORY", "Habit ini sudah punya riwayat. Arsipkan saja agar statistiknya tetap tersimpan.");

        db.Programs.Remove(habit);
        await db.SaveChangesAsync();
        await audit.LogAsync(LogAction.ProgramUpdate, userId, new { programId = id, personal = true, deleted = true });
        return Results.Ok(new MessageBody("Habit dihapus"));
    }

    /// <summary>
    /// Ticks (or unticks) one day: today or yesterday, on a day the habit is scheduled. Idempotent — ticking a
    /// ticked day or unticking an open one changes nothing. Not audited: a private, reversible checkbox.
    /// </summary>
    private static async Task<IResult> SetDoneAsync(Guid id, string date, bool done, CurrentUser current, IAppClock clock, AppDbContext db)
    {
        var userId = current.Required.Id;
        if (!DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day))
            return ApiError.BadRequest("Tanggal tidak valid.");

        var habit = await db.Programs.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id && p.OwnerUserId == userId);
        if (habit is null) return NotFound();

        var today = clock.Today;
        if (!HabitRules.CanCheck(habit.Window, clock.DateOf(habit.CreatedAt), day, today))
            return ApiError.Conflict("DAY_CLOSED", day < today.AddDays(-1) || day > today
                ? "Hanya hari ini dan kemarin yang bisa diisi."
                : "Habit ini tidak dijadwalkan pada hari tersebut.");

        var existing = await db.Activities.FirstOrDefaultAsync(a => a.UserId == userId && a.ProgramId == id && a.Date == day);
        if (done && existing is null)
        {
            db.Activities.Add(new Activity { UserId = userId, ProgramId = id, Date = day, Status = ActivityStatus.Hadir });
            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException error) when (AppDbContext.IsUniqueViolation(error, AppDbContext.UniqueDailyReport))
            {
                // A double tap raced itself: the day is ticked, which is what was asked.
            }
        }
        else if (!done && existing is not null)
        {
            db.Activities.Remove(existing);
            await db.SaveChangesAsync();
        }

        return Results.Ok(new { Date = day, Done = done });
    }
}
