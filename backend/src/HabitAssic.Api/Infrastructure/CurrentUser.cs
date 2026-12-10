using System.Security.Claims;

using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Infrastructure;

/// <summary>
/// The signed-in, active user (with their group) — read from the database on every request (once per
/// request). The cookie only carries the user id, so role, group and deactivation changes take effect
/// immediately.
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
        _user = await db.Users.AsNoTracking().Include(u => u.Group).FirstOrDefaultAsync(u => u.Id == id && u.IsActive);
        return _user;
    }

    /// <summary>For handlers behind <see cref="AccessFilters"/>: the user is guaranteed to be loaded.</summary>
    public User Required => _user ?? throw new InvalidOperationException("Endpoint is missing an access filter (RequireMember()/RequireAdmin()).");

    /// <summary>For handlers behind <see cref="AccessFilters.RequireGroupMember{TBuilder}"/>: the user's active group.</summary>
    public Group RequiredGroup => Required.Group ?? throw new InvalidOperationException("Endpoint is missing RequireGroupMember().");
}

public static class AccessFilters
{
    private static async Task<(User? User, IResult? Denied)> LoadAsync(EndpointFilterInvocationContext ctx)
    {
        var current = ctx.HttpContext.RequestServices.GetRequiredService<CurrentUser>();
        var user = await current.GetAsync();
        return user is null ? (null, ApiError.Unauthenticated(current.HasSession)) : (user, null);
    }

    /// <summary>
    /// Why a user cannot use their group's pages: NO_GROUP (join with an invite code first) or
    /// GROUP_INACTIVE. Null when they can.
    /// </summary>
    public static IResult? GroupDenial(User user) => user.Group switch
    {
        null => ApiError.Of(StatusCodes.Status403Forbidden, "NO_GROUP", "Anda belum tergabung dalam grup. Masukkan kode undangan dari admin grup."),
        { IsActive: false } => ApiError.Of(StatusCodes.Status403Forbidden, "GROUP_INACTIVE", "Grup Anda sedang tidak aktif. Hubungi admin grup."),
        _ => null,
    };

    /// <summary>401 without a valid session (or when the account was deactivated).</summary>
    public static TBuilder RequireMember<TBuilder>(this TBuilder builder) where TBuilder : IEndpointConventionBuilder =>
        builder.AddEndpointFilter(async (ctx, next) =>
        {
            var (_, denied) = await LoadAsync(ctx);
            return denied ?? await next(ctx);
        });

    /// <summary>Report / statistics / history: also needs an active group (403 NO_GROUP / GROUP_INACTIVE).</summary>
    public static TBuilder RequireGroupMember<TBuilder>(this TBuilder builder) where TBuilder : IEndpointConventionBuilder =>
        builder.AddEndpointFilter(async (ctx, next) =>
        {
            var (user, denied) = await LoadAsync(ctx);
            if (denied is not null) return denied;
            return GroupDenial(user!) ?? await next(ctx);
        });

    /// <summary>
    /// Admin pages: ADMIN (scoped to their own, active group) or SUPER_USER (any group). Roles are read
    /// from the database, never from the cookie.
    /// </summary>
    public static TBuilder RequireAdmin<TBuilder>(this TBuilder builder) where TBuilder : IEndpointConventionBuilder =>
        builder.AddEndpointFilter(async (ctx, next) =>
        {
            var (user, denied) = await LoadAsync(ctx);
            if (denied is not null) return denied;
            if (!user!.CanAdminister) return ApiError.Forbidden();
            if (user.Role == Role.Admin && GroupDenial(user) is { } groupDenied) return groupDenied;
            return await next(ctx);
        });

    /// <summary>Group management and SUPER_USER-only actions.</summary>
    public static TBuilder RequireSuperUser<TBuilder>(this TBuilder builder) where TBuilder : IEndpointConventionBuilder =>
        builder.AddEndpointFilter(async (ctx, next) =>
        {
            var (user, denied) = await LoadAsync(ctx);
            if (denied is not null) return denied;
            return user!.IsSuperUser ? await next(ctx) : ApiError.Forbidden("Hanya super user yang dapat melakukan ini.");
        });
}
