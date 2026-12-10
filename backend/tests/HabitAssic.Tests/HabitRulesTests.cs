using HabitAssic.Api.Domain.Rules;

namespace HabitAssic.Tests;

/// <summary>Personal habits: slugs, which days can be ticked, and streaks that follow the weekly schedule.</summary>
public class HabitRulesTests
{
    private static DateOnly D(string key) => DateOnly.Parse(key);
    private static ProgramWindow Window(bool active = true, int[]? schedule = null) => new(active, null, null, schedule ?? []);

    // 2026-12-10 is a Thursday (ISO 4).
    private static readonly DateOnly Today = D("2026-12-10");

    [Theory]
    [InlineData("Dhuha", "habit-dhuha")]
    [InlineData("Al-Mulk sebelum tidur", "habit-al-mulk-sebelum-tidur")]
    [InlineData("Tilawah Qur'an", "habit-tilawah-quran")]
    [InlineData("  Sedekah   Subuh!! ", "habit-sedekah-subuh")]
    [InlineData("Dzikir pagi & petang", "habit-dzikir-pagi-petang")]
    [InlineData("Café olahraga", "habit-cafe-olahraga")]
    [InlineData("🏃‍♂️", "habit-kebiasaan")]
    public void Slug_is_ascii_kebab_case_with_the_personal_prefix(string name, string expected) =>
        Assert.Equal(expected, HabitRules.Slug(name));

    [Fact]
    public void Slug_fits_the_column_even_with_a_suffix()
    {
        var slug = HabitRules.Slug(new string('a', 200));
        Assert.True(slug.Length + "-999".Length <= 64);
    }

    [Fact]
    public void Unique_slug_appends_the_first_free_number()
    {
        Assert.Equal("habit-dhuha", HabitRules.UniqueSlug("habit-dhuha", new HashSet<string>()));
        Assert.Equal("habit-dhuha-3", HabitRules.UniqueSlug("habit-dhuha", new HashSet<string> { "habit-dhuha", "habit-dhuha-2" }));
    }

    [Theory]
    [InlineData("sun", true)]
    [InlineData("book-open", true)]
    [InlineData("", false)]
    [InlineData("Sun", false)]
    [InlineData("<script>", false)]
    public void Icon_keys_are_lower_case_words(string icon, bool valid) => Assert.Equal(valid, HabitRules.IsValidIcon(icon));

    [Fact]
    public void Today_and_yesterday_can_be_ticked_but_nothing_older_or_newer()
    {
        var created = D("2026-12-01");
        Assert.True(HabitRules.CanCheck(Window(), created, Today, Today));
        Assert.True(HabitRules.CanCheck(Window(), created, Today.AddDays(-1), Today));
        Assert.False(HabitRules.CanCheck(Window(), created, Today.AddDays(-2), Today));
        Assert.False(HabitRules.CanCheck(Window(), created, Today.AddDays(1), Today));
    }

    [Fact]
    public void A_day_before_the_habit_existed_cannot_be_ticked() =>
        Assert.False(HabitRules.CanCheck(Window(), Today, Today.AddDays(-1), Today));

    [Fact]
    public void Archived_habits_and_days_off_the_schedule_cannot_be_ticked()
    {
        var created = D("2026-12-01");
        Assert.False(HabitRules.CanCheck(Window(active: false), created, Today, Today));
        // Senin & Kamis: Thursday yes, Wednesday (yesterday) no.
        Assert.True(HabitRules.CanCheck(Window(schedule: [1, 4]), created, Today, Today));
        Assert.False(HabitRules.CanCheck(Window(schedule: [1, 4]), created, Today.AddDays(-1), Today));
    }

    [Fact]
    public void Streak_counts_consecutive_days_and_waits_for_today()
    {
        var created = D("2026-11-01");
        DateOnly[] done = [D("2026-12-07"), D("2026-12-08"), D("2026-12-09")];
        // Today not ticked yet: the streak still stands on yesterday.
        Assert.Equal(3, AttendanceStats.HabitStreak(done, [], Today, created));
        Assert.Equal(4, AttendanceStats.HabitStreak([.. done, Today], [], Today, created));
        // A gap breaks it.
        Assert.Equal(1, AttendanceStats.HabitStreak([D("2026-12-07"), D("2026-12-09")], [], Today, created));
        Assert.Equal(0, AttendanceStats.HabitStreak([D("2026-12-07")], [], Today, created));
    }

    [Fact]
    public void Streak_skips_days_off_the_schedule()
    {
        // Puasa Senin-Kamis: Mon 30 Nov, Thu 3 Dec, Mon 7 Dec, Thu 10 Dec (today).
        DateOnly[] done = [D("2026-11-30"), D("2026-12-03"), D("2026-12-07"), Today];
        Assert.Equal(4, AttendanceStats.HabitStreak(done, [1, 4], Today, D("2026-11-01")));
        // Monday 7 Dec missed: only today counts.
        Assert.Equal(1, AttendanceStats.HabitStreak([D("2026-11-30"), D("2026-12-03"), Today], [1, 4], Today, D("2026-11-01")));
    }

    [Fact]
    public void Streak_stops_at_the_day_the_habit_was_created()
    {
        // Created on Monday 7 Dec with a Mon/Thu schedule; nothing before it counts as a break.
        Assert.Equal(2, AttendanceStats.HabitStreak([D("2026-12-07"), Today], [1, 4], Today, D("2026-12-07")));
    }
}
