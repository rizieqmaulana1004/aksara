"use client";

// Branded, bilingual error boundary with retry (Next's default error
// screen is English-only). `reset` re-renders the failed segment.
// One state language: StateBlock (UiPrimitives).

import { MascotStill } from "@/components/MascotAnimation";
import { StateBlock } from "@/components/UiPrimitives";
import { useI18n } from "@/lib/i18n";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useI18n();
  return (
    <StateBlock
      kind="error"
      title={t.errorTitle}
      description={t.errorBody}
      leading={<MascotStill variant="bookshelf" className="h-28 w-28 shrink-0" />}
      className="mx-auto my-16 max-w-lg"
      primary={{ label: t.retry, onClick: reset }}
      secondary={{ label: t.backHome, href: "/" }}
    />
  );
}
