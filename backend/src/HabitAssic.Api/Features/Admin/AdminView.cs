using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;
using HabitAssic.Api.Domain.Rules;
using HabitAssic.Api.Features.Shared;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Features.Admin;

public sealed record AdminProgramDto(ProgramDto Program, int ActivityCount);

/// <summary>Selected program (default: first active) and month for admin pages.</summary>
public sealed record AdminView(
    IReadOnlyList<ProgramWithUsage> Programs,
    HabitProgram? Program,
    MonthView View)
{
    public IReadOnlyList<ProgramDto> ProgramDtos => Programs.Select(p => ProgramDto.From(p.Program)).ToList();

    public static async Task<AdminView> ResolveAsync(string? slug, string? month, ProgramQueries programs, AppDbContext db, IAppClock clock)
    {
        var today = clock.Today;
        var all = await programs.ListAllWithUsageAsync();
        var firstJoin = await db.Users.AsNoTracking().OrderBy(u => u.CreatedAt).Select(u => (DateTime?)u.CreatedAt).FirstOrDefaultAsync();
        var program = (all.FirstOrDefault(p => p.Program.Slug == slug)
            ?? all.FirstOrDefault(p => p.Program.Active)
            ?? all.FirstOrDefault())?.Program;

        var maxMonth = MonthRef.Of(today);
        var minMonth = firstJoin is { } first ? MonthRef.Of(clock.DateOf(first)) : maxMonth;
        return new AdminView(all, program, new MonthView(MonthRef.Resolve(month, maxMonth, minMonth), minMonth, maxMonth, today));
    }
}

/// <summary>?q=&amp;sort=&amp;dir=&amp;page=&amp;status= with safe fallbacks for junk input (like the previous Zod .catch()).</summary>
public sealed record MonitoringQuery(string Q, SortKey Sort, bool Descending, int Page, bool Active)
{
    public static MonitoringQuery Parse(string? q, string? sort, string? dir, string? page, string? status)
    {
        var search = (q ?? "").Trim();
        if (search.Length > 100) search = "";
        var sortKey = Enum.TryParse<SortKey>(sort, ignoreCase: true, out var s) && Enum.IsDefined(s) && !int.TryParse(sort, out _)
            ? s : SortKey.Name;
        var pageNumber = int.TryParse(page, out var p) && p is >= 1 and <= 10_000 ? p : 1;
        return new MonitoringQuery(search, sortKey, dir == "desc", pageNumber, status != "inactive");
    }

    public string SortCode => Sort.ToString().ToLowerInvariant();
    public string DirCode => Descending ? "desc" : "asc";
    public string StatusCode => Active ? "active" : "inactive";
}
