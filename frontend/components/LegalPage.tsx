"use client";

// Legal document renderer + footer link set. Flat editorial layout:
// one column, hairline rules, draft notice up top — these texts are
// drafts pending legal review and must say so on the page itself.

import Link from "next/link";
import { useI18n, type Dict } from "@/lib/i18n";
import {
  LEGAL_CONTENT,
  LEGAL_DOCS,
  LEGAL_UPDATED,
  type LegalDocId,
} from "@/lib/legalContent";

const DOC_LABEL_KEY: Record<LegalDocId, keyof Dict> = {
  terms: "legalTerms",
  privacy: "legalPrivacy",
  dmca: "legalDmca",
  community: "legalCommunity",
};

/**
 * Footer legal links. Integration point: AppShell's SlimFooter
 * (components/AppShell.tsx) — render <LegalLinks /> in its bottom
 * row next to the copyright line. Kept as its own component so the
 * shell owner can drop it in without touching this batch's files.
 */
export function LegalLinks({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t.legalTerms} className={className}>
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {LEGAL_DOCS.map((doc) => (
          <li key={doc}>
            <Link
              href={`/legal/${doc}`}
              className="inline-flex min-h-[34px] items-center text-sm font-medium text-ink/65 underline-offset-4 transition hover:text-ice-deep hover:underline dark:text-white/65 dark:hover:text-ice-bright"
            >
              {String(t[DOC_LABEL_KEY[doc]])}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function LegalPage({ doc }: { doc: LegalDocId }) {
  const { t, lang } = useI18n();
  const document_ = LEGAL_CONTENT[lang][doc];
  return (
    <div className="mx-auto max-w-3xl pb-6 pt-8 sm:pt-10">
      <p
        role="note"
        className="border-l-2 border-ice-deep/60 py-1 pl-3 text-sm leading-6 text-ink/75 dark:border-ice-bright/60 dark:text-white/75"
      >
        {t.legalDraftNotice}
      </p>
      <h1 className="aks-page-title mt-8">
        {document_.title}
      </h1>
      <p className="aks-meta mt-2 tabular-nums">
        {`${t.legalUpdated}: ${LEGAL_UPDATED}`}
      </p>
      <p className="mt-6 border-t border-ink/10 pt-6 font-reader text-[18px] leading-[1.75] text-ink/90 dark:border-white/10 dark:text-white/90">
        {document_.intro}
      </p>
      {document_.sections.map((section) => (
        <section key={section.heading} className="mt-10">
          <h2 className="aks-section-title border-t border-ink/10 pt-6 dark:border-white/10">
            {section.heading}
          </h2>
          {section.paragraphs.map((paragraph, i) => (
            <p
              key={i}
              className="mt-3 text-[15px] leading-[1.8] text-ink/85 dark:text-white/85"
            >
              {paragraph}
            </p>
          ))}
        </section>
      ))}
      <div className="mt-12 border-t border-ink/10 pt-5 dark:border-white/10">
        <LegalLinks />
      </div>
    </div>
  );
}
