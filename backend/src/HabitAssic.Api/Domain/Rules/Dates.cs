using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace HabitAssic.Api.Domain.Rules;

/// <summary>A calendar month. Serialised as "YYYY-MM".</summary>
[JsonConverter(typeof(MonthRefJsonConverter))]
public readonly partial record struct MonthRef(int Year, int Month) : IComparable<MonthRef>
{
    public static MonthRef Of(DateOnly date) => new(date.Year, date.Month);

    public DateOnly FirstDay => new(Year, Month, 1);
    public DateOnly LastDay => FirstDay.AddMonths(1).AddDays(-1);
    /// <summary>First day of the next month (exclusive bound for range queries).</summary>
    public DateOnly End => FirstDay.AddMonths(1);
    public int DaysInMonth => DateTime.DaysInMonth(Year, Month);

    public MonthRef AddMonths(int delta)
    {
        var index = Year * 12 + (Month - 1) + delta;
        return new MonthRef(index / 12, index % 12 + 1);
    }

    public IEnumerable<DateOnly> EachDay()
    {
        for (var d = FirstDay; d <= LastDay; d = d.AddDays(1)) yield return d;
    }

    public int CompareTo(MonthRef other) => (Year * 12 + Month).CompareTo(other.Year * 12 + other.Month);
    public static bool operator <(MonthRef a, MonthRef b) => a.CompareTo(b) < 0;
    public static bool operator >(MonthRef a, MonthRef b) => a.CompareTo(b) > 0;

    public string Key => $"{Year:D4}-{Month:D2}";
    public override string ToString() => Key;

    /// <summary>Parse "YYYY-MM"; null for malformed input so callers can fall back to the current month.</summary>
    public static MonthRef? Parse(string? key)
    {
        var match = MonthKeyPattern().Match(key ?? "");
        if (!match.Success) return null;
        var year = int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture);
        var month = int.Parse(match.Groups[2].Value, CultureInfo.InvariantCulture);
        if (month is < 1 or > 12 || year is < 2000 or > 2100) return null;
        return new MonthRef(year, month);
    }

    /// <summary>Month from "?month=YYYY-MM", clamped to [min, max]; invalid or missing values fall back to max.</summary>
    public static MonthRef Resolve(string? raw, MonthRef max, MonthRef? min = null)
    {
        var parsed = Parse(raw);
        if (parsed is null || parsed.Value > max) return max;
        if (min is { } floor && parsed.Value < floor) return floor;
        return parsed.Value;
    }

    /// <summary>Longest period a page sums (a year).</summary>
    public const int MaxPeriodMonths = 12;

    /// <summary>
    /// The months of a period ending at <paramref name="last"/>, oldest first: from "?from=YYYY-MM" (clamped to
    /// <paramref name="min"/> and to at most <see cref="MaxPeriodMonths"/>), or only <paramref name="last"/> when
    /// <paramref name="from"/> is missing, invalid or after it.
    /// </summary>
    public static List<MonthRef> Period(string? from, MonthRef last, MonthRef? min = null)
    {
        var floor = last.AddMonths(-(MaxPeriodMonths - 1));
        if (min is { } m && m > floor) floor = m;
        var first = from is null ? last : Resolve(from, last, floor);
        var months = new List<MonthRef>();
        for (var month = first; month.CompareTo(last) <= 0; month = month.AddMonths(1)) months.Add(month);
        return months;
    }

    [GeneratedRegex(@"^(\d{4})-(\d{2})$")]
    private static partial Regex MonthKeyPattern();
}

public sealed class MonthRefJsonConverter : JsonConverter<MonthRef>
{
    public override MonthRef Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) =>
        MonthRef.Parse(reader.GetString()) ?? throw new JsonException("Invalid month");

    public override void Write(Utf8JsonWriter writer, MonthRef value, JsonSerializerOptions options) =>
        writer.WriteStringValue(value.Key);
}

/// <summary>
/// Decides which calendar day an instant belongs to (BR-1): 04:30 WIB on the 5th is 21:30 UTC on the
/// 4th, but for the member it is the 5th. Everything else works on <see cref="DateOnly"/>.
/// </summary>
public interface IAppClock
{
    TimeZoneInfo TimeZone { get; }
    DateTimeOffset Now { get; }
    DateOnly Today { get; }
    DateOnly DateOf(DateTime utcInstant);
}

public sealed class AppClock(TimeZoneInfo timeZone, TimeProvider? time = null) : IAppClock
{
    public const string DefaultTimeZone = "Asia/Jakarta";
    private readonly TimeProvider _time = time ?? TimeProvider.System;

    public TimeZoneInfo TimeZone { get; } = timeZone;
    public DateTimeOffset Now => _time.GetUtcNow();
    public DateOnly Today => DateOf(Now.UtcDateTime);

    public DateOnly DateOf(DateTime utcInstant)
    {
        var utc = utcInstant.Kind == DateTimeKind.Utc ? utcInstant : DateTime.SpecifyKind(utcInstant, DateTimeKind.Utc);
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(utc, TimeZone));
    }
}

public static class DateRules
{
    /// <summary>1 = Monday … 7 = Sunday.</summary>
    public static int IsoWeekday(this DateOnly day) => day.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)day.DayOfWeek;

    /// <summary>JavaScript-style Math.round (half up), so percentages match the previous app exactly.</summary>
    public static int RoundHalfUp(double value) => (int)Math.Floor(value + 0.5);
}
