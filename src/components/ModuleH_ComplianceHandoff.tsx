import React, { useMemo, useState } from 'react';
import { ClipboardCheck, Copy, Printer, CheckCircle2, AlertTriangle } from 'lucide-react';
import { formatCcsdsTimestamp, formatUtcClock } from '../sim/prng';
import { useVigil } from '../store/useVigilStore';

export const ModuleH_ComplianceHandoff: React.FC = () => {
  const {
    satellites,
    stations,
    passes,
    anomalies,
    maneuvers,
    compliance,
    metrics,
    simTimeMs,
    toggleComplianceStatus,
  } = useVigil();

  const [copied, setCopied] = useState(false);
  const [catFilter, setCatFilter] = useState<'ALL' | 'ITU_FCC_RF' | 'DEBRIS_PMD' | 'ANOMALY_REPORTING'>('ALL');

  const filteredCompliance = useMemo(
    () => (catFilter === 'ALL' ? compliance : compliance.filter((c) => c.category === catFilter)),
    [compliance, catFilter]
  );

  const openAnomalies = anomalies.filter((a) => a.state !== 'RESOLVED');
  const resolvedAnomalies = anomalies.filter((a) => a.state === 'RESOLVED');
  const criticalPasses = passes
    .filter((p) => p.assigned && !p.conflict && p.aosMs >= simTimeMs && p.aosMs <= simTimeMs + 12 * 3600 * 1000)
    .slice(0, 8);
  const offlineStations = stations.filter((s) => s.status !== 'UP');

  const markdownSummary = useMemo(() => {
    const lines = [
      `# Vigil Shift Handoff Report`,
      `Generated: ${formatCcsdsTimestamp(simTimeMs)}`,
      `Fleet: ${satellites.length} vehicles (${satellites.filter((s) => s.mode !== 'SAFE').length} available) · Op-Minutes Saved: ${metrics.operatorMinutesSaved} min`,
      ``,
      `## Open Anomalies (${openAnomalies.length})`,
      ...(openAnomalies.length
        ? openAnomalies.map((a) => `- [${a.severity}] ${a.id} ${a.satId}: ${a.title} (${a.state})`)
        : [`- None`]),
      ``,
      `## Resolved / Automated Actions (${resolvedAnomalies.length})`,
      ...(resolvedAnomalies.length
        ? resolvedAnomalies.map((a) => `- ${a.id} ${a.satId}: ${a.title} via ${a.runbookId}`)
        : [`- ${metrics.autoStepsCount} automated runbook steps executed`]),
      ``,
      `## Ground Segment & Maneuvers`,
      ...(offlineStations.length
        ? offlineStations.map((s) => `- Station ${s.id} (${s.name}): ${s.status}`)
        : [`- All 6 ground stations nominal`]),
      ...(maneuvers.length
        ? maneuvers.map((m) => `- Burn ${m.id} (${m.satId}): Δv ${m.deltaVMps.toFixed(2)} m/s (${m.goal})`)
        : [`- No burns executed this shift`]),
      ``,
      `## Next 12h Priority Passes`,
      ...criticalPasses.map(
        (p) => `- ${p.id} | ${p.satId} @ ${p.stationId} | AOS ${formatUtcClock(p.aosMs)} UTC | Max El ${p.maxElDeg}°`
      ),
    ];
    return lines.join('\n');
  }, [criticalPasses, maneuvers, metrics, offlineStations, openAnomalies, resolvedAnomalies, satellites, simTimeMs]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(markdownSummary).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4">
      {/* Shift Handoff Report (Print-ready surface) */}
      <div className="print-surface bg-[#121826] border border-[#1E293B] rounded p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E293B] pb-3">
          <div>
            <h1 className="text-sm font-semibold text-[#E6EDF6] print-surface flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#3DD6F5] no-print" />
              <span>Shift Handoff Report</span>
            </h1>
            <p className="text-xs font-mono text-[#8FA0B8] print-muted mt-0.5">
              {formatCcsdsTimestamp(simTimeMs)} · 15 vehicles monitored · {metrics.operatorMinutesSaved} operator-minutes saved
            </p>
          </div>

          <div className="no-print flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-1.5 text-xs font-medium bg-[#171F30] hover:bg-[#1E293B] border border-[#2B3A52] text-[#E6EDF6] rounded flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5 text-[#3DD6F5]" />
              <span>{copied ? 'Copied Markdown' : 'Copy as Markdown'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 text-xs font-semibold bg-[#3DD6F5] hover:bg-[#5ce0fa] text-[#070B12] rounded flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="space-y-2">
            <div className="font-semibold text-[#E6EDF6] print-surface">Open Anomalies & Pending Approvals</div>
            {openAnomalies.length === 0 ? (
              <div className="text-[#94A3B8] print-muted">No open anomalies at handoff.</div>
            ) : (
              <ul className="space-y-1.5 font-mono">
                {openAnomalies.map((a) => (
                  <li key={a.id} className="bg-[#0B0F17] print-surface border border-[#1E293B] rounded p-2">
                    <span className="text-[#F59E0B] font-semibold">{a.id}</span> · {a.satId} · {a.state}
                    <div className="font-sans text-[#CBD5E1] print-muted mt-0.5">{a.title}</div>
                  </li>
                ))}
              </ul>
            )}

            <div className="font-semibold text-[#E6EDF6] print-surface pt-2">Ground Segment & Maneuver Status</div>
            <div className="bg-[#0B0F17] print-surface border border-[#1E293B] rounded p-2.5 font-mono space-y-1 text-[#CBD5E1] print-muted">
              {offlineStations.length > 0 ? (
                offlineStations.map((s) => (
                  <div key={s.id} className="text-[#EF4444]">
                    Station {s.id} ({s.name}): {s.status}
                  </div>
                ))
              ) : (
                <div>All 6 ground stations nominal.</div>
              )}
              {maneuvers.length > 0 ? (
                maneuvers.map((m) => (
                  <div key={m.id}>
                    Burn {m.id}: {m.satId} Δv {m.deltaVMps.toFixed(2)} m/s ({m.goal})
                  </div>
                ))
              ) : (
                <div>No orbital burns executed during this shift.</div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-[#E6EDF6] print-surface">Next 12h Priority Downlink Passes</div>
            <div className="bg-[#0B0F17] print-surface border border-[#1E293B] rounded divide-y divide-[#1E293B]/60 font-mono text-[11px]">
              {criticalPasses.map((p) => (
                <div key={p.id} className="px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-[#3DD6F5] print-surface font-semibold">{p.id}</span>
                  <span>{p.satId}</span>
                  <span>{p.stationId}</span>
                  <span>{formatUtcClock(p.aosMs)} UTC</span>
                  <span className="text-[#8FA0B8] print-muted">{p.maxElDeg}°</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Regulatory & Licensing Board (Screen Only) */}
      <div className="no-print bg-[#121826] border border-[#1E293B] rounded p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#E6EDF6]">
              Illustrative Regulatory & Orbital-Safety Checklist
            </h2>
            <p className="text-xs text-[#8FA0B8]">
              Demonstration compliance tracker (ITU/FCC RF EIRP limits, 5-year post-mission disposal, anomaly reporting). Click status to toggle review state.
            </p>
          </div>

          <div className="flex items-center bg-[#0B0F17] border border-[#1E293B] rounded p-0.5 text-xs">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'ITU_FCC_RF', label: 'ITU/FCC RF' },
                { id: 'DEBRIS_PMD', label: 'Debris PMD' },
                { id: 'ANOMALY_REPORTING', label: 'Reporting' },
              ] as const
            ).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCatFilter(c.id)}
                className={`px-2.5 py-1 rounded ${
                  catFilter === c.id ? 'bg-[#1E293B] text-[#3DD6F5]' : 'text-[#8FA0B8]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1E293B] text-[#8FA0B8] bg-[#0E131D]">
                <th className="py-2 px-3">Vehicle</th>
                <th className="py-2 px-3">Requirement</th>
                <th className="py-2 px-3">Details</th>
                <th className="py-2 px-3">Due</th>
                <th className="py-2 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]/60">
              {filteredCompliance.slice(0, 24).map((item) => (
                <tr key={item.id} className="hover:bg-[#171F30]/60">
                  <td className="py-1.5 px-3 font-mono text-[#3DD6F5]">{item.satId}</td>
                  <td className="py-1.5 px-3 text-[#E6EDF6] font-medium">{item.title}</td>
                  <td className="py-1.5 px-3 text-[#94A3B8]">{item.detail}</td>
                  <td className="py-1.5 px-3 font-mono tabular-nums text-[#8FA0B8]">{item.dueDate}</td>
                  <td className="py-1.5 px-3">
                    <button
                      type="button"
                      onClick={() => toggleComplianceStatus(item.id)}
                      className={`font-mono text-xs font-semibold flex items-center gap-1 ${
                        item.status === 'GREEN' ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                      }`}
                    >
                      {item.status === 'GREEN' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      <span>{item.status}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
