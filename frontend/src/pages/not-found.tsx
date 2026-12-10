import { Compass } from "lucide-react";

import { EmptyState, LinkButton, useDocumentTitle } from "@/components/ui";

export default function NotFoundPage() {
  useDocumentTitle("Tidak ditemukan");
  return (
    <EmptyState
      icon={Compass}
      title="Halaman tidak ditemukan"
      description="Alamat yang Anda buka tidak ada atau sudah dipindahkan."
      action={<LinkButton to="/dashboard">Kembali ke Beranda</LinkButton>}
      className="mt-10"
    />
  );
}
