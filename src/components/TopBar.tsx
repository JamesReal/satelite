import React from 'react';
import { Pause, Play, Search, AlertTriangle, ShieldAlert, CheckCircle2, Radio } from 'lucide-react';
import { formatUtcClock, getDayOfYear } from '../sim/prng';
import { useVigil } from '../store/useVigilStore';
import type { OperatorMode, ScenarioId, SimSpeed } from '../types/vigil';

const SPEEDS: Array<{ val: SimSpeed; label: string }> = [
  { val: 0, label: 'Pause' },
  { val: 1, label: '1x' },
  { val: 10, label: '10x' },
  { val: 60, label: '60x' },
  { val: 600, label: '600x' },
];

const OPERATOR_MODES: Array<{ val: OperatorMode; label: string }> = [
  { val: 'OBSERVE', label: 'Observe' },
  { val: 'APPROVE', label: 'Approve' },
  { val: 'AUTO_LOW', label: 'Auto-Low' },
];

const SCENARIOS: Array<{ val: ScenarioId; label: string }> = [
  { val: 'rough_shift', label: 'Scenario: Rough Shift (90s Demo)' },
  { val: 'nominal', label: 'Scenario: Nominal Ops' },
  { val: 'rw_friction', label: 'Fault: RW2 Friction Trend' },
  { val: 'battery_fade', label: 'Fault: Battery Eclipse Fade' },
  { val: 'star_tracker', label: 'Fault: Star Tracker Dropout' },
  { val: 'seu_safe_mode', label: 'Fault: SEU Safe Mode Entry' },
  { val: 'cooler_fault', label: 'Fault: IR Cryocooler Drift' },
  { val: 'station_outage', label: 'Fault: Svalbard Station Outage' },
  { val: 'conjunction', label: 'Fault: Close-Approach Conjunction' },
  { val: 'checksum_fail', label: 'Fault: Downlink Checksum Error' },
  { val: 'surprise_me', label: 'Scenario: Surprise Me' },
];

export const TopBar: React.FC = () => {
  const {
    simTimeMs,
    simSpeed,
    setSimSpeed,
    operatorMode,
    setOperatorMode,
    activeScenario,
    loadScenario,
    satellites,
    setActiveModule,
    setAssistantOpen,
  } = useVigil();

  const d = new Date(simTimeMs);
  const doy = String(getDayOfYear(d)).padStart(3, '0');
  const dateStr = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;

  const nominalCnt = satellites.filter((s) => s.mode === 'NOMINAL' || s.mode === 'COMMISSIONING' || s.mode === 'MANEUVER').length;
  const cautionCnt = satellites.filter((s) => s.mode === 'CAUTION').length;
  const warningCnt = satellites.filter((s) => s.mode === 'WARNING').length;
  const safeCnt = satellites.filter((s) => s.mode === 'SAFE').length;

  return (
    <header className="no-print h-12 bg-[#0E131D] border-b border-[#1E293B] px-4 flex items-center justify-between gap-4 shrink-0 overflow-x-auto">
      {/* Brand Mark */}
      <button
        type="button"
        onClick={() => setActiveModule('overview')}
        className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3DD6F5] rounded px-1 py-0.5"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" stroke="#3DD6F5" strokeWidth="1.5" strokeOpacity="0.85" />
          <ellipse cx="12" cy="12" rx="11" ry="4.5" transform="rotate(-28 12 12)" stroke="#3DD6F5" strokeWidth="1.25" />
          <circle cx="12" cy="12" r="2.2" fill="#3DD6F5" />
        </svg>
        <span className="text-[15px] font-semibold tracking-tight text-[#F1F5F9]">Vigil</span>
      </button>

      {/* Center: UTC Clock + Sim Speed + Master Alarm Summary */}
      <div className="flex items-center gap-4 shrink-0">
        <div
          className="font-mono text-xs tabular-nums text-[#E6EDF6] bg-[#121826] border border-[#1E293B] rounded px-2.5 py-1 whitespace-nowrap"
          title="Simulation UTC clock and Day of Year"
        >
          <span className="text-[#8FA0B8] mr-1.5">DOY {doy}</span>
          <span>{dateStr}</span>
          <span className="text-[#3DD6F5] font-semibold ml-1.5">{formatUtcClock(simTimeMs)} UTC</span>
        </div>

        <div className="flex items-center bg-[#121826] border border-[#1E293B] rounded p-0.5" role="group" aria-label="Simulation speed">
          {SPEEDS.map((s) => {
            const active = simSpeed === s.val;
            return (
              <button
                key={s.val}
                type="button"
                onClick={() => setSimSpeed(s.val)}
                className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 ${
                  active
                    ? 'bg-[#3DD6F5]/15 text-[#3DD6F5] font-semibold'
                    : 'text-[#94A3B8] hover:text-[#E6EDF6]'
                }`}
              >
                {s.val === 0 ? <Pause className="w-3 h-3" /> : s.val === 1 ? <Play className="w-3 h-3" /> : null}
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>

        {/* Master Alarm Summary */}
        <button
          type="button"
          onClick={() => setActiveModule('anomalies')}
          className="hidden xl:flex items-center gap-3 text-xs font-mono tabular-nums bg-[#121826] border border-[#1E293B] hover:border-[#2B3A52] rounded px-2.5 py-1 whitespace-nowrap shrink-0 transition-colors"
          title="Open Anomaly Center"
        >
          <span className="flex items-center gap-1 text-[#22C55E]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{nominalCnt} NOM</span>
          </span>
          <span className="text-[#334155]" aria-hidden="true">·</span>
          <span className={`flex items-center gap-1 ${cautionCnt > 0 ? 'text-[#F59E0B] font-semibold' : 'text-[#64748B]'}`}>
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{cautionCnt} CAUT</span>
          </span>
          <span className="text-[#334155]" aria-hidden="true">·</span>
          <span className={`flex items-center gap-1 ${warningCnt > 0 ? 'text-[#EF4444] font-semibold' : 'text-[#64748B]'}`}>
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{warningCnt} WARN</span>
          </span>
          <span className="text-[#334155]" aria-hidden="true">·</span>
          <span className={`flex items-center gap-1 ${safeCnt > 0 ? 'text-[#A855F7] font-semibold' : 'text-[#64748B]'}`}>
            <Radio className="w-3.5 h-3.5" />
            <span>{safeCnt} SAFE</span>
          </span>
        </button>
      </div>

      {/* Right: Operator Mode + Scenario Selector + Cmd+K Assistant */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div
          className="hidden md:flex items-center bg-[#121826] border border-[#1E293B] rounded p-0.5"
          role="group"
          aria-label="Operator automation mode"
          title="Controls how much autonomy Vigil exercises before human approval"
        >
          {OPERATOR_MODES.map((m) => {
            const active = operatorMode === m.val;
            return (
              <button
                key={m.val}
                type="button"
                onClick={() => setOperatorMode(m.val)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1E293B] text-[#3DD6F5]'
                    : 'text-[#94A3B8] hover:text-[#E6EDF6]'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        <label className="sr-only" htmlFor="scenario-select">Scenario</label>
        <select
          id="scenario-select"
          value={activeScenario}
          onChange={(e) => loadScenario(e.target.value as ScenarioId)}
          className="bg-[#121826] border border-[#1E293B] hover:border-[#2B3A52] text-xs text-[#E6EDF6] rounded px-2.5 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3DD6F5] max-w-[220px]"
        >
          {SCENARIOS.map((sc) => (
            <option key={sc.val} value={sc.val}>
              {sc.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setAssistantOpen(true)}
          className="flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium bg-[#121826] hover:bg-[#171F30] border border-[#1E293B] hover:border-[#3DD6F5]/50 text-[#E6EDF6] rounded transition-colors whitespace-nowrap shrink-0"
          title="Open Ops Assistant (Ctrl/Cmd+K)"
        >
          <Search className="w-3.5 h-3.5 text-[#3DD6F5]" />
          <span className="hidden sm:inline">Ops Assistant</span>
          <kbd className="font-mono text-[10px] text-[#8FA0B8] border border-[#2B3A52] rounded px-1">⌘K</kbd>
        </button>
      </div>
    </header>
  );
};
