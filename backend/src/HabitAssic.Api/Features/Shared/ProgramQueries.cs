using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Features.Shared;

public sealed record ProgramWithUsage(HabitProgram Program, int ActivityCount);

/// <summary>Programs belong to a group: every query here is scoped to one.</summary>
public sealed class ProgramQueries(AppDbContext db)
{
    /// <summary>Programs members can currently report on, oldest first (Subuh Berjamaah is the primary one).</summary>
    public Task<List<HabitProgram>> ListActiveAsync(Guid groupId) =>
        db.Programs.AsNoTracking().Where(p => p.GroupId == groupId && p.Active).OrderBy(p => p.CreatedAt).ToListAsync();

    /// <summary>
    /// The group's active programs (none without an active group), then the member's own habits, plus any
    /// program the member has history in (inactive ones, or the programs of a group they were moved out of) —
    /// for the stats/history pickers. Group programs first, then personal ones.
    /// </summary>
    public Task<List<HabitProgram>> ListForUserAsync(Guid userId, Guid? groupId) =>
        db.Programs.AsNoTracking()
            .Where(p => (groupId != null && p.GroupId == groupId && p.Active)
                || p.OwnerUserId == userId
                || (p.OwnerUserId == null && p.Activities.Any(a => a.UserId == userId)))
            .OrderByDescending(p => groupId != null && p.GroupId == groupId && p.Active)
            .ThenBy(p => p.OwnerUserId != null)
            .ThenByDescending(p => p.Active)
            .ThenBy(p => p.CreatedAt)
            .ToListAsync();

    /// <summary>A member's personal habits (active first, then archived), oldest first.</summary>
    public Task<List<HabitProgram>> ListPersonalAsync(Guid userId) =>
        db.Programs.AsNoTracking()
            .Where(p => p.OwnerUserId == userId)
            .OrderByDescending(p => p.Active).ThenBy(p => p.CreatedAt)
            .ToListAsync();

    public Task<HabitProgram?> BySlugAsync(Guid groupId, string slug) =>
        db.Programs.AsNoTracking().FirstOrDefaultAsync(p => p.GroupId == groupId && p.Slug == slug);

    public async Task<List<ProgramWithUsage>> ListAllWithUsageAsync(Guid groupId)
    {
        var rows = await db.Programs.AsNoTracking()
            .Where(p => p.GroupId == groupId)
            .OrderByDescending(p => p.Active).ThenBy(p => p.CreatedAt)
            .Select(p => new { Program = p, Count = p.Activities.Count })
            .ToListAsync();
        return rows.Select(r => new ProgramWithUsage(r.Program, r.Count)).ToList();
    }
}
