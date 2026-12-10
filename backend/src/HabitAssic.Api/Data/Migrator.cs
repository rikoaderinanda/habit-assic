using System.Security.Cryptography;

using Npgsql;

namespace HabitAssic.Api.Data;

/// <summary>
/// <c>dotnet HabitAssic.Api.dll migrate</c>: applies the SQL migrations in <c>database/migrations</c> that are not
/// applied yet, then runs the idempotent <c>database/seed.sql</c>, and exits. Used by the Cloud Run migration job
/// and the compose "migrate" service; the API itself never changes the schema on start-up.
///
/// Bookkeeping is Prisma's own <c>_prisma_migrations</c> table with the same checksum (SHA-256 of the file
/// bytes), so this command and <c>prisma migrate deploy</c> (still used on a laptop to create migrations) see
/// the same history. Differences from Prisma, on purpose: one transaction per migration (a failed migration
/// leaves nothing behind instead of a half-applied script), and a session advisory lock so two jobs never
/// migrate at the same time.
/// </summary>
public static class Migrator
{
    // Arbitrary constant shared by every instance of this app ("habit" in ASCII).
    private const long AdvisoryLockKey = 0x6861626974;

    public static async Task<int> RunAsync(string connectionString, string databaseDirectory, Action<string> log, CancellationToken ct = default)
    {
        var migrationsDirectory = Path.Combine(databaseDirectory, "migrations");
        if (!Directory.Exists(migrationsDirectory))
        {
            log($"Migrations folder not found: {migrationsDirectory}");
            return 1;
        }

        var target = new NpgsqlConnectionStringBuilder(connectionString);
        log($"Database: {target.Host}:{target.Port}/{target.Database} (user {target.Username})");

        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(ct);
        await ExecuteAsync(connection, null, $"SELECT pg_advisory_lock({AdvisoryLockKey})", ct);
        try
        {
            await ExecuteAsync(connection, null, CreateBookkeepingTable, ct);
            var applied = await ReadHistoryAsync(connection, ct);

            var failed = applied.Values.FirstOrDefault(m => m.FinishedAt is null && m.RolledBackAt is null);
            if (failed is not null)
            {
                log($"Migration {failed.Name} failed earlier and was not rolled back. Fix the database, then mark it " +
                    $"resolved (npx prisma migrate resolve --rolled-back {failed.Name}) before migrating again.");
                return 1;
            }

            var pending = 0;
            foreach (var directory in Directory.GetDirectories(migrationsDirectory).Order(StringComparer.Ordinal))
            {
                var name = Path.GetFileName(directory);
                var file = Path.Combine(directory, "migration.sql");
                if (!File.Exists(file)) continue;

                var bytes = await File.ReadAllBytesAsync(file, ct);
                var checksum = Convert.ToHexStringLower(SHA256.HashData(bytes));

                if (applied.TryGetValue(name, out var done) && done.FinishedAt is not null)
                {
                    if (!string.Equals(done.Checksum, checksum, StringComparison.OrdinalIgnoreCase))
                        log($"Warning: {name} was edited after it was applied (checksum differs). It is not run again.");
                    continue;
                }

                log($"Applying {name} ...");
                await using var tx = await connection.BeginTransactionAsync(ct);
                var id = Guid.NewGuid().ToString();
                await ExecuteAsync(connection, tx,
                    "INSERT INTO _prisma_migrations (id, checksum, migration_name, started_at, applied_steps_count) " +
                    "VALUES (@id, @checksum, @name, now(), 0)", ct,
                    ("id", id), ("checksum", checksum), ("name", name));
                await ExecuteAsync(connection, tx, System.Text.Encoding.UTF8.GetString(bytes), ct);
                await ExecuteAsync(connection, tx,
                    "UPDATE _prisma_migrations SET finished_at = now(), applied_steps_count = 1 WHERE id = @id", ct,
                    ("id", id));
                await tx.CommitAsync(ct);
                pending++;
            }
            log(pending == 0 ? "Database schema is up to date." : $"Applied {pending} migration(s).");

            var seed = Path.Combine(databaseDirectory, "seed.sql");
            if (File.Exists(seed))
            {
                await using var tx = await connection.BeginTransactionAsync(ct);
                await ExecuteAsync(connection, tx, await File.ReadAllTextAsync(seed, ct), ct);
                await tx.CommitAsync(ct);
                log("Seed applied (master data, idempotent).");
            }
            return 0;
        }
        finally
        {
            await ExecuteAsync(connection, null, $"SELECT pg_advisory_unlock({AdvisoryLockKey})", CancellationToken.None);
        }
    }

    /// <summary>The image keeps it next to the app (/app/database); from a checkout, the repository's database/ folder.</summary>
    public static string? FindDatabaseDirectory()
    {
        var candidates = new List<string> { Path.Combine(AppContext.BaseDirectory, "database") };
        for (var dir = new DirectoryInfo(Directory.GetCurrentDirectory()); dir is not null; dir = dir.Parent)
            candidates.Add(Path.Combine(dir.FullName, "database"));
        return candidates.FirstOrDefault(c => Directory.Exists(Path.Combine(c, "migrations")));
    }

    // Same definition Prisma creates, so either tool can start from an empty database.
    private const string CreateBookkeepingTable = """
        CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
            "id"                  VARCHAR(36)  PRIMARY KEY NOT NULL,
            "checksum"            VARCHAR(64)  NOT NULL,
            "finished_at"         TIMESTAMPTZ,
            "migration_name"      VARCHAR(255) NOT NULL,
            "logs"                TEXT,
            "rolled_back_at"      TIMESTAMPTZ,
            "started_at"          TIMESTAMPTZ  NOT NULL DEFAULT now(),
            "applied_steps_count" INTEGER      NOT NULL DEFAULT 0
        )
        """;

    private sealed record Applied(string Name, string Checksum, DateTime? FinishedAt, DateTime? RolledBackAt);

    private static async Task<Dictionary<string, Applied>> ReadHistoryAsync(NpgsqlConnection connection, CancellationToken ct)
    {
        var result = new Dictionary<string, Applied>(StringComparer.Ordinal);
        await using var cmd = new NpgsqlCommand(
            "SELECT migration_name, checksum, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY started_at", connection);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            var row = new Applied(
                reader.GetString(0),
                reader.GetString(1),
                reader.IsDBNull(2) ? null : reader.GetDateTime(2),
                reader.IsDBNull(3) ? null : reader.GetDateTime(3));
            // Rolled-back attempts don't count; a later successful run of the same migration wins.
            if (row.RolledBackAt is not null && result.ContainsKey(row.Name)) continue;
            result[row.Name] = row;
        }
        return result;
    }

    private static async Task ExecuteAsync(NpgsqlConnection connection, NpgsqlTransaction? tx, string sql, CancellationToken ct,
        params (string Name, object Value)[] parameters)
    {
        await using var cmd = new NpgsqlCommand(sql, connection, tx);
        cmd.CommandTimeout = 300;
        foreach (var (name, value) in parameters) cmd.Parameters.AddWithValue(name, value);
        await cmd.ExecuteNonQueryAsync(ct);
    }
}
