using System.Text.Json.Serialization;

namespace HabitAssic.Api.Domain.Rules;

public sealed record Surah(int Number, string Name, int Ayahs);

public readonly record struct AyahRef(int Surah, int Ayah);

/// <summary>A passage read, from SurahFrom:AyahFrom through SurahTo:AyahTo (inclusive, may cross surahs) — BR-15.</summary>
public readonly record struct Reading(int SurahFrom, int AyahFrom, int SurahTo, int AyahTo)
{
    [JsonIgnore] public AyahRef Start => new(SurahFrom, AyahFrom);
    [JsonIgnore] public AyahRef End => new(SurahTo, AyahTo);

    /// <summary>Ayahs in the reading, both ends inclusive; 0 when it runs backwards.</summary>
    [JsonIgnore] public int Length => Math.Max(0, Quran.AyahIndex(End) - Quran.AyahIndex(Start) + 1);

    /// <summary>Narrow stored nullable columns to a reading (all four set, or none).</summary>
    public static Reading? From(int? surahFrom, int? ayahFrom, int? surahTo, int? ayahTo) =>
        surahFrom is { } sf && ayahFrom is { } af && surahTo is { } st && ayahTo is { } at
            ? new Reading(sf, af, st, at)
            : null;
}

/// <summary>Static Qur'an reference data (mushaf Hafs / Kemenag RI numbering, 6.236 ayat) and pure helpers.</summary>
public static class Quran
{
    public static readonly IReadOnlyList<Surah> Surahs = new (string Name, int Ayahs)[]
    {
        ("Al-Fatihah", 7),
        ("Al-Baqarah", 286),
        ("Ali 'Imran", 200),
        ("An-Nisa'", 176),
        ("Al-Ma'idah", 120),
        ("Al-An'am", 165),
        ("Al-A'raf", 206),
        ("Al-Anfal", 75),
        ("At-Taubah", 129),
        ("Yunus", 109),
        ("Hud", 123),
        ("Yusuf", 111),
        ("Ar-Ra'd", 43),
        ("Ibrahim", 52),
        ("Al-Hijr", 99),
        ("An-Nahl", 128),
        ("Al-Isra'", 111),
        ("Al-Kahf", 110),
        ("Maryam", 98),
        ("Taha", 135),
        ("Al-Anbiya'", 112),
        ("Al-Hajj", 78),
        ("Al-Mu'minun", 118),
        ("An-Nur", 64),
        ("Al-Furqan", 77),
        ("Asy-Syu'ara'", 227),
        ("An-Naml", 93),
        ("Al-Qasas", 88),
        ("Al-'Ankabut", 69),
        ("Ar-Rum", 60),
        ("Luqman", 34),
        ("As-Sajdah", 30),
        ("Al-Ahzab", 73),
        ("Saba'", 54),
        ("Fatir", 45),
        ("Yasin", 83),
        ("As-Saffat", 182),
        ("Sad", 88),
        ("Az-Zumar", 75),
        ("Gafir", 85),
        ("Fussilat", 54),
        ("Asy-Syura", 53),
        ("Az-Zukhruf", 89),
        ("Ad-Dukhan", 59),
        ("Al-Jasiyah", 37),
        ("Al-Ahqaf", 35),
        ("Muhammad", 38),
        ("Al-Fath", 29),
        ("Al-Hujurat", 18),
        ("Qaf", 45),
        ("Az-Zariyat", 60),
        ("At-Tur", 49),
        ("An-Najm", 62),
        ("Al-Qamar", 55),
        ("Ar-Rahman", 78),
        ("Al-Waqi'ah", 96),
        ("Al-Hadid", 29),
        ("Al-Mujadilah", 22),
        ("Al-Hasyr", 24),
        ("Al-Mumtahanah", 13),
        ("As-Saff", 14),
        ("Al-Jumu'ah", 11),
        ("Al-Munafiqun", 11),
        ("At-Tagabun", 18),
        ("At-Talaq", 12),
        ("At-Tahrim", 12),
        ("Al-Mulk", 30),
        ("Al-Qalam", 52),
        ("Al-Haqqah", 52),
        ("Al-Ma'arij", 44),
        ("Nuh", 28),
        ("Al-Jinn", 28),
        ("Al-Muzzammil", 20),
        ("Al-Muddassir", 56),
        ("Al-Qiyamah", 40),
        ("Al-Insan", 31),
        ("Al-Mursalat", 50),
        ("An-Naba'", 40),
        ("An-Nazi'at", 46),
        ("'Abasa", 42),
        ("At-Takwir", 29),
        ("Al-Infitar", 19),
        ("Al-Mutaffifin", 36),
        ("Al-Insyiqaq", 25),
        ("Al-Buruj", 22),
        ("At-Tariq", 17),
        ("Al-A'la", 19),
        ("Al-Gasyiyah", 26),
        ("Al-Fajr", 30),
        ("Al-Balad", 20),
        ("Asy-Syams", 15),
        ("Al-Lail", 21),
        ("Ad-Duha", 11),
        ("Asy-Syarh", 8),
        ("At-Tin", 8),
        ("Al-'Alaq", 19),
        ("Al-Qadr", 5),
        ("Al-Bayyinah", 8),
        ("Az-Zalzalah", 8),
        ("Al-'Adiyat", 11),
        ("Al-Qari'ah", 11),
        ("At-Takasur", 8),
        ("Al-'Asr", 3),
        ("Al-Humazah", 9),
        ("Al-Fil", 5),
        ("Quraisy", 4),
        ("Al-Ma'un", 7),
        ("Al-Kausar", 3),
        ("Al-Kafirun", 6),
        ("An-Nasr", 3),
        ("Al-Lahab", 5),
        ("Al-Ikhlas", 4),
        ("Al-Falaq", 5),
        ("An-Nas", 6)
    }.Select((s, i) => new Surah(i + 1, s.Name, s.Ayahs)).ToArray();

    /// <summary>First ayah of each juz, as (surah, ayah).</summary>
    private static readonly (int Surah, int Ayah)[] JuzStarts = [(1, 1), (2, 142), (2, 253), (3, 93), (4, 24), (4, 148), (5, 83), (6, 111), (7, 88), (8, 41), (9, 93), (11, 6), (12, 53), (15, 1), (17, 1), (18, 75), (21, 1), (23, 1), (25, 21), (27, 56), (29, 46), (33, 31), (36, 28), (39, 32), (41, 47), (46, 1), (51, 31), (58, 1), (67, 1), (78, 1)];

    /// <summary>Offsets[n − 1] = ayahs in surahs 1 … n−1.</summary>
    private static readonly int[] Offsets = BuildOffsets();

    public static int SurahCount => Surahs.Count;
    public static readonly int TotalAyahs = Offsets[^1] + Surahs[^1].Ayahs;

    private static int[] BuildOffsets()
    {
        var offsets = new int[Surahs.Count];
        for (var i = 1; i < offsets.Length; i++) offsets[i] = offsets[i - 1] + Surahs[i - 1].Ayahs;
        return offsets;
    }

    public static Surah? GetSurah(int number) => number >= 1 && number <= Surahs.Count ? Surahs[number - 1] : null;

    public static bool IsValid(AyahRef r) => GetSurah(r.Surah) is { } s && r.Ayah >= 1 && r.Ayah <= s.Ayahs;

    /// <summary>Position in the whole mushaf, 1 (Al-Fatihah 1) … 6.236 (An-Nas 6).</summary>
    public static int AyahIndex(AyahRef r) => Offsets[r.Surah - 1] + r.Ayah;

    /// <summary>Inverse of <see cref="AyahIndex"/>; wraps past An-Nas back to Al-Fatihah.</summary>
    public static AyahRef AyahAt(int index)
    {
        var i = ((index - 1) % TotalAyahs + TotalAyahs) % TotalAyahs + 1;
        var surah = Surahs.Count;
        while (Offsets[surah - 1] >= i) surah--;
        return new AyahRef(surah, i - Offsets[surah - 1]);
    }

    /// <summary>Juz (1–30) an ayah belongs to.</summary>
    public static int JuzOf(AyahRef r)
    {
        var index = AyahIndex(r);
        var juz = 1;
        for (var j = 0; j < JuzStarts.Length; j++)
            if (AyahIndex(new AyahRef(JuzStarts[j].Surah, JuzStarts[j].Ayah)) <= index) juz = j + 1;
        return juz;
    }

    /// <summary>Where to continue after a reading (An-Nas 6 → Al-Fatihah 1: a new khatam).</summary>
    public static AyahRef NextAyah(Reading r) => AyahAt(AyahIndex(r.End) + 1);

    public static string FormatAyah(AyahRef r) => $"{GetSurah(r.Surah)?.Name ?? $"Surah {r.Surah}"} {r.Ayah}";

    /// <summary>"Al-Baqarah 1–25" within one surah, "Al-Baqarah 280 – Ali 'Imran 10" across surahs.</summary>
    public static string FormatReading(Reading r)
    {
        if (r.SurahFrom != r.SurahTo) return $"{FormatAyah(r.Start)} – {FormatAyah(r.End)}";
        var name = GetSurah(r.SurahFrom)?.Name ?? $"Surah {r.SurahFrom}";
        return r.AyahFrom == r.AyahTo ? $"{name} {r.AyahFrom}" : $"{name} {r.AyahFrom}–{r.AyahTo}";
    }
}
