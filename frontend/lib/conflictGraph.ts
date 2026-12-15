// Struktur Konflik graph model (Maulana, 2026-12-13): the Struktur
// page is a visual node tree/graph — conflicts, clues, events,
// characters, revelations, and chapters connected by labeled edges,
// so mystery writers can see how every clue interconnects. Stored as
// JSON in novel_documents.body (format "structure-v1", graph shape);
// legacy Save-the-Cat beat documents convert into a node chain on
// parse so nothing is lost. Pure helpers here; the interactive SVG
// canvas lives in components/ConflictGraphEditor.tsx.

export const GRAPH_NODE_TYPES = [
  "conflict",
  "clue",
  "event",
  "character",
  "revelation",
  "chapter",
] as const;
export type GraphNodeType = (typeof GRAPH_NODE_TYPES)[number];

export const GRAPH_EDGE_LABELS = [
  "causes",
  "leads",
  "reveals",
  "related",
] as const;
export type GraphEdgeLabel = (typeof GRAPH_EDGE_LABELS)[number];

export interface GraphNode {
  id: string;
  type: GraphNodeType;
  title: string;
  note: string;
  x: number;
  y: number;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  label: GraphEdgeLabel;
}

export interface ConflictGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface StructureGraphDoc {
  format: "structure-v1";
  graph: ConflictGraph;
}

export const NODE_W = 176;
export const NODE_H = 68;

let seq = 0;
export function graphId(prefix: string): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

export function emptyGraphNode(
  type: GraphNodeType,
  x: number,
  y: number,
  title = "",
): GraphNode {
  return { id: graphId("n"), type, title, note: "", x, y };
}

/** Starter graph so the format is visible the moment the page opens. */
export function starterGraph(titles: {
  conflict: string;
  clue: string;
  revelation: string;
}): ConflictGraph {
  const conflict: GraphNode = {
    id: graphId("n"),
    type: "conflict",
    title: titles.conflict,
    note: "",
    x: 40,
    y: 160,
  };
  const clue: GraphNode = {
    id: graphId("n"),
    type: "clue",
    title: titles.clue,
    note: "",
    x: 320,
    y: 160,
  };
  const revelation: GraphNode = {
    id: graphId("n"),
    type: "revelation",
    title: titles.revelation,
    note: "",
    x: 600,
    y: 160,
  };
  return {
    nodes: [conflict, clue, revelation],
    edges: [
      { id: graphId("e"), from: conflict.id, to: clue.id, label: "leads" },
      { id: graphId("e"), from: clue.id, to: revelation.id, label: "reveals" },
    ],
  };
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}
function num(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

/** Normalize untrusted JSON into a valid graph (drops dangling edges). */
export function normalizeGraph(raw: unknown): ConflictGraph {
  const root = obj(raw);
  const rawNodes = Array.isArray(root.nodes) ? root.nodes : [];
  const nodes: GraphNode[] = rawNodes.map((item, i) => {
    const n = obj(item);
    const type = (GRAPH_NODE_TYPES as readonly string[]).includes(str(n.type))
      ? (str(n.type) as GraphNodeType)
      : "event";
    return {
      id: str(n.id) || graphId("n"),
      type,
      title: str(n.title),
      note: str(n.note),
      x: num(n.x, 40 + (i % 4) * 240),
      y: num(n.y, 40 + Math.floor(i / 4) * 140),
    };
  });
  const ids = new Set(nodes.map((n) => n.id));
  const rawEdges = Array.isArray(root.edges) ? root.edges : [];
  const edges: GraphEdge[] = [];
  for (const item of rawEdges) {
    const e = obj(item);
    const from = str(e.from);
    const to = str(e.to);
    if (!ids.has(from) || !ids.has(to) || from === to) continue;
    const label = (GRAPH_EDGE_LABELS as readonly string[]).includes(
      str(e.label),
    )
      ? (str(e.label) as GraphEdgeLabel)
      : "related";
    edges.push({ id: str(e.id) || graphId("e"), from, to, label });
  }
  return { nodes, edges };
}

/**
 * Tree auto-layout: BFS layers from root nodes (no incoming edges),
 * left → right; disconnected components stack below each other.
 * Returns new node positions; edges untouched.
 */
export function autoLayoutGraph(graph: ConflictGraph): GraphNode[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const children = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const n of graph.nodes) {
    children.set(n.id, []);
    indegree.set(n.id, 0);
  }
  for (const e of graph.edges) {
    children.get(e.from)?.push(e.to);
    indegree.set(e.to, (indegree.get(e.to) ?? 0) + 1);
  }
  const placed = new Map<string, { x: number; y: number }>();
  const visited = new Set<string>();
  let componentTop = 40;
  const GAP_X = NODE_W + 90;
  const GAP_Y = NODE_H + 44;

  const layoutComponent = (rootId: string) => {
    // BFS layers.
    const layers: string[][] = [];
    let frontier = [rootId];
    visited.add(rootId);
    while (frontier.length > 0) {
      layers.push(frontier);
      const next: string[] = [];
      for (const id of frontier) {
        for (const child of children.get(id) ?? []) {
          if (!visited.has(child)) {
            visited.add(child);
            next.push(child);
          }
        }
      }
      frontier = next;
    }
    const maxRows = Math.max(...layers.map((l) => l.length));
    layers.forEach((layer, depth) => {
      const offset = ((maxRows - layer.length) * GAP_Y) / 2;
      layer.forEach((id, row) => {
        placed.set(id, {
          x: 40 + depth * GAP_X,
          y: componentTop + offset + row * GAP_Y,
        });
      });
    });
    componentTop += maxRows * GAP_Y + 60;
  };

  for (const n of graph.nodes) {
    if ((indegree.get(n.id) ?? 0) === 0 && !visited.has(n.id)) {
      layoutComponent(n.id);
    }
  }
  // Cycles / leftovers: each unvisited node starts its own component.
  for (const n of graph.nodes) {
    if (!visited.has(n.id)) layoutComponent(n.id);
  }
  return graph.nodes.map((n) => {
    const pos = placed.get(n.id);
    const original = byId.get(n.id) ?? n;
    return pos ? { ...original, x: pos.x, y: pos.y } : original;
  });
}

export function graphWordCount(graph: ConflictGraph): number {
  const count = (text: string) =>
    text.trim() ? text.trim().split(/\s+/).length : 0;
  return graph.nodes.reduce(
    (sum, n) => sum + count(n.title) + count(n.note),
    0,
  );
}

/* ------------------------------------------------------------------ */
/* Canvas view math: pan/zoom/fit so nodes never clip the edges.      */
/* Screen = graph * k + (x, y). Pure + unit-tested.                   */
/* ------------------------------------------------------------------ */

export interface GraphView {
  x: number;
  y: number;
  k: number;
}

export const GRAPH_MIN_ZOOM = 0.25;
export const GRAPH_MAX_ZOOM = 2.5;
/** Safe screen padding kept around the graph on fit (px). */
export const GRAPH_FIT_PADDING = 48;

export function clampGraphZoom(k: number): number {
  if (!Number.isFinite(k) || k <= 0) return 1;
  return Math.min(GRAPH_MAX_ZOOM, Math.max(GRAPH_MIN_ZOOM, k));
}

export interface GraphBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function graphBounds(
  nodes: readonly GraphNode[],
): GraphBounds | null {
  if (nodes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + NODE_W);
    maxY = Math.max(maxY, n.y + NODE_H);
  }
  return { minX, minY, maxX, maxY };
}

/**
 * View that fits every node inside the viewport with safe padding,
 * centered. Never upscales past 100% (a small graph sits at natural
 * size in the middle); a huge graph zooms out to the min clamp.
 */
export function fitGraphView(
  nodes: readonly GraphNode[],
  viewport: { width: number; height: number },
  padding: number = GRAPH_FIT_PADDING,
): GraphView {
  const bounds = graphBounds(nodes);
  if (!bounds || viewport.width <= 0 || viewport.height <= 0) {
    return { x: 0, y: 0, k: 1 };
  }
  const availW = Math.max(40, viewport.width - padding * 2);
  const availH = Math.max(40, viewport.height - padding * 2);
  const k = Math.min(
    1,
    clampGraphZoom(
      Math.min(
        availW / (bounds.maxX - bounds.minX),
        availH / (bounds.maxY - bounds.minY),
      ),
    ),
  );
  return {
    k,
    x: viewport.width / 2 - ((bounds.minX + bounds.maxX) / 2) * k,
    y: viewport.height / 2 - ((bounds.minY + bounds.maxY) / 2) * k,
  };
}

/**
 * View at a fixed zoom (the 100% reset) centered on the graph, so
 * resetting never throws nodes off-screen the way origin-reset did.
 */
export function centeredGraphView(
  nodes: readonly GraphNode[],
  viewport: { width: number; height: number },
  k: number = 1,
): GraphView {
  const zoom = clampGraphZoom(k);
  const bounds = graphBounds(nodes);
  if (!bounds || viewport.width <= 0 || viewport.height <= 0) {
    return { x: viewport.width / 2, y: viewport.height / 2, k: zoom };
  }
  return {
    k: zoom,
    x: viewport.width / 2 - ((bounds.minX + bounds.maxX) / 2) * zoom,
    y: viewport.height / 2 - ((bounds.minY + bounds.maxY) / 2) * zoom,
  };
}

/**
 * Zoom by `factor` keeping the graph point under the screen point
 * (cursor / pinch midpoint / canvas center) exactly where it is.
 */
export function zoomGraphViewAt(
  view: GraphView,
  point: { x: number; y: number },
  factor: number,
): GraphView {
  const k = clampGraphZoom(view.k * factor);
  const ratio = k / view.k;
  return {
    k,
    x: point.x - (point.x - view.x) * ratio,
    y: point.y - (point.y - view.y) * ratio,
  };
}
