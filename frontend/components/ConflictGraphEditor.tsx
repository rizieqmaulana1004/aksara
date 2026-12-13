"use client";

// Struktur Konflik canvas (Maulana, 2026-12-13): visual node
// tree/graph like MCP node diagrams — Konflik / Petunjuk / Peristiwa
// / Tokoh / Pengungkapan / Bab nodes connected by labeled lines
// (menyebabkan / mengarah ke / mengungkap / berhubungan), so mystery
// writers can see how conflicts and clues interconnect.
//
// SVG-based, pointer events (mouse + touch): drag nodes, drag the
// background to pan, wheel / buttons / pinch to zoom, tap a node to
// edit it, "Hubungkan" then tap a target to draw an edge, tap an
// edge to relabel or delete it, auto-layout arranges a tree.
// Every change flows up through onChange for the shared autosave.

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Dict } from "@/lib/i18n";
import {
  GRAPH_EDGE_LABELS,
  GRAPH_NODE_TYPES,
  NODE_H,
  NODE_W,
  autoLayoutGraph,
  emptyGraphNode,
  graphId,
  type ConflictGraph,
  type GraphEdgeLabel,
  type GraphNode,
  type GraphNodeType,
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

const toolbarButton =
  "inline-flex min-h-[44px] items-center justify-center rounded-full border border-ice-deep/25 px-3.5 text-sm font-extrabold text-ice-deep transition hover:border-ice hover:bg-ice-soft active:scale-[0.97] dark:border-white/20 dark:text-ice-bright dark:hover:bg-ice/10";
const fieldClass =
  "mt-1 w-full rounded-xl border border-ice-deep/25 bg-white px-3 py-2 text-base text-ink outline-none transition focus:border-ice focus:ring-4 focus:ring-ice/20 dark:border-white/15 dark:bg-graphite dark:text-white";
const labelClass = "block text-[13px] font-extrabold text-navy dark:text-white";

interface View {
  x: number;
  y: number;
  k: number;
}

export function ConflictGraphEditor({ graph, t, onChange }: Props) {
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  // Active pointers for drag/pan/pinch.
  const pointersRef = useRef(
    new Map<number, { x: number; y: number }>(),
  );
  const dragRef = useRef<
    | { kind: "node"; id: string; dx: number; dy: number; moved: boolean }
    | { kind: "pan"; startX: number; startY: number; viewX: number; viewY: number }
    | { kind: "pinch"; dist: number; k: number }
    | null
  >(null);

  const selectedNode =
    graph.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const selectedEdge =
    graph.edges.find((e) => e.id === selectedEdgeId) ?? null;

  const toGraphCoords = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - view.x) / view.k,
      y: (clientY - rect.top - view.y) / view.k,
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

  const onNodePointerDown = (
    e: ReactPointerEvent,
    node: GraphNode,
  ) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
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
    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()];
      dragRef.current = {
        kind: "pinch",
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        k: view.k,
      };
      return;
    }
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
        setView((v) => ({
          ...v,
          k: Math.min(2.5, Math.max(0.25, (drag.k * dist) / drag.dist)),
        }));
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

  const zoomBy = (factor: number) =>
    setView((v) => ({ ...v, k: Math.min(2.5, Math.max(0.25, v.k * factor)) }));

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={addNode} className={`${toolbarButton} !bg-ice !text-navy-deeper shadow-accent hover:!bg-ice-bright`}>
          {t.wrGraphAddNode}
        </button>
        <button
          type="button"
          onClick={() =>
            onChange({ ...graph, nodes: autoLayoutGraph(graph) })
          }
          className={toolbarButton}
        >
          {t.wrGraphAutoLayout}
        </button>
        <span className="flex-1" />
        <button type="button" aria-label={t.wrGraphZoomOut} title={t.wrGraphZoomOut} onClick={() => zoomBy(0.8)} className={`${toolbarButton} !px-3`}>
          −
        </button>
        <button type="button" aria-label={t.wrGraphResetView} title={t.wrGraphResetView} onClick={() => setView({ x: 0, y: 0, k: 1 })} className={`${toolbarButton} !px-3`}>
          {Math.round(view.k * 100)}%
        </button>
        <button type="button" aria-label={t.wrGraphZoomIn} title={t.wrGraphZoomIn} onClick={() => zoomBy(1.25)} className={`${toolbarButton} !px-3`}>
          +
        </button>
      </div>
      {connectFromId && (
        <p role="status" className="mt-2 rounded-xl bg-ice-soft px-3 py-2 text-sm font-bold text-ice-deep dark:bg-ice/15 dark:text-ice-bright">
          {t.wrGraphConnectHint}
        </p>
      )}

      <div className="relative mt-3 overflow-hidden rounded-3xl border border-ice-deep/20 bg-ice-soft/30 dark:border-white/15 dark:bg-white/5">
        <svg
          ref={svgRef}
          role="application"
          aria-label={t.wrDocStructure}
          className="block h-[62dvh] min-h-[420px] w-full touch-none select-none"
          onPointerDown={onBackgroundPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          onWheel={(e) => {
            zoomBy(e.deltaY < 0 ? 1.1 : 0.9);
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
            <pattern id="nv-graph-dots" width="28" height="28" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.6" fill="#38BDF8" opacity="0.35" />
            </pattern>
          </defs>
          <rect x="-4000" y="-4000" width="12000" height="12000" fill="url(#nv-graph-dots)" />
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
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
              const title =
                node.title.trim() || nodeTypeLabel(t, node.type);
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
      </div>

      {selectedNode && (
        <div className="aks-fade-in mt-3 space-y-3 rounded-3xl border border-ice-deep/15 p-4 dark:border-white/10">
          <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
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
              className={`${fieldClass} font-reader leading-relaxed`}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setConnectFromId(selectedNode.id)}
              className={`${toolbarButton} !bg-ice !text-navy-deeper hover:!bg-ice-bright`}
            >
              {t.wrGraphConnect} →
            </button>
            <button
              type="button"
              onClick={() => deleteNode(selectedNode.id)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-red-300 px-3.5 text-sm font-extrabold text-red-600 transition hover:bg-red-50 active:scale-[0.97] dark:border-red-400/40 dark:text-red-300 dark:hover:bg-red-500/10"
            >
              {t.wrGraphDeleteNode}
            </button>
          </div>
        </div>
      )}

      {selectedEdge && (
        <div className="aks-fade-in mt-3 flex flex-wrap items-end gap-3 rounded-3xl border border-ice-deep/15 p-4 dark:border-white/10">
          <label className={`${labelClass} min-w-[200px] flex-1`}>
            {t.wrGraphEdgeLabel}
            <select
              value={selectedEdge.label}
              onChange={(e) =>
                onChange({
                  ...graph,
                  edges: graph.edges.map((edge) =>
                    edge.id === selectedEdge.id
                      ? { ...edge, label: e.target.value as GraphEdgeLabel }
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
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-red-300 px-4 text-sm font-extrabold text-red-600 transition hover:bg-red-50 active:scale-[0.97] dark:border-red-400/40 dark:text-red-300 dark:hover:bg-red-500/10"
          >
            {t.wrGraphDeleteEdge}
          </button>
        </div>
      )}
    </div>
  );
}
