import React, { useMemo, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, ChevronDown, ChevronRight, ShieldCheck } from 'lucide-react';
import { MatrixNode } from './MatrixTree';

interface VisualOrgTreeProps {
  nodes: MatrixNode[];
}

const OrgNodeCard: React.FC<{
  node: MatrixNode;
  childrenMap: Map<string, MatrixNode[]>;
  search: string;
}> = ({ node, childrenMap, search }) => {
  const children = childrenMap.get(node.id) || [];
  const [collapsed, setCollapsed] = useState(false);

  const isMatch =
    search.trim().length > 0 &&
    (node.full_name.toLowerCase().includes(search.toLowerCase()) ||
      node.referral_code.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="flex flex-col items-center">
      {/* Node Card */}
      <div
        className={`relative w-44 rounded-xl border p-2.5 text-center transition shadow-lg ${
          isMatch
            ? 'border-amber-400 bg-amber-400/15 ring-2 ring-amber-400/40'
            : node.is_root_admin
            ? 'border-amber-500/60 bg-amber-500/10'
            : node.current_level > 0
            ? 'border-emerald-500/40 bg-[#0f1623]'
            : 'border-white/10 bg-[#0f1623]/80'
        }`}
      >
        <div className="flex items-center justify-center gap-1 text-xs font-bold text-white truncate">
          {node.is_root_admin && <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
          <span className="truncate">{node.full_name}</span>
        </div>
        <div className="mt-0.5 font-mono text-[10px] text-slate-400">{node.referral_code}</div>
        <div className="mt-1.5 flex items-center justify-between text-[10px] px-1">
          <span
            className={`rounded-full px-1.5 py-0.5 font-semibold ${
              node.current_level > 0
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {node.current_level}-daraja
          </span>
          <span className="text-slate-400">{node.direct_count}/3</span>
        </div>

        {children.length > 0 && (
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="mt-2 w-full rounded-md bg-white/5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10 flex items-center justify-center gap-0.5"
          >
            {collapsed ? (
              <>
                <ChevronRight className="w-3 h-3" /> {children.length} ta
              </>
            ) : (
              <>
                <ChevronDown className="w-3 h-3" /> Yig‘ish
              </>
            )}
          </button>
        )}
      </div>

      {/* Children with visual connector lines */}
      {!collapsed && children.length > 0 && (
        <div className="flex flex-col items-center">
          {/* Vertical stem down from parent */}
          <div className="w-px h-5 bg-slate-700" />

          <div className="flex items-start gap-4 relative">
            {children.map((child, idx) => (
              <div key={child.id} className="flex flex-col items-center relative">
                {/* Horizontal connector bar across siblings */}
                {children.length > 1 && (
                  <div
                    className={`absolute top-0 h-px bg-slate-700 ${
                      idx === 0
                        ? 'left-1/2 right-0'
                        : idx === children.length - 1
                        ? 'left-0 right-1/2'
                        : 'left-0 right-0'
                    }`}
                  />
                )}
                {/* Vertical stem down to child */}
                <div className="w-px h-5 bg-slate-700" />
                <OrgNodeCard node={child} childrenMap={childrenMap} search={search} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const VisualOrgTree: React.FC<VisualOrgTreeProps> = ({ nodes }) => {
  const [zoom, setZoom] = useState(1);
  const [search, setSearch] = useState('');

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

  if (!root) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
        Daraxt ma&apos;lumotlari topilmadi.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Daraxtda qidirish (ism yoki kod)..."
          className="w-full sm:w-64 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
        />

        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-400 mr-2">Jami: {nodes.length} ta a&apos;zo</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.15).toFixed(2)))}
            className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:text-white"
            title="Kichraytirish"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:text-white"
            title="Asl o'lcham"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.15).toFixed(2)))}
            className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:text-white"
            title="Kattalashtirish"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-[#070b12] p-6 overflow-auto max-h-[75vh]">
        <div
          className="inline-block min-w-full origin-top-left transition-transform"
          style={{ transform: `scale(${zoom})` }}
        >
          <div className="flex justify-center">
            <OrgNodeCard node={root} childrenMap={childrenMap} search={search} />
          </div>
        </div>
      </div>
    </div>
  );
};
