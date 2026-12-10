namespace HabitAssic.Api.Infrastructure;

/// <summary>Uniform error body consumed by the SPA: { code, message, fieldErrors? }.</summary>
public sealed record ErrorBody(string Code, string Message, IReadOnlyDictionary<string, string>? FieldErrors = null);

/// <summary>Uniform success body for mutations: { message }.</summary>
public sealed record MessageBody(string Message);

public static class ApiError
{
    public static IResult Of(int status, string code, string message, IReadOnlyDictionary<string, string>? fieldErrors = null) =>
        Results.Json(new ErrorBody(code, message, fieldErrors), statusCode: status);

    public static IResult Unauthenticated(bool hadSession = false) =>
        Of(StatusCodes.Status401Unauthorized, hadSession ? "SESSION_INVALID" : "UNAUTHENTICATED",
            hadSession
                ? "Akun Anda tidak aktif lagi atau sesi sudah kedaluwarsa. Silakan login kembali."
                : "Sesi berakhir. Silakan login kembali.");

    public static IResult Forbidden(string message = "Anda tidak memiliki akses admin.") => Of(StatusCodes.Status403Forbidden, "FORBIDDEN", message);

    public static IResult NotFound(string message = "Data tidak ditemukan.", string code = "NOT_FOUND") =>
        Of(StatusCodes.Status404NotFound, code, message);

    public static IResult Validation(IReadOnlyDictionary<string, string> fieldErrors, string message = "Periksa kembali isian Anda.") =>
        Of(StatusCodes.Status400BadRequest, "VALIDATION", message, fieldErrors);

    public static IResult BadRequest(string message = "Permintaan tidak valid.") =>
        Of(StatusCodes.Status400BadRequest, "BAD_REQUEST", message);

    public static IResult Conflict(string code, string message, IReadOnlyDictionary<string, string>? fieldErrors = null) =>
        Of(StatusCodes.Status409Conflict, code, message, fieldErrors);
}

/// <summary>Collects the first message per field, like the previous Zod-based validation.</summary>
public sealed class FieldErrors
{
    private readonly Dictionary<string, string> _errors = [];
    public bool Any => _errors.Count > 0;
    public IReadOnlyDictionary<string, string> Errors => _errors;

    public FieldErrors Add(string field, string message)
    {
        _errors.TryAdd(field, message);
        return this;
    }

    public FieldErrors When(bool condition, string field, string message) => condition ? Add(field, message) : this;
}
