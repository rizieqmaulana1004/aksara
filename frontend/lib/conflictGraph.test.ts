// Unit tests: node --test lib/conflictGraph.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  autoLayoutGraph,
  graphWordCount,
  normalizeGraph,
  starterGraph,
  type ConflictGraph,
} from "./conflictGraph.ts";

test("starter graph: conflict -> clue -> revelation, labeled edges", () => {
  const graph = starterGraph({
    conflict: "Konflik utama",
    clue: "Petunjuk pertama",
    revelation: "Pengungkapan besar",
  });
  assert.deepEqual(
    graph.nodes.map((n) => n.type),
    ["conflict", "clue", "revelation"],
  );
  assert.deepEqual(
    graph.edges.map((e) => e.label),
    ["leads", "reveals"],
  );
  assert.equal(graph.edges[0].from, graph.nodes[0].id);
  assert.equal(graph.edges[1].to, graph.nodes[2].id);
});

test("normalize drops dangling/self edges and fixes bad types", () => {
  const graph = normalizeGraph({
    nodes: [
      { id: "a", type: "clue", title: "Kunci", x: 1, y: 2 },
      { id: "b", type: "aneh", title: "", note: "n" },
    ],
    edges: [
      { id: "e1", from: "a", to: "b", label: "reveals" },
      { id: "e2", from: "a", to: "hilang", label: "causes" },
      { id: "e3", from: "a", to: "a", label: "causes" },
      { id: "e4", from: "b", to: "a", label: "ngawur" },
    ],
  });
  assert.equal(graph.nodes[1].type, "event");
  assert.deepEqual(
    graph.edges.map((e) => e.id),
    ["e1", "e4"],
  );
  assert.equal(graph.edges[1].label, "related");
});

test("auto-layout arranges a tree left-to-right by depth", () => {
  const graph: ConflictGraph = {
    nodes: [
      { id: "root", type: "conflict", title: "R", note: "", x: 999, y: 999 },
      { id: "c1", type: "clue", title: "1", note: "", x: 0, y: 0 },
      { id: "c2", type: "clue", title: "2", note: "", x: 0, y: 0 },
      { id: "leaf", type: "revelation", title: "L", note: "", x: 0, y: 0 },
      { id: "alone", type: "event", title: "A", note: "", x: 0, y: 0 },
    ],
    edges: [
      { id: "e1", from: "root", to: "c1", label: "leads" },
      { id: "e2", from: "root", to: "c2", label: "leads" },
      { id: "e3", from: "c1", to: "leaf", label: "reveals" },
    ],
  };
  const placed = new Map(autoLayoutGraph(graph).map((n) => [n.id, n]));
  assert.ok(placed.get("root")!.x < placed.get("c1")!.x);
  assert.equal(placed.get("c1")!.x, placed.get("c2")!.x);
  assert.ok(placed.get("c1")!.x < placed.get("leaf")!.x);
  assert.notEqual(placed.get("c1")!.y, placed.get("c2")!.y);
  // Disconnected node still placed, below the main tree.
  assert.ok(placed.get("alone")!.y > placed.get("root")!.y);
  assert.equal(graphWordCount(graph), 5);
});
