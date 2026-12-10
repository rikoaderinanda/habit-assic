using System.Text.Json;

using HabitAssic.Api.Domain;
using HabitAssic.Api.Domain.Rules;

namespace HabitAssic.Api.Features.Shared;

public static class EnumCodes
{
    /// <summary>"SubmitActivity" → "SUBMIT_ACTIVITY": the code stored in PostgreSQL and sent in JSON.</summary>
    public static string ToCode<T>(this T value) where T : struct, Enum =>
        JsonNamingPolicy.SnakeCaseUpper.ConvertName(value.ToString());

    public static bool TryParseCode<T>(string? code, out T value) where T : struct, Enum
    {
        foreach (var candidate in Enum.GetValues<T>())
        {
            if (candidate.ToCode() != code) continue;
            value = candidate;
            return true;
        }
        value = default;
        return false;
    }
}

public sealed record ProgramDto(
    Guid Id,
    string Slug,
    string Name,
    string? Description,
    bool Active,
    ProgramKind Kind,
    IReadOnlyList<int> ScheduleDays,
    DateOnly? StartDate,
    DateOnly? EndDate,
    bool Personal,
    string? Icon,
    string? Color)
{
    public static ProgramDto From(HabitProgram p) =>
        new(p.Id, p.Slug, p.Name, p.Description, p.Active, p.Kind, p.ScheduleDays, p.StartDate, p.EndDate,
            p.IsPersonal, p.Icon, p.Color);
}

public sealed record UserDto(Guid Id, string? Name, string Email, string? Image, Role Role, bool IsActive, DateOnly JoinedOn, Guid? GroupId)
{
    public static UserDto From(MemberInfo m, IAppClock clock) =>
        new(m.Id, m.Name, m.Email, m.Image, m.Role, m.IsActive, clock.DateOf(m.CreatedAt), m.GroupId);

    public static UserDto From(User u, IAppClock clock) => From(MemberInfo.From(u), clock);
}

public sealed record GroupDto(Guid Id, string Name, bool IsActive)
{
    public static GroupDto From(Group g) => new(g.Id, g.Name, g.IsActive);
}

/// <summary>Monthly numbers without the per-day cells (for compact cards).</summary>
public sealed record StatsSummary(MonthRef Month, int DaysInMonth, int EffectiveDays, int Jamaah, int Sendiri, int Hadir, int Missed, int Percentage)
{
    public static StatsSummary From(MonthlyStats s) =>
        new(s.Month, s.DaysInMonth, s.EffectiveDays, s.Jamaah, s.Sendiri, s.Hadir, s.Missed, s.Percentage);
}

/// <summary>Selected program + month for a page, resolved on the server from ?program=&amp;month=.</summary>
public sealed record MonthView(MonthRef Month, MonthRef MinMonth, MonthRef MaxMonth, DateOnly Today);
