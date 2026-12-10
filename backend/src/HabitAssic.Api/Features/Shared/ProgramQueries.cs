using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Features.Shared;

public sealed record ProgramWithUsage(HabitProgram Program, int ActivityCount);

public sealed class ProgramQueries(AppDbContext db)
{
    /// <summary>Programs members can currently report on, oldest first (Subuh Berjamaah is the primary one).</summary>
    public Task<List<HabitProgram>> ListActiveAsync() =>
        db.Programs.AsNoTracking().Where(p => p.Active).OrderBy(p => p.CreatedAt).ToListAsync();

    /// <summary>Active programs plus inactive ones the member has history in (for stats/history pickers).</summary>
    public Task<List<HabitProgram>> ListForUserAsync(Guid userId) =>
        db.Programs.AsNoTracking()
            .Where(p => p.Active || p.Activities.Any(a => a.UserId == userId))
            .OrderByDescending(p => p.Active).ThenBy(p => p.CreatedAt)
            .ToListAsync();

    public Task<HabitProgram?> BySlugAsync(string slug) =>
        db.Programs.AsNoTracking().FirstOrDefaultAsync(p => p.Slug == slug);

    public async Task<List<ProgramWithUsage>> ListAllWithUsageAsync()
    {
        var rows = await db.Programs.AsNoTracking()
            .OrderByDescending(p => p.Active).ThenBy(p => p.CreatedAt)
            .Select(p => new { Program = p, Count = p.Activities.Count })
            .ToListAsync();
        return rows.Select(r => new ProgramWithUsage(r.Program, r.Count)).ToList();
    }
}
