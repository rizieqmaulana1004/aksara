export const metadata = { title: "Editor Studio — Novelovia" };

import { EditorStudioClient } from "@/components/EditorStudioClient";

export default function StudioEditorPage() {
  return <EditorStudioClient roleFilter="all" />;
}
