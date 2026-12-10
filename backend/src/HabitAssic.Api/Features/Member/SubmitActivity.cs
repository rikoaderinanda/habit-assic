using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;
using HabitAssic.Api.Domain.Rules;
using HabitAssic.Api.Features.Shared;
using HabitAssic.Api.Infrastructure;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Features.Member;

/// <summary>
/// Report payload. Deliberately has no date or user id: the server derives both (today in
/// APP_TIMEZONE, the session user) — BR-2. Shalat programs send a status, Tadarus programs a reading.
/// </summary>
public sealed record SubmitActivityRequest(
    Guid? ProgramId,
    string? Status,
    string? Notes,
    int? SurahFrom,
    int? AyahFrom,
    int? SurahTo,
    int? AyahTo);

public static class SubmitActivity
{
    public const int NotesMaxLength = 500;

    /// <summary>
    /// Records today's report (BR-1 … BR-3, BR-13, BR-14). Uniqueness is enforced by the database, so
    /// concurrent submits resolve to one row + ALREADY_SUBMITTED.
    /// </summary>
    public static async Task<IResult> HandleAsync(
        SubmitActivityRequest body,
        CurrentUser current,
        IAppClock clock,
        AppDbContext db,
        AuditLogger audit,
        ILoggerFactory loggers)
    {
        var user = current.Required;
        var today = clock.Today;
        var errors = new FieldErrors();
        var notes = body.Notes?.Trim();
        errors.When(notes?.Length > NotesMaxLength, "notes", $"Catatan maksimal {NotesMaxLength} karakter");
        if (body.ProgramId is not { } programId) return ApiError.Validation(errors.Add("programId", "Program tidak valid").Errors);

        // Only the programs of the member's own group (another group's program id, or a personal habit — ticked
        // through /api/me/habits — reads as "closed").
        var program = await db.Programs.AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == programId && p.GroupId != null && p.GroupId == user.GroupId);
        var isTadarus = program?.Kind == ProgramKind.Tadarus;
        string Closed() => isTadarus ? "Hari ini tidak ada jadwal tadarus." : "Program ini sedang tidak menerima laporan.";
        if (program is null) return ApiError.Conflict("PROGRAM_CLOSED", Closed());

        ActivityStatus status;
        Reading? reading = null;
        if (isTadarus)
        {
            reading = ValidateReading(body, errors);
            status = ActivityStatus.Hadir;
        }
        else if (!EnumCodes.TryParseCode(body.Status, out status) || status == ActivityStatus.Hadir)
        {
            errors.Add("status", "Pilih salah satu: Berjamaah atau Sendiri");
        }
        if (errors.Any) return ApiError.Validation(errors.Errors);

        if (!program.Window.IsOpenOn(today)) return ApiError.Conflict("PROGRAM_CLOSED", Closed());

        var activity = new Activity
        {
            UserId = user.Id,
            ProgramId = program.Id,
            Date = today,
            Status = status,
            Notes = string.IsNullOrEmpty(notes) ? null : notes,
            SurahFrom = (short?)reading?.SurahFrom,
            AyahFrom = (short?)reading?.AyahFrom,
            SurahTo = (short?)reading?.SurahTo,
            AyahTo = (short?)reading?.AyahTo,
        };
        db.Activities.Add(activity);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException error) when (AppDbContext.IsUniqueViolation(error))
        {
            return ApiError.Conflict("ALREADY_SUBMITTED",
                isTadarus ? "Anda sudah mengisi bacaan tadarus hari ini." : "Anda sudah mengisi laporan hari ini.");
        }
        catch (DbUpdateException error)
        {
            loggers.CreateLogger(nameof(SubmitActivity)).LogError(error, "[submitActivity] failed");
            return ApiError.Of(StatusCodes.Status500InternalServerError, "UNKNOWN",
                isTadarus ? "Bacaan gagal disimpan. Silakan coba lagi." : "Laporan gagal disimpan. Silakan coba lagi.");
        }

        await audit.LogAsync(LogAction.SubmitActivity, user.Id, new
        {
            programId = program.Id,
            program = program.Slug,
            date = today.ToString("yyyy-MM-dd"),
            status = status.ToCode(),
            reading,
        });

        return Results.Created((string?)null, new
        {
            Message = isTadarus ? "Bacaan tersimpan" : "Laporan tersimpan",
            Activity = ActivityView.From(activity),
        });
    }

    /// <summary>Same rules and messages as the previous Zod schema (submitTadarusSchema).</summary>
    public static Reading? ValidateReading(SubmitActivityRequest body, FieldErrors errors)
    {
        Surah? CheckSurah(int? value, string field)
        {
            var surah = value is { } n ? Quran.GetSurah(n) : null;
            if (surah is null) errors.Add(field, "Pilih surah");
            return surah;
        }

        bool CheckAyah(int? value, Surah? surah, string field)
        {
            if (value is not { } ayah) { errors.Add(field, "Isi nomor ayat"); return false; }
            if (ayah < 1) { errors.Add(field, "Minimal ayat 1"); return false; }
            if (surah is not null && ayah > surah.Ayahs) { errors.Add(field, $"{surah.Name} hanya {surah.Ayahs} ayat"); return false; }
            return surah is not null;
        }

        var from = CheckSurah(body.SurahFrom, "surahFrom");
        var to = CheckSurah(body.SurahTo, "surahTo");
        var fromOk = CheckAyah(body.AyahFrom, from, "ayahFrom");
        var toOk = CheckAyah(body.AyahTo, to, "ayahTo");
        if (!fromOk || !toOk) return null;

        var reading = new Reading(body.SurahFrom!.Value, body.AyahFrom!.Value, body.SurahTo!.Value, body.AyahTo!.Value);
        if (Quran.AyahIndex(reading.End) < Quran.AyahIndex(reading.Start))
        {
            errors.Add("ayahTo", "Akhir bacaan tidak boleh sebelum awal bacaan");
            return null;
        }
        return reading;
    }
}
