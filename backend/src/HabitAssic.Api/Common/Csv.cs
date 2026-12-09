using System.Globalization;
using System.Text;

namespace HabitAssic.Api.Common;

/// <summary>
/// RFC 4180 CSV with spreadsheet formula-injection protection (OWASP): cells starting with
/// = + - @ TAB or CR are prefixed with a single quote. Output starts with a UTF-8 BOM so Excel shows
/// Indonesian names correctly.
/// </summary>
public static class Csv
{
    public static string EscapeCell(object? value)
    {
        switch (value)
        {
            case null: return "";
            case int or long or double or decimal:
                return Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";
        }

        var text = value.ToString() ?? "";
        if (text.Length > 0 && text[0] is '=' or '+' or '-' or '@' or '\t' or '\r') text = "'" + text;
        return text.IndexOfAny(['"', ',', '\r', '\n']) >= 0 ? $"\"{text.Replace("\"", "\"\"")}\"" : text;
    }

    public static string Build(IEnumerable<IEnumerable<object?>> rows)
    {
        var sb = new StringBuilder("﻿");
        foreach (var row in rows) sb.Append(string.Join(',', row.Select(EscapeCell))).Append("\r\n");
        return sb.ToString();
    }
}
