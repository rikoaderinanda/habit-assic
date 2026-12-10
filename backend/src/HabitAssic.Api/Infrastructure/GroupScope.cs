using HabitAssic.Api.Data;
using HabitAssic.Api.Domain;

using Microsoft.EntityFrameworkCore;

namespace HabitAssic.Api.Infrastructure;

/// <summary>
/// The group an admin page works on. An ADMIN always gets their own group (any requested group is
/// ignored). A SUPER_USER picks one with the <see cref="Header"/> header (the SPA's group picker), else
/// their own group, else the oldest group. Null only when no group exists yet.
/// </summary>
public sealed class GroupScope(CurrentUser current, IHttpContextAccessor http, AppDbContext db)
{
    public const string Header = "X-Habit-Group";

    private Group? _group;
    private bool _resolved;

    public async Task<Group?> GetAsync()
    {
        if (_resolved) return _group;
        _resolved = true;
        var user = current.Required;
        if (!user.IsSuperUser) return _group = user.Group;

        if (Guid.TryParse(http.HttpContext?.Request.Headers[Header].ToString(), out var requested)
            && await db.Groups.AsNoTracking().FirstOrDefaultAsync(g => g.Id == requested) is { } picked)
            return _group = picked;

        return _group = user.Group
            ?? await db.Groups.AsNoTracking().OrderByDescending(g => g.IsActive).ThenBy(g => g.CreatedAt).FirstOrDefaultAsync();
    }

    /// <summary>Whether the signed-in admin may act on <paramref name="groupId"/> (SUPER_USER: any group).</summary>
    public bool CanManage(Guid? groupId) =>
        current.Required.IsSuperUser || (groupId is { } id && id == current.Required.GroupId);
}
