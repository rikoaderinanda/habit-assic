using System.Security.Claims;

using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Infrastructure;

/// <summary>
/// The signed-in, active user — read from the database on every request (once per request). The cookie
/// only carries the user id, so role changes and deactivation take effect immediately.
/// </summary>
public sealed class CurrentUser(IHttpContextAccessor http, AppDbContext db)
{
    private User? _user;
    private bool _loaded;

    public bool HasSession => UserId is not null;

    private Guid? UserId =>
        Guid.TryParse(http.HttpContext?.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    public async Task<User?> GetAsync()
    {
        if (_loaded) return _user;
        _loaded = true;
        if (UserId is not { } id) return null;
        _user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == id && u.IsActive);
        return _user;
    }

    /// <summary>For handlers behind <see cref="AccessFilters"/>: the user is guaranteed to be loaded.</summary>
    public User Required => _user ?? throw new InvalidOperationException("Endpoint is missing RequireMember()/RequireAdmin().");
}

public static class AccessFilters
{
    /// <summary>401 without a valid session (or when the account was deactivated).</summary>
    public static TBuilder RequireMember<TBuilder>(this TBuilder builder) where TBuilder : IEndpointConventionBuilder =>
        builder.AddEndpointFilter(async (ctx, next) =>
        {
            var current = ctx.HttpContext.RequestServices.GetRequiredService<CurrentUser>();
            if (await current.GetAsync() is null)
                return ApiError.Unauthenticated(current.HasSession);
            return await next(ctx);
        });

    /// <summary>403 for members without the ADMIN role (read from the database, never from the cookie).</summary>
    public static TBuilder RequireAdmin<TBuilder>(this TBuilder builder) where TBuilder : IEndpointConventionBuilder =>
        builder.AddEndpointFilter(async (ctx, next) =>
        {
            var current = ctx.HttpContext.RequestServices.GetRequiredService<CurrentUser>();
            var user = await current.GetAsync();
            if (user is null) return ApiError.Unauthenticated(current.HasSession);
            if (user.Role != Role.Admin) return ApiError.Forbidden();
            return await next(ctx);
        });
}
