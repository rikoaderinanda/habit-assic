import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  CalendarClock,
  ChevronRight,
  ClipboardCheck,
  Flame,
  Inbox,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

import { QuranProgress, QueryError, StatusBadge } from "@/components/domain";
import { PageSkeleton } from "@/components/shell";
import { Badge, EmptyState, LinkButton, ProgressRing, useDocumentTitle } from "@/components/ui";
import { api } from "@/lib/api";
import {
  formatDateWithWeekday,
  formatDayLong,
  formatMonth,
  formatTime,
  relativeDay,
} from "@/lib/date";
import { reportCtaLabel, scheduleLabel } from "@/lib/labels";
import { useMe } from "@/lib/queries";
import { formatAyah, formatReading, readingLength } from "@/lib/quran";
import type { Activity, HomeResponse, Program, StatsSummary } from "@/lib/types";

export default function HomePage() {
  useDocumentTitle("Beranda");
  const me = useMe();
  const home = useQuery({ queryKey: ["home"], queryFn: () => api.get<HomeResponse>("/api/home") });

  const user = me.data?.user;
  const firstName = (user?.name ?? user?.email ?? "").split(" ")[0];

  const greeting = (
    <header className="mb-6">
      <p className="text-sm text-muted">{me.data ? formatDateWithWeekday(me.data.today) : " "}</p>
      <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">
        Assalamu&apos;alaikum, <span className="text-primary">{firstName}</span>
      </h1>
    </header>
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
      <>
        {greeting}
        <QueryError error={home.error} onRetry={() => home.refetch()} />
      </>
    );

  const { primary, tadarus, others, today } = home.data;
  if (!primary && tadarus.length === 0 && others.length === 0) {
    return (
      <>
        {greeting}
        <EmptyState
          icon={Inbox}
          title="Belum ada program aktif"
          description="Pengurus asrama belum membuka program. Silakan cek kembali nanti."
        />
      </>
    );
  }

  return (
    <>
      {greeting}

      <section aria-labelledby="hari-ini" className="mb-8">
        <h2 id="hari-ini" className="mb-3 text-sm font-semibold text-muted">
          Hari ini
        </h2>
        <div className="grid gap-3 lg:grid-cols-2">
          {primary && (
            <ShalatCard
              program={primary.program}
              activity={primary.todayActivity}
              isOpen={primary.isOpenToday}
              highlight
            />
          )}
          {tadarus.map((t) => (
            <article
              key={t.program.id}
              className="card animate-fade-up p-5"
              aria-labelledby={`p-${t.program.slug}`}
            >
              <ProgramHeading program={t.program} icon={BookOpen} />
              <div className="mt-4">
                {t.todayActivity ? (
                  <Done
                    title="Bacaan hari ini tersimpan"
                    detail={
                      t.todayActivity.reading
                        ? `${formatReading(t.todayActivity.reading)} · ${readingLength(t.todayActivity.reading)} ayat`
                        : `Pukul ${formatTime(t.todayActivity.createdAt)} WIB`
                    }
                    badge={<StatusBadge state="HADIR" />}
                  />
                ) : t.isOpenToday ? (
                  <div className="space-y-2">
                    <LinkButton
                      to={`/dashboard/report/${t.program.slug}`}
                      size="lg"
                      className="w-full"
                    >
                      <BookOpen aria-hidden />
                      Isi Bacaan Tadarus
                    </LinkButton>
                    <p className="text-center text-xs text-muted">
                      Lanjut dari{" "}
                      <span className="font-medium text-text">{formatAyah(t.progress.next)}</span>
                    </p>
                  </div>
                ) : (
                  <p className="flex items-center gap-2.5 rounded-xl bg-surface-2 px-4 py-3 text-sm">
                    <CalendarClock className="size-4 shrink-0 text-muted" aria-hidden />
                    {t.nextSession ? (
                      <span>
                        <span className="text-muted">Sesi berikutnya </span>
                        <span className="font-medium">{formatDayLong(t.nextSession)}</span>
                        <span className="text-muted"> · {relativeDay(t.nextSession, today)}</span>
                      </span>
                    ) : (
                      <span className="text-muted">Belum ada sesi terjadwal berikutnya.</span>
                    )}
                  </p>
                )}
              </div>
              <Link
                to={`/dashboard/stats?program=${t.program.slug}`}
                className="mt-4 block rounded-xl border p-3.5 transition-colors hover:bg-surface-2"
                aria-label="Lihat statistik tadarus"
              >
                <QuranProgress progress={t.progress} />
              </Link>
            </article>
          ))}
          {others.map((o) => (
            <ShalatCard
              key={o.program.id}
              program={o.program}
              activity={o.todayActivity}
              isOpen={o.isOpenToday}
            />
          ))}
        </div>
      </section>

      {primary && (
        <section aria-labelledby="pencapaian">
          <div className="mb-3 flex items-center justify-between">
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
          <div className="card grid gap-5 p-5 sm:grid-cols-[auto_1fr_auto] sm:items-center">
            <div className="flex items-center gap-5">
              <ProgressRing
                value={primary.stats.percentage}
                size={96}
                stroke={9}
                label="Persentase berjamaah"
              />
              <dl className="grid flex-1 gap-2 text-sm sm:hidden">
                <Legend stats={primary.stats} />
              </dl>
            </div>
            <dl className="hidden gap-2 text-sm sm:grid">
              <Legend stats={primary.stats} />
            </dl>
            <div className="flex items-center gap-3 rounded-xl bg-warning-soft px-4 py-3 sm:flex-col sm:px-6 sm:text-center">
              <Flame className="size-5 text-warning-fg" aria-hidden />
              <p className="text-sm">
                <span className="block text-xl font-semibold tabular-nums">
                  {primary.streak} hari
                </span>
                <span className="text-xs text-warning-fg">berjamaah berturut-turut</span>
              </p>
            </div>
          </div>
        </section>
      )}
    </>
  );
}

function Legend({ stats }: { stats: StatsSummary }) {
  return (
    <>
      {(
        [
          ["Berjamaah", stats.jamaah, "bg-jamaah"],
          ["Sendiri", stats.sendiri, "bg-sendiri"],
          ["Belum isi", stats.missed, "bg-missed"],
        ] as const
      ).map(([label, value, swatch]) => (
        <div key={label} className="flex items-center justify-between gap-6">
          <dt className="flex items-center gap-2 text-muted">
            <span className={`size-2.5 rounded-full ${swatch}`} aria-hidden />
            {label}
          </dt>
          <dd className="font-semibold tabular-nums">{value} hari</dd>
        </div>
      ))}
    </>
  );
}

function ProgramHeading({ program, icon: Icon }: { program: Program; icon: typeof Users }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-fg">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <h3 id={`p-${program.slug}`} className="font-semibold">
          {program.name}
        </h3>
        <p className="text-xs text-muted">{scheduleLabel(program.scheduleDays)}</p>
      </div>
    </div>
  );
}

function Done({ title, detail, badge }: { title: string; detail: string; badge: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-primary-soft/60 px-4 py-3">
      <div className="min-w-0 text-sm">
        <p className="font-medium">{title}</p>
        <p className="truncate text-xs text-muted">{detail}</p>
      </div>
      {badge}
    </div>
  );
}

function ShalatCard({
  program,
  activity,
  isOpen,
  highlight,
}: {
  program: Program;
  activity: Activity | null;
  isOpen: boolean;
  highlight?: boolean;
}) {
  return (
    <article className="card animate-fade-up p-5" aria-labelledby={`p-${program.slug}`}>
      <div className="flex items-start justify-between gap-3">
        <ProgramHeading program={program} icon={Users} />
        {highlight && <Badge tone="primary">Utama</Badge>}
      </div>
      {program.description && highlight && (
        <p className="mt-3 text-sm text-pretty text-muted">{program.description}</p>
      )}
      <div className="mt-4">
        {activity ? (
          <Done
            title="Anda sudah mengisi laporan hari ini"
            detail={`Pukul ${formatTime(activity.createdAt)} WIB`}
            badge={<StatusBadge state={activity.status} />}
          />
        ) : isOpen ? (
          <LinkButton to={`/dashboard/report/${program.slug}`} size="lg" className="w-full">
            <ClipboardCheck aria-hidden />
            {reportCtaLabel(program)}
          </LinkButton>
        ) : (
          <p className="rounded-xl bg-surface-2 px-4 py-3 text-sm text-muted">
            Program tidak menerima laporan hari ini.
          </p>
        )}
      </div>
    </article>
  );
}
