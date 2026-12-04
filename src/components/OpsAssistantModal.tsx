import React, { useMemo, useState } from 'react';
import { Search, X, ArrowRight } from 'lucide-react';
import { formatCcsdsTimestamp, formatCountdown, formatUtcClock } from '../sim/prng';
import { useVigil } from '../store/useVigilStore';
import type { ModuleId } from '../types/vigil';

const SAMPLE_QUERIES = [
  'status of KESTREL-07',
  'next passes over Svalbard',
  'plan a station-keeping burn for 09',
  'summarize the shift',
];

export const OpsAssistantModal: React.FC = () => {
  const {
    assistantOpen,
    setAssistantOpen,
    satellites,
    stations,
    passes,
    anomalies,
    simTimeMs,
    metrics,
    setActiveModule,
    setSelectedSatId,
  } = useVigil();

  const [query, setQuery] = useState('');

  const response = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;

    // 1. Module navigation intents
    const moduleMap: Array<{ words: string[]; id: ModuleId; label: string }> = [
      { words: ['overview', 'globe', 'fleet'], id: 'overview', label: 'Fleet Overview' },
      { words: ['detail', 'telemetry', 'twin'], id: 'satellite', label: 'Satellite Detail' },
      { words: ['schedule', 'contact', 'gantt'], id: 'scheduler', label: 'Contact Scheduler' },
      { words: ['anomaly', 'anomalies', 'runbook'], id: 'anomalies', label: 'Anomaly & Runbooks' },
      { words: ['maneuver', 'burn', 'station-keeping', 'conjunction'], id: 'maneuvers', label: 'Maneuver Planner' },
      { words: ['coverage', 'fire', 'wildfire'], id: 'coverage', label: 'Coverage & Fire' },
      { words: ['scaler', 'scale', 'manifest'], id: 'scaler', label: 'Manifest Scaler' },
      { words: ['compliance', 'handoff', 'report'], id: 'compliance', label: 'Compliance & Handoff' },
    ];

    // Check burn / station-keeping intent first
    const satNumMatch = q.match(/(?:kestrel[- ]?(\d{1,2})|talon[- ]?(\d{1,2})|\b(\d{2})\b)/);
    let matchedSat = satellites[0];
    if (satNumMatch) {
      if (satNumMatch[2]) {
        const tid = `TALON-${satNumMatch[2].padStart(2, '0')}`;
        matchedSat = satellites.find((s) => s.id === tid) ?? matchedSat;
      } else {
        const numStr = (satNumMatch[1] || satNumMatch[3] || '01').padStart(2, '0');
        const kid = `KESTREL-${numStr}`;
        matchedSat = satellites.find((s) => s.id === kid) ?? matchedSat;
      }
    }

    if (q.includes('burn') || q.includes('maneuver') || q.includes('station-keeping')) {
      const nextP = passes.find((p) => p.satId === matchedSat.id && p.aosMs > simTimeMs && p.assigned && !p.conflict);
      const dv = Number((matchedSat.altDragLossKm * 0.56).toFixed(2)) || 0.42;
      return {
        headline: `Station-Keeping Burn Proposal · ${matchedSat.id}`,
        body: `Current drag decay is -${matchedSat.altDragLossKm.toFixed(2)} km. Recommended Δv = ${dv} m/s (~${(
          matchedSat.massKg *
          (1 - Math.exp(-dv / (matchedSat.ispS * 9.80665)))
        ).toFixed(3)} kg propellant; PROP_MASS_KG = ${matchedSat.telemetry.PROP_MASS_KG.toFixed(2)} kg). ${
          nextP
            ? `Tie burn to confirming pass ${nextP.id} (${nextP.stationId}) at ${formatUtcClock(nextP.aosMs)} UTC.`
            : ''
        }`,
        actionLabel: 'Open Maneuver Planner',
        onAction: () => {
          setSelectedSatId(matchedSat.id);
          setActiveModule('maneuvers');
          setAssistantOpen(false);
        },
      };
    }

    // Station passes intent
    const matchedStation = stations.find(
      (st) => q.includes(st.name.toLowerCase()) || q.includes(st.id.toLowerCase())
    );
    if (q.includes('pass') && matchedStation) {
      const nextStPasses = passes
        .filter((p) => p.stationId === matchedStation.id && p.aosMs > simTimeMs && p.assigned)
        .slice(0, 4);
      return {
        headline: `Next Passes over ${matchedStation.name} (${matchedStation.id} · ${matchedStation.status})`,
        body:
          nextStPasses.length > 0
            ? nextStPasses
                .map(
                  (p) =>
                    `${p.id} (${p.satId}) AOS ${formatUtcClock(p.aosMs)} UTC · El ${p.maxElDeg}° (${Math.round(
                      p.durationSec / 60
                    )}m)`
                )
                .join(' | ')
            : `No assigned passes currently scheduled for ${matchedStation.name} (status: ${matchedStation.status}).`,
        actionLabel: 'Open Contact Scheduler',
        onAction: () => {
          setActiveModule('scheduler');
          setAssistantOpen(false);
        },
      };
    }

    // Shift summary intent
    if (q.includes('summar') || q.includes('shift') || q.includes('handoff')) {
      const openA = anomalies.filter((a) => a.state !== 'RESOLVED');
      const downSt = stations.filter((s) => s.status !== 'UP').map((s) => `${s.id} (${s.status})`);
      return {
        headline: `Shift Summary at ${formatCcsdsTimestamp(simTimeMs)}`,
        body: `${satellites.filter((s) => s.mode !== 'SAFE').length}/${satellites.length} satellites available. ${
          openA.length
        } open anomalies (${openA.map((a) => `${a.id}:${a.satId}`).join(', ') || 'none'}). ${
          metrics.autoStepsCount
        } automated steps executed (${metrics.operatorMinutesSaved} op-min saved). Ground issues: ${
          downSt.join(', ') || 'none'
        }.`,
        actionLabel: 'Open Shift Handoff Report',
        onAction: () => {
          setActiveModule('compliance');
          setAssistantOpen(false);
        },
      };
    }

    // Why / anomaly intent
    if (q.includes('why') || q.includes('safe') || q.includes('anomal') || satNumMatch) {
      const satAnom = anomalies.find((a) => a.satId === matchedSat.id);
      if (satAnom) {
        return {
          headline: `${matchedSat.id} Anomaly Triage (${satAnom.id})`,
          body: `${satAnom.title}. Detected via ${satAnom.method} at ${formatUtcClock(
            satAnom.firstSeenMs
          )} UTC. ${satAnom.twinDiffSummary} Top cause: ${satAnom.causes[0]?.label} (${Math.round(
            (satAnom.causes[0]?.probability ?? 0.8) * 100
          )}%). Runbook ${satAnom.runbookId} is ${satAnom.state}.`,
          actionLabel: 'Open Anomaly Center',
          onAction: () => {
            setSelectedSatId(matchedSat.id);
            setActiveModule('anomalies');
            setAssistantOpen(false);
          },
        };
      }
      return {
        headline: `${matchedSat.id} Live Status (${matchedSat.mode} · Health ${matchedSat.health}/100)`,
        body: `EPS_BATT_SOC = ${matchedSat.telemetry.EPS_BATT_SOC.toFixed(1)}% · ADCS_RW2_CURRENT = ${matchedSat.telemetry.ADCS_RW2_CURRENT.toFixed(
          3
        )} A · ADCS_POINT_ERR = ${matchedSat.telemetry.ADCS_POINT_ERR.toFixed(3)}° · PL_QUEUE_GB = ${matchedSat.telemetry.PL_QUEUE_GB.toFixed(
          1
        )} GB · Next AOS ${matchedSat.nextAosStationId ?? '---'} in ${
          matchedSat.nextAosMs ? formatCountdown(matchedSat.nextAosMs - simTimeMs) : '--:--'
        }.`,
        actionLabel: `Inspect ${matchedSat.id} Telemetry`,
        onAction: () => {
          setSelectedSatId(matchedSat.id);
          setActiveModule('satellite');
          setAssistantOpen(false);
        },
      };
    }

    const navHit = moduleMap.find((m) => m.words.some((w) => q.includes(w)));
    if (navHit) {
      return {
        headline: `Navigate to ${navHit.label}`,
        body: `Jump directly to the ${navHit.label} console.`,
        actionLabel: `Open ${navHit.label}`,
        onAction: () => {
          setActiveModule(navHit.id);
          setAssistantOpen(false);
        },
      };
    }

    return {
      headline: 'Offline Deterministic Intent Parser',
      body: 'Try asking: "status of KESTREL-07", "next passes over Svalbard", "plan a station-keeping burn for 09", or "summarize the shift".',
      actionLabel: 'Open Fleet Overview',
      onAction: () => {
        setActiveModule('overview');
        setAssistantOpen(false);
      },
    };
  }, [anomalies, metrics, passes, query, satellites, setActiveModule, setAssistantOpen, setSelectedSatId, simTimeMs, stations]);

  if (!assistantOpen) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-[#05080F]/75 flex items-start justify-center pt-20 px-4"
      onClick={() => setAssistantOpen(false)}
    >
      <div
        className="w-full max-w-xl bg-[#121826] border border-[#2B3A52] rounded-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Ops Assistant"
      >
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-[#1E293B]">
          <Search className="w-4 h-4 text-[#3DD6F5] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask Ops Assistant (e.g. status of KESTREL-07, next passes over Svalbard)..."
            className="flex-1 bg-transparent text-sm text-[#E6EDF6] placeholder:text-[#64748B] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setAssistantOpen(false)}
            className="text-[#8FA0B8] hover:text-[#E6EDF6] p-1"
            aria-label="Close Ops Assistant"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 space-y-3">
          {!response ? (
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-[#8FA0B8]">Quick Queries (100% Offline Deterministic Parser)</div>
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_QUERIES.map((sq) => (
                  <button
                    key={sq}
                    type="button"
                    onClick={() => setQuery(sq)}
                    className="px-2.5 py-1 text-xs font-mono bg-[#0B0F17] hover:bg-[#171F30] border border-[#1E293B] text-[#CBD5E1] rounded"
                  >
                    {sq}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-[#0B0F17] border border-[#1E293B] rounded p-3 space-y-2">
              <div className="text-xs font-semibold text-[#3DD6F5]">{response.headline}</div>
              <div className="text-xs font-mono leading-relaxed text-[#E6EDF6]">{response.body}</div>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={response.onAction}
                  className="px-3 py-1.5 text-xs font-semibold bg-[#3DD6F5] text-[#070B12] rounded inline-flex items-center gap-1.5"
                >
                  <span>{response.actionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="border-t border-[#1E293B] pt-2.5 flex flex-wrap gap-1.5 text-[11px]">
            {(
              [
                ['overview', 'Fleet Overview'],
                ['satellite', 'Satellite Detail'],
                ['scheduler', 'Contact Scheduler'],
                ['anomalies', 'Anomaly Center'],
                ['maneuvers', 'Maneuvers'],
                ['coverage', 'Coverage & Fire'],
                ['scaler', 'Manifest Scaler'],
                ['compliance', 'Handoff Report'],
              ] as Array<[ModuleId, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveModule(id);
                  setAssistantOpen(false);
                }}
                className="px-2 py-1 rounded bg-[#0B0F17] hover:bg-[#171F30] border border-[#1E293B] text-[#94A3B8] hover:text-[#E6EDF6]"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
