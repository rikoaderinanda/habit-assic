using System.Text.Json;
using System.Text.Json.Serialization;

using HabitAssic.Api.Data;
using HabitAssic.Api.Domain.Rules;
using HabitAssic.Api.Features.Admin;
using HabitAssic.Api.Features.Auth;
using HabitAssic.Api.Features.Groups;
using HabitAssic.Api.Features.Habits;
using HabitAssic.Api.Features.Member;
using HabitAssic.Api.Features.Shared;
using HabitAssic.Api.Infrastructure;

using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;

if (args is ["migrate", ..])
{
    // Migration job (Cloud Run Job / compose "migrate"): needs only the database, not the web settings.
    // From a checkout, the root .env is read like the Prisma CLI does (real environment variables win).
    DotEnv.LoadNearest(Directory.GetCurrentDirectory());
    // A direct/session connection: the advisory lock needs one (a transaction pooler would break it).
    // DATABASE_URL_UNPOOLED is what `neon env pull` / `neon deploy` write next to the pooled DATABASE_URL.
    var url = new[] { "DATABASE_URL_UNPOOLED", "DIRECT_URL", "DATABASE_URL" }.Select(Environment.GetEnvironmentVariable)
        .FirstOrDefault(v => !string.IsNullOrWhiteSpace(v));
    var databaseDirectory = Migrator.FindDatabaseDirectory();
    if (url is null || databaseDirectory is null)
    {
        Console.Error.WriteLine(url is null ? "DATABASE_URL (or DATABASE_URL_UNPOOLED / DIRECT_URL) is required." : "database/migrations not found.");
        return 1;
    }
    try
    {
        return await Migrator.RunAsync(ConnectionStrings.ToNpgsql(url), databaseDirectory, Console.WriteLine);
    }
    catch (Exception error)
    {
        // The failed migration was rolled back (one transaction each); nothing was recorded for it.
        Console.Error.WriteLine($"Migration failed, rolled back: {error.Message}");
        return 1;
    }
}

var builder = WebApplication.CreateBuilder(args);
if (builder.Environment.IsDevelopment())
{
    // Development: read the repository-root .env (shared with the migration CLI).
    DotEnv.LoadNearest(builder.Environment.ContentRootPath);
    builder.Configuration.AddEnvironmentVariables();
}

var settings = AppSettings.Load(builder.Configuration);
var services = builder.Services;

services.AddSingleton(settings);
services.AddSingleton<IAppClock>(new AppClock(settings.TimeZone));
services.AddDbContext<AppDbContext>(o => o.UseNpgsql(ConnectionStrings.ToNpgsql(settings.DatabaseUrl), AppDbContext.MapEnums));

services.AddHttpContextAccessor();
services.AddScoped<CurrentUser>();
services.AddScoped<GroupScope>();
services.AddScoped<AuditLogger>();
services.AddScoped<ProgramQueries>();
services.AddScoped<ActivityQueries>();
services.AddScoped<MonitoringService>();

services.ConfigureHttpJsonOptions(o =>
{
    // Enum values travel as the same UPPER_SNAKE codes stored in PostgreSQL ("JAMAAH", "ADMIN", "MISSED").
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseUpper));
    o.SerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.Never;
});

// Session cookies must survive restarts and be readable by every instance: persist the key ring.
// Default: in PostgreSQL (Cloud Run has no persistent disk). DATA_PROTECTION_KEYS_PATH = a folder instead
// (a mounted volume on Docker/VPS; the E2E suite uses one).
var dataProtection = services.AddDataProtection().SetApplicationName("habit-assic");
if (settings.DataProtectionKeysPath is { } keysPath)
    dataProtection.PersistKeysToFileSystem(new DirectoryInfo(keysPath));
else
    dataProtection.PersistKeysToDbContext<AppDbContext>();

services.Configure<ForwardedHeadersOptions>(o =>
{
    // Behind the hosting provider's proxy/load balancer: trust X-Forwarded-For/Proto for scheme & client IP.
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.KnownIPNetworks.Clear();
    o.KnownProxies.Clear();
});

services.AddAppAuthentication(settings, builder.Environment);
services.AddProblemDetails();

var app = builder.Build();

app.UseForwardedHeaders();
app.UseExceptionHandler(error => error.Run(ctx =>
    // Never leak exception details to the client; they are in the server log.
    ApiError.Of(StatusCodes.Status500InternalServerError, "UNKNOWN", "Terjadi kesalahan. Silakan coba lagi.").ExecuteAsync(ctx)));
if (!app.Environment.IsDevelopment()) app.UseHsts();

app.UseSecurityHeaders();
app.UseNoStoreForApi();
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx =>
    {
        // Vite emits content-hashed files under /assets: cache them forever; everything else revalidates.
        ctx.Context.Response.Headers.CacheControl = ctx.Context.Request.Path.StartsWithSegments("/assets")
            ? "public, max-age=31536000, immutable"
            : "no-cache";
    },
});

app.UseAuthentication();
app.UseCsrfHeaderCheck();
app.UseAuthorization();

// Liveness (the process answers) and readiness (the database answers) for uptime checks.
app.MapGet("/api/health", () => Results.Ok(new { status = "ok" }));
app.MapGet("/api/health/ready", async (AppDbContext db, ILogger<AppDbContext> logger, CancellationToken ct) =>
{
    try
    {
        if (await db.Database.CanConnectAsync(ct)) return Results.Ok(new { status = "ok" });
    }
    catch (Exception error)
    {
        logger.LogWarning(error, "[health] database check failed");
    }
    return Results.Json(new { status = "unavailable" }, statusCode: StatusCodes.Status503ServiceUnavailable);
});
app.MapAuthEndpoints();
app.MapMemberEndpoints();
app.MapAdminEndpoints();
app.MapGroupEndpoints();
app.MapHabitEndpoints();
app.MapFallback("/api/{**rest}", () => ApiError.NotFound("Endpoint tidak ditemukan."));

// SPA: every other route is handled by React Router.
app.MapFallbackToFile("index.html", new StaticFileOptions
{
    OnPrepareResponse = ctx => ctx.Context.Response.Headers.CacheControl = "no-cache",
});

app.Run();
return 0;

/// <summary>Exposed for integration tests (WebApplicationFactory).</summary>
public partial class Program;
