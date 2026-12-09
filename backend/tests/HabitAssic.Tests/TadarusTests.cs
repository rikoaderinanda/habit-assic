using HabitAssic.Api.Domain.Rules;
using HabitAssic.Api.Features.Member;
using HabitAssic.Api.Infrastructure;

namespace HabitAssic.Tests;

/// <summary>Port of tests/unit/tadarus.test.ts (BR-13 … BR-15).</summary>
public class TadarusTests
{
    private static DateOnly D(string key) => DateOnly.Parse(key);
    private static Reading R(int sf, int af, int st, int at) => new(sf, af, st, at);

    [Fact]
    public void Has_114_surahs_and_6236_ayahs()
    {
        Assert.Equal(114, Quran.SurahCount);
        Assert.Equal(6236, Quran.TotalAyahs);
        Assert.Equal(new Surah(2, "Al-Baqarah", 286), Quran.Surahs[1]);
        Assert.Equal(new Surah(114, "An-Nas", 6), Quran.Surahs[113]);
    }

    [Fact]
    public void Maps_ayahs_to_mushaf_positions_and_back()
    {
        Assert.Equal(1, Quran.AyahIndex(new AyahRef(1, 1)));
        Assert.Equal(8, Quran.AyahIndex(new AyahRef(2, 1)));
        Assert.Equal(6236, Quran.AyahIndex(new AyahRef(114, 6)));
        foreach (var i in new[] { 1, 7, 8, 294, 3000, 6236 }) Assert.Equal(i, Quran.AyahIndex(Quran.AyahAt(i)));
        Assert.Equal(new AyahRef(1, 1), Quran.AyahAt(6237));
    }

    [Fact]
    public void Knows_the_juz_boundaries()
    {
        Assert.Equal(1, Quran.JuzOf(new AyahRef(2, 141)));
        Assert.Equal(2, Quran.JuzOf(new AyahRef(2, 142)));
        Assert.Equal(15, Quran.JuzOf(new AyahRef(18, 74)));
        Assert.Equal(16, Quran.JuzOf(new AyahRef(18, 75)));
        Assert.Equal(30, Quran.JuzOf(new AyahRef(114, 6)));
    }

    [Fact]
    public void Measures_and_formats_readings()
    {
        Assert.Equal(25, R(2, 1, 2, 25).Length);
        Assert.Equal(12, R(1, 1, 2, 5).Length);
        Assert.Equal(0, R(2, 10, 2, 9).Length);
        Assert.Equal("Al-Baqarah 1–25", Quran.FormatReading(R(2, 1, 2, 25)));
        Assert.Equal("Yasin 1", Quran.FormatReading(R(36, 1, 36, 1)));
        Assert.Equal("Al-Baqarah 280 – Ali 'Imran 10", Quran.FormatReading(R(2, 280, 3, 10)));
        Assert.Equal(new AyahRef(2, 1), Quran.NextAyah(R(1, 1, 1, 7)));
        Assert.Equal(new AyahRef(1, 1), Quran.NextAyah(R(114, 1, 114, 6)));
    }

    [Fact]
    public void Tracks_khatam_progress()
    {
        var empty = TadarusRules.ComputeProgress([]);
        Assert.Equal((0, 0, (AyahRef?)null, new AyahRef(1, 1), 0d), (empty.TotalAyahs, empty.Khatam, empty.Position, empty.Next, empty.Percent));

        var p = TadarusRules.ComputeProgress([R(1, 1, 1, 7), R(2, 1, 2, 141)]);
        Assert.Equal((148, (AyahRef?)new AyahRef(2, 141), 2.4), (p.TotalAyahs, p.Position, p.Percent));
        Assert.Equal(new AyahRef(2, 142), p.Next);
        Assert.Equal(10, TadarusRules.SumAyahs([R(2, 1, 2, 10), null]));
    }

    [Fact]
    public void Fills_the_bar_where_the_ayahs_were_read_in_any_order()
    {
        var alaq = TadarusRules.ComputeProgress([R(96, 1, 96, 5)]);
        var start = Quran.AyahIndex(new AyahRef(96, 1));
        Assert.Equal((5, 0.1, 0), (alaq.Covered, alaq.Percent, alaq.Khatam));
        Assert.Equal([new IndexRange(start, start + 4)], alaq.Ranges);
        Assert.Equal(96, alaq.Current!.Surah);
        Assert.Equal([new IndexRange(1, 5)], alaq.Current.AyahRanges);

        var gaps = TadarusRules.ComputeProgress([R(96, 1, 96, 5), R(96, 3, 96, 8), R(96, 12, 96, 12)]);
        Assert.Equal((9, 12), (gaps.Covered, gaps.TotalAyahs));
        Assert.Equal([new IndexRange(1, 8), new IndexRange(12, 12)], gaps.Current!.AyahRanges);

        Assert.Equal([new IndexRange(1, 12)], TadarusRules.ComputeProgress([R(1, 1, 1, 7), R(2, 1, 2, 5)]).Ranges);
    }

    [Fact]
    public void Completes_a_khatam_only_when_every_ayah_has_been_read()
    {
        var juz30 = TadarusRules.ComputeProgress([R(78, 1, 114, 6)]);
        Assert.Equal((0, new AyahRef(1, 1)), (juz30.Khatam, juz30.Next));

        var all = TadarusRules.ComputeProgress([R(78, 1, 114, 6), R(1, 1, 77, 50)]);
        Assert.Equal((1, Quran.TotalAyahs, 100d), (all.Khatam, all.Covered, all.Percent));

        var again = TadarusRules.ComputeProgress([R(78, 1, 114, 6), R(1, 1, 77, 50), R(1, 1, 1, 7)]);
        Assert.Equal((1, 7), (again.Khatam, again.Covered));
        Assert.Equal([new IndexRange(1, 7)], again.Ranges);
    }

    private static readonly ProgramWindow Monday = new(true, null, null, [1]);

    [Fact]
    public void Uses_iso_weekdays()
    {
        Assert.Equal(1, D("2026-09-28").IsoWeekday());
        Assert.Equal(7, D("2026-09-27").IsoWeekday());
    }

    [Fact]
    public void Opens_only_on_scheduled_days()
    {
        Assert.True(Monday.IsOpenOn(D("2026-09-28")));
        Assert.False(Monday.IsOpenOn(D("2026-09-29")));
        Assert.True((Monday with { ScheduleDays = [] }).IsOpenOn(D("2026-09-29")));
        Assert.False((Monday with { Active = false }).IsOpenOn(D("2026-09-28")));
    }

    [Fact]
    public void Finds_the_next_and_the_last_session()
    {
        Assert.Equal(D("2026-10-05"), Monday.NextOpenDay(D("2026-09-29")));
        Assert.Equal(D("2026-09-28"), Monday.NextOpenDay(D("2026-09-28")));
        Assert.Null((Monday with { EndDate = D("2026-10-01") }).NextOpenDay(D("2026-09-29")));
        Assert.Equal(D("2026-09-21"), Monday.LastScheduledDay(D("2026-09-27")));
        Assert.Null((Monday with { StartDate = D("2026-09-25") }).LastScheduledDay(D("2026-09-27")));
    }

    [Fact]
    public void Normalises_the_program_schedule()
    {
        Assert.Equal([1, 4], ProgramWindow.NormalizeSchedule([4, 1, 1]));
        Assert.Null(ProgramWindow.NormalizeSchedule([0]));
        Assert.Equal([], ProgramWindow.NormalizeSchedule(null));
    }

    private static Dictionary<string, string> Validate(int? sf, int? af, int? st, int? at)
    {
        var errors = new FieldErrors();
        SubmitActivity.ValidateReading(new SubmitActivityRequest(Guid.NewGuid(), null, null, sf, af, st, at), errors);
        return errors.Errors.ToDictionary();
    }

    [Fact]
    public void Accepts_forward_readings()
    {
        Assert.Empty(Validate(2, 1, 2, 25));
        Assert.Empty(Validate(2, 280, 3, 10));
    }

    [Fact]
    public void Rejects_ayahs_beyond_the_surah_and_backwards_ranges()
    {
        Assert.Equal("Al-Fatihah hanya 7 ayat", Validate(1, 1, 1, 8)["ayahTo"]);
        Assert.Equal("Akhir bacaan tidak boleh sebelum awal bacaan", Validate(3, 1, 2, 10)["ayahTo"]);
        Assert.Equal("Pilih surah", Validate(115, 1, 115, 1)["surahFrom"]);
        Assert.Equal("Isi nomor ayat", Validate(2, null, 2, 5)["ayahFrom"]);
        Assert.Equal("Minimal ayat 1", Validate(2, 0, 2, 5)["ayahFrom"]);
    }
}
