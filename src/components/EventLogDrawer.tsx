import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Terminal } from 'lucide-react';
import { formatCcsdsTimestamp } from '../sim/prng';
import { useVigil } from '../store/useVigilStore';
import type { EventLogEntry } from '../types/vigil';

export const EventLogDrawer: React.FC = () => {
  const { eventLog } = useVigil();
  const [expanded, setExpanded] = useState(false);
  const [sevFilter, setSevFilter] = useState<'ALL' | EventLogEntry['severity']>('ALL');

  const filtered = sevFilter === 'ALL' ? eventLog : eventLog.filter((e) => e.severity === sevFilter);
  const latest = eventLog[0];

  const sevColor = (s: EventLogEntry['severity']) => {
    switch (s) {
      case 'WARNING':
      case 'SAFE':
        return 'text-[#EF4444]';
      case 'CAUTION':
        return 'text-[#F59E0B]';
      case 'EXEC':
        return 'text-[#3DD6F5]';
      default:
        return 'text-[#22C55E]';
    }
  };

  return (
    <section
      className="no-print bg-[#0E131D] border-t border-[#1E293B] shrink-0"
      aria-label="Mission event log"
    >
      <div className="h-9 px-4 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 text-xs font-medium text-[#E6EDF6] hover:text-[#3DD6F5] transition-colors whitespace-nowrap shrink-0"
        >
          <Terminal className="w-3.5 h-3.5 text-[#3DD6F5]" />
          <span>Event Log ({eventLog.length})</span>
          {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
        </button>

        {!expanded && latest && (
          <div className="hidden md:flex items-center gap-2.5 text-xs font-mono truncate min-w-0 flex-1">
            <span className="text-[#64748B] tabular-nums shrink-0">{formatCcsdsTimestamp(latest.timeMs)}</span>
            <span className={`${sevColor(latest.severity)} font-semibold shrink-0`}>{latest.severity}</span>
            <span className="text-[#94A3B8] shrink-0">{latest.source}</span>
            <span className="text-[#CBD5E1] truncate">{latest.message}</span>
          </div>
        )}

        {expanded && (
          <div className="flex items-center gap-1 bg-[#121826] border border-[#1E293B] rounded p-0.5">
            {(['ALL', 'INFO', 'CAUTION', 'WARNING', 'EXEC'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setSevFilter(f)}
                className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors ${
                  sevFilter === f ? 'bg-[#1E293B] text-[#3DD6F5]' : 'text-[#8FA0B8] hover:text-[#E6EDF6]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        )}

        <div className="text-[11px] text-[#64748B] hidden sm:block whitespace-nowrap shrink-0">
          Space: Pause · J/K: Anomaly · A: Approve · ⌘K: Assistant
        </div>
      </div>

      {expanded && (
        <div className="h-44 overflow-y-auto border-t border-[#1E293B] px-4 py-2 space-y-1 font-mono text-xs bg-[#090D14]">
          {filtered.map((entry) => (
            <div key={entry.id} className="flex items-start gap-3 py-0.5 border-b border-[#1E293B]/40 last:border-0">
              <span className="text-[#64748B] tabular-nums shrink-0">{formatCcsdsTimestamp(entry.timeMs)}</span>
              <span className={`${sevColor(entry.severity)} font-semibold w-16 shrink-0`}>{entry.severity}</span>
              <span className="text-[#3DD6F5]/85 w-28 shrink-0 truncate">{entry.source}</span>
              <div className="text-[#E6EDF6] min-w-0 flex-1">
                <span>{entry.message}</span>
                {entry.detail && <span className="text-[#8FA0B8] ml-2">— {entry.detail}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
