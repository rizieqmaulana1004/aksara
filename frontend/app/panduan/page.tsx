import { pageTitle } from "@/lib/pageTitle";

export const generateMetadata = () => pageTitle("navGuide");

import { DocsClient } from "@/components/DocsClient";

// Documentation: editor shortcuts, symbol commands, dialogue comma
// trigger, story bible, markdown, always-on typewriter, publishing.
export default function PanduanPage() {
  return <DocsClient />;
}
