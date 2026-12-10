namespace HabitAssic.Api.Common;

public static class SafeRedirect
{
    private static readonly Uri Base = new("http://internal.invalid");

    /// <summary>
    /// Turn an untrusted returnUrl into a same-origin path, preventing open redirects. Absolute URLs keep
    /// only their path/query/hash (the origin is discarded).
    /// </summary>
    public static string Path(string? value, string fallback = "/dashboard")
    {
        if (string.IsNullOrEmpty(value) || value.Length > 2048) return fallback;

        // Browsers (WHATWG URL) treat "\" as "/" in http(s) URLs: normalise first so "/\evil" is seen as "//evil".
        if (!Uri.TryCreate(Base, value.Replace('\\', '/'), out var url)) return fallback;
        if (url.Scheme is not ("http" or "https")) return fallback;

        var path = url.AbsolutePath + url.Query + url.Fragment;
        if (!path.StartsWith('/') || path.StartsWith("//")) return fallback;
        // Never bounce back into the auth flow.
        if (path == "/login" || path.StartsWith("/login?") || path.StartsWith("/api/auth")) return fallback;
        return path;
    }
}
