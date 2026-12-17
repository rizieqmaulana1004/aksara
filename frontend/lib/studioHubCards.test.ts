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

test("writer stats/performance/contracts live in writer studio, not hub", () => {
  const summary = hub.slice(
    hub.indexOf("const summaryContent"),
    hub.indexOf("const commentsContent"),
  );
  for (const banned of ["{todayBlock}", "{novelPerfBlock}", "{contractsBlock}"]) {
    assert.ok(!summary.includes(banned), `hub must not render ${banned}`);
  }
  const queue = hub.slice(
    hub.indexOf("const queueContent"),
    hub.indexOf("const jobsContent"),
  );
  assert.ok(queue.includes("{todayBlock}"), "today stats in writer queue");
  const jobs = hub.slice(
    hub.indexOf("const jobsContent"),
    hub.indexOf("const profileContent"),
  );
  assert.ok(jobs.includes("{contractsBlock}"), "contracts in writer jobs");
  const profile = hub.slice(
    hub.indexOf("const profileContent"),
    hub.indexOf("const writerSectionContent"),
  );
  assert.ok(profile.includes("novelPerfBlock"), "performance in writer profile");
});

test("write-new and continue-writing actions live in writer studio, not hub", () => {
  const writer = hub.slice(
    hub.indexOf("if (isWriterStudio)"),
    hub.indexOf("// Hub: general only"),
  );
  assert.ok(writer.includes("t.studioWriteNew"), "write new in writer studio");
  assert.ok(
    writer.includes("t.hubContinueWriting"),
    "continue writing in writer studio",
  );
  const hubReturn = hub.slice(hub.indexOf("// Hub: general only"));
  for (const banned of ["t.studioWriteNew", "t.hubContinueWriting"]) {
    assert.ok(!hubReturn.includes(banned), `hub must not render ${banned}`);
  }
});
