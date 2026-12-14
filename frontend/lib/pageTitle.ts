// Server-side tab titles in the saved UI language. Route pages call
// `export const generateMetadata = () => pageTitle("tabLogin")` so
// the first paint already carries the right language instead of an
// Indonesian static title that client effects later overwrite.

import { cookies } from "next/headers";
import { dictionaries, type Dict } from "./dictionaries";

/** Dictionary for the saved UI language (server components). */
export async function serverDict(): Promise<Dict> {
  const lang =
    (await cookies()).get("novelovia_ui_language")?.value === "en"
      ? "en"
      : "id";
  return dictionaries[lang];
}

export async function pageTitle(key: keyof Dict) {
  const t = await serverDict();
  return { title: `${t[key]} — Novelovia` };
}
