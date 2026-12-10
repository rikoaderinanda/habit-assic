import { useMutation } from "@tanstack/react-query";
import { Building2, LogOut, Users } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";

import { toast } from "@/components/toast";
import { Button, Field, useDocumentTitle } from "@/components/ui";
import { ApiError, api, setSelectedGroupId } from "@/lib/api";
import { displayName } from "@/lib/labels";
import { queryClient } from "@/lib/queries";
import type { Group, User } from "@/lib/types";

/**
 * Shown instead of the app to a signed-in member without an active group: they join one with the
 * invite code from its admin. A member of a deactivated group only gets an explanation.
 */
export default function JoinGroupPage({ user, group }: { user: User; group: Group | null }) {
  useDocumentTitle(group ? "Grup nonaktif" : "Gabung grup");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const join = useMutation({
    mutationFn: (value: string) =>
      api.post<{ message: string; group: Group }>("/api/me/join", { code: value }),
    onSuccess: async (res) => {
      toast.success(res.message);
      // Every view so far was "no group": drop it, then reload /api/me to enter the app.
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
      await queryClient.refetchQueries({ queryKey: ["me"] });
    },
    onError: (err) => {
      const message =
        err instanceof ApiError ? (err.fieldErrors.code ?? err.message) : "Gagal bergabung.";
      setError(message);
      if (err instanceof ApiError && err.status === 409)
        void queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });

  const signOut = useMutation({
    mutationFn: () => api.post("/api/auth/logout"),
    onSuccess: () => {
      setSelectedGroupId(null);
      queryClient.clear();
      navigate("/login", { replace: true });
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : "Gagal keluar. Coba lagi."),
  });

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <span className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary-soft-fg">
          {group ? (
            <Building2 className="size-6" aria-hidden />
          ) : (
            <Users className="size-6" aria-hidden />
          )}
        </span>
        <p className="text-sm text-muted">Assalamu&apos;alaikum, {displayName(user)}</p>
        {group ? (
          <>
            <h1 className="mt-1 text-xl font-semibold tracking-tight">
              Grup {group.name} dinonaktifkan
            </h1>
            <p className="mt-2 text-sm text-muted">
              Laporan dan statistik tidak dapat dibuka sementara. Hubungi pengurus untuk
              mengaktifkan kembali grup atau memindahkan Anda ke grup lain.
            </p>
          </>
        ) : (
          <>
            <h1 className="mt-1 text-xl font-semibold tracking-tight">Gabung ke grup</h1>
            <p className="mt-2 text-sm text-muted">
              Masukkan kode undangan dari admin grup Anda, misalnya{" "}
              <span className="font-mono">ASR7-K3PQ</span>.
            </p>
            <form
              noValidate
              className="mt-6 grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!code.trim()) return setError("Masukkan kode undangan.");
                join.mutate(code);
              }}
            >
              <Field label="Kode undangan" htmlFor="invite-code" error={error}>
                <input
                  id="invite-code"
                  className="field-input font-mono text-lg tracking-widest uppercase"
                  value={code}
                  maxLength={12}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  disabled={join.isPending}
                  aria-invalid={Boolean(error) || undefined}
                  onChange={(e) => {
                    setCode(e.target.value);
                    setError("");
                  }}
                  placeholder="XXXX-XXXX"
                />
              </Field>
              <Button type="submit" size="lg" loading={join.isPending}>
                Gabung
              </Button>
            </form>
          </>
        )}
        <button
          type="button"
          onClick={() => signOut.mutate()}
          disabled={signOut.isPending}
          className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-text disabled:opacity-50"
        >
          <LogOut className="size-4" aria-hidden />
          Keluar ({user.email})
        </button>
      </div>
    </main>
  );
}
