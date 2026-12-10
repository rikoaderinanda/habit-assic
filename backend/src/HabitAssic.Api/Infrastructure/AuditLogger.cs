using System.Text.Json;

using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;

namespace HabitAssic.Api.Infrastructure;

/// <summary>
/// Appends audit log entries. Never throws: a failed audit write must not break the user's action, so
/// failures go to the server log only. Always called after the main change has been committed.
/// </summary>
public sealed class AuditLogger(AppDbContext db, IHttpContextAccessor http, ILogger<AuditLogger> logger)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    public async Task LogAsync(LogAction action, Guid? userId, object? metadata = null)
    {
        var entry = new AuditLog
        {
            UserId = userId,
            Action = action,
            Metadata = metadata is null ? null : JsonSerializer.SerializeToDocument(metadata, Json),
            IpAddress = ClientIp(),
        };
        try
        {
            db.Logs.Add(entry);
            await db.SaveChangesAsync();
        }
        catch (Exception error)
        {
            db.Entry(entry).State = Microsoft.EntityFrameworkCore.EntityState.Detached;
            logger.LogError(error, "[audit] failed to record {Action}", action);
        }
    }

    /// <summary>Client IP after ForwardedHeaders processing (proxy-aware), truncated to the column size.</summary>
    private string? ClientIp()
    {
        var ip = http.HttpContext?.Connection.RemoteIpAddress?.ToString();
        return ip is null ? null : ip.Length > 45 ? ip[..45] : ip;
    }
}
