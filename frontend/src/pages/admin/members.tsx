import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderKanban,
  Search,
  SearchX,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { QueryError, useSearchWith } from "@/components/domain";
import { PeriodHeader } from "@/components/period-picker";
import { PageSkeleton } from "@/components/shell";
import { Avatar, Badge, EmptyState, LinkButton, PageHeader, buttonClass } from "@/components/ui";
import { api, withQuery } from "@/lib/api";
import { number } from "@/lib/date";
import { cn, displayName } from "@/lib/labels";
import type { MembersResponse, MonitoringRow, SortKey } from "@/lib/types";

export default function AdminMembersPage() {
  const [params] = useSearchParams();
  const get = (k: string) => params.get(k) ?? undefined;
  const filters = {
    program: get("program"),
    month: get("month"),
    from: get("from"),
    to: get("to"),
    q: get("q"),
    sort: get("sort"),
    dir: get("dir"),
    page: get("page"),
    status: get("status"),
  };
  const query = useQuery({
    queryKey: ["admin-members", filters],
    queryFn: () => api.get<MembersResponse>(withQuery("/api/admin/members", filters)),
  });
  const searchWith = useSearchWith();

  if (query.isPending) return <PageSkeleton />;
  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;

  const data = query.data;
  if (!data.program) {
    return (
      <>
        <PageHeader title="Monitoring Anggota" />
        <EmptyState
          icon={FolderKanban}
          title="Belum ada program"
          action={<LinkButton to="/admin/programs">Kelola program</LinkButton>}
        />
      </>
    );
  }

  const { query: q, view, rows = [], page = 1, pageCount = 1, total = 0, pageSize = 20 } = data;
  const isTadarus = data.program.kind === "TADARUS";
  const period = data.period ?? { from: view.month, to: view.month, months: 1 };
  const isRange = period.months > 1;
  const exportHref = withQuery("/api/admin/export", {
    program: data.program.slug,
    month: isRange ? undefined : view.month,
    from: isRange ? period.from : undefined,
    to: isRange ? period.to : undefined,
    q: q.q,
    sort: q.sort,
    dir: q.dir,
    status: q.status,
  });

  return (
    <div
      className={query.isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}
    >
      <PeriodHeader
        title="Monitoring Anggota"
        period={period}
        view={view}
        programs={data.programs}
        selected={data.program.slug}
      />

      {/* One row on every width: search grows, status + CSV stay compact (CSV is icon-only on phones). */}
      <div className="mb-4 flex items-center gap-2">
        <MemberSearch key={q.q} defaultValue={q.q} />
        <div className="flex shrink-0 items-center gap-2">
          <div
            className="flex h-11 items-center rounded-xl bg-surface-2 p-1 text-sm"
            role="group"
            aria-label="Status anggota"
          >
            {(
              [
                ["active", "Aktif"],
                ["inactive", "Nonaktif"],
              ] as const
            ).map(([value, label]) => (
              <Link
                key={value}
                to={searchWith({ status: value === "active" ? undefined : value, page: undefined })}
                aria-current={q.status === value ? "true" : undefined}
                className={cn(
                  "flex h-full items-center rounded-lg px-2.5 font-medium transition-colors sm:px-3",
                  q.status === value ? "bg-surface shadow-xs" : "text-muted hover:text-text",
                )}
              >
                {label}
              </Link>
            ))}
          </div>
          <a
            href={exportHref}
            download
            aria-label="Export CSV"
            title="Export CSV"
            className={buttonClass({ variant: "secondary", size: "field" })}
          >
            <Download aria-hidden />
            <span className="hidden sm:inline">CSV</span>
          </a>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={q.q ? SearchX : Users}
          title={q.q ? "Tidak ada anggota yang cocok" : "Belum ada anggota"}
          description={
            q.q
              ? `Tidak ditemukan anggota dengan kata kunci “${q.q}”.`
              : q.status === "inactive"
                ? "Tidak ada anggota nonaktif."
                : "Anggota akan muncul setelah login pertama kali."
          }
        />
      ) : (
        <>
          <MonitoringTable
            rows={rows}
            isTadarus={isTadarus}
            sort={q.sort}
            dir={q.dir}
            detailQuery={`?program=${data.program.slug}&month=${view.month}`}
          />
          <Pagination page={page} pageCount={pageCount} total={total} pageSize={pageSize} />
          <p className="mt-3 text-xs text-muted">
            {isTadarus
              ? "Input = hadir/sesi terjadwal. Persentase = sesi hadir ÷ sesi terjadwal."
              : "Input = input/hari terhitung. Persentase = berjamaah ÷ hari terhitung."}
          </p>
        </>
      )}
    </div>
  );
}

function MemberSearch({ defaultValue }: { defaultValue: string }) {
  const [value, setValue] = useState(defaultValue);
  const navigate = useNavigate();
  const searchWith = useSearchWith();
  const searchWithRef = useRef(searchWith);
  searchWithRef.current = searchWith;

  // Debounced: update the URL 350 ms after the admin stops typing.
  useEffect(() => {
    if (value.trim() === defaultValue) return;
    const timer = window.setTimeout(
      () =>
        navigate(searchWithRef.current({ q: value.trim() || undefined, page: undefined }), {
          replace: true,
        }),
      350,
    );
    return () => window.clearTimeout(timer);
  }, [value, defaultValue, navigate]);

  return (
    <div className="relative min-w-0 flex-1 sm:max-w-72">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
        aria-hidden
      />
      <input
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Cari…"
        aria-label="Cari anggota"
        maxLength={100}
        className="field-input pl-9"
      />
    </div>
  );
}

function SortHeader({
  label,
  sortKey,
  sort,
  dir,
  className,
}: {
  label: string;
  sortKey: SortKey;
  sort: SortKey;
  dir: "asc" | "desc";
  className?: string;
}) {
  const searchWith = useSearchWith();
  const active = sort === sortKey;
  const nextDir =
    active && dir === "asc" ? "desc" : active ? "asc" : sortKey === "name" ? "asc" : "desc";
  return (
    <th
      scope="col"
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      className={cn("px-3 py-2.5 font-medium", className)}
    >
      <Link
        to={searchWith({ sort: sortKey, dir: nextDir, page: undefined })}
        className={cn("inline-flex items-center gap-1 hover:text-text", active && "text-text")}
      >
        {label}
        {active &&
          (dir === "asc" ? (
            <ArrowUp className="size-3.5" aria-hidden />
          ) : (
            <ArrowDown className="size-3.5" aria-hidden />
          ))}
      </Link>
    </th>
  );
}

function MonitoringTable({
  rows,
  isTadarus,
  sort,
  dir,
  detailQuery,
}: {
  rows: MonitoringRow[];
  isTadarus: boolean;
  sort: SortKey;
  dir: "asc" | "desc";
  detailQuery: string;
}) {
  const h = { sort, dir };
  return (
    <div className="card overflow-hidden">
      <table className="w-full table-fixed text-sm">
        <thead className="border-b bg-surface-2/60 text-left text-xs text-muted">
          <tr>
            <SortHeader label="Nama" sortKey="name" {...h} />
            <SortHeader label="Input" sortKey="input" {...h} className="w-20 text-right sm:w-24" />
            {isTadarus ? (
              <SortHeader
                label="Ayat"
                sortKey="ayat"
                {...h}
                className="hidden w-24 text-right sm:table-cell"
              />
            ) : (
              <>
                <SortHeader
                  label="Jamaah"
                  sortKey="jamaah"
                  {...h}
                  className="hidden w-24 text-right lg:table-cell"
                />
                <SortHeader
                  label="Sendiri"
                  sortKey="sendiri"
                  {...h}
                  className="hidden w-24 text-right lg:table-cell"
                />
              </>
            )}
            <SortHeader label="%" sortKey="percentage" {...h} className="w-16 text-right sm:w-32" />
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => (
            <tr key={r.member.id} className="transition-colors hover:bg-surface-2/50">
              <td className="max-w-0 px-3 py-2.5">
                <Link
                  to={`/admin/members/${r.member.id}${detailQuery}`}
                  className="flex items-center gap-3"
                >
                  <Avatar
                    name={r.member.name}
                    email={r.member.email}
                    image={r.member.image}
                    className="size-8 text-xs"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 font-medium">
                      <span className="truncate">{displayName(r.member)}</span>
                      {r.member.role === "ADMIN" && (
                        <Badge tone="primary" className="h-5 px-1.5 text-[10px]">
                          Admin
                        </Badge>
                      )}
                    </span>
                    <span className="block truncate text-xs text-muted">{r.member.email}</span>
                  </span>
                </Link>
              </td>
              <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                {r.totalInput}
                <span className="text-muted">/{r.effectiveDays}</span>
              </td>
              {isTadarus ? (
                <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">
                  {number(r.ayat)}
                </td>
              ) : (
                <>
                  <td className="hidden px-3 py-2.5 text-right tabular-nums lg:table-cell">
                    {r.jamaah}
                  </td>
                  <td className="hidden px-3 py-2.5 text-right tabular-nums lg:table-cell">
                    {r.sendiri}
                  </td>
                </>
              )}
              <td className="px-3 py-2.5 text-right">
                <span className="inline-flex items-center gap-2">
                  <span
                    className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-surface-2 sm:block"
                    aria-hidden
                  >
                    <span
                      className="block h-full rounded-full bg-jamaah"
                      style={{ width: `${r.percentage}%` }}
                    />
                  </span>
                  <span className="w-10 font-semibold tabular-nums">{r.percentage}%</span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Pagination({
  page,
  pageCount,
  total,
  pageSize,
}: {
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
}) {
  const searchWith = useSearchWith();
  if (pageCount <= 1) return <p className="mt-3 text-xs text-muted">{total} anggota</p>;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const link = (p: number) => searchWith({ page: p > 1 ? String(p) : undefined });
  const arrow =
    "flex size-10 items-center justify-center rounded-xl border bg-surface transition-colors hover:bg-surface-2";
  return (
    <nav aria-label="Halaman" className="mt-3 flex items-center justify-between gap-3">
      <p className="text-xs text-muted tabular-nums">
        {from}–{to} dari {total}
      </p>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link to={link(page - 1)} className={arrow} aria-label="Halaman sebelumnya">
            <ChevronLeft className="size-4" />
          </Link>
        ) : (
          <span className={cn(arrow, "opacity-40")} aria-hidden>
            <ChevronLeft className="size-4" />
          </span>
        )}
        <span className="min-w-16 text-center text-sm tabular-nums">
          {page} / {pageCount}
        </span>
        {page < pageCount ? (
          <Link to={link(page + 1)} className={arrow} aria-label="Halaman berikutnya">
            <ChevronRight className="size-4" />
          </Link>
        ) : (
          <span className={cn(arrow, "opacity-40")} aria-hidden>
            <ChevronRight className="size-4" />
          </span>
        )}
      </div>
    </nav>
  );
}
