using HabitAssic.Api.Common;
using HabitAssic.Api.Domain;
using HabitAssic.Api.Domain.Rules;
using HabitAssic.Api.Features.Admin;

namespace HabitAssic.Tests;

/// <summary>Port of tests/unit/monitoring.test.ts, date.test.ts and safe-redirect.test.ts.</summary>
public class MonitoringTests
{
    private static readonly IAppClock Wib = new AppClock(TimeZoneInfo.FindSystemTimeZoneById("Asia/Jakarta"));
    private static readonly ProgramWindow Always = new(true, null, null, []);
    private static DateOnly D(string key) => DateOnly.Parse(key);
    private static readonly Guid A = Guid.NewGuid(), B = Guid.NewGuid();

    private static MemberInfo Member(Guid id, string? name, string joinedUtc = "2026-08-01T00:00:00Z") =>
        new(id, name, $"{name?.ToLowerInvariant() ?? "anon"}@x.test", null, Role.User, true,
            DateTime.Parse(joinedUtc, null, System.Globalization.DateTimeStyles.AdjustToUniversal));

    [Fact]
    public void Computes_per_member_numbers_consistent_with_the_member_view()
    {
        var rows = Monitoring.BuildRows(
            [Member(A, "Ali"), Member(B, "Budi", "2026-09-19T17:30:00Z")], // Budi joins 20 Sep WIB
            [
                new MemberActivity(A, D("2026-09-01"), ActivityStatus.Jamaah, null),
                new MemberActivity(A, D("2026-09-02"), ActivityStatus.Sendiri, null),
                new MemberActivity(B, D("2026-09-20"), ActivityStatus.Jamaah, null),
                new MemberActivity(Guid.NewGuid(), D("2026-09-01"), ActivityStatus.Jamaah, null),
            ],
            new MonthRef(2026, 9), D("2026-09-21"), Always, Wib);

        Assert.Equal((1, 1, 2, 18, 20, 5), (rows[0].Jamaah, rows[0].Sendiri, rows[0].TotalInput, rows[0].Missed, rows[0].EffectiveDays, rows[0].Percentage));
        Assert.Equal((1, 0, 0, 1, 100), (rows[1].Jamaah, rows[1].Sendiri, rows[1].Missed, rows[1].EffectiveDays, rows[1].Percentage));
    }

    private static readonly MonitoringRow[] Rows =
    [
        new(Member(Guid.Parse("00000000-0000-0000-0000-000000000001"), "citra"), 5, 0, 0, 0, 0, 5, 0, 50),
        new(Member(Guid.Parse("00000000-0000-0000-0000-000000000002"), "Ahmad"), 3, 6, 0, 0, 0, 9, 0, 30),
        new(Member(Guid.Parse("00000000-0000-0000-0000-000000000003"), "budi"), 8, 1, 0, 0, 0, 9, 0, 80),
        new(Member(Guid.Parse("00000000-0000-0000-0000-000000000004"), null) with { Email = "4@x.test" }, 0, 0, 0, 0, 0, 0, 0, 0),
    ];

    private static IEnumerable<int> Ids(IEnumerable<MonitoringRow> rows) => rows.Select(r => int.Parse(r.Member.Id.ToString()[^1..]));

    [Fact]
    public void Sorts_by_name_case_insensitively_falling_back_to_email() =>
        Assert.Equal([4, 2, 3, 1], Ids(Monitoring.Sort(Rows, SortKey.Name, false)));

    [Fact]
    public void Sorts_numerically_with_a_stable_name_tie_break()
    {
        Assert.Equal([3, 1, 2, 4], Ids(Monitoring.Sort(Rows, SortKey.Percentage, true)));
        Assert.Equal([2, 3, 1, 4], Ids(Monitoring.Sort(Rows, SortKey.Input, true)));
        Assert.Equal([4, 1, 3, 2], Ids(Monitoring.Sort(Rows, SortKey.Sendiri, false)));
    }

    [Fact]
    public void Paginates_and_clamps_out_of_range_pages()
    {
        var items = Enumerable.Range(0, 45).ToList();
        Assert.Equal((1, 3, 45), Pick(Monitoring.Paginate(items, 1)));
        Assert.Equal([40, 41, 42, 43, 44], Monitoring.Paginate(items, 3).Items);
        Assert.Equal(3, Monitoring.Paginate(items, 99).Page);
        Assert.Equal((1, 1, 0), Pick(Monitoring.Paginate(new List<int>(), 1)));
        static (int, int, int) Pick((List<int> Items, int Page, int PageCount, int Total) p) => (p.Page, p.PageCount, p.Total);
    }

    [Fact]
    public void Query_falls_back_to_safe_defaults_for_junk_input()
    {
        Assert.Equal(new MonitoringQuery("", SortKey.Name, false, 1, true), MonitoringQuery.Parse(null, "DROP TABLE", "sideways", "-3", "x"));
        Assert.Equal(new MonitoringQuery("", SortKey.Name, false, 1, true), MonitoringQuery.Parse(null, "2", null, null, null));
        Assert.Equal(new MonitoringQuery("ali", SortKey.Percentage, true, 2, false), MonitoringQuery.Parse("  ali ", "percentage", "desc", "2", "inactive"));
    }

    [Fact]
    public void Daily_participation_counts_members_from_their_join_day()
    {
        var points = Monitoring.DailyParticipation(D("2026-09-03"), 3,
            [Member(A, "a"), Member(B, "b", "2026-09-01T18:00:00Z")], // b joins 2 Sep WIB
            [
                new MemberActivity(A, D("2026-09-01"), ActivityStatus.Jamaah, null),
                new MemberActivity(A, D("2026-09-02"), ActivityStatus.Sendiri, null),
                new MemberActivity(B, D("2026-09-02"), ActivityStatus.Jamaah, null),
                new MemberActivity(Guid.NewGuid(), D("2026-09-03"), ActivityStatus.Jamaah, null),
            ],
            Always, Wib);
        Assert.Equal(
            [(D("2026-09-01"), 1, 1, 0, 0), (D("2026-09-02"), 2, 1, 1, 0), (D("2026-09-03"), 2, 0, 0, 2)],
            points.Select(p => (p.Date, p.Members, p.Jamaah, p.Sendiri, p.Missed)));

        var window = Monitoring.DailyParticipation(D("2026-09-02"), 2, [Member(A, "a")], [], Always with { StartDate = D("2026-09-02") }, Wib);
        Assert.Equal([0, 1], window.Select(p => p.Members));
    }

    [Fact]
    public void Csv_quotes_and_neutralises_formula_injection()
    {
        Assert.Equal("\"Ali \"\"Abu\"\" Bakar\"", Csv.EscapeCell("Ali \"Abu\" Bakar"));
        Assert.Equal("\"a,b\"", Csv.EscapeCell("a,b"));
        Assert.Equal("83", Csv.EscapeCell(83));
        Assert.Equal("", Csv.EscapeCell(null));
        Assert.Equal("\"'=HYPERLINK(\"\"http://evil\"\")\"", Csv.EscapeCell("=HYPERLINK(\"http://evil\")"));
        Assert.Equal("'+62812", Csv.EscapeCell("+62812"));
        Assert.Equal("'-1", Csv.EscapeCell("-1"));
        Assert.Equal("﻿Nama,Persentase\r\nAli,83\r\n", Csv.Build([["Nama", "Persentase"], ["Ali", 83]]));
    }

    [Theory]
    [InlineData("2026-09-04T17:30:00Z", "2026-09-05")] // 00:30 WIB
    [InlineData("2026-09-04T21:30:00Z", "2026-09-05")] // Subuh 04:30 WIB = 21:30 UTC the day before
    [InlineData("2026-09-05T16:59:00Z", "2026-09-05")] // 23:59 WIB
    [InlineData("2026-09-05T17:00:00Z", "2026-09-06")] // 00:00 WIB
    public void Uses_the_wib_calendar_day(string utc, string expected) =>
        Assert.Equal(D(expected), Wib.DateOf(DateTime.Parse(utc, null, System.Globalization.DateTimeStyles.AdjustToUniversal)));

    [Fact]
    public void Parses_and_clamps_month_keys()
    {
        Assert.Equal(new MonthRef(2026, 9), MonthRef.Parse("2026-09"));
        Assert.Null(MonthRef.Parse("2026-13"));
        Assert.Null(MonthRef.Parse("26-09"));
        var max = new MonthRef(2026, 10);
        Assert.Equal(max, MonthRef.Resolve("2027-01", max));
        Assert.Equal(new MonthRef(2026, 8), MonthRef.Resolve("2025-01", max, new MonthRef(2026, 8)));
        Assert.Equal(new MonthRef(2027, 1), new MonthRef(2026, 12).AddMonths(1));
        Assert.Equal(29, new MonthRef(2028, 2).DaysInMonth);
    }

    [Fact]
    public void Period_lists_months_oldest_first_clamped_to_a_year_and_the_floor()
    {
        var last = new MonthRef(2026, 12);
        Assert.Equal([last], MonthRef.Period(null, last));
        Assert.Equal([last], MonthRef.Period("rusak", last));
        Assert.Equal([last], MonthRef.Period("2027-02", last));
        Assert.Equal([new MonthRef(2026, 10), new MonthRef(2026, 11), last], MonthRef.Period("2026-10", last));
        Assert.Equal(12, MonthRef.Period("2020-01", last).Count);
        Assert.Equal(new MonthRef(2026, 1), MonthRef.Period("2020-01", last)[0]);
        Assert.Equal(new MonthRef(2026, 8), MonthRef.Period("2020-01", last, new MonthRef(2026, 8))[0]);
    }

    [Theory]
    [InlineData("/dashboard/stats?month=2026-09#cal", "/dashboard/stats?month=2026-09#cal")]
    [InlineData("http://localhost:3000/admin/dashboard", "/admin/dashboard")]
    [InlineData("https://evil.example/phish", "/phish")]
    [InlineData("//evil.example/x", "/x")]
    [InlineData("/\\evil.example", "/")]
    [InlineData("javascript:alert(1)", "/dashboard")]
    [InlineData(null, "/dashboard")]
    [InlineData("", "/dashboard")]
    [InlineData("/login?callbackUrl=/login", "/dashboard")]
    [InlineData("/api/auth/signout", "/dashboard")]
    public void Safe_redirect_never_leaves_the_origin(string? input, string expected) =>
        Assert.Equal(expected, SafeRedirect.Path(input));

    [Fact]
    public void Combine_sums_months_per_member_and_recomputes_the_percentage()
    {
        var a = new MemberInfo(Guid.NewGuid(), "Ahmad", "a@x.id", null, Role.User, true, DateTime.UtcNow);
        var b = new MemberInfo(Guid.NewGuid(), "Budi", "b@x.id", null, Role.User, true, DateTime.UtcNow);
        IReadOnlyList<MonitoringRow> november = [new(a, 20, 5, 0, 0, 5, 25, 30, 67), new(b, 0, 0, 0, 0, 0, 0, 0, 0)];
        IReadOnlyList<MonitoringRow> december = [new(a, 10, 0, 0, 0, 0, 10, 10, 100), new(b, 3, 1, 0, 0, 6, 4, 10, 30)];

        var rows = Monitoring.Combine([november, december]).ToDictionary(r => r.Member.Id);

        // 30 jamaah of 40 counted days = 75% (not the average of 67% and 100%).
        Assert.Equal(new MonitoringRow(a, 30, 5, 0, 0, 5, 35, 40, 75), rows[a.Id]);
        Assert.Equal(new MonitoringRow(b, 3, 1, 0, 0, 6, 4, 10, 30), rows[b.Id]);
    }

    [Fact]
    public void SumMonth_adds_member_days_into_one_point()
    {
        var month = new MonthRef(2026, 11);
        DailyPoint[] days = [new(month.FirstDay, 3, 1, 1, 0, 1), new(month.FirstDay.AddDays(1), 3, 2, 0, 0, 1)];
        Assert.Equal(new DailyPoint(month.FirstDay, 6, 3, 1, 0, 2), Monitoring.SumMonth(month, days));
    }
}
