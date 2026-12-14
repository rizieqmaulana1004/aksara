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
              className="inline-flex min-h-[32px] items-center text-sm font-bold text-ink/65 underline-offset-4 transition hover:text-ice-deep hover:underline dark:text-white/65 dark:hover:text-ice-bright"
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
    <div className="mx-auto max-w-3xl pb-6 pt-10">
      <p
        role="note"
        className="rounded-lg border border-ice/40 bg-ice-soft px-4 py-3 text-sm font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright"
      >
        {t.legalDraftNotice}
      </p>
      <h1 className="mt-8 font-display text-4xl font-extrabold tracking-tight text-navy dark:text-white">
        {document_.title}
      </h1>
      <p className="mt-2 text-sm font-semibold text-ink/55 dark:text-white/55">
        {`${t.legalUpdated}: ${LEGAL_UPDATED}`}
      </p>
      <p className="mt-6 font-reader text-[18px] leading-[1.8] text-ink/90 dark:text-white/90">
        {document_.intro}
      </p>
      {document_.sections.map((section) => (
        <section key={section.heading} className="mt-9">
          <h2 className="border-t border-ice-deep/15 pt-6 font-display text-xl font-extrabold text-navy dark:border-white/10 dark:text-white">
            {section.heading}
          </h2>
          {section.paragraphs.map((paragraph, i) => (
            <p
              key={i}
              className="mt-3 leading-[1.75] text-ink/85 dark:text-white/85"
            >
              {paragraph}
            </p>
          ))}
        </section>
      ))}
      <div className="mt-12 border-t border-ice-deep/15 pt-6 dark:border-white/10">
        <LegalLinks />
      </div>
    </div>
  );
}
