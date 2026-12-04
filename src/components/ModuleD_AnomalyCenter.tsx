import React, { useMemo, useState } from 'react';
import {
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Clock,
  Lock,
  Play,
  FileCode2,
  BellRing,
  CalendarPlus,
} from 'lucide-react';
import { validateRunbookYaml } from '../engine/runbooks';
import { formatUtcClock } from '../sim/prng';
import { useVigil } from '../store/useVigilStore';
import type { RunbookStepState } from '../types/vigil';

function stepBadge(state: RunbookStepState): { label: string; color: string } {
  switch (state) {
    case 'DONE':
      return { label: 'DONE', color: 'text-[#22C55E]' };
    case 'BLOCKED':
      return { label: 'BLOCKED', color: 'text-[#EF4444]' };
    case 'AWAITING_APPROVAL':
      return { label: 'AWAITING APPROVAL', color: 'text-[#F59E0B]' };
    case 'EXECUTING':
      return { label: 'EXECUTING', color: 'text-[#3DD6F5]' };
    case 'VERIFYING':
      return { label: 'VERIFYING', color: 'text-[#3DD6F5]' };
    case 'FAILED':
      return { label: 'FAILED', color: 'text-[#EF4444]' };
    case 'CONSTRAINT_CHECK':
      return { label: 'CHECKING', color: 'text-[#94A3B8]' };
    default:
      return { label: 'PENDING', color: 'text-[#64748B]' };
  }
}

export const ModuleD_AnomalyCenter: React.FC = () => {
  const {
    anomalies,
    selectedAnomalyId,
    setSelectedAnomalyId,
    runbooks,
    runbookRuns,
    satellites,
    simTimeMs,
    operatorMode,
    approveRunbookStep,
    rejectRunbookStep,
    rescheduleBlockedStepToNextPass,
    acknowledgeAnomaly,
    updateRunbookYaml,
    injectFault,
  } = useVigil();

  const [showYamlEditor, setShowYamlEditor] = useState(false);

  const activeAnomaly = anomalies.find((a) => a.id === selectedAnomalyId) ?? anomalies[0] ?? null;
  const activeRun = activeAnomaly
    ? runbookRuns.find((r) => r.anomalyId === activeAnomaly.id) ?? null
    : null;
  const activeRunbook = activeRun
    ? runbooks.find((rb) => rb.id === activeRun.runbookId) ?? runbooks[0]
    : runbooks[0];
  const activeSat = activeAnomaly ? satellites.find((s) => s.id === activeAnomaly.satId) : null;

  const yamlValidation = useMemo(() => validateRunbookYaml(activeRunbook.yamlSource), [activeRunbook.yamlSource]);

  const unackAgeMin = activeAnomaly
    ? Math.max(0, Math.round((simTimeMs - activeAnomaly.firstSeenMs) / 60000))
    : 0;

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4">
      {/* Header */}
      <div className="bg-[#121826] border border-[#1E293B] rounded p-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-sm font-semibold text-[#E6EDF6] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#F59E0B]" />
            <span>Anomaly Center & Runbook Automation</span>
          </h1>
          <p className="text-xs text-[#8FA0B8] mt-0.5">
            Mode: <span className="text-[#3DD6F5] font-mono">{operatorMode}</span> · Pipeline: Detect → Residual Correlate → Constraint Check → Human Gate → Verify
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => injectFault('rw_friction', 'KESTREL-07')}
            className="px-2.5 py-1.5 text-xs bg-[#171F30] hover:bg-[#1E293B] border border-[#2B3A52] text-[#E6EDF6] rounded"
          >
            Trigger RW Friction
          </button>
          <button
            type="button"
            onClick={() => injectFault('seu_safe_mode', 'KESTREL-05')}
            className="px-2.5 py-1.5 text-xs bg-[#171F30] hover:bg-[#1E293B] border border-[#2B3A52] text-[#A855F7] rounded"
          >
            Trigger SEU Safe Mode
          </button>
          <button
            type="button"
            onClick={() => setShowYamlEditor((v) => !v)}
            className={`px-2.5 py-1.5 text-xs rounded border flex items-center gap-1.5 ${
              showYamlEditor
                ? 'bg-[#3DD6F5]/15 border-[#3DD6F5]/40 text-[#3DD6F5]'
                : 'bg-[#0B0F17] border-[#1E293B] text-[#94A3B8] hover:text-[#E6EDF6]'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>{showYamlEditor ? 'Hide Runbook YAML' : 'Edit Runbook YAML'}</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Queue + Triage + Runbook Execution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Left: Anomaly Queue */}
        <div className="lg:col-span-4 bg-[#121826] border border-[#1E293B] rounded flex flex-col">
          <div className="px-3 py-2 border-b border-[#1E293B] flex items-center justify-between">
            <span className="text-xs font-semibold text-[#E6EDF6]">Anomaly Queue ({anomalies.length})</span>
            <span className="text-[11px] font-mono text-[#8FA0B8]">J / K to cycle</span>
          </div>

          {anomalies.length === 0 ? (
            <div className="p-4 text-xs text-[#8FA0B8] space-y-2">
              <div>No active anomalies detected yet.</div>
              <div className="text-[#64748B]">
                In Rough Shift (60x), KESTREL-07 develops a reaction-wheel residual within ~10s, or inject any fault above.
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#1E293B]/70 max-h-[480px] overflow-y-auto">
              {anomalies.map((a) => {
                const isSel = activeAnomaly?.id === a.id;
                const sevCol = a.severity === 'WARNING' ? 'text-[#EF4444]' : 'text-[#F59E0B]';
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedAnomalyId(a.id)}
                    className={`w-full text-left p-3 transition-colors ${
                      isSel ? 'bg-[#172133]' : 'hover:bg-[#151D2D]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="font-semibold text-[#E6EDF6]">
                        {a.id} · {a.satId}
                      </span>
                      <span className={`${sevCol} font-semibold`}>{a.severity}</span>
                    </div>
                    <div className="text-xs text-[#CBD5E1] mt-1 font-medium">{a.title}</div>
                    <div className="text-[11px] font-mono text-[#8FA0B8] mt-1.5 flex items-center justify-between">
                      <span>{a.method} · {(a.confidence * 100).toFixed(0)}% conf</span>
                      <span className={a.state === 'RESOLVED' ? 'text-[#22C55E]' : a.state === 'BLOCKED' ? 'text-[#EF4444]' : 'text-[#3DD6F5]'}>
                        {a.state}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Triage + Runbook Execution */}
        <div className="lg:col-span-8 space-y-3">
          {!activeAnomaly ? (
            <div className="bg-[#121826] border border-[#1E293B] rounded p-6 text-center text-xs text-[#8FA0B8]">
              Select or inject an anomaly to inspect probable causes, digital-twin residuals, constraint checks, and runbook execution.
            </div>
          ) : (
            <>
              {/* Triage & Probable Cause Card */}
              <div className="bg-[#121826] border border-[#1E293B] rounded p-3.5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-mono">
                      <span className="text-[#3DD6F5] font-semibold">{activeAnomaly.id}</span>
                      <span className="text-[#64748B]">·</span>
                      <span className="text-[#E6EDF6] font-semibold">{activeAnomaly.satId}</span>
                      <span className="text-[#64748B]">·</span>
                      <span className="text-[#8FA0B8]">First seen {formatUtcClock(activeAnomaly.firstSeenMs)} UTC</span>
                    </div>
                    <h2 className="text-sm font-semibold text-[#F1F5F9] mt-1">{activeAnomaly.title}</h2>
                  </div>

                  {activeAnomaly.acknowledgedMs === null ? (
                    <button
                      type="button"
                      onClick={() => acknowledgeAnomaly(activeAnomaly.id)}
                      className="px-3 py-1 text-xs font-medium bg-[#171F30] hover:bg-[#1E293B] border border-[#2B3A52] text-[#E6EDF6] rounded"
                    >
                      Acknowledge
                    </button>
                  ) : (
                    <span className="text-xs font-mono text-[#22C55E]">
                      ● Ack {formatUtcClock(activeAnomaly.acknowledgedMs)} UTC
                    </span>
                  )}
                </div>

                {/* What changed vs Digital Twin */}
                <div className="bg-[#0B0F17] border border-[#1E293B] rounded px-3 py-2 text-xs font-mono text-[#CBD5E1]">
                  <span className="text-[#8FA0B8] mr-2">Twin Diff:</span>
                  {activeAnomaly.twinDiffSummary}
                </div>

                {/* Correlated Mnemonic Timeline vs Digital Twin */}
                {activeSat && activeSat.history.length > 2 && (
                  <div className="bg-[#0B0F17] border border-[#1E293B] rounded p-2.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#8FA0B8] mb-1">
                      <span>Correlated Channel: {activeAnomaly.mnemonic} (Solid = Measured · Dashed = Digital Twin)</span>
                      <span className="text-[#3DD6F5]">
                        {activeSat.history.length} samples
                      </span>
                    </div>
                    {(() => {
                      const key = activeAnomaly.mnemonic as keyof typeof activeSat.telemetry;
                      const meas = activeSat.history.map((h) => Number(h[key] ?? 0));
                      const twin = activeSat.twinHistory.map((h) => Number(h[key] ?? 0));
                      const all = [...meas, ...twin];
                      const lo = Math.min(...all) - 0.05;
                      const hi = Math.max(...all) + 0.05;
                      const span = hi - lo || 1;
                      const w = 520;
                      const h = 64;
                      const toPts = (arr: number[]) =>
                        arr
                          .map((v, i) => {
                            const x = 6 + (i / Math.max(1, arr.length - 1)) * (w - 12);
                            const y = h - 6 - ((v - lo) / span) * (h - 12);
                            return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
                          })
                          .join(' ');
                      return (
                        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-16">
                          <path d={toPts(twin)} fill="none" stroke="#64748B" strokeWidth="1.5" strokeDasharray="4 3" />
                          <path d={toPts(meas)} fill="none" stroke="#F59E0B" strokeWidth="2" />
                        </svg>
                      );
                    })()}
                  </div>
                )}

                {/* Correlated Probable Cause Ranking */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#E6EDF6]">Probable-Cause Ranking</div>
                    {activeAnomaly.causes.map((c) => (
                      <div key={c.cause} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#CBD5E1]">{c.label}</span>
                          <span className="font-mono tabular-nums text-[#3DD6F5] font-semibold">
                            {Math.round(c.probability * 100)}%
                          </span>
                        </div>
                        <div className="h-1.5 bg-[#0B0F17] rounded overflow-hidden">
                          <div
                            className="h-full bg-[#3DD6F5]"
                            style={{ width: `${Math.round(c.probability * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Escalation Timeline Card */}
                  <div className="bg-[#0B0F17] border border-[#1E293B] rounded p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#E6EDF6] flex items-center gap-1.5">
                        <BellRing className="w-3.5 h-3.5 text-[#F59E0B]" />
                        Automated On-Call Escalation
                      </span>
                      <span className="font-mono text-[11px] text-[#8FA0B8]">Age {unackAgeMin}m</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono">
                      {[
                        { lvl: 1, label: 'L1 Primary (+8m)', role: 'On-Call Ops' },
                        { lvl: 2, label: 'L2 Lead (+16m)', role: 'ADCS / EPS' },
                        { lvl: 3, label: 'L3 Mgr (+24m)', role: 'Flight Dir' },
                      ].map((tier) => {
                        const active = activeAnomaly.escalationLevel >= tier.lvl;
                        return (
                          <div
                            key={tier.lvl}
                            className={`p-1.5 rounded border ${
                              active
                                ? 'bg-[#EF4444]/15 border-[#EF4444]/40 text-[#EF4444]'
                                : 'bg-[#121826] border-[#1E293B] text-[#64748B]'
                            }`}
                          >
                            <div className="font-semibold">{tier.label}</div>
                            <div>{tier.role}</div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="text-[11px] text-[#8FA0B8]">
                      {activeAnomaly.escalationLevel > 0
                        ? `Simulated Slack/Pager card dispatched to Level ${activeAnomaly.escalationLevel} responder.`
                        : activeAnomaly.acknowledgedMs
                        ? 'Escalation timer disarmed upon operator acknowledgment.'
                        : 'Timer armed for unacknowledged WARNING alerts.'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Runbook Execution & Constraint Checker Panel */}
              {activeRun && (
                <div className="bg-[#121826] border border-[#1E293B] rounded p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-mono text-[#3DD6F5]">
                        Runbook {activeRunbook.id} · Run {activeRun.id}
                      </div>
                      <div className="text-sm font-semibold text-[#E6EDF6]">{activeRunbook.title}</div>
                    </div>
                    <div className="text-xs font-mono text-[#8FA0B8]">
                      Risk: <span className="text-[#F59E0B]">{activeRunbook.risk.toUpperCase()}</span> · Manual Est:{' '}
                      {activeRunbook.manualMinutes} min
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {activeRunbook.steps.map((stepDef, idx) => {
                      const runtime = activeRun.steps[idx];
                      const badge = stepBadge(runtime.state);
                      return (
                        <div
                          key={stepDef.id}
                          className="bg-[#0B0F17] border border-[#1E293B] rounded p-3 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono text-[#64748B]">[{stepDef.id}]</span>
                              <span className="font-semibold text-[#E6EDF6]">{stepDef.label}</span>
                              <span className="font-mono text-[11px] text-[#8FA0B8]">({stepDef.action})</span>
                            </div>
                            <span className={`font-mono text-xs font-semibold ${badge.color}`}>
                              {badge.label}
                            </span>
                          </div>

                          <div className="text-[11px] font-mono text-[#94A3B8]">
                            Expected: {stepDef.expectedResponse} · Rollback: {stepDef.rollback}
                          </div>

                          {/* Pre-Upload Constraint Checklist */}
                          {runtime.constraints.length > 0 && (
                            <div className="border-t border-[#1E293B] pt-2 space-y-1">
                              <div className="text-[11px] font-medium text-[#8FA0B8]">
                                Pre-Upload Command Constraint Check:
                              </div>
                              {runtime.constraints.map((c) => (
                                <div key={c.id} className="flex items-start gap-2 text-xs">
                                  {c.passed ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E] shrink-0 mt-0.5" />
                                  ) : (
                                    <XCircle className="w-3.5 h-3.5 text-[#EF4444] shrink-0 mt-0.5" />
                                  )}
                                  <div>
                                    <span className={c.passed ? 'text-[#CBD5E1]' : 'text-[#EF4444] font-semibold'}>
                                      {c.label}:
                                    </span>{' '}
                                    <span className="text-[#94A3B8]">{c.detail}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Action Gates */}
                          {runtime.state === 'BLOCKED' && (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E293B]">
                              <span className="text-xs text-[#EF4444] flex items-center gap-1.5">
                                <Lock className="w-3.5 h-3.5" />
                                Command upload blocked by safety constraint.
                              </span>
                              <button
                                type="button"
                                onClick={() => rescheduleBlockedStepToNextPass(activeRun.id, stepDef.id)}
                                className="px-3 py-1.5 text-xs font-semibold bg-[#3DD6F5]/15 hover:bg-[#3DD6F5]/25 border border-[#3DD6F5]/45 text-[#3DD6F5] rounded flex items-center gap-1.5"
                              >
                                <CalendarPlus className="w-3.5 h-3.5" />
                                <span>Queue for Next Confirming Pass</span>
                              </button>
                            </div>
                          )}

                          {runtime.state === 'AWAITING_APPROVAL' && (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E293B]">
                              <span className="text-xs text-[#F59E0B] flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5" />
                                {runtime.note} (Shortcut: press A)
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => rejectRunbookStep(activeRun.id, stepDef.id)}
                                  className="px-3 py-1.5 text-xs bg-[#171F30] hover:bg-[#1E293B] border border-[#2B3A52] text-[#EF4444] rounded"
                                >
                                  Reject
                                </button>
                                <button
                                  type="button"
                                  onClick={() => approveRunbookStep(activeRun.id, stepDef.id)}
                                  className="px-3.5 py-1.5 text-xs font-semibold bg-[#22C55E] hover:bg-[#16a34a] text-[#070B12] rounded flex items-center gap-1.5"
                                >
                                  <Play className="w-3.5 h-3.5" />
                                  <span>Approve & Upload</span>
                                </button>
                              </div>
                            </div>
                          )}

                          {(runtime.state === 'EXECUTING' || runtime.state === 'VERIFYING') && (
                            <div className="text-xs font-mono text-[#3DD6F5] pt-1">{runtime.note}</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeSat && (
                <div className="text-[11px] font-mono text-[#64748B]">
                  Live {activeSat.id} readback: RW2_CURRENT={activeSat.telemetry.ADCS_RW2_CURRENT.toFixed(3)}A · POINT_ERR={activeSat.telemetry.ADCS_POINT_ERR.toFixed(3)}° · SOC={activeSat.telemetry.EPS_BATT_SOC.toFixed(1)}%
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* YAML Runbook Editor + Live Flow Diagram */}
      {showYamlEditor && (
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#E6EDF6]">
              Runbook YAML Editor & Live Flow Diagram ({activeRunbook.id})
            </span>
            <span className={`text-xs font-mono ${yamlValidation.valid ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
              {yamlValidation.valid ? '● YAML Validated' : `✖ ${yamlValidation.error}`}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <textarea
              value={activeRunbook.yamlSource}
              onChange={(e) => updateRunbookYaml(activeRunbook.id, e.target.value)}
              spellCheck={false}
              className="w-full h-64 bg-[#090D14] border border-[#1E293B] rounded p-3 font-mono text-xs text-[#E6EDF6] focus:outline-none focus:border-[#3DD6F5]"
            />

            <div className="bg-[#090D14] border border-[#1E293B] rounded p-3 overflow-y-auto h-64">
              <div className="text-[11px] font-mono text-[#8FA0B8] mb-2">Parsed Execution Graph</div>
              {yamlValidation.valid && yamlValidation.parsed ? (
                <div className="space-y-2">
                  {yamlValidation.parsed.steps.map((s, idx) => (
                    <div key={s.id} className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded bg-[#171F30] border border-[#2B3A52] flex items-center justify-center font-mono text-[11px] text-[#3DD6F5] shrink-0">
                        {idx + 1}
                      </div>
                      <div className="flex-1 bg-[#121826] border border-[#1E293B] rounded px-2.5 py-1.5 text-xs">
                        <div className="font-mono font-semibold text-[#E6EDF6]">{s.action}</div>
                        <div className="text-[11px] font-mono text-[#8FA0B8]">
                          risk: {s.risk || 'medium'} · constraints: {(s.constraints || []).join(', ') || 'none'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-[#EF4444]">Fix YAML syntax to render flow diagram.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
