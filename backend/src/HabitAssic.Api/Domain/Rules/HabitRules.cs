using System.Globalization;
using System.Text;

namespace HabitAssic.Api.Domain.Rules;

/// <summary>Pure rules for personal habits (a member's own programs).</summary>
public static class HabitRules
{
    /// <summary>Active personal habits per member: enough for a routine, few enough to stay focused.</summary>
    public const int MaxActive = 10;

    public const int NameMin = 2;
    public const int NameMax = 60;

    /// <summary>Slug prefix of every personal habit: never collides with a group program's slug in the pickers.</summary>
    public const string SlugPrefix = "habit-";

    /// <summary>Colour keys the app knows (the SPA maps each to a theme-safe colour).</summary>
    public static readonly IReadOnlySet<string> Colors =
        new HashSet<string> { "emerald", "teal", "sky", "indigo", "violet", "rose", "orange", "amber" };

    /// <summary>Icon keys: lower-case words with hyphens (the SPA falls back to a default for unknown keys).</summary>
    public static bool IsValidIcon(string icon) =>
        icon.Length is > 0 and <= 32 && icon.All(c => c is (>= 'a' and <= 'z') or '-');

    /// <summary>
    /// Members may tick today, and yesterday (forgot to tick before sleeping): only a day the habit is open on
    /// (active, in its window, on its weekly schedule) and not before the habit was created.
    /// </summary>
    public static bool CanCheck(ProgramWindow window, DateOnly createdOn, DateOnly day, DateOnly today) =>
        (day == today || day == today.AddDays(-1)) && day >= createdOn && window.IsOpenOn(day);

    /// <summary>"Al-Mulk sebelum tidur" → "habit-al-mulk-sebelum-tidur" (ASCII, at most 64 characters).</summary>
    public static string Slug(string name)
    {
        var builder = new StringBuilder();
        foreach (var c in name.Normalize(NormalizationForm.FormD).ToLowerInvariant())
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            if (c is (>= 'a' and <= 'z') or (>= '0' and <= '9')) builder.Append(c);
            else if (c is '\'' or '’' or '`') continue; // Qur'an → quran
            else if (builder.Length > 0 && builder[^1] != '-') builder.Append('-');
        }
        var body = builder.ToString().Trim('-');
        if (body.Length == 0) body = "kebiasaan";
        var max = 64 - SlugPrefix.Length - 4; // room for a "-NNN" suffix
        if (body.Length > max) body = body[..max].TrimEnd('-');
        return SlugPrefix + body;
    }

    /// <summary>First of slug, slug-2, slug-3 … that is not taken yet.</summary>
    public static string UniqueSlug(string slug, IReadOnlySet<string> taken)
    {
        if (!taken.Contains(slug)) return slug;
        for (var i = 2; ; i++)
        {
            var candidate = $"{slug}-{i}";
            if (!taken.Contains(candidate)) return candidate;
        }
    }
}
