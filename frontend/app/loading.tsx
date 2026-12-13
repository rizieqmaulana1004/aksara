import { PageLoader } from "@/components/LogoLoader";

// Route-level loading (App Router): static Velo reading still while a
// segment streams in.
export default function Loading() {
  return <PageLoader />;
}
