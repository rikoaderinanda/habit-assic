using HabitAssic.Api.Domain;
using HabitAssic.Api.Domain.Rules;

namespace HabitAssic.Tests;

/// <summary>Port of tests/unit/stats.test.ts (Business rules BR-4 … BR-7, BR-12).</summary>
public class AttendanceStatsTests
{
    private static readonly MonthRef Sep = new(2026, 9);
    private static DateOnly D(string key) => DateOnly.Parse(key);

    private static List<ActivityView> Acts(params (int From, int To, ActivityStatus Status)[] ranges) =>
        ranges.SelectMany(r => Enumerable.Range(r.From, r.To - r.From + 1)
                .Select(day => new ActivityView(new DateOnly(2026, 9, day), r.Status, null, default, null)))
            .ToList();

    private static WindowBounds Bounds(DateOnly? notBefore = null, DateOnly? notAfter = null, int[]? schedule = null) =>
        new([notBefore], [notAfter], schedule ?? []);

    [Fact]
    public void Reproduces_the_brief_example_30_days_25_jamaah_4_sendiri_1_missed_is_83_percent()
    {
        var s = AttendanceStats.Compute(Sep, D("2026-10-02"), Acts((1, 25, ActivityStatus.Jamaah), (26, 29, ActivityStatus.Sendiri)));
        Assert.Equal((30, 30, 25, 4, 1, 83), (s.DaysInMonth, s.EffectiveDays, s.Jamaah, s.Sendiri, s.Missed, s.Percentage));
        Assert.Equal(DayState.Missed, s.Days[29].State);
    }

    [Fact]
    public void Does_not_count_today_as_missed_before_it_is_reported()
    {
        var s = AttendanceStats.Compute(Sep, D("2026-09-27"), Acts((1, 26, ActivityStatus.Jamaah)));
        Assert.Equal((26, 0, 100), (s.EffectiveDays, s.Missed, s.Percentage));
        Assert.Equal(DayState.Pending, s.Days[26].State);
        Assert.Equal(DayState.Future, s.Days[27].State);
    }

    [Fact]
    public void Counts_today_once_it_is_reported()
    {
        var s = AttendanceStats.Compute(Sep, D("2026-09-27"), Acts((1, 26, ActivityStatus.Jamaah), (27, 27, ActivityStatus.Sendiri)));
        Assert.Equal(27, s.EffectiveDays);
        Assert.Equal(96, s.Percentage);
    }

    [Fact]
    public void Excludes_days_before_the_member_joined()
    {
        var s = AttendanceStats.Compute(Sep, D("2026-09-27"), Acts((20, 21, ActivityStatus.Jamaah)), Bounds(D("2026-09-20")));
        Assert.Equal(DayState.Outside, s.Days[18].State);
        Assert.Equal((5, 7, 29), (s.Missed, s.EffectiveDays, s.Percentage));
    }

    [Fact]
    public void Respects_the_program_window_on_both_ends()
    {
        var s = AttendanceStats.Compute(Sep, D("2026-10-05"), [], Bounds(D("2026-09-10"), D("2026-09-19")));
        Assert.Equal((10, 10), (s.EffectiveDays, s.Missed));
        Assert.Equal(DayState.Outside, s.Days[8].State);
        Assert.Equal(DayState.Outside, s.Days[19].State);
    }

    [Fact]
    public void Returns_zeros_for_a_future_month_and_a_member_who_has_not_joined_yet()
    {
        var future = AttendanceStats.Compute(new MonthRef(2026, 10), D("2026-09-27"), []);
        Assert.Equal((0, 0, 0), (future.EffectiveDays, future.Percentage, future.Missed));
        Assert.All(future.Days, d => Assert.Equal(DayState.Future, d.State));

        var notJoined = AttendanceStats.Compute(Sep, D("2026-10-05"), [], Bounds(D("2026-10-01")));
        Assert.Equal(0, notJoined.EffectiveDays);
    }

    [Fact]
    public void Still_counts_a_stored_report_that_falls_outside_the_window()
    {
        var s = AttendanceStats.Compute(Sep, D("2026-09-27"), Acts((5, 5, ActivityStatus.Jamaah)), Bounds(D("2026-09-10")));
        Assert.Equal(DayState.Jamaah, s.Days[4].State);
        Assert.Equal(1, s.Jamaah);
    }

    [Fact]
    public void Counts_only_scheduled_days()
    {
        var s = AttendanceStats.Compute(Sep, D("2026-09-28"),
            [new ActivityView(D("2026-09-14"), ActivityStatus.Hadir, null, default, null)], Bounds(schedule: [1]));
        // Mondays: 7 (missed), 14 (hadir), 21 (missed), 28 (today, pending).
        Assert.Equal((3, 1, 2, 33), (s.EffectiveDays, s.Hadir, s.Missed, s.Percentage));
        Assert.Equal(DayState.Pending, s.Days[27].State);
        Assert.Equal(DayState.Off, s.Days[15].State);
        Assert.Equal(DayState.Off, s.Days[28].State);
    }

    [Theory]
    [InlineData(25, 30, 83)]
    [InlineData(2, 3, 67)]
    [InlineData(1, 2, 50)]
    [InlineData(1, 8, 13)] // 12.5 rounds half up, like JavaScript Math.round
    [InlineData(0, 0, 0)]
    public void Percentage_rounds_half_up_and_guards_division_by_zero(int part, int total, int expected) =>
        Assert.Equal(expected, AttendanceStats.PercentageOf(part, total));

    private static IEnumerable<(DateOnly, ActivityStatus)> Days(int from, int to, ActivityStatus status, int month = 9) =>
        Enumerable.Range(from, to - from + 1).Select(d => (new DateOnly(2026, month, d), status));

    [Fact]
    public void Streak_counts_back_from_today_or_yesterday()
    {
        Assert.Equal(8, AttendanceStats.JamaahStreak(Days(20, 27, ActivityStatus.Jamaah), D("2026-09-27")));
        Assert.Equal(7, AttendanceStats.JamaahStreak(Days(20, 26, ActivityStatus.Jamaah), D("2026-09-27")));
    }

    [Fact]
    public void Streak_is_broken_by_sendiri_or_a_gap()
    {
        Assert.Equal(0, AttendanceStats.JamaahStreak(Days(20, 25, ActivityStatus.Jamaah).Concat(Days(26, 26, ActivityStatus.Sendiri)), D("2026-09-27")));
        Assert.Equal(5, AttendanceStats.JamaahStreak(Days(10, 20, ActivityStatus.Jamaah).Concat(Days(22, 26, ActivityStatus.Jamaah)), D("2026-09-27")));
        Assert.Equal(0, AttendanceStats.JamaahStreak(Days(20, 26, ActivityStatus.Jamaah).Concat(Days(27, 27, ActivityStatus.Sendiri)), D("2026-09-27")));
    }

    [Fact]
    public void Streak_spans_month_boundaries()
    {
        var acts = Days(30, 31, ActivityStatus.Jamaah, month: 8).Concat(Days(1, 1, ActivityStatus.Jamaah));
        Assert.Equal(3, AttendanceStats.JamaahStreak(acts, D("2026-09-02")));
    }

    [Fact]
    public void Weekly_buckets_split_the_month()
    {
        var s = AttendanceStats.Compute(Sep, D("2026-10-01"), Acts((1, 7, ActivityStatus.Jamaah), (8, 8, ActivityStatus.Sendiri)));
        var buckets = AttendanceStats.WeeklyBuckets(s);
        Assert.Equal(["1–7", "8–14", "15–21", "22–28", "29–30"], buckets.Select(b => b.Label));
        Assert.Equal(new WeekBucket("1–7", 7, 0, 0), buckets[0]);
        Assert.Equal(new WeekBucket("8–14", 0, 1, 6), buckets[1]);

        Assert.Equal("29–31", AttendanceStats.WeeklyBuckets(AttendanceStats.Compute(new MonthRef(2026, 10), D("2026-11-01"), []))[^1].Label);
        Assert.Equal(4, AttendanceStats.WeeklyBuckets(AttendanceStats.Compute(new MonthRef(2026, 2), D("2026-03-01"), [])).Count);
    }

    [Fact]
    public void Combine_sums_months_and_recomputes_the_percentage()
    {
        var sep = AttendanceStats.Compute(Sep, D("2026-10-05"), Acts((1, 30, ActivityStatus.Jamaah)));
        var oct = AttendanceStats.Compute(new MonthRef(2026, 10), D("2026-10-05"), []); // 1–4 missed, 5 pending
        var both = AttendanceStats.Combine([sep, oct]);
        Assert.Equal(new MonthRef(2026, 10), both.Month);
        Assert.Equal((30, 4, 34), (both.Jamaah, both.Missed, both.EffectiveDays));
        Assert.Equal(88, both.Percentage); // 30/34, not the average of 100% and 0%
        Assert.Equal(61, both.Days.Count);
        Assert.Same(sep, AttendanceStats.Combine([sep]));
    }
}
