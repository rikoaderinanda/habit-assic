import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BookOpen, CheckCircle2, Inbox, Users } from "lucide-react";
import { Link, Navigate } from "react-router";

import { QueryError } from "@/components/domain";
import { PageSkeleton } from "@/components/shell";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { scheduleLabel } from "@/lib/labels";
import { useMe } from "@/lib/queries";
import type { ActiveProgramsResponse } from "@/lib/types";

import { JoinGroupCard } from "./join-group";

/** "Lapor" tab: straight to the form when there is a single program, otherwise a picker. */
export default function ReportIndexPage() {
  const me = useMe();
  const group = me.data?.group ?? null;
  const hasGroup = Boolean(group?.isActive);
  const query = useQuery({
    queryKey: ["programs-active"],
    queryFn: () => api.get<ActiveProgramsResponse>("/api/programs/active"),
    enabled: hasGroup,
  });

  if (!hasGroup)
    return (
      <>
        <PageHeader title="Lapor" description="Laporan program grup." />
        <JoinGroupCard group={group} />
        <p className="mt-4 text-sm text-muted">
          Habit pribadi dicentang langsung di{" "}
          <Link to="/dashboard" className="font-medium text-primary hover:underline">
            Beranda
          </Link>
          .
        </p>
      </>
    );

  if (query.isPending) return <PageSkeleton blocks={2} />;
  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;

  const { programs } = query.data;
  if (programs.length === 1)
    return <Navigate to={`/dashboard/report/${programs[0].program.slug}`} replace />;

  return (
    <>
      <PageHeader title="Lapor" description="Pilih program yang ingin Anda laporkan hari ini." />
      {programs.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="Belum ada program aktif"
          description="Pengurus asrama belum membuka program."
        />
      ) : (
        <ul className="grid gap-3">
          {programs.map(({ program, isOpenToday, reported }) => {
            const Icon = program.kind === "TADARUS" ? BookOpen : Users;
            return (
              <li key={program.id}>
                <Link
                  to={`/dashboard/report/${program.slug}`}
                  className="card flex items-center gap-4 p-4 transition-colors hover:border-border-strong hover:bg-surface-2/50"
                >
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-fg">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 font-semibold">
                      {program.name}
                      {reported ? (
                        <Badge tone="primary">
                          <CheckCircle2 aria-hidden />
                          Sudah lapor
                        </Badge>
                      ) : isOpenToday ? (
                        <Badge tone="solid">Hari ini</Badge>
                      ) : (
                        <Badge tone="outline">{scheduleLabel(program.scheduleDays)}</Badge>
                      )}
                    </span>
                    {program.description && (
                      <span className="mt-0.5 line-clamp-2 text-sm text-pretty text-muted">
                        {program.description}
                      </span>
                    )}
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
