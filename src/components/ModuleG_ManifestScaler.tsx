import React, { useMemo, useState } from 'react';
import { TrendingUp, ChevronDown, ChevronUp } from 'lucide-react';
import {
  computeScalerMetrics,
  DEFAULT_SCALER_ASSUMPTIONS,
  generateScalerCurve,
} from '../sim/scalerModel';
import { useVigil } from '../store/useVigilStore';

export const ModuleG_ManifestScaler: React.FC = () => {
  const { scalerFleetSize, setScalerFleetSize, scalerMode, setScalerMode, runbooks } = useVigil();
  const [showAssumptions, setShowAssumptions] = useState(false);

  const curve = useMemo(() => generateScalerCurve(DEFAULT_SCALER_ASSUMPTIONS), []);
  const current = useMemo(
    () => computeScalerMetrics(scalerFleetSize, DEFAULT_SCALER_ASSUMPTIONS),
    [scalerFleetSize]
  );

  // SVG Chart dimensions
  const w = 720;
  const h = 250;
  const padL = 48;
  const padR = 24;
  const padT = 18;
  const padB = 34;
  const maxHours = Math.max(...curve.map((p) => p.operatorHoursManual), 40);

  const toX = (sats: number) => padL + ((sats - 3) / 47) * (w - padL - padR);
  const toY = (hrs: number) => h - padB - (hrs / maxHours) * (h - padT - padB);

  const manualPath = curve
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(p.satellites).toFixed(1)},${toY(p.operatorHoursManual).toFixed(1)}`)
    .join(' ');
  const autoPath = curve
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(p.satellites).toFixed(1)},${toY(p.operatorHoursAuto).toFixed(1)}`)
    .join(' ');

  const curX = toX(scalerFleetSize);
  const activeOps = scalerMode === 'automated' ? current.operatorsNeededAuto : current.operatorsNeededManual;
  const activeHours = scalerMode === 'automated' ? current.operatorHoursAuto : current.operatorHoursManual;
  const activeSatsPerOp = scalerMode === 'automated' ? current.satsPerOperatorAuto : current.satsPerOperatorManual;
  const activeAlerts = scalerMode === 'automated' ? current.alertsPerDayAuto : current.alertsPerDayManual;
  const activeMtta = scalerMode === 'automated' ? `${current.mttaAutoMin} min` : `${current.mttaManualMin} min`;

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4">
      {/* Header & Controls */}
      <div className="bg-[#121826] border border-[#1E293B] rounded p-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-sm font-semibold text-[#E6EDF6] flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#3DD6F5]" />
            <span>Manifest Scaler · Team Load vs Constellation Growth</span>
          </h1>
          <p className="text-xs text-[#8FA0B8] mt-0.5">
            Models operator-hours, alert volume, and satellites-per-operator from 3 to 50 vehicles
          </p>
        </div>

        <div className="flex items-center bg-[#0B0F17] border border-[#1E293B] rounded p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setScalerMode('manual')}
            className={`px-3 py-1.5 rounded transition-colors ${
              scalerMode === 'manual' ? 'bg-[#EF4444]/20 text-[#EF4444] font-semibold' : 'text-[#8FA0B8]'
            }`}
          >
            Manual Ops
          </button>
          <button
            type="button"
            onClick={() => setScalerMode('automated')}
            className={`px-3 py-1.5 rounded transition-colors ${
              scalerMode === 'automated' ? 'bg-[#3DD6F5]/20 text-[#3DD6F5] font-semibold' : 'text-[#8FA0B8]'
            }`}
          >
            With Vigil Automation
          </button>
        </div>
      </div>

      {/* Computed Headline Callout */}
      <div className="bg-[#121826] border border-[#3DD6F5]/40 rounded p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-[#8FA0B8]">Computed Shift Staffing Callout</div>
          <div className="text-lg sm:text-xl font-semibold text-[#F1F5F9] mt-0.5 tabular-nums">
            At <span className="font-mono text-[#3DD6F5]">{scalerFleetSize}</span> satellites:{' '}
            <span className="font-mono text-[#EF4444]">{current.operatorsNeededManual}</span> operators manual,{' '}
            <span className="font-mono text-[#22C55E]">{current.operatorsNeededAuto}</span> with Vigil automation.
          </div>
        </div>

        <div className="w-full sm:w-72 space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-[#94A3B8]">Fleet Size</span>
            <span className="font-mono font-semibold text-[#3DD6F5] tabular-nums">{scalerFleetSize} vehicles</span>
          </div>
          <input
            type="range"
            min={3}
            max={50}
            step={1}
            value={scalerFleetSize}
            onChange={(e) => setScalerFleetSize(Number(e.target.value))}
            className="w-full accent-[#3DD6F5]"
          />
          <div className="flex justify-between text-[10px] font-mono text-[#64748B]">
            <span>3 (Protoflight)</span>
            <span>15 (Current)</span>
            <span>50 (Full Build)</span>
          </div>
        </div>
      </div>

      {/* 4 Live Computed KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
          <div className="text-[11px] text-[#8FA0B8]">Operator-Hours / Day</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-[#E6EDF6] mt-0.5">
            {activeHours} h
          </div>
          <div className="text-[11px] font-mono text-[#64748B]">
            {activeOps} FTE shifts (8h/day)
          </div>
        </div>
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
          <div className="text-[11px] text-[#8FA0B8]">Satellites per Operator</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-[#3DD6F5] mt-0.5">
            {activeSatsPerOp} : 1
          </div>
          <div className="text-[11px] font-mono text-[#64748B]">
            Manual: {current.satsPerOperatorManual} : 1
          </div>
        </div>
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
          <div className="text-[11px] text-[#8FA0B8]">Actionable Alerts / Day</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-[#F59E0B] mt-0.5">
            {activeAlerts}
          </div>
          <div className="text-[11px] font-mono text-[#64748B]">
            Manual raw: {current.alertsPerDayManual}/day
          </div>
        </div>
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
          <div className="text-[11px] text-[#8FA0B8]">Mean Time to Acknowledge</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-[#22C55E] mt-0.5">
            {activeMtta}
          </div>
          <div className="text-[11px] font-mono text-[#64748B]">
            Auto-triage runs in 18s
          </div>
        </div>
      </div>

      {/* Scaling Curve Chart */}
      <div className="bg-[#121826] border border-[#1E293B] rounded p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span className="text-xs font-semibold text-[#E6EDF6]">
            Daily Operator-Hours Required (Manual vs Vigil Automation)
          </span>
          <div className="flex items-center gap-4 text-[11px] font-mono">
            <span className="text-[#EF4444]">── Manual Ops</span>
            <span className="text-[#3DD6F5]">── With Vigil Automation</span>
          </div>
        </div>

        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-60 overflow-visible">
          {/* Y grid */}
          {[0, 10, 20, 30, 40, 50].filter((v) => v <= maxHours + 5).map((val) => {
            const y = toY(val);
            return (
              <g key={val}>
                <line x1={padL} x2={w - padR} y1={y} y2={y} stroke="#1E293B" strokeDasharray="3 3" />
                <text x={padL - 8} y={y + 3} textAnchor="end" fill="#64748B" fontSize="10" fontFamily="JetBrains Mono">
                  {val}h
                </text>
              </g>
            );
          })}

          {/* X ticks */}
          {[3, 12, 24, 36, 50].map((s) => {
            const x = toX(s);
            return (
              <g key={s}>
                <line x1={x} x2={x} y1={padT} y2={h - padB} stroke="#1E293B" strokeOpacity="0.5" />
                <text x={x} y={h - 12} textAnchor="middle" fill="#64748B" fontSize="10" fontFamily="JetBrains Mono">
                  {s} sats
                </text>
              </g>
            );
          })}

          {/* Curves */}
          <path d={manualPath} fill="none" stroke="#EF4444" strokeWidth="2.2" />
          <path d={autoPath} fill="none" stroke="#3DD6F5" strokeWidth="2.4" />

          {/* Current Fleet Vertical Cursor */}
          <line x1={curX} x2={curX} y1={padT} y2={h - padB} stroke="#94A3B8" strokeDasharray="4 3" />
          <circle cx={curX} cy={toY(current.operatorHoursManual)} r="4.5" fill="#EF4444" />
          <circle cx={curX} cy={toY(current.operatorHoursAuto)} r="4.5" fill="#3DD6F5" />
        </svg>
      </div>

      {/* Collapsible Transparent Model Assumptions */}
      <div className="bg-[#121826] border border-[#1E293B] rounded overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAssumptions((v) => !v)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-[#E6EDF6] hover:bg-[#171F30] transition-colors"
        >
          <span>Model Assumptions & Per-Runbook Manual Time Benchmarks</span>
          {showAssumptions ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showAssumptions && (
          <div className="p-3.5 border-t border-[#1E293B] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5 font-mono text-[#94A3B8]">
              <div className="font-sans font-semibold text-[#E6EDF6] mb-1">Assumptions (Illustrative Simulation)</div>
              <div>Raw telemetry alerts / sat / day: {DEFAULT_SCALER_ASSUMPTIONS.alertsPerSatPerDay}</div>
              <div>Manual false-positive rate: {(DEFAULT_SCALER_ASSUMPTIONS.falsePositiveRateManual * 100).toFixed(0)}%</div>
              <div>Vigil residual & rule noise filter: {(DEFAULT_SCALER_ASSUMPTIONS.autoFilterEfficiency * 100).toFixed(0)}%</div>
              <div>Manual minutes per alert: {DEFAULT_SCALER_ASSUMPTIONS.manualMinutesPerAlert} min</div>
              <div>Automated human-gate review time: {DEFAULT_SCALER_ASSUMPTIONS.autoMinutesPerAlert} min</div>
              <div>Context-switch penalty: +0.9% per sat above 8 vehicles</div>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold text-[#E6EDF6] mb-1">Per-Runbook Manual Time Saved</div>
              {runbooks.map((rb) => (
                <div key={rb.id} className="flex justify-between font-mono text-[#94A3B8] border-b border-[#1E293B]/60 pb-1">
                  <span>{rb.id} · {rb.title}</span>
                  <span className="text-[#22C55E] shrink-0 ml-2">{rb.manualMinutes} min</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
