import React, { useMemo, useState } from 'react';
import { Users, ChevronDown, ChevronRight, ShieldCheck } from 'lucide-react';

export interface MatrixNode {
  id: string;
  full_name: string;
  referral_code: string;
  curator_id: string | null;
  direct_count: number;
  current_level: number;
  depth: number;
  is_root_admin: boolean;
}

interface MatrixTreeProps {
  nodes: MatrixNode[];
  depthCounts: Record<number, { count: number; capacity: number }>;
}

const TreeBranch: React.FC<{
  node: MatrixNode;
  childrenMap: Map<string, MatrixNode[]>;
}> = ({ node, childrenMap }) => {
  const [expanded, setExpanded] = useState(node.depth < 2);
  const children = childrenMap.get(node.id) || [];

  return (
    <div className="ml-2 sm:ml-5 border-l border-slate-800 pl-2.5 sm:pl-4 my-2">
      <div
        onClick={() => children.length > 0 && setExpanded(!expanded)}
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
          node.depth === 0
            ? 'border-emerald-500/40 bg-emerald-500/10'
            : 'border-slate-800 bg-slate-900/80 hover:border-slate-700'
        } ${children.length > 0 ? 'cursor-pointer' : ''}`}
      >
        <div className="flex items-center gap-2.5">
          {children.length > 0 ? (
            expanded ? (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-400" />
            )
          ) : (
            <span className="w-4 h-4 inline-block" />
          )}
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-white">{node.full_name}</span>
              {node.is_root_admin && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                  <ShieldCheck className="w-3 h-3" /> Bosh Admin
                </span>
              )}
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                {node.referral_code}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {node.depth === 0 ? 'Asosiy tugun' : `${node.depth}-pog'ona`} • 1-qator: {node.direct_count}/3
            </p>
          </div>
        </div>

        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            node.current_level > 0
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'bg-slate-800 text-slate-400'
          }`}
        >
          {node.current_level}-daraja
        </span>
      </div>

      {expanded && children.length > 0 && (
        <div>
          {children.map((child) => (
            <TreeBranch key={child.id} node={child} childrenMap={childrenMap} />
          ))}
        </div>
      )}
    </div>
  );
};

export const MatrixTree: React.FC<MatrixTreeProps> = ({ nodes, depthCounts }) => {
  const { root, childrenMap } = useMemo(() => {
    const map = new Map<string, MatrixNode[]>();
    let rootNode: MatrixNode | null = null;
    for (const n of nodes) {
      if (n.depth === 0) {
        rootNode = n;
      } else if (n.curator_id) {
        const arr = map.get(n.curator_id) || [];
        arr.push(n);
        map.set(n.curator_id, arr);
      }
    }
    return { root: rootNode, childrenMap: map };
  }, [nodes]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {[1, 2, 3, 4, 5].map((d) => {
          const stat = depthCounts[d] || { count: 0, capacity: Math.pow(3, d) };
          const pct = Math.min(100, Math.round((stat.count / stat.capacity) * 100));
          return (
            <div
              key={d}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-3"
            >
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{d}-pog'ona</span>
                <Users className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="mt-1 text-base font-bold text-white">
                {stat.count} <span className="text-xs font-normal text-slate-500">/ {stat.capacity}</span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {root ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3 sm:p-4 overflow-x-auto">
          <TreeBranch node={root} childrenMap={childrenMap} />
        </div>
      ) : (
        <div className="text-center py-8 text-slate-400 text-sm">
          Matritsa ma'lumotlari topilmadi.
        </div>
      )}
    </div>
  );
};
