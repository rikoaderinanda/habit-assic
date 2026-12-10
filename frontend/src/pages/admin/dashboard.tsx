import { useQuery } from "@tanstack/react-query";
import { BookOpen, CalendarClock, ChevronRight, FolderKanban } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

import { ChartEmpty, MemberMiniList, QueryError, StackedBars } from "@/components/domain";
import { PeriodHeader, periodLabel } from "@/components/period-picker";
import { PageSkeleton } from "@/components/shell";
import {
  Avatar,
  EmptyState,
  LinkButton,
  PageHeader,
  ProgressRing,
  useDocumentTitle,
} from "@/components/ui";
import { api, withQuery } from "@/lib/api";
import {
  dayOfMonth,
  formatDate,
  formatDayLong,
  formatMonth,
  formatTime,
  formatWeekdayShort,
  number,
  relativeDay,
} from "@/lib/date";
import { cn, displayName } from "@/lib/labels";
import { formatReading, readingLength } from "@/lib/quran";
import type { AdminDashboardResponse, MonitoringRow, User } from "@/lib/types";

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

export default function AdminDashboardPage() {
  const [params] = useSearchParams();
  const program = params.get("program") ?? undefined;
  const month = params.get("month") ?? undefined;
  const from = params.get("from") ?? undefined;
  const to = params.get("to") ?? undefined;
  useDocumentTitle("Dashboard");
  const query = useQuery({
    queryKey: ["admin-dashboard", program, month, from, to],
    queryFn: () =>
      api.get<AdminDashboardResponse>(
        withQuery("/api/admin/dashboard", { program, month, from, to }),
      ),
  });

  if (query.isPending) return <PageSkeleton />;
  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;

  const data = query.data;
  if (!data.program) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <EmptyState
          icon={FolderKanban}
          title="Belum ada program"
          description="Buat program pertama untuk mulai memantau anggota."
          action={<LinkButton to="/admin/programs">Kelola program</LinkButton>}
        />
      </>
    );
  }

  const { today, tadarus, view, summary, monthTrend = [], best = [], lowest = [] } = data;
  const slug = data.program.slug;
  const isTadarus = data.program.kind === "TADARUS";
  const memberLink = (u: User) => `/admin/members/${u.id}?program=${slug}&month=${view.month}`;
  const period = data.period ?? { from: view.month, to: view.month, months: 1 };
  const byMonth = data.trendBy === "month";
  const label = period.months === 1 ? formatMonth(view.month) : periodLabel(period.from, period.to);
  const trend = isTadarus && !byMonth ? monthTrend.filter((p) => p.members > 0) : monthTrend;

  return (
    <div className={cn("space-y-5 transition-opacity", query.isPlaceholderData && "opacity-60")}>
      <PeriodHeader
        title="Dashboard"
        period={period}
        view={view}
        programs={data.programs}
        selected={slug}
      />

      {/* min-w-0: long (truncated) names must not widen the grid tracks. */}
      <div className={cn("grid gap-5 [&>*]:min-w-0", (today || tadarus) && "lg:grid-cols-2")}>
        {today && (
          <section aria-label="Statistik hari ini" className="card p-5">
            <CardTitle title="Hari ini" note={formatDayLong(view.today)} />
            <div className="mt-5 flex items-center gap-6">
              <ProgressRing
                value={pct(today.reported, today.totalMembers)}
                size={96}
                stroke={8}
                label="Sudah lapor hari ini"
                sublabel={`${today.reported}/${today.totalMembers}`}
              />
              <dl className="min-w-0 flex-1 space-y-2.5">
                <Metric label="Berjamaah" value={today.jamaah} tone="bg-jamaah" />
                <Metric label="Sendiri" value={today.sendiri} tone="bg-sendiri" />
                <Metric label="Belum lapor" value={today.notReported} tone="bg-missed" />
              </dl>
            </div>
            <PendingStrip
              members={today.pendingMembers}
              linkTo={memberLink}
              done="Alhamdulillah, semua anggota sudah lapor hari ini."
            />
          </section>
        )}

        {tadarus && (
          <section aria-label="Sesi tadarus" className="card p-5">
            <CardTitle
              title={tadarus.session ? `Sesi ${formatDayLong(tadarus.session)}` : "Belum ada sesi"}
              note={
                tadarus.nextSession ? (
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="size-3.5" aria-hidden />
                    {formatDayLong(tadarus.nextSession)} ·{" "}
                    {relativeDay(tadarus.nextSession, view.today)}
                  </span>
                ) : undefined
              }
            />
            <div className="mt-5 flex items-center gap-6">
              <ProgressRing
                value={pct(tadarus.reported.length, tadarus.totalMembers)}
                size={96}
                stroke={8}
                label="Hadir sesi ini"
                sublabel={`${tadarus.reported.length}/${tadarus.totalMembers}`}
              />
              <dl className="min-w-0 flex-1 space-y-2.5">
                <Metric label="Hadir" value={tadarus.reported.length} tone="bg-jamaah" />
                <Metric label="Belum isi" value={tadarus.pendingMembers.length} tone="bg-missed" />
                <Metric label="Ayat dibaca" value={number(tadarus.totalAyahs)} />
              </dl>
            </div>
            {tadarus.reported.length > 0 && (
              <details className="group mt-5 rounded-xl bg-surface-2/70 px-3 py-2.5">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
                  <BookOpen className="size-4 text-muted" aria-hidden />
                  <span className="flex-1">Bacaan anggota ({tadarus.reported.length})</span>
                  <ChevronRight
                    className="size-4 text-muted transition-transform group-open:rotate-90"
                    aria-hidden
                  />
                </summary>
                <ul className="mt-2">
                  {tadarus.reported.map((r) => (
                    <li key={r.member.id}>
                      <Link
                        to={memberLink(r.member)}
                        className="flex items-center gap-3 rounded-lg px-1 py-2 hover:bg-surface"
                      >
                        <Avatar
                          name={r.member.name}
                          email={r.member.email}
                          image={r.member.image}
                          className="size-7 text-[10px]"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {displayName(r.member)}
                          </span>
                          <span className="block truncate text-xs text-muted">
                            {r.reading
                              ? `${formatReading(r.reading)} · ${readingLength(r.reading)} ayat`
                              : "—"}{" "}
                            · {formatTime(r.reportedAt)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <PendingStrip
              members={tadarus.pendingMembers}
              linkTo={memberLink}
              done="Semua anggota sudah mengisi bacaan sesi ini."
            />
          </section>
        )}

        <section aria-labelledby="ringkasan" className="card p-5">
          <CardTitle
            id="ringkasan"
            title={`Ringkasan ${label}`}
            note={`${summary?.members ?? 0} anggota`}
          />
          <div className="mt-5" data-testid="summary-average">
            <p className="text-4xl font-semibold tracking-tight tabular-nums">
              {data.average ?? 0}%
            </p>
            <p className="mt-1 text-sm text-muted">
              {isTadarus ? "rata-rata kehadiran tadarus" : "rata-rata berjamaah"}
            </p>
          </div>
          <Composition
            parts={
              isTadarus
                ? [
                    { label: "hadir", value: summary?.hadir ?? 0, tone: "bg-jamaah" },
                    { label: "belum isi", value: summary?.missed ?? 0, tone: "bg-missed" },
                  ]
                : [
                    { label: "berjamaah", value: summary?.jamaah ?? 0, tone: "bg-jamaah" },
                    { label: "sendiri", value: summary?.sendiri ?? 0, tone: "bg-sendiri" },
                    { label: "belum isi", value: summary?.missed ?? 0, tone: "bg-missed" },
                  ]
            }
          />
          {isTadarus && (summary?.ayat ?? 0) > 0 && (
            <p className="mt-3 text-xs text-muted">
              <span className="font-semibold text-text tabular-nums">
                {number(summary?.ayat ?? 0)}
              </span>{" "}
              ayat dibaca
            </p>
          )}
        </section>
      </div>

      <section aria-labelledby="partisipasi" className="card p-5">
        <CardTitle
          id="partisipasi"
          title={byMonth ? "Partisipasi per bulan" : "Partisipasi harian"}
          note={label}
        />
        <div className="mt-5">
          {trend.some((p) => p.members > 0) ? (
            <StackedBars
              height={140}
              caption={`Partisipasi ${data.program.name}, ${label}`}
              series={
                isTadarus
                  ? [
                      { label: "Hadir", className: "bg-jamaah" },
                      { label: "Belum isi", className: "bg-missed" },
                    ]
                  : [
                      { label: "Berjamaah", className: "bg-jamaah" },
                      { label: "Sendiri", className: "bg-sendiri" },
                      { label: "Belum isi", className: "bg-missed" },
                    ]
              }
              data={trend.map((p) => ({
                label: byMonth
                  ? periodLabel(p.date.slice(0, 7), p.date.slice(0, 7)).split(" ")[0]
                  : `${dayOfMonth(p.date)}`,
                tooltip: byMonth
                  ? formatMonth(p.date.slice(0, 7))
                  : `${formatWeekdayShort(p.date)}, ${formatDate(p.date)}`,
                values: isTadarus ? [p.hadir, p.missed] : [p.jamaah, p.sendiri, p.missed],
              }))}
            />
          ) : (
            <ChartEmpty>Belum ada hari terjadwal pada periode ini.</ChartEmpty>
          )}
        </div>
      </section>

      <Ranking
        best={best}
        lowest={lowest}
        isTadarus={isTadarus}
        linkTo={memberLink}
        allLink={withQuery("/admin/members", {
          program: slug,
          month: view.month,
          sort: "percentage",
          dir: "asc",
        })}
      />
    </div>
  );
}

function CardTitle({ id, title, note }: { id?: string; title: string; note?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 id={id} className="font-semibold">
        {title}
      </h2>
      {note && <p className="text-xs text-muted">{note}</p>}
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <dt className="flex items-center gap-2 text-muted">
        <span
          className={cn("size-2 shrink-0 rounded-full", tone ?? "bg-border-strong")}
          aria-hidden
        />
        {label}
      </dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** One thin bar split by share, with the numbers underneath. */
function Composition({ parts }: { parts: Array<{ label: string; value: number; tone: string }> }) {
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  return (
    <div className="mt-5">
      <div
        className="flex h-2.5 overflow-hidden rounded-full bg-surface-2"
        role="img"
        aria-label={parts.map((p) => `${p.value} ${p.label}`).join(", ")}
      >
        {total > 0 &&
          parts.map((p) => (
            <span
              key={p.label}
              className={cn("h-full", p.tone)}
              style={{ width: `${(p.value / total) * 100}%` }}
            />
          ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span className={cn("size-2 rounded-full", p.tone)} aria-hidden />
            <span className="font-semibold text-text tabular-nums">{number(p.value)}</span>
            {p.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Who has not reported: a one-line preview that opens into the full (linked) list. */
function PendingStrip({
  members,
  linkTo,
  done,
}: {
  members: User[];
  linkTo: (u: User) => string;
  done: string;
}) {
  if (members.length === 0)
    return <p className="mt-5 text-sm font-medium text-primary-soft-fg">{done}</p>;
  const names = members.slice(0, 2).map(displayName);
  const rest = members.length - names.length;
  return (
    <details
      className="group mt-5 rounded-xl bg-surface-2/70 px-3 py-2.5"
      data-testid="pending-members"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
        <span className="flex shrink-0 -space-x-2" aria-hidden>
          {members.slice(0, 3).map((m) => (
            <Avatar
              key={m.id}
              name={m.name}
              email={m.email}
              image={m.image}
              className="size-7 text-[10px] ring-2 ring-surface"
            />
          ))}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm">
          <span className="font-medium">Belum lapor: </span>
          {names.join(", ")}
          {rest > 0 && <span className="text-muted"> +{rest}</span>}
        </span>
        <ChevronRight
          className="size-4 shrink-0 text-muted transition-transform group-open:rotate-90"
          aria-hidden
        />
      </summary>
      <div className="mt-2">
        <MemberMiniList items={members} empty="" linkTo={linkTo} />
      </div>
    </details>
  );
}

/** Lowest and best members of the period in one card, switched with a segmented control. */
function Ranking({
  best,
  lowest,
  isTadarus,
  linkTo,
  allLink,
}: {
  best: MonitoringRow[];
  lowest: MonitoringRow[];
  isTadarus: boolean;
  linkTo: (u: User) => string;
  allLink: string;
}) {
  const [tab, setTab] = useState<"lowest" | "best">("lowest");
  const rows = tab === "lowest" ? lowest : best;
  return (
    <section aria-labelledby="peringkat" className="card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="peringkat" className="font-semibold">
          Anggota
        </h2>
        <div className="flex items-center gap-3">
          <div
            className="inline-flex rounded-lg bg-surface-2 p-0.5"
            role="group"
            aria-label="Urutan"
          >
            {(
              [
                ["lowest", "Perlu perhatian"],
                ["best", "Paling konsisten"],
              ] as const
            ).map(([value, text]) => (
              <button
                key={value}
                type="button"
                aria-pressed={tab === value}
                onClick={() => setTab(value)}
                className={cn(
                  "h-8 rounded-md px-3 text-xs font-medium transition-colors",
                  tab === value ? "bg-surface text-text shadow-xs" : "text-muted hover:text-text",
                )}
              >
                {text}
              </button>
            ))}
          </div>
          <Link
            to={allLink}
            className="hidden items-center gap-0.5 text-sm font-medium text-primary hover:underline sm:inline-flex"
          >
            Semua <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
      <MemberMiniList
        items={rows.map((r) => r.member)}
        empty="Belum ada data pada periode ini."
        linkTo={linkTo}
        trailing={(_, i) => {
          const r = rows[i];
          return (
            <span className="flex items-center gap-3 text-right">
              <span className="hidden text-xs text-muted sm:inline">
                {isTadarus
                  ? `${r.hadir}/${r.effectiveDays} sesi`
                  : `${r.jamaah}/${r.effectiveDays} hari`}
              </span>
              <span className="w-11 text-sm font-semibold tabular-nums">{r.percentage}%</span>
            </span>
          );
        }}
      />
      <Link
        to={allLink}
        className="mt-2 flex items-center justify-center gap-0.5 text-sm font-medium text-primary hover:underline sm:hidden"
      >
        Lihat semua anggota <ChevronRight className="size-4" aria-hidden />
      </Link>
    </section>
  );
}
