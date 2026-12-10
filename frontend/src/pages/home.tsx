import { useQuery } from "@tanstack/react-query";
import { BookOpen, CheckCircle2, ChevronRight, Flame, Inbox, Users } from "lucide-react";
import { Link } from "react-router";

import { QueryError, StatusBadge } from "@/components/domain";
import { PersonalHabits } from "@/components/habits";
import { PageSkeleton } from "@/components/shell";
import { Avatar, EmptyState, LinkButton, ProgressRing, useDocumentTitle } from "@/components/ui";
import { api } from "@/lib/api";
import {
  formatDateWithWeekday,
  formatDayLong,
  formatMonth,
  formatTime,
  relativeDay,
} from "@/lib/date";
import { cn, displayName, reportCtaLabel } from "@/lib/labels";
import { useMe } from "@/lib/queries";
import { formatAyah, formatReading } from "@/lib/quran";
import { JoinGroupCard } from "./join-group";
import type {
  Activity,
  DateKey,
  HomeResponse,
  Program,
  Reminder,
  TadarusProgress,
} from "@/lib/types";

/** One program on the home page: what (if anything) the member has to do today. */
type TodayItem = {
  program: Program;
  activity: Activity | null;
  isOpen: boolean;
  tadarus?: { nextSession: DateKey | null; progress: TadarusProgress };
};

export default function HomePage() {
  useDocumentTitle("Beranda");
  const me = useMe();
  const group = me.data?.group ?? null;
  const hasGroup = Boolean(group?.isActive);
  const home = useQuery({
    queryKey: ["home"],
    queryFn: () => api.get<HomeResponse>("/api/home"),
    enabled: hasGroup,
  });

  const user = me.data?.user;
  const firstName = (user?.name ?? user?.email ?? "").split(" ")[0];

  const greeting = (
    <header className="mb-5">
      <p className="text-sm text-muted">{me.data ? formatDateWithWeekday(me.data.today) : " "}</p>
      <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">
        Assalamu&apos;alaikum, <span className="text-primary">{firstName}</span>
      </h1>
    </header>
  );

  // No (active) group: how to join one, and the personal habits, which work without a group.
  if (!hasGroup)
    return (
      <div className="space-y-6">
        {greeting}
        <JoinGroupCard group={group} />
        <PersonalHabits />
      </div>
    );
  if (home.isPending)
    return (
      <>
        {greeting}
        <PageSkeleton blocks={2} />
      </>
    );
  if (home.isError)
    return (
      <div className="space-y-6">
        {greeting}
        <QueryError error={home.error} onRetry={() => home.refetch()} />
        <PersonalHabits />
      </div>
    );

  const { primary, tadarus, others, today, reminders } = home.data;
  const items: TodayItem[] = [
    ...(primary
      ? [{ program: primary.program, activity: primary.todayActivity, isOpen: primary.isOpenToday }]
      : []),
    ...tadarus.map((t) => ({
      program: t.program,
      activity: t.todayActivity,
      isOpen: t.isOpenToday,
      tadarus: { nextSession: t.nextSession, progress: t.progress },
    })),
    ...others.map((o) => ({
      program: o.program,
      activity: o.todayActivity,
      isOpen: o.isOpenToday,
    })),
  ];

  if (items.length === 0) {
    return (
      <div className="space-y-6">
        {greeting}
        <EmptyState
          icon={Inbox}
          title="Belum ada program grup"
          description="Pengurus belum membuka program grup. Silakan cek kembali nanti."
        />
        <PersonalHabits />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {greeting}

      <section aria-labelledby="hari-ini">
        <h2 id="hari-ini" className="mb-2 flex items-center gap-2 text-sm font-semibold text-muted">
          Program grup
          <span className="truncate rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium">
            {home.data.group.name}
          </span>
        </h2>
        <ul className="card divide-y">
          {items.map((item) => (
            <TodayRow key={item.program.id} item={item} today={today} />
          ))}
        </ul>
      </section>

      <PersonalHabits />

      {reminders.length > 0 && <Reminders reminders={reminders} />}

      {primary && (
        <section aria-labelledby="pencapaian">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="pencapaian" className="text-sm font-semibold text-muted">
              Pencapaian {formatMonth(primary.stats.month)}
            </h2>
            <Link
              to={`/dashboard/stats?program=${primary.program.slug}`}
              className="inline-flex items-center gap-0.5 text-sm font-medium text-primary hover:underline"
            >
              Detail <ChevronRight className="size-4" aria-hidden />
            </Link>
          </div>
          <div className="card flex items-center gap-4 p-4">
            <ProgressRing
              value={primary.stats.percentage}
              size={84}
              stroke={7}
              label="Persentase berjamaah"
            />
            <div className="min-w-0 flex-1 space-y-1.5 text-sm">
              <p className="text-muted">
                <span className="font-semibold text-text tabular-nums">{primary.stats.jamaah}</span>{" "}
                berjamaah ·{" "}
                <span className="font-semibold text-text tabular-nums">
                  {primary.stats.sendiri}
                </span>{" "}
                sendiri ·{" "}
                <span className="font-semibold text-text tabular-nums">{primary.stats.missed}</span>{" "}
                belum isi
              </p>
              <p className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning-fg">
                <Flame className="size-3.5" aria-hidden />
                {primary.streak} hari berjamaah berturut-turut
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

/** Program name + one line of status, and the action (report button or today's status) on the right. */
function TodayRow({ item, today }: { item: TodayItem; today: DateKey }) {
  const { program, activity, isOpen, tadarus } = item;
  const Icon = tadarus ? BookOpen : Users;

  let detail: string;
  if (activity) {
    detail =
      tadarus && activity.reading
        ? `Sudah lapor · ${formatReading(activity.reading)}`
        : `Sudah lapor pukul ${formatTime(activity.createdAt)} WIB`;
  } else if (isOpen) {
    detail = tadarus ? `Lanjut dari ${formatAyah(tadarus.progress.next)}` : "Belum lapor hari ini";
  } else if (tadarus) {
    detail = tadarus.nextSession
      ? `Berikutnya ${formatDayLong(tadarus.nextSession)} · ${relativeDay(tadarus.nextSession, today)}`
      : "Belum ada sesi berikutnya";
  } else {
    detail = "Tidak ada laporan hari ini";
  }

  return (
    <li className="flex items-center gap-3 p-4">
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-xl",
          activity ? "bg-primary text-primary-fg" : "bg-primary-soft text-primary-soft-fg",
        )}
      >
        {activity ? (
          <CheckCircle2 className="size-5" aria-hidden />
        ) : (
          <Icon className="size-5" aria-hidden />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <h3 id={`p-${program.slug}`} className="truncate font-semibold">
          {program.name}
        </h3>
        <p className={cn("truncate text-xs", activity ? "text-primary-soft-fg" : "text-muted")}>
          {detail}
        </p>
      </div>
      {activity ? (
        <StatusBadge state={activity.status} />
      ) : isOpen ? (
        <LinkButton
          to={`/dashboard/report/${program.slug}`}
          size="sm"
          aria-label={tadarus ? "Isi Bacaan Tadarus" : reportCtaLabel(program)}
        >
          Lapor
        </LinkButton>
      ) : null}
    </li>
  );
}

const PREVIEW = 3;

/** Who in the group has not reported yet today — so members can remind each other. */
function Reminders({ reminders }: { reminders: Reminder[] }) {
  return (
    <section aria-labelledby="belum-lapor">
      <h2 id="belum-lapor" className="mb-2 text-sm font-semibold text-muted">
        Belum lapor hari ini
      </h2>
      <div className="card divide-y">
        {reminders.map((r) => {
          // The member first when they have not reported either: the nudge starts at home.
          const pending = [...r.pending].sort((a, b) => Number(b.isSelf) - Number(a.isSelf));
          const names = pending.slice(0, 2).map((p) => (p.isSelf ? "Anda" : displayName(p.member)));
          const rest = pending.length - names.length;
          return (
            <div key={r.program.id} className="p-4" data-testid={`reminder-${r.program.slug}`}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="truncate text-sm font-semibold">{r.program.name}</h3>
                <span className="shrink-0 text-xs text-muted tabular-nums">
                  {r.reported}/{r.total} sudah lapor
                </span>
              </div>
              {pending.length === 0 ? (
                <p className="mt-2 text-sm text-primary-soft-fg">
                  Alhamdulillah, semua anggota sudah lapor.
                </p>
              ) : (
                <details className="group mt-2">
                  <summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg [&::-webkit-details-marker]:hidden">
                    <span className="flex shrink-0 -space-x-2" aria-hidden>
                      {pending.slice(0, PREVIEW).map(({ member }) => (
                        <Avatar
                          key={member.id}
                          name={member.name}
                          email={member.email}
                          image={member.image}
                          className="size-7 text-[10px] ring-2 ring-surface"
                        />
                      ))}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {names.join(", ")}
                      {rest > 0 && <span className="text-muted"> dan {rest} lainnya</span>}
                    </span>
                    <ChevronRight
                      className="size-4 shrink-0 text-muted transition-transform group-open:rotate-90"
                      aria-hidden
                    />
                    <span className="sr-only">Lihat semua yang belum lapor</span>
                  </summary>
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {pending.map(({ member, isSelf }) => (
                      <li
                        key={member.id}
                        className={cn(
                          "rounded-full px-2.5 py-1 text-xs",
                          isSelf ? "bg-warning-soft font-medium text-warning-fg" : "bg-surface-2",
                        )}
                      >
                        {displayName(member)}
                        {isSelf && " (Anda)"}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
