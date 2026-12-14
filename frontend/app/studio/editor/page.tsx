export const metadata = { title: "Studio Editor — Novelovia" };

import { EditorStudioClient } from "@/components/EditorStudioClient";

export default function StudioEditorPage() {
  return <EditorStudioClient roleFilter="all" />;
}
