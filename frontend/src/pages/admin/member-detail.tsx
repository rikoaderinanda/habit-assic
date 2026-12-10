import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, History, ShieldCheck, ShieldOff, UserCheck, UserX } from "lucide-react";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";

import {
  HistoryList,
  MonthCalendar,
  MonthSummary,
  MonthSwitcher,
  ProgramTabs,
  QueryError,
  TadarusSummary,
  historyDays,
} from "@/components/domain";
import { PageSkeleton } from "@/components/shell";
import { toast } from "@/components/toast";
import {
  Avatar,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  LinkButton,
  useDocumentTitle,
} from "@/components/ui";
import { ApiError, api, withQuery } from "@/lib/api";
import { formatDate, formatMonth } from "@/lib/date";
import { displayName } from "@/lib/labels";
import { invalidateAll } from "@/lib/queries";
import type { MemberDetailResponse, MessageResponse, User } from "@/lib/types";

export default function AdminMemberDetailPage() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const program = params.get("program") ?? undefined;
  const month = params.get("month") ?? undefined;
  const query = useQuery({
    queryKey: ["admin-member", id, program, month],
    queryFn: () =>
      api.get<MemberDetailResponse>(
        withQuery(`/api/admin/members/${encodeURIComponent(id)}`, { program, month }),
      ),
  });
  useDocumentTitle(query.data ? displayName(query.data.member) : "Detail anggota");

  if (query.isPending) return <PageSkeleton />;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return (
        <EmptyState
          icon={UserX}
          title="Anggota tidak ditemukan"
          action={
            <LinkButton to="/admin/members" variant="secondary">
              Kembali ke daftar
            </LinkButton>
          }
          className="mt-6"
        />
      );
    }
    return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  }

  const { member, isSelf, programs, view, stats, tadarus } = query.data;
  const selected = query.data.program;
  const days = stats ? historyDays(stats) : [];

  return (
    <div
      className={query.isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}
    >
      <Link
        to={withQuery("/admin/members", { program: selected?.slug, month: view.month })}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-text"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Monitoring anggota
      </Link>

      <section className="card mb-6 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar
              name={member.name}
              email={member.email}
              image={member.image}
              className="size-14 text-base"
            />
            <div className="min-w-0 space-y-1">
              <h1 className="truncate text-xl font-semibold tracking-tight">
                {displayName(member)}
              </h1>
              <p className="truncate text-sm text-muted">{member.email}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={member.role === "ADMIN" ? "solid" : "neutral"}>
                  {member.role === "ADMIN" ? "Admin" : "Anggota"}
                </Badge>
                {!member.isActive && <Badge tone="danger">Nonaktif</Badge>}
                <span className="text-xs text-muted">Bergabung {formatDate(member.joinedOn)}</span>
              </div>
            </div>
          </div>
          <MemberControls member={member} isSelf={isSelf} />
        </div>
      </section>

      {!selected || !stats ? (
        <EmptyState icon={History} title="Belum ada program" />
      ) : (
        <>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-semibold">
              {selected.name} · {formatMonth(view.month)}
            </h2>
            <MonthSwitcher view={view} />
          </div>
          <ProgramTabs programs={programs} selected={selected.slug} />

          {tadarus ? (
            <TadarusSummary
              stats={stats}
              monthAyahs={tadarus.monthAyahs}
              progress={tadarus.progress}
              className="mb-4"
            />
          ) : (
            <MonthSummary stats={stats} className="mb-4" />
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,24rem)_1fr]">
            <section aria-labelledby="kalender" className="card h-fit p-5">
              <h3 id="kalender" className="mb-4 font-semibold">
                Kalender
              </h3>
              <MonthCalendar stats={stats} kind={selected.kind} />
            </section>
            <section aria-labelledby="riwayat">
              <h3 id="riwayat" className="mb-3 font-semibold">
                Riwayat
              </h3>
              {days.length === 0 ? (
                <EmptyState
                  icon={History}
                  title="Belum ada riwayat"
                  description="Tidak ada hari terhitung pada bulan ini."
                />
              ) : (
                <HistoryList days={days} />
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

type Pending = {
  kind: "role" | "active";
  title: string;
  description: string;
  confirm: string;
  danger?: boolean;
  body: unknown;
};

function MemberControls({ member, isSelf }: { member: User; isSelf: boolean }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const name = displayName(member);
  const mutation = useMutation({
    mutationFn: (p: Pending) =>
      api.patch<MessageResponse>(`/api/admin/members/${member.id}/${p.kind}`, p.body),
    onSuccess: (res) => {
      toast.success(res.message);
      setPending(null);
      void invalidateAll();
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Perubahan gagal disimpan.");
      setPending(null);
    },
  });

  if (isSelf)
    return (
      <p className="text-xs text-muted sm:max-w-48 sm:text-right">
        Ini akun Anda. Role dan status hanya dapat diubah oleh admin lain.
      </p>
    );

  const isAdmin = member.role === "ADMIN";
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="secondary"
        onClick={() =>
          setPending(
            isAdmin
              ? {
                  kind: "role",
                  title: "Cabut akses admin?",
                  description: `${name} tidak akan bisa membuka halaman admin lagi.`,
                  confirm: "Cabut akses",
                  danger: true,
                  body: { role: "USER" },
                }
              : {
                  kind: "role",
                  title: "Jadikan admin?",
                  description: `${name} akan dapat melihat semua anggota, mengelola program, dan mengubah role.`,
                  confirm: "Jadikan admin",
                  body: { role: "ADMIN" },
                },
          )
        }
      >
        {isAdmin ? <ShieldOff aria-hidden /> : <ShieldCheck aria-hidden />}
        {isAdmin ? "Cabut admin" : "Jadikan admin"}
      </Button>
      <Button
        variant={member.isActive ? "ghost" : "soft"}
        className={member.isActive ? "text-danger hover:bg-danger-soft" : undefined}
        onClick={() =>
          setPending(
            member.isActive
              ? {
                  kind: "active",
                  title: "Nonaktifkan anggota?",
                  description: `${name} tidak bisa login dan tidak dihitung di monitoring. Riwayat tetap tersimpan.`,
                  confirm: "Nonaktifkan",
                  danger: true,
                  body: { isActive: false },
                }
              : {
                  kind: "active",
                  title: "Aktifkan kembali?",
                  description: `${name} bisa login dan kembali dihitung di monitoring.`,
                  confirm: "Aktifkan",
                  body: { isActive: true },
                },
          )
        }
      >
        {member.isActive ? <UserX aria-hidden /> : <UserCheck aria-hidden />}
        {member.isActive ? "Nonaktifkan" : "Aktifkan"}
      </Button>

      <ConfirmDialog
        open={pending !== null}
        onClose={() => !mutation.isPending && setPending(null)}
        onConfirm={() => pending && mutation.mutate(pending)}
        title={pending?.title ?? ""}
        description={pending?.description ?? ""}
        confirmLabel={pending?.confirm ?? ""}
        danger={pending?.danger}
        loading={mutation.isPending}
      />
    </div>
  );
}
