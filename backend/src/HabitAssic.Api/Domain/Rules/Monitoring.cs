using System.Globalization;

namespace HabitAssic.Api.Domain.Rules;

public sealed record MemberInfo(Guid Id, string? Name, string Email, string? Image, Role Role, bool IsActive, DateTime CreatedAt, Guid? GroupId = null)
{
    public string DisplayName => string.IsNullOrWhiteSpace(Name) ? Email : Name.Trim();

    public static MemberInfo From(User u) => new(u.Id, u.Name, u.Email, u.Image, u.Role, u.IsActive, u.CreatedAt, u.GroupId);
}

public sealed record MemberActivity(Guid UserId, DateOnly Date, ActivityStatus Status, Reading? Reading);

public sealed record MonitoringRow(
    MemberInfo Member,
    int Jamaah,
    int Sendiri,
    int Hadir,
    int Ayat, // Tadarus: ayahs read in the month
    int Missed,
    int TotalInput,
    int EffectiveDays,
    int Percentage);

public sealed record DailyPoint(DateOnly Date, int Members, int Jamaah, int Sendiri, int Hadir, int Missed);

public enum SortKey { Name, Input, Jamaah, Sendiri, Ayat, Percentage }

/// <summary>
/// Pure admin-monitoring logic. Uses the same <see cref="AttendanceStats.Compute"/> as the member pages,
/// so an admin always sees exactly what the member sees.
/// </summary>
public static class Monitoring
{
    public const int PageSize = 20;

    private static readonly StringComparer Collator =
        StringComparer.Create(CultureInfo.GetCultureInfo("id-ID"), CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace);

    public static int CompareNames(MemberInfo a, MemberInfo b) => Collator.Compare(a.DisplayName, b.DisplayName);

    public static List<MonitoringRow> BuildRows(
        IReadOnlyList<MemberInfo> members,
        IEnumerable<MemberActivity> activities,
        MonthRef month,
        DateOnly today,
        ProgramWindow program,
        IAppClock clock)
    {
        var byUser = activities.GroupBy(a => a.UserId).ToDictionary(g => g.Key, g => g.ToList());

        return members.Select(member =>
        {
            var mine = byUser.GetValueOrDefault(member.Id) ?? [];
            var stats = AttendanceStats.Compute(month, today,
                mine.Select(a => new ActivityView(a.Date, a.Status, null, default, a.Reading)),
                new WindowBounds([clock.DateOf(member.CreatedAt), program.StartDate], [program.EndDate], program.ScheduleDays));
            return new MonitoringRow(member, stats.Jamaah, stats.Sendiri, stats.Hadir,
                TadarusRules.SumAyahs(mine.Select(a => a.Reading)), stats.Missed,
                stats.Jamaah + stats.Sendiri + stats.Hadir, stats.EffectiveDays, stats.Percentage);
        }).ToList();
    }

    /// <summary>
    /// One row per member over several months: counts are summed and the percentage is recomputed from the
    /// sums (BR-4), so a 3-month period weighs every counted day equally.
    /// </summary>
    public static List<MonitoringRow> Combine(IEnumerable<IReadOnlyList<MonitoringRow>> months) =>
        months.SelectMany(rows => rows)
            .GroupBy(r => r.Member.Id)
            .Select(g =>
            {
                var jamaah = g.Sum(r => r.Jamaah);
                var hadir = g.Sum(r => r.Hadir);
                var effective = g.Sum(r => r.EffectiveDays);
                return new MonitoringRow(g.First().Member, jamaah, g.Sum(r => r.Sendiri), hadir, g.Sum(r => r.Ayat),
                    g.Sum(r => r.Missed), g.Sum(r => r.TotalInput), effective, AttendanceStats.PercentageOf(jamaah + hadir, effective));
            })
            .ToList();

    /// <summary>Daily points summed per month (member-days): the chart of a multi-month period.</summary>
    public static DailyPoint SumMonth(MonthRef month, IReadOnlyList<DailyPoint> days) =>
        new(month.FirstDay, days.Sum(d => d.Members), days.Sum(d => d.Jamaah), days.Sum(d => d.Sendiri),
            days.Sum(d => d.Hadir), days.Sum(d => d.Missed));

    public static List<MonitoringRow> Sort(IEnumerable<MonitoringRow> rows, SortKey key, bool descending)
    {
        var sign = descending ? -1 : 1;
        int Value(MonitoringRow r) => key switch
        {
            SortKey.Input => r.TotalInput,
            SortKey.Jamaah => r.Jamaah,
            SortKey.Sendiri => r.Sendiri,
            SortKey.Ayat => r.Ayat,
            _ => r.Percentage,
        };

        var list = rows.ToList();
        list.Sort((a, b) =>
        {
            var primary = key == SortKey.Name ? CompareNames(a.Member, b.Member) : Value(a).CompareTo(Value(b));
            // Stable tie-break by name so pages don't shuffle between requests.
            return primary != 0 ? primary * sign : CompareNames(a.Member, b.Member);
        });
        return list;
    }

    public static (List<T> Items, int Page, int PageCount, int Total) Paginate<T>(IReadOnlyList<T> items, int page, int pageSize = PageSize)
    {
        var pageCount = Math.Max(1, (int)Math.Ceiling(items.Count / (double)pageSize));
        var current = Math.Clamp(page, 1, pageCount);
        return (items.Skip((current - 1) * pageSize).Take(pageSize).ToList(), current, pageCount, items.Count);
    }

    /// <summary>
    /// Participation per day for the last <paramref name="days"/> days (oldest first). A member counts from
    /// their join day; missed = members − reports (today included). Unscheduled days have no members.
    /// </summary>
    public static List<DailyPoint> DailyParticipation(
        DateOnly today,
        int days,
        IReadOnlyList<MemberInfo> members,
        IEnumerable<MemberActivity> activities,
        ProgramWindow program,
        IAppClock clock)
    {
        var joined = members.Select(m => (m.Id, From: clock.DateOf(m.CreatedAt))).ToList();
        var ids = joined.Select(m => m.Id).ToHashSet();
        var counts = activities.Where(a => ids.Contains(a.UserId))
            .GroupBy(a => a.Date)
            .ToDictionary(g => g.Key, g => (
                Jamaah: g.Count(a => a.Status == ActivityStatus.Jamaah),
                Sendiri: g.Count(a => a.Status == ActivityStatus.Sendiri),
                Hadir: g.Count(a => a.Status == ActivityStatus.Hadir)));

        var points = new List<DailyPoint>(days);
        for (var i = days - 1; i >= 0; i--)
        {
            var date = today.AddDays(-i);
            var inProgram = program.IsInWindow(date) && program.IsScheduledOn(date);
            var memberCount = inProgram ? joined.Count(m => m.From <= date) : 0;
            var (jamaah, sendiri, hadir) = counts.GetValueOrDefault(date);
            points.Add(new DailyPoint(date, memberCount, jamaah, sendiri, hadir,
                Math.Max(0, memberCount - jamaah - sendiri - hadir)));
        }
        return points;
    }
}
