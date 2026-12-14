import { pageTitle } from "@/lib/pageTitle";

export const generateMetadata = () => pageTitle("navStudio");

import { StudioHubClient } from "@/components/StudioHubClient";

// Studio landing: goes straight into the editor workspace when the
// user has a novel; first-time writers get the create flow.
export default function StudioPage() {
  return <StudioHubClient />;
}
