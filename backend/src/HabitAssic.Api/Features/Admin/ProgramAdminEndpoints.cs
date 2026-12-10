using System.Globalization;
using System.Text.RegularExpressions;

using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;
using HabitAssic.Api.Domain.Rules;
using HabitAssic.Api.Features.Shared;
using HabitAssic.Api.Infrastructure;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Features.Admin;

/// <summary>Create/update payload. Slug and kind are only read on create: they are immutable afterwards (BR-14).</summary>
public sealed record ProgramRequest(
    string? Name,
    string? Slug,
    string? Kind,
    string? Description,
    string? StartDate,
    string? EndDate,
    List<int>? ScheduleDays);

public sealed record SetProgramActiveRequest(bool? Active);

public static partial class ProgramAdminEndpoints
{
    public static void MapProgramAdminEndpoints(this RouteGroupBuilder admin)
    {
        admin.MapGet("/programs", async (GroupScope scope, ProgramQueries programs) =>
        {
            var group = await scope.GetAsync();
            var list = group is null ? [] : await programs.ListAllWithUsageAsync(group.Id);
            return Results.Ok(new
            {
                Group = group is null ? null : GroupDto.From(group),
                Programs = list.Select(p => new AdminProgramDto(ProgramDto.From(p.Program), p.ActivityCount)),
            });
        });

        admin.MapPost("/programs", CreateAsync);
        admin.MapPut("/programs/{id:guid}", UpdateAsync);
        admin.MapPatch("/programs/{id:guid}/active", SetActiveAsync);
    }

    private sealed record ValidProgram(string Name, string? Description, DateOnly? StartDate, DateOnly? EndDate, List<int> ScheduleDays);

    /// <summary>Same rules and messages as the previous Zod schemas (createProgramSchema / updateProgramSchema).</summary>
    private static ValidProgram? Validate(ProgramRequest body, FieldErrors errors)
    {
        var name = (body.Name ?? "").Trim();
        errors.When(name.Length < 3, "name", "Nama minimal 3 karakter")
              .When(name.Length > 100, "name", "Nama maksimal 100 karakter");

        var description = (body.Description ?? "").Trim();
        errors.When(description.Length > 500, "description", "Deskripsi maksimal 500 karakter");

        DateOnly? ParseDate(string? raw, string field)
        {
            var value = (raw ?? "").Trim();
            if (value.Length == 0) return null;
            if (DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)) return d;
            errors.Add(field, "Format tanggal tidak valid");
            return null;
        }
        var start = ParseDate(body.StartDate, "startDate");
        var end = ParseDate(body.EndDate, "endDate");
        errors.When(start is { } s && end is { } e && e < s, "endDate", "Tanggal selesai tidak boleh sebelum tanggal mulai");

        var schedule = ProgramWindow.NormalizeSchedule(body.ScheduleDays);
        errors.When(schedule is null, "scheduleDays", "Pilih hari dalam sepekan");

        return errors.Any ? null : new ValidProgram(name, description.Length == 0 ? null : description, start, end, schedule!);
    }

    /// <summary>Creates a program in the group the admin is working on (ADMIN: their own group).</summary>
    private static async Task<IResult> CreateAsync(ProgramRequest body, CurrentUser current, GroupScope scope, AppDbContext db, AuditLogger audit)
    {
        if (await scope.GetAsync() is not { } group) return ApiError.Conflict("NO_GROUP", "Buat grup terlebih dahulu.");

        var errors = new FieldErrors();
        var valid = Validate(body, errors);

        var slug = (body.Slug ?? "").Trim().ToLowerInvariant();
        errors.When(slug.Length < 3, "slug", "Slug minimal 3 karakter")
              .When(slug.Length > 64, "slug", "Slug maksimal 64 karakter")
              .When(!SlugPattern().IsMatch(slug), "slug", "Gunakan huruf kecil, angka, dan tanda hubung");
        errors.When(slug.StartsWith(HabitRules.SlugPrefix), "slug", $"Slug tidak boleh diawali \"{HabitRules.SlugPrefix}\" (dipakai habit pribadi)");
        // HABIT is for personal habits only: group monitoring knows Shalat and Tadarus.
        var kindOk = EnumCodes.TryParseCode<ProgramKind>(body.Kind, out var kind) && kind != ProgramKind.Habit;
        errors.When(!kindOk, "kind", "Pilih jenis program");
        if (errors.Any || valid is null) return ApiError.Validation(errors.Errors);

        var program = new HabitProgram
        {
            GroupId = group.Id,
            Slug = slug,
            Name = valid.Name,
            Description = valid.Description,
            Kind = kind,
            ScheduleDays = valid.ScheduleDays,
            StartDate = valid.StartDate,
            EndDate = valid.EndDate,
        };
        db.Programs.Add(program);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException error) when (AppDbContext.IsUniqueViolation(error))
        {
            return ApiError.Conflict("SLUG_TAKEN", "Slug sudah dipakai program lain di grup ini.", new Dictionary<string, string> { ["slug"] = "Slug sudah dipakai" });
        }

        await audit.LogAsync(LogAction.ProgramCreate, current.Required.Id, new { programId = program.Id, groupId = group.Id, slug = program.Slug });
        return Results.Created($"/api/admin/programs/{program.Id}", new MessageBody("Program berhasil dibuat."));
    }

    private static async Task<IResult> UpdateAsync(Guid id, ProgramRequest body, CurrentUser current, GroupScope scope, AppDbContext db, AuditLogger audit)
    {
        var errors = new FieldErrors();
        var valid = Validate(body, errors);
        if (valid is null) return ApiError.Validation(errors.Errors);

        // Personal habits (no group) are never managed here, not even by a super user.
        var program = await db.Programs.FirstOrDefaultAsync(p => p.Id == id && p.GroupId != null);
        if (program is null || !scope.CanManage(program.GroupId)) return ApiError.NotFound("Program tidak ditemukan.");

        program.Name = valid.Name;
        program.Description = valid.Description;
        program.ScheduleDays = valid.ScheduleDays;
        program.StartDate = valid.StartDate;
        program.EndDate = valid.EndDate;
        await db.SaveChangesAsync();

        await audit.LogAsync(LogAction.ProgramUpdate, current.Required.Id, new { programId = id, fields = "details" });
        return Results.Ok(new MessageBody("Program berhasil diperbarui."));
    }

    private static async Task<IResult> SetActiveAsync(Guid id, SetProgramActiveRequest body, CurrentUser current, GroupScope scope, AppDbContext db, AuditLogger audit)
    {
        if (body.Active is not { } active) return ApiError.BadRequest();
        var program = await db.Programs.FirstOrDefaultAsync(p => p.Id == id && p.GroupId != null);
        if (program is null || !scope.CanManage(program.GroupId)) return ApiError.NotFound("Program tidak ditemukan.");

        program.Active = active;
        await db.SaveChangesAsync();
        await audit.LogAsync(LogAction.ProgramUpdate, current.Required.Id, new { programId = id, active });
        return Results.Ok(new MessageBody(active ? "Program diaktifkan." : "Program dinonaktifkan."));
    }

    [GeneratedRegex("^[a-z0-9]+(?:-[a-z0-9]+)*$")]
    private static partial Regex SlugPattern();
}
