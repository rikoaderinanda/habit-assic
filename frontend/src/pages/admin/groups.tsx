import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Building2,
  Copy,
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { useState } from "react";

import { QueryError } from "@/components/domain";
import { PageSkeleton } from "@/components/shell";
import { toast } from "@/components/toast";
import {
  Avatar,
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  Field,
  PageHeader,
  Switch,
  useDocumentTitle,
} from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { formatDate } from "@/lib/date";
import { ROLE_LABEL, cn, displayName } from "@/lib/labels";
import { invalidateAll, queryClient, useMe } from "@/lib/queries";
import type { AdminGroup, MessageResponse, User } from "@/lib/types";

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : fallback;

/** Refreshes the group list (and the picker) plus every admin view that may show the change. */
const refreshGroups = () => {
  void queryClient.invalidateQueries({ queryKey: ["admin-groups"] });
  void invalidateAll();
};

/**
 * SUPER_USER: every group — create, rename, deactivate, invite codes, and users without a group.
 * ADMIN: their own group and its invite code, to hand out to new members.
 */
export default function AdminGroupsPage() {
  const me = useMe();
  const isSuper = me.data?.user.role === "SUPER_USER";
  useDocumentTitle(isSuper ? "Kelola grup" : "Grup saya");
  const groups = useQuery({
    queryKey: ["admin-groups"],
    queryFn: () => api.get<AdminGroup[]>("/api/admin/groups"),
  });
  const [editing, setEditing] = useState<AdminGroup | "new" | null>(null);

  return (
    <>
      <PageHeader
        title={isSuper ? "Kelola Grup" : "Grup Saya"}
        description={
          isSuper
            ? "Setiap grup punya admin, anggota, dan program sendiri. Anggota baru bergabung dengan kode undangan."
            : "Bagikan kode undangan kepada anggota baru agar mereka masuk ke grup ini."
        }
        actions={
          isSuper && (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden />
              Grup baru
            </Button>
          )
        }
      />

      {groups.isPending ? (
        <PageSkeleton blocks={2} />
      ) : groups.isError ? (
        <QueryError error={groups.error} onRetry={() => groups.refetch()} />
      ) : groups.data.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="Belum ada grup"
          description={isSuper ? "Buat grup pertama untuk mulai menerima anggota." : undefined}
        />
      ) : (
        <ul className="grid gap-3">
          {groups.data.map((group) => (
            <GroupCard
              key={group.id}
              group={group}
              isSuper={isSuper}
              onRename={() => setEditing(group)}
            />
          ))}
        </ul>
      )}

      {isSuper && groups.data && groups.data.length > 0 && <UnassignedUsers groups={groups.data} />}

      {isSuper && (
        <GroupNameDialog
          key={editing === "new" ? "new" : (editing?.id ?? "closed")}
          initial={editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function GroupCard({
  group,
  isSuper,
  onRename,
}: {
  group: AdminGroup;
  isSuper: boolean;
  onRename: () => void;
}) {
  const [confirmCode, setConfirmCode] = useState(false);

  const regenerate = useMutation({
    mutationFn: () =>
      api.post<{ message: string; inviteCode: string }>(
        `/api/admin/groups/${group.id}/invite-code`,
      ),
    onSuccess: (res) => {
      toast.success(res.message);
      setConfirmCode(false);
      refreshGroups();
    },
    onError: (error) => {
      toast.error(errorMessage(error, "Kode gagal dibuat."));
      setConfirmCode(false);
    },
  });

  const setActive = useMutation({
    mutationFn: (isActive: boolean) =>
      api.patch<MessageResponse>(`/api/admin/groups/${group.id}/active`, { isActive }),
    onSuccess: (res) => {
      toast.success(res.message);
      refreshGroups();
    },
    onError: (error) => toast.error(errorMessage(error, "Perubahan gagal disimpan.")),
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(group.inviteCode);
      toast.success("Kode undangan disalin.");
    } catch {
      toast.error("Tidak dapat menyalin. Salin kodenya secara manual.");
    }
  };

  const active = setActive.isPending ? Boolean(setActive.variables) : group.isActive;
  return (
    <li className={cn("card p-5", !group.isActive && "bg-surface-2/40")}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="flex size-8 items-center justify-center rounded-lg bg-primary-soft text-primary-soft-fg"
              aria-hidden
            >
              <Building2 className="size-4" />
            </span>
            <h2 className="font-semibold">{group.name}</h2>
            {!group.isActive && <Badge tone="danger">Nonaktif</Badge>}
          </div>
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Users className="size-3.5" aria-hidden />
              {group.memberCount} anggota aktif
            </span>
            <span className="tabular-nums">{group.programCount} program aktif</span>
          </p>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <ShieldCheck className="size-3.5" aria-hidden />
            {group.admins.length === 0
              ? "Belum ada admin — jadikan salah satu anggota admin dari halaman detail anggota."
              : group.admins.map((a) => `${displayName(a)} (${ROLE_LABEL[a.role]})`).join(", ")}
          </p>
        </div>
        {isSuper && (
          <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
            <span className="flex items-center gap-2 text-sm">
              <Switch
                checked={active}
                disabled={setActive.isPending}
                onChange={(v) => setActive.mutate(v)}
                label={`Grup ${group.name} aktif`}
              />
              <span className={active ? "font-medium" : "text-muted"}>
                {active ? "Aktif" : "Nonaktif"}
              </span>
            </span>
            <Button variant="secondary" size="sm" onClick={onRename}>
              <Pencil aria-hidden />
              Ubah nama
            </Button>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-3 rounded-xl bg-surface-2 p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <KeyRound className="size-4 shrink-0 text-primary" aria-hidden />
          <div>
            <p className="text-xs text-muted">Kode undangan</p>
            <p
              className="font-mono text-lg font-semibold tracking-widest"
              data-testid="invite-code"
            >
              {group.inviteCode}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={copy}>
            <Copy aria-hidden />
            Salin
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setConfirmCode(true)}>
            Buat kode baru
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmCode}
        onClose={() => !regenerate.isPending && setConfirmCode(false)}
        onConfirm={() => regenerate.mutate()}
        title="Buat kode undangan baru?"
        description="Kode lama tidak berlaku lagi. Anggota yang sudah bergabung tidak terpengaruh."
        confirmLabel="Buat kode baru"
        loading={regenerate.isPending}
      />
    </li>
  );
}

function GroupNameDialog({
  initial,
  onClose,
}: {
  initial: AdminGroup | "new" | null;
  onClose: () => void;
}) {
  const isEdit = initial !== null && initial !== "new";
  const [name, setName] = useState(isEdit ? initial.name : "");
  const [error, setError] = useState("");

  const mutation = useMutation({
    mutationFn: (value: string) =>
      isEdit
        ? api.put<MessageResponse>(`/api/admin/groups/${initial.id}`, { name: value })
        : api.post<MessageResponse>("/api/admin/groups", { name: value }),
    onSuccess: (res) => {
      toast.success(res.message);
      refreshGroups();
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        setError(err.fieldErrors.name ?? "");
        toast.error(err.message);
      } else toast.error("Grup gagal disimpan.");
    },
  });

  const busy = mutation.isPending;
  return (
    <Dialog
      open={initial !== null}
      onClose={() => !busy && onClose()}
      title={isEdit ? "Ubah nama grup" : "Grup baru"}
      description={
        isEdit
          ? undefined
          : "Grup baru mendapat program bawaan (Subuh Berjamaah dan Tadarus) dan kode undangan sendiri."
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" form="group-form" loading={busy}>
            {isEdit ? "Simpan" : "Buat grup"}
          </Button>
        </>
      }
    >
      <form
        id="group-form"
        noValidate
        className="pb-3"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate(name);
        }}
      >
        <Field label="Nama grup" htmlFor="group-name" error={error}>
          <input
            id="group-name"
            className="field-input"
            value={name}
            maxLength={100}
            disabled={busy}
            aria-invalid={Boolean(error) || undefined}
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
            placeholder="Contoh: Asrama Putra"
          />
        </Field>
      </form>
    </Dialog>
  );
}

/** Users who signed in but never entered an invite code: the super user can place them directly. */
function UnassignedUsers({ groups }: { groups: AdminGroup[] }) {
  const users = useQuery({
    queryKey: ["admin-unassigned"],
    queryFn: () => api.get<User[]>("/api/admin/groups/unassigned"),
  });

  if (!users.data || users.data.length === 0) return null;
  return (
    <section aria-labelledby="tanpa-grup" className="mt-8">
      <h2 id="tanpa-grup" className="mb-1 font-semibold">
        Belum punya grup
      </h2>
      <p className="mb-3 text-sm text-muted">
        Sudah login tetapi belum memasukkan kode undangan. Masukkan langsung ke grup bila perlu.
      </p>
      <ul className="card divide-y">
        {users.data.map((user) => (
          <UnassignedRow key={user.id} user={user} groups={groups} />
        ))}
      </ul>
    </section>
  );
}

function UnassignedRow({ user, groups }: { user: User; groups: AdminGroup[] }) {
  const choices = groups.filter((g) => g.isActive);
  const [groupId, setGroupId] = useState(choices[0]?.id ?? "");
  const mutation = useMutation({
    mutationFn: () =>
      api.patch<MessageResponse>(`/api/admin/members/${user.id}/group`, { groupId }),
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: ["admin-unassigned"] });
      refreshGroups();
    },
    onError: (error) => toast.error(errorMessage(error, "Gagal memindahkan anggota.")),
  });

  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={user.name} email={user.email} image={user.image} className="size-9 text-xs" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{displayName(user)}</p>
          <p className="truncate text-xs text-muted">
            {user.email} · login {formatDate(user.joinedOn)}
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <select
          aria-label={`Grup untuk ${displayName(user)}`}
          className="field-input h-9 min-w-0 flex-1 text-sm sm:w-44"
          value={groupId}
          onChange={(e) => setGroupId(e.target.value)}
        >
          {choices.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          variant="soft"
          disabled={!groupId}
          loading={mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          <UserPlus aria-hidden />
          Masukkan
        </Button>
      </div>
    </li>
  );
}
