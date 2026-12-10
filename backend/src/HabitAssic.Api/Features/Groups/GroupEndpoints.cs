using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;
using HabitAssic.Api.Domain.Rules;
using HabitAssic.Api.Features.Admin;
using HabitAssic.Api.Features.Shared;
using HabitAssic.Api.Infrastructure;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Features.Groups;

public sealed record JoinGroupRequest(string? Code);
public sealed record GroupRequest(string? Name);
public sealed record SetGroupActiveRequest(bool? IsActive);
public sealed record SetMemberGroupRequest(Guid? GroupId);

/// <summary>
/// Groups: SUPER_USER creates/renames/deactivates them and moves members between them; a group's ADMIN
/// sees their own group and its invite code; members join with the code.
/// </summary>
public static class GroupEndpoints
{
    public static void MapGroupEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/me/join", JoinAsync).RequireMember();

        var admin = app.MapGroup("/api/admin").RequireAdmin();
        admin.MapGet("/groups", ListAsync);
        admin.MapPost("/groups/{id:guid}/invite-code", RegenerateCodeAsync);

        var super = app.MapGroup("/api/admin").RequireSuperUser();
        super.MapPost("/groups", CreateAsync);
        super.MapPut("/groups/{id:guid}", RenameAsync);
        super.MapPatch("/groups/{id:guid}/active", SetActiveAsync);
        super.MapGet("/groups/unassigned", UnassignedAsync);
        super.MapPatch("/members/{id:guid}/group", SetMemberGroupAsync);
    }

    /// <summary>
    /// A member without a group joins one with its invite code (they become USER of that group).
    /// Unknown and inactive groups get the same answer, so codes cannot be probed.
    /// </summary>
    private static async Task<IResult> JoinAsync(JoinGroupRequest body, CurrentUser current, AppDbContext db, AuditLogger audit)
    {
        var actor = current.Required;
        if (actor.GroupId is not null)
            return ApiError.Conflict("ALREADY_IN_GROUP", "Anda sudah tergabung dalam grup. Minta super user bila ingin pindah grup.");

        var code = InviteCodes.Normalize(body.Code);
        var group = code is null ? null : await db.Groups.AsNoTracking().FirstOrDefaultAsync(g => g.InviteCode == code && g.IsActive);
        if (group is null)
            return ApiError.Validation(new Dictionary<string, string> { ["code"] = "Kode undangan tidak dikenal. Periksa lagi atau minta kode baru ke admin grup." });

        // Conditional update: a concurrent join (or a super user's move) cannot be overwritten.
        var joined = await db.Users.Where(u => u.Id == actor.Id && u.GroupId == null)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.GroupId, group.Id).SetProperty(u => u.UpdatedAt, DateTime.UtcNow));
        if (joined == 0)
            return ApiError.Conflict("ALREADY_IN_GROUP", "Anda sudah tergabung dalam grup.");

        await audit.LogAsync(LogAction.GroupJoin, actor.Id, new { groupId = group.Id });
        return Results.Ok(new { Message = $"Selamat bergabung di {group.Name}.", Group = GroupDto.From(group) });
    }

    /// <summary>SUPER_USER: every group (with counts). ADMIN: only their own group.</summary>
    private static async Task<IResult> ListAsync(CurrentUser current, AppDbContext db)
    {
        var actor = current.Required;
        var query = db.Groups.AsNoTracking();
        if (!actor.IsSuperUser) query = query.Where(g => g.Id == actor.GroupId);

        var groups = await query
            .OrderByDescending(g => g.IsActive).ThenBy(g => g.Name)
            .Select(g => new
            {
                g.Id,
                g.Name,
                g.InviteCode,
                g.IsActive,
                MemberCount = g.Users.Count(u => u.IsActive),
                ProgramCount = g.Programs.Count(p => p.Active),
                Admins = g.Users.Where(u => u.IsActive && (u.Role == Role.Admin || u.Role == Role.SuperUser))
                    .OrderBy(u => u.Name).Select(u => new { u.Id, u.Name, u.Email, u.Role }).ToList(),
            })
            .ToListAsync();
        return Results.Ok(groups);
    }

    /// <summary>Creates a group with a fresh invite code and the default programs.</summary>
    private static async Task<IResult> CreateAsync(GroupRequest body, CurrentUser current, AppDbContext db, AuditLogger audit)
    {
        if (ValidateName(body.Name, out var name) is { } invalid) return invalid;

        for (var attempt = 0; ; attempt++)
        {
            var group = new Group { Name = name, InviteCode = InviteCodes.New() };
            db.Groups.Add(group);
            try
            {
                await db.SaveChangesAsync();
                db.Programs.AddRange(DefaultPrograms.For(group.Id, DateTime.UtcNow));
                await db.SaveChangesAsync();
                await audit.LogAsync(LogAction.GroupCreate, current.Required.Id, new { groupId = group.Id, name });
                return Results.Created($"/api/admin/groups/{group.Id}", new { Message = "Grup berhasil dibuat.", Group = GroupDto.From(group) });
            }
            catch (DbUpdateException error) when (AppDbContext.IsUniqueViolation(error, AppDbContext.UniqueInviteCode) && attempt < 3)
            {
                db.ChangeTracker.Clear(); // astronomically unlikely code collision: try another code
            }
        }
    }

    private static async Task<IResult> RenameAsync(Guid id, GroupRequest body, CurrentUser current, AppDbContext db, AuditLogger audit)
    {
        if (ValidateName(body.Name, out var name) is { } invalid) return invalid;
        var group = await db.Groups.FirstOrDefaultAsync(g => g.Id == id);
        if (group is null) return ApiError.NotFound("Grup tidak ditemukan.");
        if (group.Name == name) return AdminEndpoints.MemberError("UNCHANGED");

        group.Name = name;
        await db.SaveChangesAsync();
        await audit.LogAsync(LogAction.GroupUpdate, current.Required.Id, new { groupId = id, name });
        return Results.Ok(new MessageBody("Nama grup diperbarui."));
    }

    /// <summary>Inactive groups keep their data; their members cannot report and nobody can join.</summary>
    private static async Task<IResult> SetActiveAsync(Guid id, SetGroupActiveRequest body, CurrentUser current, AppDbContext db, AuditLogger audit)
    {
        if (body.IsActive is not { } isActive) return ApiError.BadRequest();
        var group = await db.Groups.FirstOrDefaultAsync(g => g.Id == id);
        if (group is null) return ApiError.NotFound("Grup tidak ditemukan.");
        if (group.IsActive == isActive) return AdminEndpoints.MemberError("UNCHANGED");

        group.IsActive = isActive;
        await db.SaveChangesAsync();
        await audit.LogAsync(LogAction.GroupUpdate, current.Required.Id, new { groupId = id, isActive });
        return Results.Ok(new MessageBody(isActive ? "Grup diaktifkan kembali." : "Grup dinonaktifkan."));
    }

    /// <summary>New invite code (the old one stops working). SUPER_USER or the group's ADMIN.</summary>
    private static async Task<IResult> RegenerateCodeAsync(Guid id, CurrentUser current, GroupScope scope, AppDbContext db, AuditLogger audit)
    {
        if (!scope.CanManage(id)) return ApiError.NotFound("Grup tidak ditemukan.");
        var group = await db.Groups.FirstOrDefaultAsync(g => g.Id == id);
        if (group is null) return ApiError.NotFound("Grup tidak ditemukan.");

        for (var attempt = 0; ; attempt++)
        {
            group.InviteCode = InviteCodes.New();
            try
            {
                await db.SaveChangesAsync();
                break;
            }
            catch (DbUpdateException error) when (AppDbContext.IsUniqueViolation(error, AppDbContext.UniqueInviteCode) && attempt < 3)
            {
            }
        }

        await audit.LogAsync(LogAction.GroupUpdate, current.Required.Id, new { groupId = id, inviteCode = "regenerated" });
        return Results.Ok(new { Message = "Kode undangan baru dibuat. Kode lama tidak berlaku lagi.", group.InviteCode });
    }

    /// <summary>Active users who have not joined a group yet (signed in but have no invite code).</summary>
    private static async Task<IResult> UnassignedAsync(AppDbContext db, IAppClock clock)
    {
        var users = await db.Users.AsNoTracking()
            .Where(u => u.GroupId == null && u.IsActive)
            .OrderByDescending(u => u.CreatedAt)
            .ToListAsync();
        return Results.Ok(users.Select(u => UserDto.From(u, clock)));
    }

    /// <summary>
    /// SUPER_USER moves a member to another group (or out of any group: GroupId null). An ADMIN loses the
    /// admin role on the way: they were admin of the old group. History stays with the member.
    /// </summary>
    private static async Task<IResult> SetMemberGroupAsync(Guid id, SetMemberGroupRequest body, CurrentUser current, AppDbContext db, AuditLogger audit)
    {
        var target = await db.Users.FirstOrDefaultAsync(u => u.Id == id);
        if (target is null) return AdminEndpoints.MemberError("NOT_FOUND");
        if (target.GroupId == body.GroupId) return AdminEndpoints.MemberError("UNCHANGED");

        Group? group = null;
        if (body.GroupId is { } groupId)
        {
            group = await db.Groups.AsNoTracking().FirstOrDefaultAsync(g => g.Id == groupId);
            if (group is null) return ApiError.NotFound("Grup tidak ditemukan.");
        }

        var from = target.GroupId;
        var demoted = target.Role == Role.Admin;
        target.GroupId = body.GroupId;
        if (demoted) target.Role = Role.User;
        await db.SaveChangesAsync();

        await audit.LogAsync(LogAction.GroupMemberChange, current.Required.Id, new { targetId = id, from, to = body.GroupId, demoted });
        return Results.Ok(new MessageBody(group is null
            ? "Anggota dikeluarkan dari grup."
            : $"Anggota dipindahkan ke {group.Name}." + (demoted ? " Akses admin grup lama dicabut." : "")));
    }

    private static IResult? ValidateName(string? raw, out string name)
    {
        name = (raw ?? "").Trim();
        var errors = new FieldErrors()
            .When(name.Length < 3, "name", "Nama minimal 3 karakter")
            .When(name.Length > 100, "name", "Nama maksimal 100 karakter");
        return errors.Any ? ApiError.Validation(errors.Errors) : null;
    }
}
