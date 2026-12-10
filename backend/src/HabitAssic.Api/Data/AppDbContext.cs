using System.Text;

using HabitAssic.Api.Domain;

using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

using Npgsql;
using Npgsql.EntityFrameworkCore.PostgreSQL.Infrastructure;
using Npgsql.NameTranslation;

namespace HabitAssic.Api.Data;

/// <summary>
/// Maps onto the PostgreSQL schema created by the original Prisma migrations (database/migrations):
/// snake_case tables/columns, PostgreSQL enums with UPPER_SNAKE labels, int[] schedule, jsonb metadata.
/// Ids and updated_at have no database default there, so they are set in <see cref="SaveChangesAsync"/>.
/// </summary>
public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options), IDataProtectionKeyContext
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Group> Groups => Set<Group>();
    public DbSet<Account> Accounts => Set<Account>();
    public DbSet<HabitProgram> Programs => Set<HabitProgram>();
    public DbSet<Activity> Activities => Set<Activity>();
    public DbSet<AuditLog> Logs => Set<AuditLog>();

    /// <summary>Session-cookie key ring (Data Protection), shared by every instance and kept across deploys.</summary>
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    // One shared instance: EF caches its internal service provider per options, and a new translator
    // per DbContext would make every request build a new one.
    private static readonly UpperSnakeCaseTranslator Translator = new();

    /// <summary>Registers the PostgreSQL enum types (names as created by Prisma: "Role", "ProgramKind", …).</summary>
    public static void MapEnums(NpgsqlDbContextOptionsBuilder npgsql)
    {
        var translator = Translator;
        npgsql.MapEnum<Role>("Role", nameTranslator: translator);
        npgsql.MapEnum<ProgramKind>("ProgramKind", nameTranslator: translator);
        npgsql.MapEnum<ActivityStatus>("ActivityStatus", nameTranslator: translator);
        npgsql.MapEnum<LogAction>("LogAction", nameTranslator: translator);
    }

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<User>(e =>
        {
            e.ToTable("users");
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.Name).HasColumnName("name");
            e.Property(x => x.Email).HasColumnName("email");
            e.Property(x => x.EmailVerified).HasColumnName("email_verified");
            e.Property(x => x.Image).HasColumnName("image");
            e.Property(x => x.Role).HasColumnName("role");
            e.Property(x => x.IsActive).HasColumnName("is_active");
            e.Property(x => x.GroupId).HasColumnName("group_id");
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at");
            e.Ignore(x => x.IsSuperUser);
            e.Ignore(x => x.CanAdminister);
            e.HasIndex(x => x.Email).IsUnique();
            e.HasOne(x => x.Group).WithMany(g => g.Users).HasForeignKey(x => x.GroupId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<Group>(e =>
        {
            e.ToTable("groups");
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.Name).HasColumnName("name").HasMaxLength(100);
            e.Property(x => x.InviteCode).HasColumnName("invite_code").HasMaxLength(16);
            e.Property(x => x.IsActive).HasColumnName("is_active");
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at");
            e.HasIndex(x => x.InviteCode).IsUnique().HasDatabaseName(UniqueInviteCode);
        });

        b.Entity<Account>(e =>
        {
            e.ToTable("accounts");
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.Type).HasColumnName("type");
            e.Property(x => x.Provider).HasColumnName("provider");
            e.Property(x => x.ProviderAccountId).HasColumnName("provider_account_id");
            e.Property(x => x.TokenType).HasColumnName("token_type");
            e.Property(x => x.Scope).HasColumnName("scope");
            e.HasOne(x => x.User).WithMany(u => u.Accounts).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => new { x.Provider, x.ProviderAccountId }).IsUnique();
        });

        b.Entity<HabitProgram>(e =>
        {
            e.ToTable("programs");
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.GroupId).HasColumnName("group_id");
            e.Property(x => x.OwnerUserId).HasColumnName("owner_user_id");
            e.Property(x => x.Icon).HasColumnName("icon").HasMaxLength(32);
            e.Property(x => x.Color).HasColumnName("color").HasMaxLength(16);
            e.Property(x => x.Slug).HasColumnName("slug").HasMaxLength(64);
            e.Property(x => x.Name).HasColumnName("name").HasMaxLength(100);
            e.Property(x => x.Description).HasColumnName("description").HasMaxLength(500);
            e.Property(x => x.Active).HasColumnName("active");
            e.Property(x => x.Kind).HasColumnName("kind");
            e.Property(x => x.ScheduleDays).HasColumnName("schedule_days");
            e.Property(x => x.StartDate).HasColumnName("start_date");
            e.Property(x => x.EndDate).HasColumnName("end_date");
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at");
            e.Ignore(x => x.Window);
            e.Ignore(x => x.IsPersonal);
            e.HasIndex(x => new { x.GroupId, x.Slug }).IsUnique().HasDatabaseName(UniqueProgramSlug);
            e.HasIndex(x => new { x.OwnerUserId, x.Slug }).IsUnique().HasFilter("owner_user_id IS NOT NULL").HasDatabaseName(UniquePersonalSlug);
            e.HasOne(x => x.Group).WithMany(g => g.Programs).HasForeignKey(x => x.GroupId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.OwnerUserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Activity>(e =>
        {
            e.ToTable("activities");
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.ProgramId).HasColumnName("program_id");
            e.Property(x => x.Date).HasColumnName("date");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.Notes).HasColumnName("notes").HasMaxLength(500);
            e.Property(x => x.SurahFrom).HasColumnName("surah_from");
            e.Property(x => x.AyahFrom).HasColumnName("ayah_from");
            e.Property(x => x.SurahTo).HasColumnName("surah_to");
            e.Property(x => x.AyahTo).HasColumnName("ayah_to");
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at");
            e.Ignore(x => x.Reading);
            e.HasOne(x => x.User).WithMany(u => u.Activities).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Program).WithMany(p => p.Activities).HasForeignKey(x => x.ProgramId).OnDelete(DeleteBehavior.Restrict);
            // Core rule: one report per user, per program, per day (also serves history/stats queries).
            e.HasIndex(x => new { x.UserId, x.ProgramId, x.Date }).IsUnique().HasDatabaseName(UniqueDailyReport);
            e.HasIndex(x => new { x.ProgramId, x.Date });
        });

        b.Entity<AuditLog>(e =>
        {
            e.ToTable("logs");
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.Action).HasColumnName("action");
            e.Property(x => x.Metadata).HasColumnName("metadata").HasColumnType("jsonb");
            e.Property(x => x.IpAddress).HasColumnName("ip_address").HasMaxLength(45);
            e.Property(x => x.CreatedAt).HasColumnName("created_at");
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<DataProtectionKey>(e =>
        {
            e.ToTable("data_protection_keys");
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.FriendlyName).HasColumnName("friendly_name");
            e.Property(x => x.Xml).HasColumnName("xml");
        });
    }

    public const string UniqueDailyReport = "activities_user_id_program_id_date_key";
    public const string UniqueProgramSlug = "programs_group_id_slug_key";
    public const string UniquePersonalSlug = "programs_owner_user_id_slug_key";
    public const string UniqueInviteCode = "groups_invite_code_key";

    public static bool IsUniqueViolation(DbUpdateException error, string? constraint = null) =>
        error.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } pg
        && (constraint is null || pg.ConstraintName == constraint);

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;
        foreach (var entry in ChangeTracker.Entries())
        {
            if (entry.State is not (EntityState.Added or EntityState.Modified)) continue;
            var added = entry.State == EntityState.Added;
            switch (entry.Entity)
            {
                case User u:
                    if (added) { u.Id = NewId(u.Id); u.CreatedAt = now; }
                    u.UpdatedAt = now;
                    break;
                case Group g:
                    if (added) { g.Id = NewId(g.Id); g.CreatedAt = now; }
                    g.UpdatedAt = now;
                    break;
                case HabitProgram p:
                    // A preset CreatedAt is kept: default programs of a new group are ordered by it.
                    if (added) { p.Id = NewId(p.Id); if (p.CreatedAt == default) p.CreatedAt = now; }
                    p.UpdatedAt = now;
                    break;
                case Activity a:
                    if (added) { a.Id = NewId(a.Id); a.CreatedAt = now; }
                    a.UpdatedAt = now;
                    break;
                case Account acc when added:
                    acc.Id = NewId(acc.Id);
                    break;
                case AuditLog log when added:
                    log.Id = NewId(log.Id);
                    log.CreatedAt = now;
                    break;
            }
        }
        return base.SaveChangesAsync(cancellationToken);
    }

    private static Guid NewId(Guid current) => current == Guid.Empty ? Guid.CreateVersion7() : current;

    /// <summary>"SubmitActivity" ⇄ "SUBMIT_ACTIVITY".</summary>
    private sealed class UpperSnakeCaseTranslator : INpgsqlNameTranslator
    {
        private static readonly NpgsqlSnakeCaseNameTranslator Snake = new();
        public string TranslateTypeName(string clrName) => clrName;
        public string TranslateMemberName(string clrName) => Snake.TranslateMemberName(clrName).ToUpperInvariant();
    }
}

public static class ConnectionStrings
{
    /// <summary>
    /// Accepts a Prisma/libpq URL ("postgresql://user:pass@host:6543/db?pgbouncer=true&amp;connection_limit=5")
    /// or a plain Npgsql connection string. Prisma-only query options are translated or dropped.
    /// </summary>
    public static string ToNpgsql(string value)
    {
        if (!value.StartsWith("postgres://") && !value.StartsWith("postgresql://"))
            return WithoutGss(new NpgsqlConnectionStringBuilder(value), value);

        var uri = new Uri(value);
        var userInfo = uri.UserInfo.Split(':', 2);
        var builder = new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.IsDefaultPort || uri.Port <= 0 ? 5432 : uri.Port,
            Database = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/')) is { Length: > 0 } db ? db : "postgres",
            Username = Uri.UnescapeDataString(userInfo[0]),
            Password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : null,
            SslMode = SslMode.Prefer,
        };

        foreach (var pair in uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var kv = pair.Split('=', 2);
            var key = Uri.UnescapeDataString(kv[0]);
            var val = kv.Length > 1 ? Uri.UnescapeDataString(kv[1]) : "";
            switch (key)
            {
                case "pgbouncer" when val == "true":
                    // Transaction pooler: no server-side prepared statements across transactions.
                    builder.NoResetOnClose = true;
                    builder.MaxAutoPrepare = 0;
                    break;
                case "connection_limit":
                    if (int.TryParse(val, out var max)) builder.MaxPoolSize = max;
                    break;
                case "sslmode":
                    if (Enum.TryParse<SslMode>(val.Replace("-", ""), true, out var ssl)) builder.SslMode = ssl;
                    break;
                case "channel_binding":
                    if (Enum.TryParse<ChannelBinding>(val, true, out var binding)) builder.ChannelBinding = binding;
                    break;
            }
        }

        if (builder.Host!.EndsWith(".supabase.com") || builder.Host.EndsWith(".supabase.co"))
            builder.SslMode = SslMode.Require;

        return WithoutGss(builder, value);
    }

    /// <summary>
    /// Neon: TLS is mandatory, and the "-pooler" endpoint is PgBouncer in transaction mode (same rules as
    /// Supabase's "pgbouncer=true"). Applied to URLs and plain connection strings alike.
    /// </summary>
    private static void ApplyHostRules(NpgsqlConnectionStringBuilder builder)
    {
        if (builder.Host is not { } host || !host.EndsWith(".neon.tech", StringComparison.OrdinalIgnoreCase)) return;
        if (builder.SslMode is SslMode.Disable or SslMode.Allow or SslMode.Prefer) builder.SslMode = SslMode.Require;
        if (host.Split('.')[0].EndsWith("-pooler", StringComparison.OrdinalIgnoreCase))
        {
            builder.NoResetOnClose = true;
            builder.MaxAutoPrepare = 0;
        }
    }

    /// <summary>
    /// Kerberos/GSS is never used (password auth over TLS). Npgsql would otherwise probe for libgssapi on every
    /// connection and log "Cannot load library libgssapi_krb5.so.2" in the container. Kept if set explicitly.
    /// </summary>
    private static string WithoutGss(NpgsqlConnectionStringBuilder builder, string original)
    {
        ApplyHostRules(builder);
        if (original.Contains("gss", StringComparison.OrdinalIgnoreCase)) return builder.ConnectionString;
        builder.GssEncryptionMode = GssEncryptionMode.Disable;
        return builder.ConnectionString;
    }

    public static string Describe(string connectionString)
    {
        var b = new NpgsqlConnectionStringBuilder(connectionString);
        return new StringBuilder().Append(b.Host).Append(':').Append(b.Port).Append('/').Append(b.Database).ToString();
    }
}
