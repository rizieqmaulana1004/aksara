export const metadata = { title: "Studio Penerjemah — Novelovia" };

import { EditorStudioClient } from "@/components/EditorStudioClient";

// Translator studio shares the Editor Studio dashboard + suggestion
// mode, filtered to translation contracts (book = translated novel).
export default function StudioTranslatorPage() {
  return <EditorStudioClient roleFilter="translator" />;
}
