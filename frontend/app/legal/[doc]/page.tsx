import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalPage } from "@/components/LegalPage";
import { LEGAL_CONTENT, LEGAL_DOCS, isLegalDocId } from "@/lib/legalContent";
import { cookies } from "next/headers";

export function generateStaticParams() {
  return LEGAL_DOCS.map((doc) => ({ doc }));
}

interface LegalPageProps {
  params: Promise<{ doc: string }>;
}

export async function generateMetadata({
  params,
}: LegalPageProps): Promise<Metadata> {
  const { doc } = await params;
  if (!isLegalDocId(doc)) return { title: "Novelovia" };
  const lang =
    (await cookies()).get("novelovia_ui_language")?.value === "en"
      ? "en"
      : "id";
  const title = LEGAL_CONTENT[lang][doc].title;
  return {
    title: `${title} — Novelovia`,
    description: LEGAL_CONTENT[lang][doc].intro.slice(0, 200),
    alternates: { canonical: `/legal/${doc}` },
  };
}

export default async function LegalDocPage({ params }: LegalPageProps) {
  const { doc } = await params;
  if (!isLegalDocId(doc)) notFound();
  return <LegalPage doc={doc} />;
}
