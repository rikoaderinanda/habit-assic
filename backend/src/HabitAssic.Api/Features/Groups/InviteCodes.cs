using System.Security.Cryptography;
using System.Text;

namespace HabitAssic.Api.Features.Groups;

/// <summary>
/// Group invite codes: "XXXX-XXXX" from 31 unambiguous characters (no 0/O, 1/I/L), about 8·10¹¹ combinations,
/// so they cannot be guessed. Members type them, so input is forgiving (case, spaces, missing dash).
/// </summary>
public static class InviteCodes
{
    private const string Alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

    public static string New()
    {
        Span<char> chars = stackalloc char[9];
        for (var i = 0; i < chars.Length; i++)
            chars[i] = i == 4 ? '-' : Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)];
        return new string(chars);
    }

    /// <summary>" asr7 k3pq " / "ASR7K3PQ" → "ASR7-K3PQ". Null when it cannot be a code.</summary>
    public static string? Normalize(string? input)
    {
        if (string.IsNullOrWhiteSpace(input)) return null;
        var compact = new StringBuilder();
        foreach (var c in input.Trim().ToUpperInvariant())
        {
            if (char.IsWhiteSpace(c) || c == '-') continue;
            if (!char.IsAsciiLetterOrDigit(c)) return null;
            compact.Append(c);
        }
        return compact.Length == 8 ? $"{compact.ToString(0, 4)}-{compact.ToString(4, 4)}" : null;
    }
}
