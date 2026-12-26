import { useState } from 'react';
import { ChevronDown, ChevronRight, ShieldAlert, ShieldCheck, Wrench, AlertCircle } from 'lucide-react';
import type { ToolCallTrace } from '../types';

export function ToolTrace({ traces }: { traces: ToolCallTrace[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!traces || traces.length === 0) return null;

  return (
    <div className="mt-2.5 space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {traces.map((t) => {
          const isExpanded = openId === t.id;
          const isInjection = t.guardrail === 'PROMPT_INJECTION_STRIPPED';
          const isBlocked = t.status === 'blocked';
          const isError = t.status === 'error';

          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setOpenId(isExpanded ? null : t.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono border transition cursor-pointer ${
                isBlocked
                  ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                  : isInjection
                    ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                    : isError
                      ? 'bg-red-50 text-red-700 border-red-200'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {isBlocked ? (
                <ShieldAlert className="w-3 h-3 text-rose-600" />
              ) : isInjection ? (
                <ShieldCheck className="w-3 h-3 text-amber-600" />
              ) : isError ? (
                <AlertCircle className="w-3 h-3 text-red-600" />
              ) : (
                <Wrench className="w-3 h-3 text-slate-400" />
              )}
              <span className="font-semibold">{t.tool}</span>
              <span className="text-[10px] opacity-60">{t.duration_ms}ms</span>
              {isBlocked && (
                <span className="px-1 py-0.2 rounded bg-rose-600 text-white text-[9px] font-sans font-bold uppercase">
                  Blocked
                </span>
              )}
              {isInjection && !isBlocked && (
                <span className="px-1 py-0.2 rounded bg-amber-600 text-white text-[9px] font-sans font-bold uppercase">
                  Injection Stripped
                </span>
              )}
              {isExpanded ? <ChevronDown className="w-3 h-3 opacity-60" /> : <ChevronRight className="w-3 h-3 opacity-60" />}
            </button>
          );
        })}
      </div>

      {openId && (() => {
        const t = traces.find((x) => x.id === openId);
        if (!t) return null;
        return (
          <div className="bg-slate-900 text-slate-100 rounded-xl p-3 text-xs font-mono space-y-2 border border-slate-800">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-amber-400 font-semibold">{t.tool}</span>
              <span>{t.guardrail ? `Guardrail: ${t.guardrail} · ` : ''}{t.duration_ms}ms</span>
            </div>
            <div className="text-slate-200 font-sans text-xs">{t.result_summary}</div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">Arguments</div>
              <pre className="text-[11px] text-emerald-300 overflow-x-auto max-h-32">
                {JSON.stringify(t.args, null, 2)}
              </pre>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
