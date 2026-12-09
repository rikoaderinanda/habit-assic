using System.Net.Mail;

namespace HabitAssic.Api.Infrastructure;

/// <summary>
/// Validated configuration. Uses the same environment variable names as the previous app
/// (DATABASE_URL, AUTH_GOOGLE_ID, …) so existing .env files and hosting settings keep working.
/// Fails fast at startup with a readable list of every problem.
/// </summary>
public sealed record AppSettings(
    string DatabaseUrl,
    string GoogleClientId,
    string GoogleClientSecret,
    IReadOnlyList<string> AdminEmails,
    TimeZoneInfo TimeZone,
    string? DataProtectionKeysPath)
{
    public bool IsBootstrapAdmin(string email) => AdminEmails.Contains(email.Trim().ToLowerInvariant());

    public static AppSettings Load(IConfiguration config)
    {
        string? Get(params string[] keys) => keys.Select(k => config[k]).FirstOrDefault(v => !string.IsNullOrWhiteSpace(v))?.Trim();

        var errors = new List<string>();

        var databaseUrl = Get("DATABASE_URL", "ConnectionStrings:Default");
        if (databaseUrl is null) errors.Add("DATABASE_URL wajib diisi");

        // AUTH_GOOGLE_* as before; GOOGLE_CLIENT_* accepted as aliases.
        var clientId = Get("AUTH_GOOGLE_ID", "GOOGLE_CLIENT_ID");
        if (clientId is null) errors.Add("AUTH_GOOGLE_ID wajib diisi");
        var clientSecret = Get("AUTH_GOOGLE_SECRET", "GOOGLE_CLIENT_SECRET");
        if (clientSecret is null) errors.Add("AUTH_GOOGLE_SECRET wajib diisi");

        var adminEmails = (Get("ADMIN_EMAILS") ?? "")
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(e => e.ToLowerInvariant())
            .ToList();
        foreach (var email in adminEmails.Where(e => !MailAddress.TryCreate(e, out _)))
            errors.Add($"ADMIN_EMAILS berisi email yang tidak valid: {email}");

        TimeZoneInfo? timeZone = null;
        var tzId = Get("APP_TIMEZONE") ?? Domain.Rules.AppClock.DefaultTimeZone;
        try { timeZone = TimeZoneInfo.FindSystemTimeZoneById(tzId); }
        catch (Exception) { errors.Add($"APP_TIMEZONE bukan zona waktu IANA yang valid: {tzId}"); }

        if (errors.Count > 0)
            throw new InvalidOperationException(
                "Konfigurasi tidak valid:\n" + string.Join('\n', errors.Select(e => $"  - {e}")) + "\nLihat backend/README atau .env.example.");

        return new AppSettings(databaseUrl!, clientId!, clientSecret!, adminEmails, timeZone!, Get("DATA_PROTECTION_KEYS_PATH"));
    }
}

/// <summary>Development convenience: load KEY=VALUE pairs from the nearest .env (never overrides real env vars).</summary>
public static class DotEnv
{
    public static void LoadNearest(string startDirectory, int maxLevels = 4)
    {
        var dir = new DirectoryInfo(startDirectory);
        for (var i = 0; dir is not null && i <= maxLevels; i++, dir = dir.Parent)
        {
            var path = Path.Combine(dir.FullName, ".env");
            if (!File.Exists(path)) continue;
            foreach (var raw in File.ReadAllLines(path))
            {
                var line = raw.Trim();
                if (line.Length == 0 || line.StartsWith('#')) continue;
                var eq = line.IndexOf('=');
                if (eq <= 0) continue;
                var key = line[..eq].Trim();
                var value = line[(eq + 1)..].Trim();
                if (value.Length >= 2 && (value[0] == '"' && value[^1] == '"' || value[0] == '\'' && value[^1] == '\''))
                    value = value[1..^1];
                if (Environment.GetEnvironmentVariable(key) is null) Environment.SetEnvironmentVariable(key, value);
            }
            return;
        }
    }
}
