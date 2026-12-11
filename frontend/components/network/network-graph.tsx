"use client";

import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { useMemo } from "react";
import type { GraphNode } from "@/lib/types";
import { cn, compactMoney } from "@/lib/utils";

const kindStyle: Record<string, { border: string; dot: string; label: string }> = {
  customer: { border: "border-sky-400/45", dot: "bg-sky-400", label: "Customer" },
  beneficiary: { border: "border-violet-400/45", dot: "bg-violet-400", label: "Beneficiary" },
  device: { border: "border-amber-400/45", dot: "bg-amber-400", label: "Device" },
  ip: { border: "border-cyan-400/45", dot: "bg-cyan-400", label: "IP address" },
};

function EntityNode({ data }: NodeProps) {
  const node = data as unknown as { entity: GraphNode };
  const style = kindStyle[node.entity.kind] ?? kindStyle.customer;
  return (
    <div
      className={cn(
        "min-w-[130px] max-w-[190px] rounded-xl border bg-[#0a1124]/95 px-3 py-2 shadow-lg backdrop-blur",
        style.border,
        node.entity.highlight && "ring-2 ring-sky-400/40 shadow-[0_0_28px_-6px_rgba(56,189,248,0.45)]",
      )}
    >
      <Handle type="target" position={Position.Top} className="!h-1.5 !w-1.5 !border-0 !bg-slate-600" />
      <div className="flex items-center gap-1.5">
        <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} />
        <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">{style.label}</span>
      </div>
      <div className="mt-1 truncate text-[11px] font-medium text-slate-200">{node.entity.label}</div>
      <Handle type="source" position={Position.Bottom} className="!h-1.5 !w-1.5 !border-0 !bg-slate-600" />
    </div>
  );
}

const nodeTypes = { entity: EntityNode };

export function NetworkGraph({
  nodes: rawNodes,
  edges: rawEdges,
  height = 400,
}: {
  nodes: GraphNode[];
  edges: Array<{ source: string; target: string; amount: number; count: number }>;
  height?: number;
}) {
  const nodes: Node[] = useMemo(() => {
    const list = rawNodes || [];
    const root = list.find((node) => node.highlight);
    const others = list.filter((node) => node !== root);
    const radius = Math.max(170, Math.min(260, others.length * 18));
    const positioned = others.map((node, index) => {
      const angle = (index / Math.max(others.length, 1)) * Math.PI * 2 - Math.PI / 2;
      return {
        id: node.id,
        type: "entity",
        position: { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius },
        data: { entity: node },
      };
    });
    if (root) {
      positioned.unshift({ id: root.id, type: "entity", position: { x: 0, y: 0 }, data: { entity: root } });
    }
    return positioned;
  }, [rawNodes]);

  const edges: Edge[] = useMemo(
    () =>
      (rawEdges || []).map((edge, index) => ({
        id: `e-${index}`,
        source: edge.source,
        target: edge.target,
        animated: edge.amount > 0,
        style: { stroke: edge.amount > 0 ? "rgba(139,92,246,0.5)" : "rgba(100,116,139,0.35)", strokeWidth: 1.2 },
        label: edge.amount > 0 ? compactMoney(edge.amount) : undefined,
        labelStyle: { fill: "#94a3b8", fontSize: 9 },
        labelBgStyle: { fill: "#0a1124", fillOpacity: 0.85 },
      })),
    [rawEdges],
  );

  if (!rawNodes?.length) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-dashed border-white/10 text-xs text-slate-500" style={{ height }}>
        No relationship network available for this transaction.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.06] bg-[#070c1c]" style={{ height }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.28 }}
        minZoom={0.35}
        maxZoom={1.4}
        proOptions={{ hideAttribution: true }}
        nodesDraggable
        nodesConnectable={false}
        elementsSelectable
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="rgba(148,163,184,0.14)" />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
