"use client";

// Legal document renderer + footer link set. Flat editorial layout:
// sticky section index rail + prose column, hairline rules. No
// "draft" banner on the public page — the honest, standard notice
// is that the document can be updated and the version shown here
// is the one in force.

import Link from "next/link";
import { useI18n, type Dict } from "@/lib/i18n";
import { PageHeader } from "@/components/UiPrimitives";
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
      <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        {LEGAL_DOCS.map((doc) => (
          <li key={doc}>
            <Link
              href={`/legal/${doc}`}
              className="inline-flex min-h-[40px] items-center text-[13px] text-ink/55 underline-offset-4 transition hover:text-ice-deep hover:underline dark:text-white/55 dark:hover:text-ice-bright"
            >
              {String(t[DOC_LABEL_KEY[doc]])}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Legal index (/legal): every document in one ruled list instead of
 * footer-only discovery (audit 2026-12-16). Same archetype as the
 * guides: PageHeader + hairline rows, 40px+ targets.
 */
export function LegalIndex() {
  const { t, lang } = useI18n();
  const id = lang !== "en";
  return (
    <div className="py-8 sm:py-12">
      <PageHeader
        title={id ? "Dokumen Hukum" : "Legal Documents"}
        sub={
          id
            ? "Syarat, privasi, hak cipta, dan pedoman komunitas Novelovia — versi yang tampil di halaman ini adalah yang sedang berlaku."
            : "Novelovia's terms, privacy, copyright, and community rules — the version shown here is the one currently in force."
        }
      />
      <ol className="mt-2">
        {LEGAL_DOCS.map((doc, i) => {
          const document_ = LEGAL_CONTENT[lang][doc];
          return (
            <li
              key={doc}
              className="border-b border-ink/[0.07] dark:border-white/[0.07]"
            >
              <Link
                href={`/legal/${doc}`}
                className="group flex min-h-[40px] items-baseline gap-4 px-1 py-5 transition-colors hover:bg-ink/[0.03] dark:hover:bg-white/[0.04]"
              >
                <span
                  aria-hidden="true"
                  className="shrink-0 text-[13px] font-semibold tabular-nums text-ice-deep dark:text-ice-bright"
                >
                  {`${String(i + 1).padStart(2, "0")} `}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-reader text-[22px] font-bold leading-tight text-ink underline-offset-4 group-hover:underline dark:text-white">
                    {`${String(t[DOC_LABEL_KEY[doc]])} `}
                  </span>
                  <span className="aks-meta mt-1 block max-w-2xl">
                    {`${document_.intro} `}
                  </span>
                  <span className="aks-caption mt-2 block tabular-nums">
                    {`${t.legalUpdated}: ${LEGAL_UPDATED}`}
                  </span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-ink/40 transition group-hover:text-ice-deep dark:text-white/40 dark:group-hover:text-ice-bright">{" →"}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function LegalPage({ doc }: { doc: LegalDocId }) {
  const { t, lang } = useI18n();
  const document_ = LEGAL_CONTENT[lang][doc];
  return (
    <div className="grid gap-10 pb-6 pt-8 sm:pt-10 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-14">
      {/* Section index: fills the left rail on desktop instead of
          one narrow column floating in a wide page; on phones it
          collapses to a two-column index above the text. */}
      <nav
        aria-label={document_.title}
        className="lg:sticky lg:top-24 lg:self-start"
      >
        <p className="aks-stat-label">
          {lang === "en" ? "Contents" : "Daftar isi"}
        </p>
        <ol className="mt-3 grid grid-cols-2 gap-x-6 border-t border-ink/10 dark:border-white/10 lg:grid-cols-1">
          {document_.sections.map((section, i) => (
            <li
              key={section.heading}
              className="border-b border-ink/[0.07] dark:border-white/[0.07]"
            >
              <a
                href={`#bagian-${i + 1}`}
                className="group flex min-h-[40px] items-baseline gap-2.5 px-1 py-2 text-sm font-medium text-ink/75 transition-colors hover:bg-ink/[0.03] hover:text-ice-deep dark:text-white/75 dark:hover:bg-white/[0.04] dark:hover:text-ice-bright"
              >
                <span
                  aria-hidden="true"
                  className="shrink-0 text-xs font-semibold tabular-nums text-ink/40 dark:text-white/40"
                >
                  {`${String(i + 1).padStart(2, "0")} `}
                </span>
                <span className="min-w-0 break-words underline-offset-4 group-hover:underline">
                  {section.heading}
                </span>
              </a>
            </li>
          ))}
        </ol>
        <div className="mt-6 hidden lg:block">
          <LegalLinks />
        </div>
      </nav>

      <div className="min-w-0 max-w-3xl">
        <PageHeader
          title={document_.title}
          backHref="/legal"
          backLabel={lang === "en" ? "Legal Documents" : "Dokumen Hukum"}
          sub={
            <>
              <span className="tabular-nums">
                {`${t.legalUpdated}: ${LEGAL_UPDATED}`}
              </span>
              <span className="mt-1 block max-w-xl">
                {lang === "en"
                  ? "This document may be updated from time to time; the version shown on this page is the one currently in force."
                  : "Dokumen ini dapat diperbarui dari waktu ke waktu; versi yang tampil di halaman ini adalah yang sedang berlaku."}
              </span>
            </>
          }
        />
        <p className="mt-6 font-reader text-[18px] leading-[1.75] text-ink/90 dark:border-white/10 dark:text-white/90">
          {document_.intro}
        </p>
        {document_.sections.map((section, i) => (
          <section key={section.heading} id={`bagian-${i + 1}`} className="mt-10 scroll-mt-24">
            <h2 className="aks-section-title border-t border-ink/10 pt-6 dark:border-white/10">
              {section.heading}
            </h2>
            {section.paragraphs.map((paragraph, j) => (
              <p
                key={j}
                className="mt-3 text-[15px] leading-[1.8] text-ink/85 dark:text-white/85"
              >
                {paragraph}
              </p>
            ))}
          </section>
        ))}
        <div className="mt-12 border-t border-ink/10 pt-5 dark:border-white/10 lg:hidden">
          <LegalLinks />
        </div>
      </div>
    </div>
  );
}
