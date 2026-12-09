namespace HabitAssic.Api.Domain.Rules;

/// <summary>When members can report on a program: active flag, optional window and weekly schedule (BR-8, BR-13).</summary>
public sealed record ProgramWindow(bool Active, DateOnly? StartDate, DateOnly? EndDate, IReadOnlyList<int> ScheduleDays)
{
    /// <summary>Whether <paramref name="day"/> is on the weekly schedule (ignores active flag and window).</summary>
    public bool IsScheduledOn(DateOnly day) => ScheduleDays.Count == 0 || ScheduleDays.Contains(day.IsoWeekday());

    public bool IsInWindow(DateOnly day) =>
        (StartDate is not { } start || day >= start) && (EndDate is not { } end || day <= end);

    /// <summary>Whether members can report on <paramref name="day"/>.</summary>
    public bool IsOpenOn(DateOnly day) => Active && IsInWindow(day) && IsScheduledOn(day);

    /// <summary>First day on or after <paramref name="from"/> the program is open, within two weeks.</summary>
    public DateOnly? NextOpenDay(DateOnly from)
    {
        for (var i = 0; i < 14; i++)
        {
            var day = from.AddDays(i);
            if (IsOpenOn(day)) return day;
        }
        return null;
    }

    /// <summary>Latest scheduled day in the window on or before <paramref name="onOrBefore"/>, within two weeks.</summary>
    public DateOnly? LastScheduledDay(DateOnly onOrBefore)
    {
        for (var i = 0; i < 14; i++)
        {
            var day = onOrBefore.AddDays(-i);
            if (IsInWindow(day) && IsScheduledOn(day)) return day;
        }
        return null;
    }

    /// <summary>ISO weekdays, sorted and de-duplicated; null when any value is outside 1–7.</summary>
    public static List<int>? NormalizeSchedule(IEnumerable<int>? days)
    {
        var list = (days ?? []).Distinct().Order().ToList();
        return list.All(d => d is >= 1 and <= 7) ? list : null;
    }
}
