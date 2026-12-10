using HabitAssic.Api.Domain;

namespace HabitAssic.Api.Features.Groups;

/// <summary>
/// The programs every new group starts with; its admins can change or deactivate them afterwards.
/// database/seed.sql gives groups without programs the same defaults — keep both in sync.
/// </summary>
public static class DefaultPrograms
{
    public static IEnumerable<HabitProgram> For(Guid groupId, DateTime now) =>
    [
        new HabitProgram
        {
            GroupId = groupId,
            Slug = "subuh-berjamaah",
            Name = "Subuh Berjamaah",
            Description = "Laporan harian pelaksanaan Shalat Subuh — berjamaah di masjid atau sendiri.",
            Kind = ProgramKind.Shalat,
            ScheduleDays = [],
            // Distinct creation times keep "oldest first" stable: Subuh stays the primary program.
            CreatedAt = now,
        },
        new HabitProgram
        {
            GroupId = groupId,
            Slug = "tadarus-quran",
            Name = "Tadarus Qur'an",
            Description = "Tadarus bersama setiap pekan. Catat surah dan ayat yang sudah Anda baca.",
            Kind = ProgramKind.Tadarus,
            ScheduleDays = [1],
            CreatedAt = now.AddMilliseconds(1),
        },
    ];
}
