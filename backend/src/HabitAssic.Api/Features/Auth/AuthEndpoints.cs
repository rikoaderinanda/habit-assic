using System.Security.Claims;

using HabitAssic.Api.Common;
using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;
using HabitAssic.Api.Features.Shared;
using HabitAssic.Api.Infrastructure;

using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.Google;
using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Features.Auth;

public static class AuthSetup
{
    /// <summary>Same redirect URI the Auth.js app registered in Google Cloud Console.</summary>
    public const string GoogleCallbackPath = "/api/auth/callback/google";

    public static IServiceCollection AddAppAuthentication(this IServiceCollection services, AppSettings settings, IHostEnvironment env)
    {
        services
            .AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
            .AddCookie(o =>
            {
                o.Cookie.Name = "habit.session";
                o.Cookie.HttpOnly = true;
                o.Cookie.SameSite = SameSiteMode.Lax;
                o.Cookie.SecurePolicy = env.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
                o.ExpireTimeSpan = TimeSpan.FromDays(30);
                o.SlidingExpiration = true;
                // An API: answer with status codes instead of redirecting to a login page.
                o.Events.OnRedirectToLogin = ctx => ApiError.Unauthenticated().ExecuteAsync(ctx.HttpContext);
                o.Events.OnRedirectToAccessDenied = ctx => ApiError.Forbidden().ExecuteAsync(ctx.HttpContext);
            })
            .AddGoogle(o =>
            {
                o.ClientId = settings.GoogleClientId;
                o.ClientSecret = settings.GoogleClientSecret;
                o.CallbackPath = GoogleCallbackPath;
                o.SignInScheme = CookieAuthenticationDefaults.AuthenticationScheme;
                // Only the identity is needed, never Google API access: tokens are not kept anywhere.
                o.SaveTokens = false;
                o.ClaimActions.MapJsonKey("email_verified", "email_verified");
                o.ClaimActions.MapJsonKey("picture", "picture");
                // Google returns with a top-level GET: Lax is enough and also works on http://localhost.
                o.CorrelationCookie.SameSite = SameSiteMode.Lax;
                o.Events.OnTicketReceived = SignInFlow.OnTicketReceivedAsync;
                o.Events.OnRemoteFailure = ctx =>
                {
                    var denied = ctx.Failure?.Message.Contains("access_denied", StringComparison.OrdinalIgnoreCase) == true;
                    ctx.Response.Redirect($"/login?error={(denied ? "AccessDenied" : "Configuration")}");
                    ctx.HandleResponse();
                    return Task.CompletedTask;
                };
            });

        services.AddAuthorization();
        return services;
    }

    public static void MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/auth");

        // Starts the Google flow. Any previous (possibly stale) session is cleared first.
        group.MapGet("/login", async (HttpContext ctx, string? returnUrl) =>
        {
            await ctx.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Results.Challenge(
                new AuthenticationProperties { RedirectUri = SafeRedirect.Path(returnUrl) },
                [GoogleDefaults.AuthenticationScheme]);
        });

        group.MapPost("/logout", async (HttpContext ctx) =>
        {
            await ctx.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Results.NoContent();
        });
    }
}

/// <summary>
/// Runs after Google authenticates the member, before the session cookie is issued:
/// rejects unverified e-mails and deactivated accounts, creates/links the user, promotes ADMIN_EMAILS
/// to SUPER_USER (never demotes), refreshes name/photo, and writes the LOGIN audit entry (BR-9, BR-11).
/// </summary>
public static class SignInFlow
{
    public static async Task OnTicketReceivedAsync(TicketReceivedContext ctx)
    {
        try
        {
            await SignInAsync(ctx);
        }
        catch (Exception error)
        {
            // e.g. the database is unreachable: back to the login page with a readable message, not a 500.
            ctx.HttpContext.RequestServices.GetRequiredService<ILoggerFactory>()
                .CreateLogger(nameof(SignInFlow)).LogError(error, "[auth] sign-in failed after Google callback");
            ctx.Response.Redirect("/login?error=Configuration");
            ctx.HandleResponse();
        }
    }

    private static async Task SignInAsync(TicketReceivedContext ctx)
    {
        var services = ctx.HttpContext.RequestServices;
        var db = services.GetRequiredService<AppDbContext>();
        var settings = services.GetRequiredService<AppSettings>();
        var audit = services.GetRequiredService<AuditLogger>();

        var google = ctx.Principal!;
        var subject = google.FindFirstValue(ClaimTypes.NameIdentifier);
        var email = google.FindFirstValue(ClaimTypes.Email);
        var verified = string.Equals(google.FindFirstValue("email_verified"), "true", StringComparison.OrdinalIgnoreCase);

        void Reject(string code)
        {
            ctx.Response.Redirect($"/login?error={code}");
            ctx.HandleResponse();
        }

        if (subject is null || email is null || !verified)
        {
            Reject("EmailNotVerified");
            return;
        }

        var name = google.FindFirstValue(ClaimTypes.Name);
        var picture = google.FindFirstValue("picture");

        var account = await db.Accounts.Include(a => a.User)
            .FirstOrDefaultAsync(a => a.Provider == "google" && a.ProviderAccountId == subject);
        var normalized = email.ToLowerInvariant();
        var user = account?.User ?? await db.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == normalized);

        if (user is { IsActive: false })
        {
            Reject("AccountDisabled");
            return;
        }

        var isNewUser = user is null;
        if (user is null)
        {
            user = new User { Email = email, Name = name, Image = picture, EmailVerified = DateTime.UtcNow };
            db.Users.Add(user);
        }
        if (account is null)
        {
            db.Accounts.Add(new Account
            {
                User = user,
                Type = "oidc",
                Provider = "google",
                ProviderAccountId = subject,
                TokenType = "bearer",
                Scope = "openid email profile",
            });
        }

        var previousRole = user.Role;
        var promote = user.Role != Role.SuperUser && settings.IsBootstrapAdmin(user.Email);
        if (promote) user.Role = Role.SuperUser;
        if (!string.IsNullOrWhiteSpace(name) && name != user.Name) user.Name = name;
        if (!string.IsNullOrWhiteSpace(picture) && picture != user.Image) user.Image = picture;

        await db.SaveChangesAsync();

        if (promote)
            await audit.LogAsync(LogAction.RoleChange, user.Id, new { from = previousRole.ToCode(), to = "SUPER_USER", reason = "ADMIN_EMAILS" });
        await audit.LogAsync(LogAction.Login, user.Id, new { provider = "google", isNewUser });

        // The session only carries the user id: role & active status are always read from the database.
        ctx.Principal = new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim(ClaimTypes.NameIdentifier, user.Id.ToString())],
            CookieAuthenticationDefaults.AuthenticationScheme));
        ctx.ReturnUri = SafeRedirect.Path(ctx.ReturnUri);
        // Without IsPersistent the cookie has no Expires and the browser drops it when it closes;
        // ExpireTimeSpan (30 days, sliding) then only bounds the ticket, not the cookie's lifetime.
        ctx.Properties ??= new AuthenticationProperties();
        ctx.Properties.IsPersistent = true;
    }
}
