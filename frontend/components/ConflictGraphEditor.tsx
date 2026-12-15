"use client";

// Struktur Konflik canvas (Maulana, 2026-12-13; full-screen
// 2026-12-15): visual node tree/graph like MCP node diagrams —
// Konflik / Petunjuk / Peristiwa / Tokoh / Pengungkapan / Bab nodes
// connected by labeled lines (menyebabkan / mengarah ke / mengungkap
// / berhubungan), so mystery writers can see how conflicts and clues
// interconnect.
//
// The canvas fills the whole editor viewport (no small box in the
// middle): tools live in a side rail like the chapter editor rail
// (+ Node, Rapikan pohon, Pas Layar, zoom −/100%/+), and the
// selected node/edge editor floats over the canvas edge instead of
// shrinking it. Pan/zoom/fit math is in lib/conflictGraph.ts —
// wheel/pinch zoom keeps the point under the cursor/midpoint fixed,
// fit keeps every node inside with safe padding, and the first
// paint fits the graph so no node starts clipped by an edge.
// SVG-based, pointer events (mouse + touch): drag nodes, drag the
// background to pan, tap a node to edit it, "Hubungkan" then tap a
// target to draw an edge, tap an edge to relabel or delete it.
// Every change flows up through onChange for the shared autosave.

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import type { Dict } from "@/lib/i18n";
import {
  GRAPH_EDGE_LABELS,
  GRAPH_NODE_TYPES,
  NODE_H,
  NODE_W,
  autoLayoutGraph,
  centeredGraphView,
  emptyGraphNode,
  fitGraphView,
  graphId,
  zoomGraphViewAt,
  type ConflictGraph,
  type GraphEdgeLabel,
  type GraphNode,
  type GraphNodeType,
  type GraphView,
} from "@/lib/conflictGraph";

interface Props {
  graph: ConflictGraph;
  t: Dict;
  onChange: (next: ConflictGraph) => void;
}

// Flat fills per node type (ice-blue family + warm accents, no
// gradients). Text stays ink/navy for legibility in both themes;
// the type chip carries the color.
const NODE_FILL: Record<GraphNodeType, string> = {
  conflict: "#FEE2E2",
  clue: "#FEF3C7",
  event: "#E0F2FE",
  character: "#EDE9FE",
  revelation: "#D1FAE5",
  chapter: "#F1F5F9",
};
const NODE_STROKE: Record<GraphNodeType, string> = {
  conflict: "#DC2626",
  clue: "#D97706",
  event: "#0284C7",
  character: "#7C3AED",
  revelation: "#059669",
  chapter: "#64748B",
};

export function nodeTypeLabel(t: Dict, type: GraphNodeType): string {
  switch (type) {
    case "conflict":
      return t.wrNodeConflict;
    case "clue":
      return t.wrNodeClue;
    case "event":
      return t.wrNodeEvent;
    case "character":
      return t.wrNodeCharacter;
    case "revelation":
      return t.wrNodeRevelation;
    case "chapter":
      return t.wrNodeChapter;
  }
}

export function edgeLabelText(t: Dict, label: GraphEdgeLabel): string {
  switch (label) {
    case "causes":
      return t.wrEdgeCauses;
    case "leads":
      return t.wrEdgeLeads;
    case "reveals":
      return t.wrEdgeReveals;
    case "related":
      return t.wrEdgeRelated;
  }
}

const fieldClass =
  "mt-1 w-full rounded-xl border border-ice-deep/25 bg-white px-3 py-2 text-base text-ink outline-none transition focus:border-ice focus:ring-4 focus:ring-ice/20 dark:border-white/15 dark:bg-graphite dark:text-white";
const labelClass = "block text-[13px] font-extrabold text-navy dark:text-white";
const panelClass =
  "aks-fade-in absolute right-3 top-3 z-20 max-h-[calc(100%-24px)] w-[320px] max-w-[calc(100%-24px)] overflow-y-auto overscroll-contain rounded-2xl border border-ice-deep/15 bg-white p-4 shadow-lift dark:border-white/10 dark:bg-graphite-surface max-sm:inset-x-3 max-sm:top-auto max-sm:bottom-3 max-sm:max-h-[55%] max-sm:w-auto";

function RailTool({
  label,
  title,
  primary = false,
  onClick,
  children,
}: {
  label: string;
  title?: string;
  primary?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={title ?? label}
      title={title ?? label}
      onClick={onClick}
      className={`flex min-h-[52px] w-full flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 transition active:scale-[0.97] ${
        primary
          ? "bg-ice-calm text-white hover:bg-ice-deep dark:bg-ice-calmDark dark:hover:bg-ice-calm"
          : "text-ice-deep hover:bg-ice-soft dark:text-ice-bright dark:hover:bg-ice/10"
      }`}
    >
      {children}
      <span
        aria-hidden="true"
        className="text-center text-[10px] font-extrabold leading-tight"
      >
        {label}
      </span>
    </button>
  );
}

function RailIcon({ path }: { path: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5 shrink-0"
    >
      {path}
    </svg>
  );
}

export function ConflictGraphEditor({ graph, t, onChange }: Props) {
  const [view, setView] = useState<GraphView>({ x: 0, y: 0, k: 1 });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const svgRef = useRef<SVGSVGElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const fittedRef = useRef(false);
  // Active pointers for drag/pan/pinch.
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const dragRef = useRef<
    | { kind: "node"; id: string; dx: number; dy: number; moved: boolean }
    | { kind: "pan"; startX: number; startY: number; viewX: number; viewY: number }
    | { kind: "pinch"; dist: number; view: GraphView }
    | null
  >(null);

  const selectedNode = graph.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const selectedEdge = graph.edges.find((e) => e.id === selectedEdgeId) ?? null;

  // Track the canvas size so fit/center math uses the real viewport.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const apply = () =>
      setCanvasSize({ width: el.clientWidth, height: el.clientHeight });
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // First paint (and first real graph after an empty one): fit every
  // node inside the viewport with safe padding — never start with a
  // node clipped by an edge. Later resizes/pans are the user's.
  useEffect(() => {
    if (canvasSize.width <= 0 || canvasSize.height <= 0) return;
    if (graph.nodes.length === 0) {
      fittedRef.current = false;
      return;
    }
    if (fittedRef.current) return;
    fittedRef.current = true;
    setView(fitGraphView(graph.nodes, canvasSize));
  }, [canvasSize, graph.nodes]);

  const canvasPoint = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const toGraphCoords = (clientX: number, clientY: number) => {
    const point = canvasPoint(clientX, clientY);
    return {
      x: (point.x - view.x) / view.k,
      y: (point.y - view.y) / view.k,
    };
  };

  const updateNode = (id: string, patch: Partial<GraphNode>) =>
    onChange({
      ...graph,
      nodes: graph.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    });

  const addNode = () => {
    const rect = svgRef.current?.getBoundingClientRect();
    const center = rect
      ? toGraphCoords(rect.left + rect.width / 2, rect.top + rect.height / 2)
      : { x: 200, y: 200 };
    const node = emptyGraphNode(
      "conflict",
      Math.round(center.x - NODE_W / 2 + (graph.nodes.length % 5) * 24),
      Math.round(center.y - NODE_H / 2 + (graph.nodes.length % 5) * 24),
    );
    onChange({ ...graph, nodes: [...graph.nodes, node] });
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
  };

  const deleteNode = (id: string) => {
    onChange({
      nodes: graph.nodes.filter((n) => n.id !== id),
      edges: graph.edges.filter((e) => e.from !== id && e.to !== id),
    });
    setSelectedNodeId(null);
    if (connectFromId === id) setConnectFromId(null);
  };

  const tidyTree = () => {
    const nodes = autoLayoutGraph(graph);
    onChange({ ...graph, nodes });
    // Refit so the tidied tree is fully visible, nothing clipped.
    if (canvasSize.width > 0) setView(fitGraphView(nodes, canvasSize));
  };

  const fitView = () => {
    if (canvasSize.width > 0) setView(fitGraphView(graph.nodes, canvasSize));
  };

  const resetZoom = () => {
    if (canvasSize.width > 0) {
      setView(centeredGraphView(graph.nodes, canvasSize, 1));
    } else {
      setView({ x: 0, y: 0, k: 1 });
    }
  };

  const zoomBy = (factor: number) =>
    setView((v) =>
      zoomGraphViewAt(
        v,
        { x: canvasSize.width / 2, y: canvasSize.height / 2 },
        factor,
      ),
    );

  const startPinchIfTwoPointers = (): boolean => {
    if (pointersRef.current.size !== 2) return false;
    const [a, b] = [...pointersRef.current.values()];
    dragRef.current = {
      kind: "pinch",
      dist: Math.hypot(a.x - b.x, a.y - b.y),
      view,
    };
    return true;
  };

  const onNodePointerDown = (e: ReactPointerEvent, node: GraphNode) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (startPinchIfTwoPointers()) return;
    if (connectFromId && connectFromId !== node.id) {
      const exists = graph.edges.some(
        (edge) => edge.from === connectFromId && edge.to === node.id,
      );
      if (!exists) {
        const edge = {
          id: graphId("e"),
          from: connectFromId,
          to: node.id,
          label: "related" as GraphEdgeLabel,
        };
        onChange({ ...graph, edges: [...graph.edges, edge] });
        setSelectedEdgeId(edge.id);
        setSelectedNodeId(null);
      }
      setConnectFromId(null);
      return;
    }
    const pos = toGraphCoords(e.clientX, e.clientY);
    dragRef.current = {
      kind: "node",
      id: node.id,
      dx: pos.x - node.x,
      dy: pos.y - node.y,
      moved: false,
    };
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
  };

  const onBackgroundPointerDown = (e: ReactPointerEvent) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (startPinchIfTwoPointers()) return;
    dragRef.current = {
      kind: "pan",
      startX: e.clientX,
      startY: e.clientY,
      viewX: view.x,
      viewY: view.y,
    };
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setConnectFromId(null);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === "pinch" && pointersRef.current.size >= 2) {
      const [a, b] = [...pointersRef.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (drag.dist > 0) {
        // Zoom around the moving pinch midpoint, from the view the
        // pinch started with — the graph tracks the fingers.
        const mid = canvasPoint((a.x + b.x) / 2, (a.y + b.y) / 2);
        setView(zoomGraphViewAt(drag.view, mid, dist / drag.dist));
      }
      return;
    }
    if (drag.kind === "pan") {
      setView((v) => ({
        ...v,
        x: drag.viewX + (e.clientX - drag.startX),
        y: drag.viewY + (e.clientY - drag.startY),
      }));
      return;
    }
    if (drag.kind === "node") {
      const pos = toGraphCoords(e.clientX, e.clientY);
      drag.moved = true;
      updateNode(drag.id, {
        x: Math.round(pos.x - drag.dx),
        y: Math.round(pos.y - drag.dy),
      });
    }
  };

  const endPointer = (e: ReactPointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) dragRef.current = null;
  };

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));

  return (
    <div className="flex h-full min-h-0 w-full">
      {/* Side tool rail, like the chapter editor rail */}
      <nav
        aria-label={t.wrGraphToolsLabel}
        className="z-30 flex w-[72px] shrink-0 flex-col items-stretch gap-1 overflow-y-auto overflow-x-hidden overscroll-contain border-r border-ice-deep/10 bg-white px-1.5 py-2 [scrollbar-width:none] dark:border-white/10 dark:bg-graphite max-sm:w-16 [&::-webkit-scrollbar]:hidden"
      >
        <RailTool label={t.wrGraphAddNode} primary onClick={addNode}>
          <RailIcon path={<path d="M12 5v14M5 12h14" />} />
        </RailTool>
        <RailTool
          label={t.wrGraphTidyShort}
          title={t.wrGraphAutoLayout}
          onClick={tidyTree}
        >
          <RailIcon
            path={
              <>
                <rect x="3" y="4" width="7" height="6" rx="1.5" />
                <rect x="14" y="14" width="7" height="6" rx="1.5" />
                <path d="M6.5 10v4a3 3 0 0 0 3 3H14" />
              </>
            }
          />
        </RailTool>
        <RailTool label={t.wrGraphFit} onClick={fitView}>
          <RailIcon
            path={
              <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />
            }
          />
        </RailTool>
        <span
          aria-hidden="true"
          className="mx-2 my-1 border-t border-ice-deep/15 dark:border-white/10"
        />
        <RailTool
          label={t.wrGraphZoomOut}
          onClick={() => zoomBy(0.8)}
        >
          <span aria-hidden="true" className="text-xl font-extrabold leading-none">
            −
          </span>
        </RailTool>
        <RailTool
          label={`${Math.round(view.k * 100)}%`}
          title={t.wrGraphResetView}
          onClick={resetZoom}
        >
          <span aria-hidden="true" className="text-[13px] font-extrabold leading-none">
            1:1
          </span>
        </RailTool>
        <RailTool label={t.wrGraphZoomIn} onClick={() => zoomBy(1.25)}>
          <span aria-hidden="true" className="text-xl font-extrabold leading-none">
            +
          </span>
        </RailTool>
      </nav>

      {/* Full-viewport canvas */}
      <div
        ref={canvasRef}
        className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-ice-soft/30 dark:bg-white/5"
      >
        <svg
          ref={svgRef}
          role="application"
          aria-label={t.wrDocStructure}
          className="absolute inset-0 block h-full w-full touch-none select-none"
          onPointerDown={onBackgroundPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          onWheel={(e) => {
            const point = canvasPoint(e.clientX, e.clientY);
            setView((v) =>
              zoomGraphViewAt(v, point, e.deltaY < 0 ? 1.1 : 0.9),
            );
          }}
        >
          <defs>
            <marker
              id="nv-graph-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#0369A1" />
            </marker>
            <pattern
              id="nv-graph-dots"
              width="28"
              height="28"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="2" cy="2" r="1.6" fill="#38BDF8" opacity="0.35" />
            </pattern>
          </defs>
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {/* Dot grid pans/zooms with the graph */}
            <rect
              x="-20000"
              y="-20000"
              width="40000"
              height="40000"
              fill="url(#nv-graph-dots)"
            />
            {graph.edges.map((edge) => {
              const from = nodeById.get(edge.from);
              const to = nodeById.get(edge.to);
              if (!from || !to) return null;
              const x1 = from.x + NODE_W;
              const y1 = from.y + NODE_H / 2;
              const x2 = to.x;
              const y2 = to.y + NODE_H / 2;
              const midX = (x1 + x2) / 2;
              const selected = edge.id === selectedEdgeId;
              const path = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
              return (
                <g key={edge.id}>
                  <path
                    d={path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={22}
                    className="cursor-pointer"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedEdgeId(edge.id);
                      setSelectedNodeId(null);
                      setConnectFromId(null);
                    }}
                  />
                  <path
                    d={path}
                    fill="none"
                    stroke={selected ? "#DC2626" : "#0369A1"}
                    strokeWidth={selected ? 3.5 : 2.5}
                    markerEnd="url(#nv-graph-arrow)"
                    pointerEvents="none"
                  />
                  <text
                    x={midX}
                    y={(y1 + y2) / 2 - 8}
                    textAnchor="middle"
                    fontSize={13}
                    fontWeight={700}
                    fill={selected ? "#DC2626" : "#0369A1"}
                    pointerEvents="none"
                  >
                    {edgeLabelText(t, edge.label)}
                  </text>
                </g>
              );
            })}
            {graph.nodes.map((node) => {
              const selected = node.id === selectedNodeId;
              const connectSource = node.id === connectFromId;
              const title = node.title.trim() || nodeTypeLabel(t, node.type);
              const shown =
                title.length > 26 ? `${title.slice(0, 25)}…` : title;
              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x} ${node.y})`}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => onNodePointerDown(e, node)}
                >
                  <rect
                    width={NODE_W}
                    height={NODE_H}
                    rx={16}
                    fill={NODE_FILL[node.type]}
                    stroke={
                      connectSource
                        ? "#DC2626"
                        : selected
                          ? "#0369A1"
                          : NODE_STROKE[node.type]
                    }
                    strokeWidth={selected || connectSource ? 3.5 : 2}
                  />
                  <text
                    x={14}
                    y={24}
                    fontSize={11}
                    fontWeight={800}
                    letterSpacing={1}
                    fill={NODE_STROKE[node.type]}
                  >
                    {nodeTypeLabel(t, node.type).toUpperCase()}
                  </text>
                  <text
                    x={14}
                    y={48}
                    fontSize={15}
                    fontWeight={700}
                    fill="#0F172A"
                  >
                    {shown}
                  </text>
                  <circle
                    cx={NODE_W}
                    cy={NODE_H / 2}
                    r={7}
                    fill="#38BDF8"
                    stroke="#0369A1"
                    strokeWidth={2}
                  />
                </g>
              );
            })}
          </g>
        </svg>

        {graph.nodes.length === 0 && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center text-sm font-semibold text-ink/60 dark:text-white/60">
            {t.wrGraphEmpty}
          </p>
        )}
        {connectFromId && (
          <p
            role="status"
            className="absolute left-1/2 top-3 z-20 max-w-[calc(100%-24px)] -translate-x-1/2 rounded-xl bg-ice-soft px-3 py-2 text-center text-sm font-bold text-ice-deep shadow-card dark:bg-ice/15 dark:text-ice-bright"
          >
            {t.wrGraphConnectHint}
          </p>
        )}

        {selectedNode && (
          <div className={`${panelClass} space-y-3`}>
            <div className="grid gap-3">
              <label className={labelClass}>
                {t.wrGraphNodeType}
                <select
                  value={selectedNode.type}
                  onChange={(e) =>
                    updateNode(selectedNode.id, {
                      type: e.target.value as GraphNodeType,
                    })
                  }
                  className={fieldClass}
                >
                  {GRAPH_NODE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {nodeTypeLabel(t, type)}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                {t.wrGraphNodeTitle}
                <input
                  value={selectedNode.title}
                  maxLength={120}
                  onChange={(e) =>
                    updateNode(selectedNode.id, { title: e.target.value })
                  }
                  className={fieldClass}
                />
              </label>
            </div>
            <label className={labelClass}>
              {t.wrGraphNodeNote}
              <textarea
                value={selectedNode.note}
                rows={3}
                onChange={(e) =>
                  updateNode(selectedNode.id, { note: e.target.value })
                }
                className={`${fieldClass} leading-relaxed`}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setConnectFromId(selectedNode.id)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-ice px-3.5 text-sm font-extrabold text-navy-deeper transition hover:bg-ice-bright active:scale-[0.97]"
              >
                {`${t.wrGraphConnect} →`}
              </button>
              <button
                type="button"
                onClick={() => deleteNode(selectedNode.id)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full border border-red-300 px-3.5 text-sm font-extrabold text-red-600 transition hover:bg-red-50 active:scale-[0.97] dark:border-red-400/40 dark:text-red-300 dark:hover:bg-red-500/10"
              >
                {t.wrGraphDeleteNode}
              </button>
            </div>
          </div>
        )}

        {selectedEdge && (
          <div className={panelClass}>
            <label className={labelClass}>
              {t.wrGraphEdgeLabel}
              <select
                value={selectedEdge.label}
                onChange={(e) =>
                  onChange({
                    ...graph,
                    edges: graph.edges.map((edge) =>
                      edge.id === selectedEdge.id
                        ? {
                            ...edge,
                            label: e.target.value as GraphEdgeLabel,
                          }
                        : edge,
                    ),
                  })
                }
                className={fieldClass}
              >
                {GRAPH_EDGE_LABELS.map((label) => (
                  <option key={label} value={label}>
                    {edgeLabelText(t, label)}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                onChange({
                  ...graph,
                  edges: graph.edges.filter((e) => e.id !== selectedEdge.id),
                });
                setSelectedEdgeId(null);
              }}
              className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-red-300 px-4 text-sm font-extrabold text-red-600 transition hover:bg-red-50 active:scale-[0.97] dark:border-red-400/40 dark:text-red-300 dark:hover:bg-red-500/10"
            >
              {t.wrGraphDeleteEdge}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
