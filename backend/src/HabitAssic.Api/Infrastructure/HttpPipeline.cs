namespace HabitAssic.Api.Infrastructure;

public static class HttpPipeline
{
    public const string CsrfHeader = "X-Requested-With";
    public const string CsrfValue = "fetch";

    /// <summary>Security headers for every response + noindex.</summary>
    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app) =>
        app.Use(async (ctx, next) =>
        {
            var h = ctx.Response.Headers;
            h.XFrameOptions = "DENY";
            h.XContentTypeOptions = "nosniff";
            h["Referrer-Policy"] = "strict-origin-when-cross-origin";
            h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), browsing-topics=()";
            h["X-Robots-Tag"] = "noindex, nofollow";
            await next();
        });

    /// <summary>
    /// CSRF protection for the cookie-authenticated API: state-changing requests must carry a custom header,
    /// which a cross-site form or image cannot send (and cross-origin fetch would need a CORS preflight we never allow).
    /// </summary>
    public static IApplicationBuilder UseCsrfHeaderCheck(this IApplicationBuilder app) =>
        app.Use(async (ctx, next) =>
        {
            var req = ctx.Request;
            var safe = HttpMethods.IsGet(req.Method) || HttpMethods.IsHead(req.Method) || HttpMethods.IsOptions(req.Method);
            if (!safe && req.Path.StartsWithSegments("/api") && req.Headers[CsrfHeader] != CsrfValue)
            {
                await ApiError.Of(StatusCodes.Status403Forbidden, "CSRF", "Permintaan ditolak.").ExecuteAsync(ctx);
                return;
            }
            await next();
        });

    /// <summary>API responses are personal data: never cache them in shared caches or the bfcache.</summary>
    public static IApplicationBuilder UseNoStoreForApi(this IApplicationBuilder app) =>
        app.Use(async (ctx, next) =>
        {
            if (ctx.Request.Path.StartsWithSegments("/api"))
                ctx.Response.OnStarting(() =>
                {
                    ctx.Response.Headers.CacheControl = "no-store";
                    return Task.CompletedTask;
                });
            await next();
        });
}
