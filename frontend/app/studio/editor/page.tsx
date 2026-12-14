import { pageTitle } from "@/lib/pageTitle";

export const generateMetadata = () => pageTitle("tabEditorStudio");

import { EditorStudioClient } from "@/components/EditorStudioClient";

export default function StudioEditorPage() {
  return <EditorStudioClient roleFilter="all" />;
}
