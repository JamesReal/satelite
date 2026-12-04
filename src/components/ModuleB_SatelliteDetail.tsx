import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, Cpu, BatteryCharging, Thermometer, Compass, Flame, Radio, Camera } from 'lucide-react';
import { evaluateMnemonicStatus } from '../engine/detect';
import { MNEMONIC_DEFS } from '../sim/fleetData';
import { formatAge, formatCountdown } from '../sim/prng';
import { useVigil } from '../store/useVigilStore';
import type { SubsystemKey, TelemetrySample } from '../types/vigil';

const SparklineChart: React.FC<{
  measured: number[];
  twin: number[];
  showTwin: boolean;
  yellowHigh?: number;
  yellowLow?: number;
  redHigh?: number;
  redLow?: number;
  color?: string;
}> = ({ measured, twin, showTwin, yellowHigh, yellowLow, redHigh, redLow, color = '#3DD6F5' }) => {
  const w = 220;
  const h = 58;
  const pad = 4;

  const allVals = [
    ...measured,
    ...(showTwin ? twin : []),
    ...(yellowHigh !== undefined ? [yellowHigh] : []),
    ...(yellowLow !== undefined ? [yellowLow] : []),
  ];
  const minV = Math.min(...allVals);
  const maxV = Math.max(...allVals);
  const span = Math.max(0.001, maxV - minV);
  const lo = minV - span * 0.12;
  const hi = maxV + span * 0.12;
  const fullSpan = hi - lo || 1;

  const toY = (v: number) => h - pad - ((v - lo) / fullSpan) * (h - pad * 2);
  const toPath = (arr: number[]) =>
    arr
      .map((v, i) => {
        const x = pad + (i / Math.max(1, arr.length - 1)) * (w - pad * 2);
        const y = toY(v);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-14 overflow-visible" aria-hidden="true">
      {yellowHigh !== undefined && yellowHigh <= hi && yellowHigh >= lo && (
        <line x1={pad} x2={w - pad} y1={toY(yellowHigh)} y2={toY(yellowHigh)} stroke="#F59E0B" strokeWidth="1" strokeDasharray="3 3" strokeOpacity="0.55" />
      )}
      {yellowLow !== undefined && yellowLow <= hi && yellowLow >= lo && (
        <line x1={pad} x2={w - pad} y1={toY(yellowLow)} y2={toY(yellowLow)} stroke="#F59E0B" strokeWidth="1" strokeDasharray="3 3" strokeOpacity="0.55" />
      )}
      {redHigh !== undefined && redHigh <= hi && redHigh >= lo && (
        <line x1={pad} x2={w - pad} y1={toY(redHigh)} y2={toY(redHigh)} stroke="#EF4444" strokeWidth="1" strokeDasharray="2 2" strokeOpacity="0.7" />
      )}
      {redLow !== undefined && redLow <= hi && redLow >= lo && (
        <line x1={pad} x2={w - pad} y1={toY(redLow)} y2={toY(redLow)} stroke="#EF4444" strokeWidth="1" strokeDasharray="2 2" strokeOpacity="0.7" />
      )}

      {showTwin && twin.length > 1 && (
        <path d={toPath(twin)} fill="none" stroke="#94A3B8" strokeWidth="1.4" strokeDasharray="4 3" />
      )}
      {measured.length > 1 && (
        <path d={toPath(measured)} fill="none" stroke={color} strokeWidth="1.8" />
      )}
    </svg>
  );
};

export const ModuleB_SatelliteDetail: React.FC = () => {
  const { satellites, selectedSatId, setSelectedSatId, simTimeMs, injectFault } = useVigil();
  const [showTwin, setShowTwin] = useState(true);
  const [subFilter, setSubFilter] = useState<'ALL' | SubsystemKey>('ALL');

  const sat = satellites.find((s) => s.id === selectedSatId) ?? satellites[0];
  const t = sat.telemetry;
  const tw = sat.twin;

  const series = (key: keyof TelemetrySample) => sat.history.map((h) => h[key] as number);
  const twinSeries = (key: keyof TelemetrySample) => sat.twinHistory.map((h) => h[key] as number);

  const filteredMnemonics = useMemo(() => {
    if (subFilter === 'ALL') return MNEMONIC_DEFS;
    return MNEMONIC_DEFS.filter((m) => m.subsystem === subFilter);
  }, [subFilter]);

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4">
      {/* Vehicle Header Bar */}
      <div className="bg-[#121826] border border-[#1E293B] rounded p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <select
            aria-label="Select satellite"
            value={sat.id}
            onChange={(e) => setSelectedSatId(e.target.value)}
            className="bg-[#0B0F17] border border-[#2B3A52] rounded px-2.5 py-1.5 font-mono text-xs font-semibold text-[#3DD6F5]"
          >
            {satellites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id} ({s.mode})
              </option>
            ))}
          </select>

          <div className="text-xs text-[#94A3B8] flex items-center gap-2 flex-wrap">
            <span>{sat.roleLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Plane {sat.plane}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Alt {sat.position.altKm.toFixed(1)} km</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Health {sat.health}/100</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {sat.inContactStationId ? `IN PASS (${sat.inContactStationId})` : `Last contact ${formatAge(simTimeMs - sat.lastContactMs)}`}
            </span>
            {sat.nextAosMs && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-[#3DD6F5]">
                  Next AOS {sat.nextAosStationId} {formatCountdown(sat.nextAosMs - simTimeMs)}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowTwin((v) => !v)}
            className={`px-3 py-1.5 text-xs font-medium rounded border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              showTwin
                ? 'bg-[#3DD6F5]/15 border-[#3DD6F5]/40 text-[#3DD6F5]'
                : 'bg-[#0B0F17] border-[#1E293B] text-[#94A3B8]'
            }`}
          >
            {showTwin ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>Digital Twin Overlay</span>
          </button>

          <button
            type="button"
            onClick={() => injectFault('rw_friction', sat.id)}
            className="px-2.5 py-1.5 text-xs bg-[#171F30] hover:bg-[#1E293B] border border-[#2B3A52] text-[#F59E0B] rounded whitespace-nowrap"
          >
            Inject RW Drift
          </button>
        </div>
      </div>

      {/* 7 Subsystem Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Power */}
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-[#E6EDF6] flex items-center gap-1.5">
              <BatteryCharging className="w-3.5 h-3.5 text-[#3DD6F5]" /> Power (EPS)
            </span>
            <span className="font-mono text-[11px] text-[#8FA0B8]">{t.EPS_ECLIPSE ? 'UMBRA' : 'SUNLIT'}</span>
          </div>
          <div className="flex items-baseline justify-between mb-1">
            <span className="text-xl font-mono font-semibold tabular-nums text-[#E6EDF6]">
              {t.EPS_BATT_SOC.toFixed(1)} <span className="text-xs text-[#8FA0B8]">% SoC</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
              {t.EPS_BUS_V.toFixed(2)} V · {t.EPS_SA_CURR.toFixed(2)} A
            </span>
          </div>
          <SparklineChart measured={series('EPS_BATT_SOC')} twin={twinSeries('EPS_BATT_SOC')} showTwin={showTwin} yellowLow={38} redLow={25} />
        </div>

        {/* Thermal */}
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-[#E6EDF6] flex items-center gap-1.5">
              <Thermometer className="w-3.5 h-3.5 text-[#3DD6F5]" /> Thermal
            </span>
            <span className="font-mono text-[11px] text-[#8FA0B8]">Batt {t.THM_BATT_TEMP.toFixed(1)}°C</span>
          </div>
          <div className="flex items-baseline justify-between mb-1">
            <span className="text-xl font-mono font-semibold tabular-nums text-[#E6EDF6]">
              {t.PL_DET_TEMP.toFixed(1)} <span className="text-xs text-[#8FA0B8]">K FPA</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-[#94A3B8]">Bus {t.THM_BUS_TEMP.toFixed(1)}°C</span>
          </div>
          <SparklineChart
            measured={series('PL_DET_TEMP')}
            twin={twinSeries('PL_DET_TEMP')}
            showTwin={showTwin}
            yellowHigh={sat.mission === 'kestrel-ir' ? 88 : undefined}
            redHigh={sat.mission === 'kestrel-ir' ? 94 : undefined}
            color="#F59E0B"
          />
        </div>

        {/* ADCS */}
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-[#E6EDF6] flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-[#3DD6F5]" /> ADCS
            </span>
            <span className={`font-mono text-[11px] ${t.ADCS_ST_OK ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
              ST {t.ADCS_ST_OK ? 'LOCKED' : 'BLINDED'}
            </span>
          </div>
          <div className="flex items-baseline justify-between mb-1">
            <span className="text-xl font-mono font-semibold tabular-nums text-[#E6EDF6]">
              {t.ADCS_RW2_CURRENT.toFixed(3)} <span className="text-xs text-[#8FA0B8]">A RW2</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
              Err {t.ADCS_POINT_ERR.toFixed(3)}°
            </span>
          </div>
          <SparklineChart
            measured={series('ADCS_RW2_CURRENT')}
            twin={twinSeries('ADCS_RW2_CURRENT')}
            showTwin={showTwin}
            yellowHigh={0.72}
            redHigh={0.95}
          />
          <div className="mt-1 text-[10px] font-mono tabular-nums text-[#8FA0B8] truncate">
            RW1:{t.ADCS_RW1_RPM} · RW2:{t.ADCS_RW2_RPM} · RW3:{t.ADCS_RW3_RPM} · RW4:{t.ADCS_RW4_RPM}
          </div>
        </div>

        {/* Propulsion */}
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-[#E6EDF6] flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[#3DD6F5]" /> Propulsion
            </span>
            <span className="font-mono text-[11px] text-[#8FA0B8]">{sat.mode === 'MANEUVER' ? 'FIRING' : 'ARMED'}</span>
          </div>
          <div className="flex items-baseline justify-between mb-1">
            <span className="text-xl font-mono font-semibold tabular-nums text-[#E6EDF6]">
              {t.PROP_MASS_KG.toFixed(2)} <span className="text-xs text-[#8FA0B8]">kg</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-[#94A3B8]">{t.PROP_TANK_P.toFixed(1)} bar</span>
          </div>
          <div className="mt-2">
            <div className="flex justify-between text-[11px] font-mono text-[#8FA0B8] mb-1">
              <span>Propellant Margin</span>
              <span>{((t.PROP_MASS_KG / sat.initialPropellantKg) * 100).toFixed(0)}%</span>
            </div>
            <div className="h-2 bg-[#0B0F17] border border-[#1E293B] rounded overflow-hidden">
              <div
                className="h-full bg-[#22C55E]"
                style={{ width: `${Math.min(100, (t.PROP_MASS_KG / sat.initialPropellantKg) * 100)}%` }}
              />
            </div>
            <div className="text-[11px] font-mono text-[#8FA0B8] mt-1.5">
              Drag decay: -{sat.altDragLossKm.toFixed(2)} km vs ref
            </div>
          </div>
        </div>

        {/* Comms */}
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-[#E6EDF6] flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-[#3DD6F5]" /> Comms
            </span>
            <span className={`font-mono text-[11px] ${t.COM_LOCK ? 'text-[#22C55E]' : 'text-[#64748B]'}`}>
              {t.COM_LOCK ? `LOCKED (${sat.inContactStationId})` : 'NO PASS'}
            </span>
          </div>
          <div className="flex items-baseline justify-between mb-1">
            <span className="text-xl font-mono font-semibold tabular-nums text-[#E6EDF6]">
              {t.COM_LINK_MARGIN.toFixed(1)} <span className="text-xs text-[#8FA0B8]">dB Margin</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-[#94A3B8]">SNR {t.COM_SNR_DB.toFixed(1)} dB</span>
          </div>
          <div className="text-[11px] font-mono text-[#8FA0B8] mt-2 space-y-0.5">
            <div>BER: {t.COM_BER === 0 ? '—' : t.COM_BER.toExponential(1)}</div>
            <div>Downlinked today: {sat.dataDownlinkedGbToday.toFixed(1)} GB</div>
          </div>
        </div>

        {/* Payload */}
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-[#E6EDF6] flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5 text-[#3DD6F5]" /> Payload
            </span>
            <span className="font-mono text-[11px] text-[#8FA0B8]">{t.PL_FRAMES_MIN} frm/min</span>
          </div>
          <div className="flex items-baseline justify-between mb-1">
            <span className="text-xl font-mono font-semibold tabular-nums text-[#E6EDF6]">
              {t.PL_QUEUE_GB.toFixed(1)} <span className="text-xs text-[#8FA0B8]">GB queued</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
              CRC err: {t.PL_CHECKSUM_ERR}
            </span>
          </div>
          <SparklineChart measured={series('PL_QUEUE_GB')} twin={twinSeries('PL_QUEUE_GB')} showTwin={false} yellowHigh={42} redHigh={56} />
        </div>

        {/* C&DH */}
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3 flex flex-col justify-between sm:col-span-2">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-[#E6EDF6] flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[#3DD6F5]" /> Command & Data Handling (OBC)
            </span>
            <span className="font-mono text-[11px] text-[#8FA0B8]">
              Resets: {t.CDH_RESET_CNT} · SEUs: {t.CDH_SEU_CNT}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-3 mt-1">
            <div>
              <div className="text-[11px] text-[#8FA0B8]">CPU Load</div>
              <div className="text-lg font-mono font-semibold tabular-nums text-[#E6EDF6]">{t.CDH_CPU_PCT}%</div>
            </div>
            <div>
              <div className="text-[11px] text-[#8FA0B8]">RAM Usage</div>
              <div className="text-lg font-mono font-semibold tabular-nums text-[#E6EDF6]">{t.CDH_MEM_PCT}%</div>
            </div>
            <div>
              <div className="text-[11px] text-[#8FA0B8]">Telemetry Rate</div>
              <div className="text-lg font-mono font-semibold tabular-nums text-[#3DD6F5]">
                {sat.highRateDetailUntilMs > simTimeMs ? '1.0 Hz' : '0.1 Hz'}
              </div>
            </div>
          </div>
          <div className="text-[11px] text-[#8FA0B8] mt-2">
            {showTwin
              ? 'Dashed gray lines indicate Digital Twin nominal prediction; residuals trigger EWMA/CUSUM alerts before red limits.'
              : 'Digital Twin overlay hidden.'}
          </div>
        </div>
      </div>

      {/* Mnemonic Table */}
      <div className="bg-[#121826] border border-[#1E293B] rounded overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#E6EDF6]">Live Telemetry Mnemonic Table ({sat.id})</span>
          <div className="flex items-center gap-1 bg-[#0B0F17] border border-[#1E293B] rounded p-0.5 text-[11px] overflow-x-auto">
            {(['ALL', 'power', 'thermal', 'adcs', 'propulsion', 'comms', 'payload', 'cdh'] as const).map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => setSubFilter(sub)}
                className={`px-2 py-0.5 rounded capitalize transition-colors ${
                  subFilter === sub ? 'bg-[#1E293B] text-[#3DD6F5]' : 'text-[#8FA0B8] hover:text-[#E6EDF6]'
                }`}
              >
                {sub}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1E293B] text-[#8FA0B8] font-medium bg-[#0E131D]">
                <th className="py-2 px-3">Mnemonic</th>
                <th className="py-2 px-3">Description</th>
                <th className="py-2 px-3 text-right">Measured</th>
                <th className="py-2 px-3 text-right">Twin Pred.</th>
                <th className="py-2 px-3 text-right">Residual</th>
                <th className="py-2 px-3">Limits (Y / R)</th>
                <th className="py-2 px-3">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]/60 font-mono tabular-nums">
              {filteredMnemonics.map((def) => {
                const val = t[def.key as keyof TelemetrySample] as number;
                const twinVal = tw[def.key as keyof TelemetrySample] as number;
                const residual = val - twinVal;
                const status = evaluateMnemonicStatus(def, val);
                const statusColor =
                  status === 'WARNING'
                    ? 'text-[#EF4444]'
                    : status === 'CAUTION'
                    ? 'text-[#F59E0B]'
                    : 'text-[#22C55E]';
                const statusGlyph = status === 'WARNING' ? '✖' : status === 'CAUTION' ? '▲' : '●';
                const limitsStr = [
                  def.yellowLow !== undefined ? `≥${def.yellowLow}` : null,
                  def.yellowHigh !== undefined ? `≤${def.yellowHigh}` : null,
                  def.redLow !== undefined ? `R≥${def.redLow}` : null,
                  def.redHigh !== undefined ? `R≤${def.redHigh}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || '—';

                return (
                  <tr key={def.key} className="hover:bg-[#171F30]/60">
                    <td className="py-1.5 px-3 text-[#3DD6F5] font-medium">{def.key}</td>
                    <td className="py-1.5 px-3 font-sans text-[#CBD5E1]">{def.label}</td>
                    <td className="py-1.5 px-3 text-right text-[#E6EDF6] font-semibold">
                      {val.toFixed(def.precision)} <span className="text-[#64748B]">{def.unit}</span>
                    </td>
                    <td className="py-1.5 px-3 text-right text-[#94A3B8]">{twinVal.toFixed(def.precision)}</td>
                    <td
                      className={`py-1.5 px-3 text-right ${
                        Math.abs(residual) > 0.05 ? 'text-[#F59E0B]' : 'text-[#64748B]'
                      }`}
                    >
                      {residual >= 0 ? '+' : ''}
                      {residual.toFixed(def.precision)}
                    </td>
                    <td className="py-1.5 px-3 text-[#8FA0B8]">{limitsStr}</td>
                    <td className={`py-1.5 px-3 font-sans font-medium ${statusColor}`}>
                      {statusGlyph} {status}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
