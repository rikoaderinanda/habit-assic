namespace HabitAssic.Api.Domain.Rules;

/// <summary>Status of one calendar day for a member in a program.</summary>
public enum DayState
{
    Jamaah,
    Sendiri,
    Hadir,
    /// <summary>In the window, in the past, not reported.</summary>
    Missed,
    /// <summary>Today, in the window, not reported yet.</summary>
    Pending,
    /// <summary>Before the member joined / outside the program window.</summary>
    Outside,
    /// <summary>Not a scheduled day for this program.</summary>
    Off,
    Future,
}

public sealed record ActivityView(
    DateOnly Date,
    ActivityStatus Status,
    string? Notes,
    DateTime CreatedAt,
    Reading? Reading)
{
    public static ActivityView From(Activity a) => new(a.Date, a.Status, a.Notes, a.CreatedAt, a.Reading);
}

public sealed record DayCell(DateOnly Date, DayState State, ActivityView? Activity);

public sealed record MonthlyStats(
    MonthRef Month,
    int DaysInMonth,
    int EffectiveDays, // reported + missed: the days the percentage is computed on
    int Jamaah,
    int Sendiri,
    int Hadir,
    int Missed,
    int Percentage, // (Jamaah or Hadir) ÷ effective days, 0–100, rounded (BR-4)
    IReadOnlyList<DayCell> Days);

public sealed record WindowBounds(
    IReadOnlyList<DateOnly?> NotBefore,
    IReadOnlyList<DateOnly?> NotAfter,
    IReadOnlyList<int> ScheduleDays);

public sealed record WeekBucket(string Label, int Jamaah, int Sendiri, int Missed);

/// <summary>
/// Pure attendance statistics shared by member pages and admin monitoring, so both always agree.
/// Day window (BR-5): max(month start, join date, program start) → min(month end, program end, today).
/// Today only counts once reported; days off the weekly schedule never count.
/// </summary>
public static class AttendanceStats
{
    public static int PercentageOf(int part, int effectiveDays) =>
        effectiveDays > 0 ? DateRules.RoundHalfUp((double)part / effectiveDays * 100) : 0;

    public static MonthlyStats Compute(MonthRef month, DateOnly today, IEnumerable<ActivityView> activities, WindowBounds? bounds = null)
    {
        bounds ??= new WindowBounds([], [], []);
        var from = bounds.NotBefore.OfType<DateOnly>().Append(month.FirstDay).Max();
        var to = bounds.NotAfter.OfType<DateOnly>().Append(month.LastDay).Min();
        var schedule = new ProgramWindow(true, null, null, bounds.ScheduleDays);

        var byDay = new Dictionary<DateOnly, ActivityView>();
        foreach (var a in activities) byDay[a.Date] = a;

        int jamaah = 0, sendiri = 0, hadir = 0, missed = 0;
        var days = new List<DayCell>(month.DaysInMonth);

        foreach (var date in month.EachDay())
        {
            byDay.TryGetValue(date, out var activity);
            DayState state;

            if (activity is not null)
            {
                // A stored report always counts, even outside the window (e.g. the start date moved later).
                switch (activity.Status)
                {
                    case ActivityStatus.Jamaah: state = DayState.Jamaah; jamaah++; break;
                    case ActivityStatus.Hadir: state = DayState.Hadir; hadir++; break;
                    default: state = DayState.Sendiri; sendiri++; break;
                }
            }
            else if (date < from || date > to) state = date > today ? DayState.Future : DayState.Outside;
            else if (!schedule.IsScheduledOn(date)) state = DayState.Off;
            else if (date > today) state = DayState.Future;
            else if (date == today) state = DayState.Pending;
            else { state = DayState.Missed; missed++; }

            days.Add(new DayCell(date, state, activity));
        }

        var effective = jamaah + sendiri + hadir + missed;
        // A program only has JAMAAH/SENDIRI or HADIR reports: Jamaah ÷ days for Shalat, Hadir ÷ sessions for Tadarus.
        return new MonthlyStats(month, days.Count, effective, jamaah, sendiri, hadir, missed,
            PercentageOf(jamaah + hadir, effective), days);
    }

    /// <summary>
    /// Several months as one: counts summed, days concatenated, percentage recomputed on the summed days
    /// (not an average of monthly percentages). Month is the last one.
    /// </summary>
    public static MonthlyStats Combine(IReadOnlyList<MonthlyStats> months)
    {
        if (months.Count == 1) return months[0];
        var jamaah = months.Sum(m => m.Jamaah);
        var hadir = months.Sum(m => m.Hadir);
        var effective = months.Sum(m => m.EffectiveDays);
        return new MonthlyStats(months[^1].Month, months.Sum(m => m.DaysInMonth), effective, jamaah,
            months.Sum(m => m.Sendiri), hadir, months.Sum(m => m.Missed), PercentageOf(jamaah + hadir, effective),
            months.SelectMany(m => m.Days).ToList());
    }

    /// <summary>
    /// Consecutive JAMAAH days ending today — or yesterday while today is unreported, so the streak
    /// doesn't "break" at dawn before the member reports (BR-12).
    /// </summary>
    public static int JamaahStreak(IEnumerable<(DateOnly Date, ActivityStatus Status)> activities, DateOnly today)
    {
        var list = activities.ToList();
        var jamaahDays = list.Where(a => a.Status == ActivityStatus.Jamaah).Select(a => a.Date).ToHashSet();
        var reportedToday = list.Any(a => a.Date == today);

        var cursor = reportedToday ? today : today.AddDays(-1);
        var streak = 0;
        while (jamaahDays.Contains(cursor))
        {
            streak++;
            cursor = cursor.AddDays(-1);
        }
        return streak;
    }

    /// <summary>
    /// Personal habit: consecutive scheduled days done, ending today — or yesterday while today is not done yet
    /// (same grace as <see cref="JamaahStreak"/>). Days off the weekly schedule neither count nor break it;
    /// the walk stops at <paramref name="notBefore"/> (the day the habit was created). Looks back up to one year.
    /// </summary>
    public static int HabitStreak(IEnumerable<DateOnly> doneDays, IReadOnlyList<int> scheduleDays, DateOnly today, DateOnly notBefore)
    {
        var done = doneDays.ToHashSet();
        var schedule = new ProgramWindow(true, null, null, scheduleDays);
        var cursor = done.Contains(today) ? today : today.AddDays(-1);
        var streak = 0;
        for (var i = 0; i < 366 && cursor >= notBefore; i++, cursor = cursor.AddDays(-1))
        {
            if (done.Contains(cursor)) streak++;
            else if (schedule.IsScheduledOn(cursor)) break;
        }
        return streak;
    }

    /// <summary>Split the month into 7-day buckets (1–7, 8–14, …) for the weekly chart.</summary>
    public static List<WeekBucket> WeeklyBuckets(MonthlyStats stats)
    {
        var buckets = new List<WeekBucket>();
        for (var i = 0; i < stats.Days.Count; i += 7)
        {
            var slice = stats.Days.Skip(i).Take(7).ToList();
            var first = slice[0].Date.Day;
            var last = slice[^1].Date.Day;
            buckets.Add(new WeekBucket(
                first == last ? $"{first}" : $"{first}–{last}",
                slice.Count(d => d.State == DayState.Jamaah),
                slice.Count(d => d.State == DayState.Sendiri),
                slice.Count(d => d.State == DayState.Missed)));
        }
        return buckets;
    }
}
