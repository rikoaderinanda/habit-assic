// E2E session helper. Never deployed and not referenced by the API.
//
//   dotnet run --project backend/tests/HabitAssic.TestSession -- keys <keys-dir>
//       Creates the Data Protection key ring in <keys-dir> if it is empty (no-op otherwise). Run it before the
//       API starts, with the API's DATA_PROTECTION_KEYS_PATH pointing at the same folder.
//
//   dotnet run --project backend/tests/HabitAssic.TestSession -- mint <keys-dir> <user-id> [<user-id> ...]
//       Prints one line "E2E-SESSION {json}" mapping each user id to a "habit.session" cookie value.
//
// The cookie is produced by the framework's own cookie options (same purposes, same ticket format); only the
// application name and the claim below have to match backend/src/HabitAssic.Api (Program.cs, SignInFlow).

using System.Security.Claims;
using System.Text.Json;

using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

// Must equal SetApplicationName(...) in the API's Program.cs, otherwise the API cannot read the cookie.
const string ApplicationName = "habit-assic";

if (args is not [var command, var keysDir, ..] || command is not ("keys" or "mint") || (command == "mint" && args.Length < 3))
{
    Console.Error.WriteLine("Usage: keys <keys-dir> | mint <keys-dir> <user-id> [<user-id> ...]");
    return 2;
}

var services = new ServiceCollection();
services.AddLogging();
services.AddDataProtection()
    .SetApplicationName(ApplicationName)
    .PersistKeysToFileSystem(new DirectoryInfo(keysDir));
services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie();
using var provider = services.BuildServiceProvider();

if (command == "keys")
{
    // Protecting anything forces the key ring to exist (a new key is written only when there is none).
    provider.GetRequiredService<IDataProtectionProvider>().CreateProtector("e2e-init").Protect([1]);
    Console.WriteLine($"E2E-KEYS {Path.GetFullPath(keysDir)}");
    return 0;
}

var ticketFormat = provider.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>()
    .Get(CookieAuthenticationDefaults.AuthenticationScheme).TicketDataFormat;
var now = DateTimeOffset.UtcNow;
var cookies = new Dictionary<string, string>();
foreach (var userId in args[2..])
{
    if (!Guid.TryParse(userId, out _))
    {
        Console.Error.WriteLine($"Not a user id (UUID): {userId}");
        return 2;
    }
    // Same principal the API issues after Google sign-in: the user id only (role/status are read from the DB).
    var principal = new ClaimsPrincipal(new ClaimsIdentity(
        [new Claim(ClaimTypes.NameIdentifier, userId)], CookieAuthenticationDefaults.AuthenticationScheme));
    var properties = new AuthenticationProperties { IssuedUtc = now, ExpiresUtc = now.AddHours(12) };
    cookies[userId] = ticketFormat.Protect(new AuthenticationTicket(principal, properties, CookieAuthenticationDefaults.AuthenticationScheme));
}

Console.WriteLine("E2E-SESSION " + JsonSerializer.Serialize(cookies));
return 0;
