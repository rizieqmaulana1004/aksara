// Masuk Studio cards (Maulana, 2026-12-17): 4:3 cards, big icon on
// top, label below, no description/explanation text. Whole card is
// the link; active status stays explicit (dot + Aktif/Belum aktif).
// Run: node --test lib/studioHubCards.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = new URL("..", import.meta.url).pathname;
const hub = readFileSync(join(root, "components/StudioHubClient.tsx"), "utf8");
const section = hub.slice(
  hub.indexOf("aria-label={t.studioRolesTitle}"),
  hub.indexOf("{earningsBlockFor(true)}"),
);

test("studio entry cards are 4:3 with a big icon and label only", () => {
  assert.ok(section.includes("aspect-[4/3]"), "cards must be 4:3");
  assert.ok(
    hub.includes('className="h-12 w-12 shrink-0 sm:h-16 sm:w-16"'),
    "role icon must be big",
  );
  assert.ok(section.includes("grid-cols-2"), "phones get two columns");
  assert.ok(section.includes("lg:grid-cols-3"), "desktop gets three columns");
  // No description / activation hint / marketplace body copy on cards.
  for (const banned of [
    "role.description",
    "role.activateHint",
    "t.marketplaceCtaBody",
  ]) {
    assert.ok(!section.includes(banned), `card must not render ${banned}`);
  }
  // Status stays clear without the description.
  assert.ok(section.includes("t.studioActive"));
  assert.ok(section.includes("t.studioInactive"));
});
