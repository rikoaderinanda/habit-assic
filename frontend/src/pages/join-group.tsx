import { useMutation } from "@tanstack/react-query";
import { Building2, Users } from "lucide-react";
import { useState } from "react";

import { toast } from "@/components/toast";
import { Button, Field } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { cn } from "@/lib/labels";
import { queryClient } from "@/lib/queries";
import type { Group } from "@/lib/types";

/**
 * Shown in place of the group's programs to a member without an active group: they join one with the invite
 * code from its admin (personal habits work meanwhile). A member of a deactivated group only gets an explanation.
 */
export function JoinGroupCard({ group, className }: { group: Group | null; className?: string }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  const join = useMutation({
    mutationFn: (value: string) =>
      api.post<{ message: string; group: Group }>("/api/me/join", { code: value }),
    onSuccess: async (res) => {
      toast.success(res.message);
      // Every view so far was "no group": drop it, then reload /api/me to show the group's programs.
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

  return (
    <section className={cn("card p-5 sm:p-6", className)} aria-labelledby="gabung-grup">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-fg">
          {group ? (
            <Building2 className="size-5" aria-hidden />
          ) : (
            <Users className="size-5" aria-hidden />
          )}
        </span>
        <div className="min-w-0">
          {group ? (
            <>
              <h2 id="gabung-grup" className="font-semibold">
                Grup {group.name} dinonaktifkan
              </h2>
              <p className="mt-1 text-sm text-pretty text-muted">
                Laporan grup tidak dapat dibuka sementara. Hubungi pengurus untuk mengaktifkan
                kembali grup atau memindahkan Anda ke grup lain. Habit pribadi tetap bisa dipakai.
              </p>
            </>
          ) : (
            <>
              <h2 id="gabung-grup" className="font-semibold">
                Gabung ke grup
              </h2>
              <p className="mt-1 text-sm text-pretty text-muted">
                Masukkan kode undangan dari admin grup Anda, misalnya{" "}
                <span className="font-mono">ASR7-K3PQ</span>, untuk ikut program grup.
              </p>
            </>
          )}
        </div>
      </div>
      {!group && (
        <form
          noValidate
          className="mt-4 flex items-start gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!code.trim()) return setError("Masukkan kode undangan.");
            join.mutate(code);
          }}
        >
          <Field
            label={<span className="sr-only">Kode undangan</span>}
            htmlFor="invite-code"
            error={error}
            className="flex-1 gap-0 [&>p]:mt-1.5"
          >
            <input
              id="invite-code"
              className="field-input font-mono tracking-widest uppercase"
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
          <Button type="submit" className="h-11" loading={join.isPending}>
            Gabung
          </Button>
        </form>
      )}
    </section>
  );
}
