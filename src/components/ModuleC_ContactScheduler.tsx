import React, { useMemo, useState } from 'react';
import { CalendarClock, Sparkles, WifiOff, Wifi, ArrowRightLeft } from 'lucide-react';
import { summarizeSchedule } from '../engine/scheduler';
import { formatUtcClock } from '../sim/prng';
import { useVigil } from '../store/useVigilStore';
import type { PassWindow } from '../types/vigil';

export const ModuleC_ContactScheduler: React.FC = () => {
  const {
    stations,
    passes,
    simTimeMs,
    toggleStationStatus,
    runAutoScheduleNow,
    scheduleDiff,
    lastReplanSummary,
  } = useVigil();

  const [hoveredPass, setHoveredPass] = useState<PassWindow | null>(null);
  const [horizonHours, setHorizonHours] = useState<12 | 24>(12);

  const summary = useMemo(() => summarizeSchedule(passes), [passes]);
  const windowStartMs = simTimeMs - 15 * 60000;
  const windowSpanMs = horizonHours * 3600 * 1000;
  const svbStation = stations.find((s) => s.id === 'SVB');

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4">
      {/* Header & Controls */}
      <div className="bg-[#121826] border border-[#1E293B] rounded p-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-sm font-semibold text-[#E6EDF6] flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#3DD6F5]" />
            <span>Contact Scheduler · SGP4 Pass Assignment</span>
          </h1>
          <p className="text-xs text-[#8FA0B8] mt-0.5">
            Value = (Data Backlog + Health Urgency + SLA) / Slew Cost · Enforces antenna count, 10° min elevation, 90s turnaround
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center bg-[#0B0F17] border border-[#1E293B] rounded p-0.5 text-xs">
            {([12, 24] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHorizonHours(h)}
                className={`px-2.5 py-1 rounded ${
                  horizonHours === h ? 'bg-[#1E293B] text-[#3DD6F5]' : 'text-[#8FA0B8]'
                }`}
              >
                {h}h Horizon
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => toggleStationStatus('SVB')}
            className={`px-3 py-1.5 text-xs font-medium rounded border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              svbStation?.status === 'OFFLINE'
                ? 'bg-[#EF4444]/15 border-[#EF4444]/45 text-[#EF4444]'
                : 'bg-[#171F30] border-[#2B3A52] text-[#E6EDF6] hover:border-[#F59E0B]/60'
            }`}
          >
            {svbStation?.status === 'OFFLINE' ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5 text-[#F59E0B]" />}
            <span>{svbStation?.status === 'OFFLINE' ? 'Restore Svalbard (SVB)' : 'Simulate Svalbard Outage'}</span>
          </button>

          <button
            type="button"
            onClick={runAutoScheduleNow}
            className="px-3.5 py-1.5 text-xs font-semibold bg-[#3DD6F5] hover:bg-[#5ce0fa] text-[#070B12] rounded flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Auto-Schedule Fleet</span>
          </button>
        </div>
      </div>

      {/* Metrics & Before/After Comparison */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
          <div className="text-[11px] text-[#8FA0B8]">Assigned Passes (24h)</div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[#E6EDF6] mt-0.5">
            {summary.assignedPasses} / {summary.totalPasses}
          </div>
        </div>
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
          <div className="text-[11px] text-[#8FA0B8]">Antenna / Outage Conflicts</div>
          <div
            className={`text-lg font-mono font-semibold tabular-nums mt-0.5 ${
              summary.conflictCount > 0 ? 'text-[#EF4444]' : 'text-[#22C55E]'
            }`}
          >
            {summary.conflictCount}
            {lastReplanSummary && (
              <span className="text-xs text-[#8FA0B8] font-normal ml-2">
                (was {lastReplanSummary.beforeConflicts})
              </span>
            )}
          </div>
        </div>
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
          <div className="text-[11px] text-[#8FA0B8]">Scheduled Capacity</div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[#3DD6F5] mt-0.5">
            {summary.estimatedTotalGb} GB
          </div>
        </div>
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
          <div className="text-[11px] text-[#8FA0B8]">Mean Downlink Latency</div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[#E6EDF6] mt-0.5">
            {summary.avgLatencyMin} min
          </div>
        </div>
      </div>

      {/* Station Gantt Chart */}
      <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-semibold text-[#E6EDF6]">Ground Station Antenna Gantt</span>
          <div className="flex items-center gap-4 text-[11px] font-mono text-[#8FA0B8]">
            <span className="text-[#3DD6F5]">■ Assigned Pass</span>
            <span className="text-[#EF4444]">■ Conflict / Outage</span>
            <span className="text-[#F59E0B]">▒ Maintenance</span>
            <span className="text-[#475569]">□ Unassigned Candidate</span>
          </div>
        </div>

        <div className="space-y-2.5">
          {stations.map((st) => {
            const stPasses = passes.filter(
              (p) =>
                p.stationId === st.id &&
                p.losMs >= windowStartMs &&
                p.aosMs <= windowStartMs + windowSpanMs
            );

            return (
              <div key={st.id} className="border border-[#1E293B] rounded bg-[#0B0F17] p-2">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#E6EDF6]">{st.id}</span>
                    <span className="text-[#94A3B8]">{st.name}</span>
                    <span className="text-[11px] font-mono text-[#64748B]">({st.antennas} ant)</span>
                    <span
                      className={`text-[11px] font-mono font-semibold ${
                        st.status === 'OFFLINE'
                          ? 'text-[#EF4444]'
                          : st.status === 'MAINTENANCE'
                          ? 'text-[#F59E0B]'
                          : 'text-[#22C55E]'
                      }`}
                    >
                      · {st.status}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleStationStatus(st.id)}
                    className="text-[11px] text-[#8FA0B8] hover:text-[#3DD6F5] transition-colors"
                  >
                    {st.status === 'OFFLINE' ? 'Bring Online' : 'Take Offline'}
                  </button>
                </div>

                {/* Swimlane bar */}
                <div className="h-7 bg-[#090D14] border border-[#1E293B]/70 rounded relative overflow-hidden">
                  {/* Maintenance window hatch */}
                  {st.maintenanceWindow &&
                    st.maintenanceWindow.endMs >= windowStartMs &&
                    st.maintenanceWindow.startMs <= windowStartMs + windowSpanMs && (
                      <div
                        title={st.maintenanceWindow.reason}
                        className="absolute top-0 bottom-0 bg-[#F59E0B]/20 border-x border-[#F59E0B]/50"
                        style={{
                          left: `${Math.max(0, ((st.maintenanceWindow.startMs - windowStartMs) / windowSpanMs) * 100)}%`,
                          width: `${Math.max(
                            2,
                            ((st.maintenanceWindow.endMs - st.maintenanceWindow.startMs) / windowSpanMs) * 100
                          )}%`,
                          backgroundImage:
                            'repeating-linear-gradient(45deg, transparent, transparent 4px, rgba(245,158,11,0.25) 4px, rgba(245,158,11,0.25) 8px)',
                        }}
                      />
                    )}

                  {stPasses.map((p) => {
                    const leftPct = Math.max(0, ((p.aosMs - windowStartMs) / windowSpanMs) * 100);
                    const widthPct = Math.max(1.1, ((p.losMs - p.aosMs) / windowSpanMs) * 100);
                    const bg = p.conflict
                      ? 'bg-[#EF4444]/80 border-[#EF4444]'
                      : p.assigned
                      ? 'bg-[#3DD6F5]/75 border-[#3DD6F5]'
                      : 'bg-[#334155]/40 border-[#475569]';
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onMouseEnter={() => setHoveredPass(p)}
                        onFocus={() => setHoveredPass(p)}
                        className={`absolute top-1 bottom-1 border rounded-xs cursor-pointer transition-opacity hover:opacity-100 ${bg}`}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        aria-label={`${p.satId} over ${p.stationId}`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Hover Score Breakdown Inspector */}
        <div className="mt-3 bg-[#0B0F17] border border-[#1E293B] rounded px-3 py-2 text-xs font-mono flex flex-wrap items-center justify-between gap-2">
          {hoveredPass ? (
            <>
              <div className="flex items-center gap-3 text-[#E6EDF6]">
                <span className="text-[#3DD6F5] font-semibold">{hoveredPass.id}</span>
                <span>{hoveredPass.satId}</span>
                <span>{formatUtcClock(hoveredPass.aosMs)}–{formatUtcClock(hoveredPass.losMs)} UTC</span>
                <span>Max El {hoveredPass.maxElDeg}°</span>
                <span>{hoveredPass.estimatedGb} GB</span>
              </div>
              <div className="text-[#94A3B8] tabular-nums">
                Score {hoveredPass.priorityScore} = (Backlog {hoveredPass.scoreBreakdown.dataBacklogScore} + Health{' '}
                {hoveredPass.scoreBreakdown.healthUrgencyScore} + SLA {hoveredPass.scoreBreakdown.slaScore}) / Slew{' '}
                {hoveredPass.scoreBreakdown.slewCost}
              </div>
            </>
          ) : (
            <span className="text-[#64748B]">Hover any pass block in the Gantt above to inspect its priority score breakdown.</span>
          )}
        </div>
      </div>

      {/* Outage / Auto-Schedule Re-plan Diff */}
      <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-[#E6EDF6] flex items-center gap-2">
            <ArrowRightLeft className="w-3.5 h-3.5 text-[#3DD6F5]" />
            <span>Schedule Re-Plan Diff Log</span>
          </span>
          <span className="text-[11px] font-mono text-[#8FA0B8]">
            {scheduleDiff.length} changes recorded
          </span>
        </div>

        {scheduleDiff.length === 0 ? (
          <div className="text-xs text-[#64748B] py-3">
            No re-plan diff yet. Click "Auto-Schedule Fleet" or "Simulate Svalbard Outage" to watch live contact re-allocation.
          </div>
        ) : (
          <div className="divide-y divide-[#1E293B]/60 text-xs font-mono">
            {scheduleDiff.map((d, idx) => (
              <div key={`${d.passId}-${idx}`} className="py-1.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`font-semibold shrink-0 ${
                      d.action === 'DROPPED_OUTAGE'
                        ? 'text-[#EF4444]'
                        : d.action === 'PROMOTED'
                        ? 'text-[#22C55E]'
                        : 'text-[#F59E0B]'
                    }`}
                  >
                    {d.action}
                  </span>
                  <span className="text-[#3DD6F5] shrink-0">{d.passId}</span>
                  <span className="text-[#E6EDF6] shrink-0">{d.satId}</span>
                  <span className="text-[#94A3B8] truncate">{d.reason}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
