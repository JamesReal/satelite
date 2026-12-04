import React, { useMemo, useState } from 'react';
import { Navigation, ShieldAlert, Flame, CheckCircle2 } from 'lucide-react';
import { formatCountdown, formatUtcClock } from '../sim/prng';
import { useVigil } from '../store/useVigilStore';

const G0 = 9.80665;

export const ModuleE_ManeuverPlanner: React.FC = () => {
  const {
    satellites,
    selectedSatId,
    setSelectedSatId,
    passes,
    conjunctions,
    maneuvers,
    simTimeMs,
    executeManeuverPlan,
  } = useVigil();

  const [goal, setGoal] = useState<'station_keeping' | 'phasing' | 'collision_avoidance'>('station_keeping');
  const [deltaVMps, setDeltaVMps] = useState<number>(0.42);
  const [pcThresholdExp, setPcThresholdExp] = useState<number>(-4); // 10^-4

  const sat = satellites.find((s) => s.id === selectedSatId) ?? satellites[0];

  // Tsiolkovsky rocket equation & thruster burn duration
  const ve = sat.ispS * G0;
  const propellantKg = Number((sat.massKg * (1 - Math.exp(-deltaVMps / ve))).toFixed(4));
  const burnDurationSec = Number(((propellantKg * ve) / sat.thrusterN).toFixed(1));
  const postBurnPropKg = Math.max(0, sat.propellantKg - propellantKg);
  const trackShiftKmPerDay = Number((deltaVMps * 12.8).toFixed(1));

  // Tie burn window to a confirming pass
  const confirmingPass = useMemo(() => {
    return (
      passes.find((p) => p.satId === sat.id && p.aosMs > simTimeMs + 10 * 60000 && p.assigned && !p.conflict) ??
      passes.find((p) => p.satId === sat.id && p.aosMs > simTimeMs) ??
      null
    );
  }, [passes, sat.id, simTimeMs]);

  const burnTimeMs = confirmingPass ? confirmingPass.aosMs - 4 * 60000 : simTimeMs + 25 * 60000;
  const pcThreshold = Math.pow(10, pcThresholdExp);

  // Propellant budget breakdown
  const pmdReserveKg = 0.65;
  const usableMarginKg = Math.max(0, sat.propellantKg - pmdReserveKg);
  const annualStationKeepKg = 0.42;
  const projectedLifeYears = Number((usableMarginKg / annualStationKeepKg).toFixed(1));

  const handleGoalChange = (g: 'station_keeping' | 'phasing' | 'collision_avoidance') => {
    setGoal(g);
    if (g === 'station_keeping') setDeltaVMps(0.42);
    else if (g === 'phasing') setDeltaVMps(1.15);
    else setDeltaVMps(0.68);
  };

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4">
      <div className="bg-[#121826] border border-[#1E293B] rounded p-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-sm font-semibold text-[#E6EDF6] flex items-center gap-2">
            <Navigation className="w-4 h-4 text-[#3DD6F5]" />
            <span>Maneuver Planner & Conjunction Screening</span>
          </h1>
          <p className="text-xs text-[#8FA0B8] mt-0.5">
            Tsiolkovsky propellant sizing, pass-locked burn windows, and orbital collision screening
          </p>
        </div>

        <select
          aria-label="Target satellite for maneuver"
          value={sat.id}
          onChange={(e) => setSelectedSatId(e.target.value)}
          className="bg-[#0B0F17] border border-[#2B3A52] rounded px-2.5 py-1.5 font-mono text-xs text-[#3DD6F5]"
        >
          {satellites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.id} (Drag -{s.altDragLossKm.toFixed(2)} km)
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Left: Burn Designer */}
        <div className="lg:col-span-7 bg-[#121826] border border-[#1E293B] rounded p-3.5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#E6EDF6]">Maneuver Goal</span>
            <div className="flex items-center bg-[#0B0F17] border border-[#1E293B] rounded p-0.5 text-xs">
              {(
                [
                  { id: 'station_keeping', label: 'Station-Keeping' },
                  { id: 'phasing', label: 'Plane Phasing' },
                  { id: 'collision_avoidance', label: 'Collision Avoidance' },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => handleGoalChange(g.id)}
                  className={`px-2.5 py-1 rounded transition-colors ${
                    goal === g.id ? 'bg-[#1E293B] text-[#3DD6F5]' : 'text-[#8FA0B8] hover:text-[#E6EDF6]'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums">
            <div className="bg-[#0B0F17] border border-[#1E293B] rounded p-2.5">
              <div className="text-[11px] font-sans text-[#8FA0B8]">Current Alt</div>
              <div className="text-sm font-semibold text-[#E6EDF6] mt-0.5">
                {(600 - sat.altDragLossKm).toFixed(2)} km
              </div>
            </div>
            <div className="bg-[#0B0F17] border border-[#1E293B] rounded p-2.5">
              <div className="text-[11px] font-sans text-[#8FA0B8]">Target Alt</div>
              <div className="text-sm font-semibold text-[#3DD6F5] mt-0.5">600.00 km</div>
            </div>
            <div className="bg-[#0B0F17] border border-[#1E293B] rounded p-2.5">
              <div className="text-[11px] font-sans text-[#8FA0B8]">Burn Duration</div>
              <div className="text-sm font-semibold text-[#E6EDF6] mt-0.5">{burnDurationSec} s</div>
            </div>
            <div className="bg-[#0B0F17] border border-[#1E293B] rounded p-2.5">
              <div className="text-[11px] font-sans text-[#8FA0B8]">Track Shift</div>
              <div className="text-sm font-semibold text-[#E6EDF6] mt-0.5">+{trackShiftKmPerDay} km/d</div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-[#94A3B8]">Commanded Δv Magnitude</span>
              <span className="font-mono font-semibold text-[#3DD6F5] tabular-nums">{deltaVMps.toFixed(2)} m/s</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={2.5}
              step={0.05}
              value={deltaVMps}
              onChange={(e) => setDeltaVMps(Number(e.target.value))}
              className="w-full accent-[#3DD6F5]"
            />
            <div className="flex justify-between text-[11px] font-mono text-[#64748B]">
              <span>0.10 m/s</span>
              <span>Propellant req: {propellantKg.toFixed(4)} kg (Isp {sat.ispS} s, F={sat.thrusterN} N)</span>
              <span>2.50 m/s</span>
            </div>
          </div>

          {/* Recommended Burn Window Tied to Contact */}
          <div className="bg-[#0B0F17] border border-[#1E293B] rounded p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 text-xs">
              <div className="text-[#E6EDF6] font-medium">
                Recommended Burn Epoch: <span className="font-mono text-[#3DD6F5]">{formatUtcClock(burnTimeMs)} UTC</span>
              </div>
              <div className="text-[#8FA0B8] font-mono text-[11px]">
                {confirmingPass
                  ? `Constraint satisfied: Burn precedes confirming pass ${confirmingPass.id} (${confirmingPass.stationId}) by 4 min.`
                  : 'Waiting for next confirming pass window.'}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                executeManeuverPlan({
                  satId: sat.id,
                  goal,
                  deltaVMps,
                  burnDurationSec,
                  propellantKg,
                  burnTimeMs,
                  confirmingPassId: confirmingPass?.id ?? null,
                })
              }
              className="px-3.5 py-1.5 text-xs font-semibold bg-[#3DD6F5] hover:bg-[#5ce0fa] text-[#070B12] rounded flex items-center gap-1.5 whitespace-nowrap"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Upload Burn Sequence</span>
            </button>
          </div>

          {/* Propellant Budget Bar */}
          <div className="border-t border-[#1E293B] pt-3 space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-[#E6EDF6] font-medium">Propellant Budget & Projected Lifetime</span>
              <span className="font-mono tabular-nums text-[#22C55E]">
                {postBurnPropKg.toFixed(2)} kg post-burn · ~{projectedLifeYears} yr margin
              </span>
            </div>
            <div className="h-3 bg-[#0B0F17] border border-[#1E293B] rounded overflow-hidden flex">
              <div
                className="bg-[#64748B]"
                style={{ width: `${(pmdReserveKg / sat.initialPropellantKg) * 100}%` }}
                title="5-Yr Post-Mission Disposal Reserve (0.65 kg)"
              />
              <div
                className="bg-[#22C55E]"
                style={{ width: `${Math.max(0, (usableMarginKg / sat.initialPropellantKg) * 100)}%` }}
                title="Usable Station-Keeping Margin"
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono text-[#8FA0B8]">
              <span>■ PMD De-Orbit Reserve ({pmdReserveKg} kg)</span>
              <span>■ Station-Keeping Margin ({usableMarginKg.toFixed(2)} kg)</span>
            </div>
          </div>
        </div>

        {/* Right: Conjunction Screening */}
        <div className="lg:col-span-5 bg-[#121826] border border-[#1E293B] rounded p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#E6EDF6] flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-[#F59E0B]" />
              <span>Conjunction Screening (CDMs)</span>
            </span>
            <span className="font-mono text-[11px] text-[#3DD6F5]">Threshold Pc ≥ {pcThreshold.toExponential(0)}</span>
          </div>

          <div className="space-y-1">
            <input
              type="range"
              min={-5}
              max={-3}
              step={0.5}
              value={pcThresholdExp}
              onChange={(e) => setPcThresholdExp(Number(e.target.value))}
              className="w-full accent-[#F59E0B]"
            />
            <div className="flex justify-between text-[10px] font-mono text-[#64748B]">
              <span>1e-5 (Conservative)</span>
              <span>1e-4 (Standard)</span>
              <span>1e-3 (Urgent)</span>
            </div>
          </div>

          <div className="space-y-2.5">
            {conjunctions.map((c) => {
              const exceeds = c.status !== 'MITIGATED' && c.pc >= pcThreshold;
              return (
                <div key={c.id} className="bg-[#0B0F17] border border-[#1E293B] rounded p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-[#3DD6F5] font-semibold">{c.id} · {c.satId}</span>
                    <span
                      className={
                        c.status === 'MITIGATED'
                          ? 'text-[#22C55E] font-semibold'
                          : exceeds
                          ? 'text-[#EF4444] font-semibold'
                          : 'text-[#94A3B8]'
                      }
                    >
                      {c.status === 'MITIGATED' ? 'MITIGATED' : exceeds ? 'MANEUVER REC.' : 'MONITOR'}
                    </span>
                  </div>
                  <div className="text-xs text-[#E6EDF6]">{c.objectName}</div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums text-[#94A3B8]">
                    <div>TCA: {formatCountdown(c.tcaMs - simTimeMs)}</div>
                    <div>Miss: {c.missDistanceKm.toFixed(2)} km</div>
                    <div>Pc: {c.pc.toExponential(1)}</div>
                  </div>
                  {exceeds && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSatId(c.satId);
                        handleGoalChange('collision_avoidance');
                      }}
                      className="mt-1 px-2.5 py-1 text-[11px] font-medium bg-[#EF4444]/15 hover:bg-[#EF4444]/25 border border-[#EF4444]/40 text-[#EF4444] rounded"
                    >
                      Load Avoidance Burn for {c.satId}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {maneuvers.length > 0 && (
            <div className="border-t border-[#1E293B] pt-2.5 space-y-1.5">
              <div className="text-xs font-semibold text-[#E6EDF6]">Uploaded Maneuvers</div>
              {maneuvers.map((m) => (
                <div key={m.id} className="text-[11px] font-mono text-[#22C55E] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {m.id} · {m.satId} · Δv {m.deltaVMps.toFixed(2)} m/s ({m.goal.replace(/_/g, ' ')})
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
