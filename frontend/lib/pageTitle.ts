// Server-side tab titles in the saved UI language. Route pages call
// `export const generateMetadata = () => pageTitle("tabLogin")` so
// the first paint already carries the right language instead of an
// Indonesian static title that client effects later overwrite.

import { cookies, headers } from "next/headers";
import { detectLanguageFromHeader } from "./deviceLanguage";
import { dictionaries, type Dict, type UiLanguage } from "./dictionaries";

/**
 * UI language for server rendering: the manual choice saved in
 * the cookie wins; otherwise the device's own language
 * (Accept-Language) is the default (Maulana, 2026-12-17).
 */
export async function serverLanguage(): Promise<UiLanguage> {
  const value = (await cookies()).get("novelovia_ui_language")?.value;
  if (value === "en" || value === "id") return value;
  return detectLanguageFromHeader((await headers()).get("accept-language"));
}

/** Dictionary for the resolved UI language (server components). */
export async function serverDict(): Promise<Dict> {
  return dictionaries[await serverLanguage()];
}

export async function pageTitle(key: keyof Dict) {
  const t = await serverDict();
  return { title: `${t[key]} — Novelovia` };
}
