import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Building2,
  History,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  UserX,
} from "lucide-react";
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
import { ROLE_LABEL, displayName } from "@/lib/labels";
import { invalidateAll, queryClient, useMe } from "@/lib/queries";
import type { AdminGroup, MemberDetailResponse, MessageResponse, Role, User } from "@/lib/types";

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
                <Badge tone={member.role === "USER" ? "neutral" : "solid"}>
                  {ROLE_LABEL[member.role]}
                </Badge>
                {query.data.group && <Badge tone="outline">{query.data.group.name}</Badge>}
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
  kind: "role" | "active" | "group";
  title: string;
  description: string;
  confirm: string;
  danger?: boolean;
  body: unknown;
};

const ROLE_ACTION: Record<Role, { label: string; describe: (name: string) => string }> = {
  USER: {
    label: "Jadikan anggota",
    describe: (name) => `${name} tidak akan bisa membuka halaman admin lagi.`,
  },
  ADMIN: {
    label: "Jadikan admin",
    describe: (name) => `${name} akan dapat mengelola anggota dan program di grupnya sendiri.`,
  },
  SUPER_USER: {
    label: "Jadikan super user",
    describe: (name) =>
      `${name} akan dapat mengakses semua grup, membuat grup, dan mengangkat super user lain.`,
  },
};

function MemberControls({ member, isSelf }: { member: User; isSelf: boolean }) {
  const me = useMe();
  const actorIsSuper = me.data?.user.role === "SUPER_USER";
  const [pending, setPending] = useState<Pending | null>(null);
  const name = displayName(member);
  const mutation = useMutation({
    mutationFn: (p: Pending) =>
      api.patch<MessageResponse>(`/api/admin/members/${member.id}/${p.kind}`, p.body),
    onSuccess: (res, p) => {
      toast.success(res.message);
      setPending(null);
      if (p.kind === "group") void queryClient.invalidateQueries({ queryKey: ["admin-groups"] });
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

  // An ADMIN manages members of their own group only; super users are out of their reach.
  if (!actorIsSuper && member.role === "SUPER_USER")
    return (
      <p className="text-xs text-muted sm:max-w-48 sm:text-right">
        Akun super user hanya dapat diubah oleh super user lain.
      </p>
    );

  const roleTargets: Role[] = actorIsSuper
    ? (["USER", "ADMIN", "SUPER_USER"] as const).filter((r) => r !== member.role)
    : [member.role === "ADMIN" ? "USER" : "ADMIN"];

  return (
    <div className="flex flex-col gap-2 sm:items-end">
      <div className="flex flex-wrap gap-2">
        {roleTargets.map((role) => {
          const demote =
            member.role === "SUPER_USER" || (member.role === "ADMIN" && role === "USER");
          const action = ROLE_ACTION[role];
          return (
            <Button
              key={role}
              variant="secondary"
              onClick={() =>
                setPending({
                  kind: "role",
                  title: `${action.label}?`,
                  description: action.describe(name),
                  confirm: action.label,
                  danger: demote,
                  body: { role },
                })
              }
            >
              {demote ? <ShieldOff aria-hidden /> : <ShieldCheck aria-hidden />}
              {action.label}
            </Button>
          );
        })}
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
      </div>
      {actorIsSuper && <MoveGroup member={member} name={name} onPick={setPending} />}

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

/** SUPER_USER: move the member to another group (an ADMIN loses the admin role on the way). */
function MoveGroup({
  member,
  name,
  onPick,
}: {
  member: User;
  name: string;
  onPick: (p: Pending) => void;
}) {
  const groups = useQuery({
    queryKey: ["admin-groups"],
    queryFn: () => api.get<AdminGroup[]>("/api/admin/groups"),
  });
  const others = (groups.data ?? []).filter((g) => g.id !== member.groupId && g.isActive);
  if (others.length === 0) return null;

  return (
    <label className="flex items-center gap-2 text-sm text-muted">
      <Building2 className="size-4" aria-hidden />
      <select
        aria-label={`Pindahkan ${name} ke grup lain`}
        className="field-input h-9 w-48 text-sm"
        value=""
        onChange={(e) => {
          const target = others.find((g) => g.id === e.target.value);
          if (!target) return;
          onPick({
            kind: "group",
            title: `Pindahkan ke ${target.name}?`,
            description:
              `${name} akan melihat program dan anggota grup ${target.name}. Riwayat laporan tetap tersimpan.` +
              (member.role === "ADMIN" ? " Akses admin di grup lama dicabut." : ""),
            confirm: "Pindahkan",
            body: { groupId: target.id },
          });
        }}
      >
        <option value="" disabled>
          Pindahkan ke grup…
        </option>
        {others.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
    </label>
  );
}
