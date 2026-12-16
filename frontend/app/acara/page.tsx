import { pageTitle } from "@/lib/pageTitle";

export const generateMetadata = () => pageTitle("navEvents");

import { CoinsClient } from "@/components/CoinsClient";

export default function AcaraPage() {
  return <CoinsClient variant="events" />;
}
