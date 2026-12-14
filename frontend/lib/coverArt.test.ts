// Unit tests for lib/coverArt.ts — run: node --test lib/coverArt.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { isLegacyGradientCover, usableCoverUrl } from "./coverArt.ts";

const legacySvg =
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800">` +
  `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
  `<stop offset="0" stop-color="#7c3aed"/><stop offset="1" stop-color="#db2777"/>` +
  `</linearGradient></defs><rect width="600" height="800" fill="url(#g)"/>` +
  `<text x="300" y="460" font-size="340" text-anchor="middle" fill="#fff">S</text></svg>`;

const flatSvg =
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800">` +
  `<rect width="600" height="800" fill="#26262B"/>` +
  `<text x="96" y="112" font-size="25" fill="#A5F3FC">FANTASI</text></svg>`;

test("legacy gradient SVG data URI (url-escaped) is rejected", () => {
  const url = "data:image/svg+xml," + encodeURIComponent(legacySvg);
  assert.equal(isLegacyGradientCover(url), true);
  assert.equal(usableCoverUrl(url), null);
});

test("legacy gradient SVG data URI (base64) is rejected", () => {
  const url =
    "data:image/svg+xml;base64," + Buffer.from(legacySvg).toString("base64");
  assert.equal(isLegacyGradientCover(url), true);
  assert.equal(usableCoverUrl(url), null);
});

test("radial gradient + charset meta is rejected", () => {
  const svg = legacySvg.replace(/linearGradient/g, "radialGradient");
  const url =
    "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  assert.equal(isLegacyGradientCover(url), true);
});

test("current flat typographic seed SVG passes through", () => {
  const url = "data:image/svg+xml," + encodeURIComponent(flatSvg);
  assert.equal(isLegacyGradientCover(url), false);
  assert.equal(usableCoverUrl(url), url);
});

test("real art URLs pass through untouched", () => {
  for (const url of [
    "https://cdn.example.com/covers/a.jpg",
    "/uploads/covers/0123456789abcdef0123456789abcdef.jpg",
    "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
  ]) {
    assert.equal(isLegacyGradientCover(url), false, url);
    assert.equal(usableCoverUrl(url), url);
  }
});

test("empty values stay empty", () => {
  assert.equal(isLegacyGradientCover(null), false);
  assert.equal(isLegacyGradientCover(undefined), false);
  assert.equal(isLegacyGradientCover(""), false);
  assert.equal(usableCoverUrl(null), null);
  assert.equal(usableCoverUrl(undefined), null);
  assert.equal(usableCoverUrl(""), null);
});
