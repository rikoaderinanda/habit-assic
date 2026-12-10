using System.Text.Json;

using HabitAssic.Api.Domain.Rules;

namespace HabitAssic.Api.Domain;

// Values are stored as UPPER_SNAKE labels in PostgreSQL enums (e.g. "SUBMIT_ACTIVITY") and
// serialised the same way in JSON, so the database and the API speak the same codes.

/// <summary>
/// USER = anggota of their group. ADMIN = also manages their own group (members, programs, monitoring).
/// SUPER_USER = every group, plus group management; may also be a member of a group to report.
/// </summary>
public enum Role { User, Admin, SuperUser }

/// <summary>How members report on a program. Fixed after creation: it decides the shape of each report.</summary>
public enum ProgramKind
{
    /// <summary>Shalat berjamaah: status JAMAAH / SENDIRI.</summary>
    Shalat,
    /// <summary>Tadarus Qur'an: status HADIR + the passage read (surah:ayat → surah:ayat).</summary>
    Tadarus,
    /// <summary>Personal habit: status HADIR ("selesai"), nothing else. Never a group program.</summary>
    Habit,
}

/// <summary>JAMAAH / SENDIRI for SHALAT programs, HADIR for TADARUS and HABIT programs.</summary>
public enum ActivityStatus { Jamaah, Sendiri, Hadir }

public enum LogAction
{
    Login,
    SubmitActivity,
    ExportCsv,
    ProgramCreate,
    ProgramUpdate,
    RoleChange,
    UserStatusChange,
    GroupCreate,
    GroupUpdate,
    GroupJoin,
    GroupMemberChange,
}

public sealed class User
{
    public Guid Id { get; set; }
    public string? Name { get; set; }
    public required string Email { get; set; }
    public DateTime? EmailVerified { get; set; }
    public string? Image { get; set; }
    public Role Role { get; set; } = Role.User;
    /// <summary>Inactive members (e.g. left the dormitory) are excluded from monitoring and cannot sign in.</summary>
    public bool IsActive { get; set; } = true;
    /// <summary>At most one group; null until the member joins with an invite code.</summary>
    public Guid? GroupId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public Group? Group { get; set; }
    public List<Account> Accounts { get; set; } = [];
    public List<Activity> Activities { get; set; } = [];

    public bool IsSuperUser => Role == Role.SuperUser;
    /// <summary>Can open the admin pages: an ADMIN (of their group) or a SUPER_USER.</summary>
    public bool CanAdminister => Role is Role.Admin or Role.SuperUser;
}

/// <summary>A dormitory/community: its members, its admins and its own programs.</summary>
public sealed class Group
{
    public Guid Id { get; set; }
    public required string Name { get; set; }
    /// <summary>"XXXX-XXXX"; new members join with it. Regenerated when it leaks.</summary>
    public required string InviteCode { get; set; }
    /// <summary>Inactive groups: members cannot report and nobody can join.</summary>
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public List<User> Users { get; set; } = [];
    public List<HabitProgram> Programs { get; set; } = [];
}

/// <summary>OAuth account link (table kept from Auth.js; OAuth tokens are never stored).</summary>
public sealed class Account
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public required string Type { get; set; }
    public required string Provider { get; set; }
    public required string ProviderAccountId { get; set; }
    public string? TokenType { get; set; }
    public string? Scope { get; set; }

    public User? User { get; set; }
}

/// <summary>
/// A group program, or a member's personal habit: exactly one of <see cref="GroupId"/> /
/// <see cref="OwnerUserId"/> is set (CHECK constraint). Personal habits are private to their owner.
/// </summary>
public sealed class HabitProgram
{
    public Guid Id { get; set; }
    public Guid? GroupId { get; set; }
    /// <summary>Personal habit of this member.</summary>
    public Guid? OwnerUserId { get; set; }
    /// <summary>Personal habits: icon and colour keys chosen by the member.</summary>
    public string? Icon { get; set; }
    public string? Color { get; set; }
    /// <summary>Stable identifier used in URLs, e.g. "subuh-berjamaah" — unique within the group (or member).</summary>
    public required string Slug { get; set; }
    public required string Name { get; set; }
    public string? Description { get; set; }
    public bool Active { get; set; } = true;
    public ProgramKind Kind { get; set; } = ProgramKind.Shalat;
    /// <summary>ISO weekdays members report on (1 = Senin … 7 = Ahad). Empty = every day.</summary>
    public List<int> ScheduleDays { get; set; } = [];
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public Group? Group { get; set; }
    public List<Activity> Activities { get; set; } = [];

    public ProgramWindow Window => new(Active, StartDate, EndDate, ScheduleDays);

    public bool IsPersonal => OwnerUserId is not null;
}

public sealed class Activity
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid ProgramId { get; set; }
    /// <summary>Calendar day in APP_TIMEZONE, computed on the server (never from the client).</summary>
    public DateOnly Date { get; set; }
    public ActivityStatus Status { get; set; }
    public string? Notes { get; set; }
    /// <summary>TADARUS only: all four are set together or all null (CHECK constraint).</summary>
    public short? SurahFrom { get; set; }
    public short? AyahFrom { get; set; }
    public short? SurahTo { get; set; }
    public short? AyahTo { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public User? User { get; set; }
    public HabitProgram? Program { get; set; }

    public Reading? Reading => Rules.Reading.From(SurahFrom, AyahFrom, SurahTo, AyahTo);
}

public sealed class AuditLog
{
    public Guid Id { get; set; }
    /// <summary>SET NULL keeps the audit trail when a user is deleted.</summary>
    public Guid? UserId { get; set; }
    public LogAction Action { get; set; }
    public JsonDocument? Metadata { get; set; }
    public string? IpAddress { get; set; }
    public DateTime CreatedAt { get; set; }
}
