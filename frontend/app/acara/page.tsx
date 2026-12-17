import { EventsClient } from "@/components/EventsClient";
import { pageTitle } from "@/lib/pageTitle";

export const generateMetadata = () => pageTitle("navEvents");

export default function AcaraPage() {
  return <EventsClient />;
}
