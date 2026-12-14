export const metadata = { title: "Pengaturan Akun — Novelovia" };

import { PengaturanClient } from "@/components/PengaturanClient";

// Account settings (display name / email / password). Client-side:
// the session lives in localStorage, so this renders and builds with
// the backend down; logged-out visitors get a login prompt.
export default function PengaturanPage() {
  return <PengaturanClient />;
}
