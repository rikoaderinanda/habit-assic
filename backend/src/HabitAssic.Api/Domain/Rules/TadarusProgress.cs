namespace HabitAssic.Api.Domain.Rules;

/// <summary>Inclusive range of mushaf positions (see <see cref="Quran.AyahIndex"/>), 1 … 6.236.</summary>
public readonly record struct IndexRange(int From, int To);

public sealed record CurrentSurah(int Surah, int Covered, IReadOnlyList<IndexRange> AyahRanges);

public sealed record TadarusProgress(
    int TotalAyahs, // ayahs read across all reports (re-reading counts again)
    int Khatam, // times every ayah of the mushaf has been read
    int Covered, // distinct ayahs read in the current khatam
    double Percent, // covered ÷ 6.236, 0–100, one decimal
    IReadOnlyList<IndexRange> Ranges, // read parts of the current khatam, in mushaf order
    CurrentSurah? Current, // surah of the latest reading, with what has been read of it
    AyahRef? Position, // end of the latest reading
    AyahRef Next); // where the next reading continues from

public static class TadarusRules
{
    public static int SumAyahs(IEnumerable<Reading?> readings) => readings.Sum(r => r?.Length ?? 0);

    /// <summary>Contiguous runs of set flags in covered[from..to].</summary>
    private static List<IndexRange> Runs(bool[] covered, int from, int to, int offset = 0)
    {
        var output = new List<IndexRange>();
        for (var i = from; i <= to; i++)
        {
            if (!covered[i]) continue;
            var start = i;
            while (i + 1 <= to && covered[i + 1]) i++;
            output.Add(new IndexRange(start - offset, i - offset));
        }
        return output;
    }

    /// <summary>
    /// Lifetime progress from a member's readings, oldest first. A khatam is every ayah read at least
    /// once, in any order; the reading after a khatam starts the next one (until then the bar stays full).
    /// </summary>
    public static TadarusProgress ComputeProgress(IReadOnlyList<Reading> readings)
    {
        var total = Quran.TotalAyahs;
        var covered = new bool[total + 1];
        var count = 0;
        var khatam = 0;

        foreach (var r in readings)
        {
            if (count == total)
            {
                covered = new bool[total + 1];
                count = 0;
            }
            var from = Quran.AyahIndex(r.Start);
            var to = Quran.AyahIndex(r.End);
            for (var i = from; i <= to; i++)
            {
                if (covered[i]) continue;
                covered[i] = true;
                count++;
            }
            if (count == total) khatam++;
        }

        CurrentSurah? current = null;
        Reading? last = readings.Count > 0 ? readings[^1] : null;
        if (last is { } l)
        {
            var surah = Quran.Surahs[l.SurahTo - 1];
            var first = Quran.AyahIndex(new AyahRef(surah.Number, 1));
            var ayahRanges = Runs(covered, first, first + surah.Ayahs - 1, first - 1);
            current = new CurrentSurah(surah.Number, ayahRanges.Sum(x => x.To - x.From + 1), ayahRanges);
        }

        return new TadarusProgress(
            readings.Sum(r => r.Length),
            khatam,
            count,
            Math.Floor((double)count / total * 1000 + 0.5) / 10,
            Runs(covered, 1, total),
            current,
            last?.End,
            last is { } x ? Quran.NextAyah(x) : Quran.AyahAt(1));
    }
}
