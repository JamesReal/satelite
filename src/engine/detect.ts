import type { AnomalyCause, AnomalyItem, MnemonicDef, SatelliteState } from '../types/vigil';
import { MNEMONIC_DEFS } from '../sim/fleetData';

export const PYTHON_AUTOMATION_SOURCE = `from dataclasses import dataclass

@dataclass
class Ewma:
    alpha: float = 0.2
    mean: float | None = None
    var: float = 0.0

    def update(self, x: float) -> float:
        """Return z-score of x against the running mean/variance."""
        if self.mean is None:
            self.mean = x
            return 0.0
        diff = x - self.mean
        self.mean += self.alpha * diff
        self.var = (1 - self.alpha) * (self.var + self.alpha * diff * diff)
        return diff / (self.var ** 0.5 + 1e-9)

@dataclass
class Cusum:
    k: float = 0.5
    h: float = 4.5
    pos: float = 0.0
    neg: float = 0.0

    def update(self, z: float) -> tuple[bool, float]:
        self.pos = max(0.0, self.pos + z - self.k)
        self.neg = max(0.0, self.neg - z - self.k)
        stat = max(self.pos, self.neg)
        return stat > self.h, stat

def classify(window: dict) -> list[tuple[str, float]]:
    """Rank probable causes from correlated mnemonics."""
    scores = {"rw_friction": 0.0, "star_tracker": 0.0, "sensor_fault": 0.0}
    if window["ADCS_RW2_CURRENT_z"] > 3: scores["rw_friction"] += 0.5
    if window["ADCS_POINT_ERR_trend"] > 0: scores["rw_friction"] += 0.2
    if window["ADCS_ST_STATUS"] != "OK": scores["star_tracker"] += 0.6
    if window["ADCS_RW2_CURRENT_z"] > 2 and window["ADCS_ST_STATUS"] == "OK":
        scores["sensor_fault"] += 0.13
    total = sum(scores.values()) or 1.0
    return sorted(((k, v / total) for k, v in scores.items()), key=lambda kv: -kv[1])

def select_runbook(causes: list[tuple[str, float]], sat_mode: str) -> str:
    if sat_mode == "SAFE":
        return "RB-FDIR-001"
    top_cause = causes[0][0]
    return {
        "rw_friction": "RB-ADCS-004",
        "star_tracker": "RB-ADCS-007",
        "battery_fade": "RB-EPS-002",
        "cooler_fault": "RB-PL-005",
    }.get(top_cause, "RB-ADCS-004")`;

export function updateEwma(
  state: { mean: number | null; var: number; z: number },
  x: number,
  alpha = 0.2
): { mean: number; var: number; z: number } {
  if (state.mean === null) {
    return { mean: x, var: 0.0001, z: 0 };
  }
  const diff = x - state.mean;
  const nextMean = state.mean + alpha * diff;
  const nextVar = (1 - alpha) * (state.var + alpha * diff * diff);
  const z = diff / (Math.sqrt(nextVar) + 1e-6);
  return { mean: nextMean, var: nextVar, z };
}

export function updateCusum(
  state: { pos: number; neg: number },
  z: number,
  k = 0.5
): { pos: number; neg: number; triggered: boolean } {
  const pos = Math.max(0, state.pos + z - k);
  const neg = Math.max(0, state.neg - z - k);
  return { pos, neg, triggered: Math.max(pos, neg) > 4.5 };
}

export function evaluateMnemonicStatus(
  def: MnemonicDef,
  val: number
): 'NOMINAL' | 'CAUTION' | 'WARNING' {
  if (def.redLow !== undefined && val <= def.redLow) return 'WARNING';
  if (def.redHigh !== undefined && val >= def.redHigh) return 'WARNING';
  if (def.yellowLow !== undefined && val <= def.yellowLow) return 'CAUTION';
  if (def.yellowHigh !== undefined && val >= def.yellowHigh) return 'CAUTION';
  return 'NOMINAL';
}

export function classifyRwAnomaly(rw2CurrentZ: number, pointErrTrend: number, stOk: boolean): AnomalyCause[] {
  const scores: Record<string, number> = {
    rw_friction: 0.1,
    star_tracker: 0.05,
    sensor_fault: 0.13,
  };
  if (rw2CurrentZ > 2.6) scores.rw_friction += 0.52;
  if (pointErrTrend > 0.005) scores.rw_friction += 0.2;
  if (!stOk) scores.star_tracker += 0.6;
  else scores.star_tracker += 0.2;

  const total = Object.values(scores).reduce((a, b) => a + b, 0) || 1;
  const labels: Record<string, string> = {
    rw_friction: 'RW2 bearing friction / torque ripple',
    star_tracker: 'Star tracker stray-light occlusion',
    sensor_fault: 'Hall-effect current transducer drift',
  };
  return Object.entries(scores)
    .map(([cause, v]) => ({
      cause,
      label: labels[cause] || cause,
      probability: Number((v / total).toFixed(2)),
    }))
    .sort((a, b) => b.probability - a.probability);
}

/**
 * Runs the detection pipeline across a satellite's latest sample vs twin.
 * Returns any newly detected anomaly candidate (callers deduplicate open anomalies per sat+runbook).
 */
export function runAnomalyDetectors(
  sat: SatelliteState,
  simTimeMs: number,
  openAnomalies: AnomalyItem[]
): Omit<AnomalyItem, 'id'> | null {
  const t = sat.telemetry;
  const tw = sat.twin;
  const hasOpen = (runbookId: string) =>
    openAnomalies.some((a) => a.satId === sat.id && a.runbookId === runbookId && a.state !== 'RESOLVED');

  // Update EWMA/CUSUM on key residual channels
  const residuals: Array<{ key: keyof typeof t; scale: number }> = [
    { key: 'ADCS_RW2_CURRENT', scale: 0.015 },
    { key: 'ADCS_POINT_ERR', scale: 0.005 },
    { key: 'EPS_BATT_SOC', scale: 0.4 },
    { key: 'PL_DET_TEMP', scale: 0.25 },
  ];

  for (const r of residuals) {
    const resVal = Math.abs((t[r.key] as number) - (tw[r.key] as number));
    const prevE = sat.ewmaState[r.key] ?? { mean: 0, var: r.scale * r.scale, z: 0 };
    const nextE = updateEwma(prevE, resVal, 0.2);
    sat.ewmaState[r.key] = nextE;

    const prevC = sat.cusumState[r.key] ?? { pos: 0, neg: 0 };
    sat.cusumState[r.key] = updateCusum(prevC, resVal / r.scale);
  }

  // 1. Safe mode SEU event
  if (sat.mode === 'SAFE' && !hasOpen('RB-FDIR-001')) {
    return {
      satId: sat.id,
      title: 'Unexpected Safe Mode transition (SEU / Watchdog Reset)',
      severity: 'WARNING',
      method: 'RULE_CORRELATION',
      mnemonic: 'CDH_RESET_CNT',
      firstSeenMs: simTimeMs,
      acknowledgedMs: null,
      resolvedMs: null,
      confidence: 0.96,
      causes: [
        { cause: 'seu_latchup', label: 'Single-Event Upset in OBC RAM scrub', probability: 0.78 },
        { cause: 'watchdog_timeout', label: 'ADCS control loop watchdog timeout', probability: 0.15 },
        { cause: 'bus_undervolt', label: 'Transient power bus brownout', probability: 0.07 },
      ],
      twinDiffSummary: `CDH_RESET_CNT incremented (+1); mode flipped NOMINAL → SAFE; payload shed.`,
      runbookId: 'RB-FDIR-001',
      state: 'AWAITING_APPROVAL',
      escalationLevel: 0,
      lastEscalatedMs: null,
    };
  }

  // 2. Reaction Wheel 2 friction residual (fires BEFORE red limit via twin residual)
  const rwRes = t.ADCS_RW2_CURRENT - tw.ADCS_RW2_CURRENT;
  const ptRes = t.ADCS_POINT_ERR - tw.ADCS_POINT_ERR;
  if (rwRes > 0.08 && !hasOpen('RB-ADCS-004') && sat.faults.rwFrictionLevel > 0.1) {
    const zVal = Math.max(3.4, Number((rwRes / 0.025).toFixed(1)));
    return {
      satId: sat.id,
      title: 'Reaction Wheel 2 friction trend (twin residual)',
      severity: rwRes > 0.22 ? 'WARNING' : 'CAUTION',
      method: 'EWMA_RESIDUAL',
      mnemonic: 'ADCS_RW2_CURRENT',
      firstSeenMs: simTimeMs,
      acknowledgedMs: null,
      resolvedMs: null,
      confidence: 0.91,
      causes: classifyRwAnomaly(zVal, ptRes, t.ADCS_ST_OK === 1),
      twinDiffSummary: `ADCS_RW2_CURRENT +${rwRes.toFixed(3)} A vs twin (z=${zVal}); ADCS_POINT_ERR +${ptRes.toFixed(3)} deg.`,
      runbookId: 'RB-ADCS-004',
      state: 'TRIAGED',
      escalationLevel: 0,
      lastEscalatedMs: null,
    };
  }

  // 3. Star Tracker sun/moon keep-out dropout
  if (t.ADCS_ST_OK === 0 && !hasOpen('RB-ADCS-007')) {
    return {
      satId: sat.id,
      title: 'Star tracker attitude solution dropout (stray-light keep-out)',
      severity: 'WARNING',
      method: 'RULE_CORRELATION',
      mnemonic: 'ADCS_ST_OK',
      firstSeenMs: simTimeMs,
      acknowledgedMs: null,
      resolvedMs: null,
      confidence: 0.94,
      causes: [
        { cause: 'sun_blinding', label: 'Solar/lunar keep-out exclusion violated', probability: 0.81 },
        { cause: 'baffle_glint', label: 'Earth limb albedo stray light', probability: 0.14 },
        { cause: 'st_psu_fault', label: 'Star tracker optical head reset', probability: 0.05 },
      ],
      twinDiffSummary: `ADCS_ST_OK = 0 (twin: 1); ADCS_POINT_ERR degraded to ${t.ADCS_POINT_ERR.toFixed(3)} deg.`,
      runbookId: 'RB-ADCS-007',
      state: 'TRIAGED',
      escalationLevel: 0,
      lastEscalatedMs: null,
    };
  }

  // 4. Battery capacity fade / eclipse overdischarge
  const socRes = tw.EPS_BATT_SOC - t.EPS_BATT_SOC;
  if ((socRes > 6.0 || t.EPS_BATT_SOC < 38) && !hasOpen('RB-EPS-002') && sat.faults.batteryFadeFactor > 0.05) {
    return {
      satId: sat.id,
      title: 'Battery eclipse overdischarge / capacity fade',
      severity: t.EPS_BATT_SOC < 30 ? 'WARNING' : 'CAUTION',
      method: 'CUSUM_DRIFT',
      mnemonic: 'EPS_BATT_SOC',
      firstSeenMs: simTimeMs,
      acknowledgedMs: null,
      resolvedMs: null,
      confidence: 0.89,
      causes: [
        { cause: 'cell_fade', label: 'Effective pack capacity degradation', probability: 0.72 },
        { cause: 'unplanned_load', label: 'Excess heater/payload eclipse draw', probability: 0.21 },
        { cause: 'sa_string', label: 'Solar array string under-generation', probability: 0.07 },
      ],
      twinDiffSummary: `EPS_BATT_SOC ${t.EPS_BATT_SOC.toFixed(1)}% vs twin ${tw.EPS_BATT_SOC.toFixed(1)}% (-${socRes.toFixed(1)}%).`,
      runbookId: 'RB-EPS-002',
      state: 'TRIAGED',
      escalationLevel: 0,
      lastEscalatedMs: null,
    };
  }

  // 5. IR Cooler degradation
  const detRes = t.PL_DET_TEMP - tw.PL_DET_TEMP;
  if (detRes > 3.5 && !hasOpen('RB-PL-005') && sat.faults.coolerDegradation > 0.1) {
    return {
      satId: sat.id,
      title: 'IR payload cryocooler thermal drift',
      severity: t.PL_DET_TEMP > 90 ? 'WARNING' : 'CAUTION',
      method: 'LIMIT',
      mnemonic: 'PL_DET_TEMP',
      firstSeenMs: simTimeMs,
      acknowledgedMs: null,
      resolvedMs: null,
      confidence: 0.88,
      causes: [
        { cause: 'cooler_wear', label: 'Cryocooler piston stroke efficiency loss', probability: 0.74 },
        { cause: 'radiator_load', label: 'MLI degradation / beta-angle heating', probability: 0.19 },
        { cause: 'thermistor', label: 'FPA diode sensor offset', probability: 0.07 },
      ],
      twinDiffSummary: `PL_DET_TEMP ${t.PL_DET_TEMP.toFixed(1)} K vs twin ${tw.PL_DET_TEMP.toFixed(1)} K; cooler draw +${(t.PL_COOLER_PWR - tw.PL_COOLER_PWR).toFixed(1)} W.`,
      runbookId: 'RB-PL-005',
      state: 'TRIAGED',
      escalationLevel: 0,
      lastEscalatedMs: null,
    };
  }

  // Also check any static red limit violations for robustness
  for (const def of MNEMONIC_DEFS) {
    const v = t[def.key as keyof typeof t] as number;
    if (evaluateMnemonicStatus(def, v) === 'WARNING' && !openAnomalies.some((a) => a.satId === sat.id && a.state !== 'RESOLVED')) {
      return {
        satId: sat.id,
        title: `${def.label} exceeded red limit`,
        severity: 'WARNING',
        method: 'LIMIT',
        mnemonic: def.key,
        firstSeenMs: simTimeMs,
        acknowledgedMs: null,
        resolvedMs: null,
        confidence: 0.85,
        causes: [{ cause: 'limit_breach', label: `${def.key} out-of-limits (${v} ${def.unit})`, probability: 1.0 }],
        twinDiffSummary: `${def.key} measured ${v} ${def.unit} vs twin ${(tw[def.key as keyof typeof tw] as number).toFixed(def.precision)} ${def.unit}.`,
        runbookId: 'RB-ADCS-004',
        state: 'TRIAGED',
        escalationLevel: 0,
        lastEscalatedMs: null,
      };
    }
  }

  return null;
}
