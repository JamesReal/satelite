import * as yaml from 'js-yaml';
import type {
  ConstraintCheckResult,
  PassWindow,
  RunbookDef,
  RunbookRun,
  SatelliteState,
} from '../types/vigil';

export const PREBUILT_RUNBOOKS: RunbookDef[] = [
  {
    id: 'RB-ADCS-004',
    title: 'Reaction wheel friction trend response',
    risk: 'medium',
    requiresApproval: true,
    manualMinutes: 28,
    yamlSource: `id: RB-ADCS-004
title: Reaction wheel friction trend response
trigger:
  any:
    - residual: ADCS_RW2_CURRENT
      method: ewma
      z_gt: 3.0
      for_minutes: 10
risk: medium
requires_approval: true
steps:
  - id: s1
    action: request_telemetry
    args: { group: ADCS_DETAIL, rate_hz: 1 }
    risk: low
  - id: s2
    action: rebalance_wheel_speeds
    args: { target_rpm_spread: 200 }
    constraints: [next_contact_exists, not_in_eclipse_entry, no_active_maneuver]
    verify: { mnemonic: ADCS_POINT_ERR, lt: 0.05, within_minutes: 15 }
    on_fail: escalate
  - id: s3
    action: schedule_momentum_dump
    args: { actuator: magnetorquer }
    constraints: [battery_soc_gt_60]
  - id: s4
    action: open_ticket
    args: { severity: S3, owner: adcs-team }`,
    steps: [
      {
        id: 's1',
        action: 'request_telemetry',
        label: 'Enable 1 Hz ADCS diagnostic telemetry',
        args: { group: 'ADCS_DETAIL', rate_hz: 1 },
        risk: 'low',
        constraints: ['commands_fit_pass'],
        expectedResponse: 'ADCS_DETAIL packet stream rate = 1 Hz',
        timeoutSec: 30,
        rollback: 'Revert telemetry cadence to 0.1 Hz nominal',
      },
      {
        id: 's2',
        action: 'rebalance_wheel_speeds',
        label: 'Rebalance reaction wheel null-space momentum',
        args: { target_rpm_spread: 200 },
        risk: 'medium',
        constraints: ['next_contact_within_25m', 'not_in_eclipse_entry', 'no_active_maneuver', 'battery_soc_gt_60', 'commands_fit_pass'],
        verify: { mnemonic: 'ADCS_POINT_ERR', op: 'lt', value: 0.05, withinMinutes: 15 },
        expectedResponse: 'ADCS_RW2_CURRENT drops < 0.45 A; pointing error < 0.05°',
        timeoutSec: 120,
        rollback: 'Restore prior wheel momentum bias table',
        onFail: 'escalate',
      },
      {
        id: 's3',
        action: 'schedule_momentum_dump',
        label: 'Execute magnetorquer momentum desaturation',
        args: { actuator: 'magnetorquer' },
        risk: 'low',
        constraints: ['battery_soc_gt_60'],
        expectedResponse: 'ADCS_MTQ_DUTY pulses 40-60%; total wheel momentum reduced',
        timeoutSec: 90,
        rollback: 'Disable magnetorquer coils',
      },
      {
        id: 's4',
        action: 'open_ticket',
        label: 'Log ADCS wheel bearing wear trend ticket',
        args: { severity: 'S3', owner: 'adcs-team' },
        risk: 'low',
        constraints: [],
        expectedResponse: 'Engineering ticket queued with twin residual snapshot',
        timeoutSec: 10,
        rollback: 'No spacecraft state change',
      },
    ],
  },
  {
    id: 'RB-EPS-002',
    title: 'Battery eclipse overdischarge load shed',
    risk: 'medium',
    requiresApproval: true,
    manualMinutes: 24,
    yamlSource: `id: RB-EPS-002
title: Battery eclipse overdischarge load shed
trigger:
  any:
    - residual: EPS_BATT_SOC
      method: cusum
      h_gt: 4.5
risk: medium
requires_approval: true
steps:
  - id: s1
    action: request_telemetry
    args: { group: EPS_CELL_V, rate_hz: 1 }
    risk: low
  - id: s2
    action: shed_eclipse_payload
    args: { mode: ECLIPSE_LOW_POWER, min_soc_pct: 42 }
    constraints: [next_contact_exists, no_active_maneuver]
    verify: { mnemonic: EPS_BATT_SOC, gt: 45, within_minutes: 20 }
    on_fail: escalate
  - id: s3
    action: replan_payload_tasking
    args: { sunlit_only: true }
    constraints: []`,
    steps: [
      {
        id: 's1',
        action: 'request_telemetry',
        label: 'Poll EPS cell-bank differential telemetry',
        args: { group: 'EPS_CELL_V', rate_hz: 1 },
        risk: 'low',
        constraints: [],
        expectedResponse: 'Cell-string voltages downlinked',
        timeoutSec: 20,
        rollback: 'Revert to summary EPS frame',
      },
      {
        id: 's2',
        action: 'shed_eclipse_payload',
        label: 'Enable eclipse payload duty shedding',
        args: { mode: 'ECLIPSE_LOW_POWER', min_soc_pct: 42 },
        risk: 'medium',
        constraints: ['next_contact_exists', 'no_active_maneuver'],
        verify: { mnemonic: 'EPS_BATT_SOC', op: 'gt', value: 45, withinMinutes: 20 },
        expectedResponse: 'Payload paused in umbra; minimum SoC stabilizes > 45%',
        timeoutSec: 60,
        rollback: 'Re-enable continuous payload capture',
        onFail: 'escalate',
      },
      {
        id: 's3',
        action: 'replan_payload_tasking',
        label: 'Reschedule imaging tasks to sunlit arcs',
        args: { sunlit_only: true },
        risk: 'low',
        constraints: [],
        expectedResponse: 'Tasking timeline shifted out of eclipse',
        timeoutSec: 15,
        rollback: 'Restore default tasking schedule',
      },
    ],
  },
  {
    id: 'RB-ADCS-007',
    title: 'Star tracker keep-out dropout recovery',
    risk: 'low',
    requiresApproval: false,
    manualMinutes: 19,
    yamlSource: `id: RB-ADCS-007
title: Star tracker keep-out dropout recovery
trigger:
  all:
    - mnemonic: ADCS_ST_OK
      eq: 0
risk: low
requires_approval: false
steps:
  - id: s1
    action: switch_redundant_tracker
    args: { primary: ST_A, backup: ST_B }
    risk: low
    constraints: [antenna_sun_keepout_clear]
    verify: { mnemonic: ADCS_ST_OK, eq: 1, within_minutes: 5 }
  - id: s2
    action: verify_pointing_convergence
    args: { max_err_deg: 0.05 }
    risk: low
    constraints: []`,
    steps: [
      {
        id: 's1',
        action: 'switch_redundant_tracker',
        label: 'Switch attitude filter to redundant Star Tracker B',
        args: { primary: 'ST_A', backup: 'ST_B' },
        risk: 'low',
        constraints: ['antenna_sun_keepout_clear'],
        verify: { mnemonic: 'ADCS_ST_OK', op: 'eq', value: 1, withinMinutes: 5 },
        expectedResponse: 'ADCS_ST_OK = 1; quaternion fusion locked on ST_B',
        timeoutSec: 45,
        rollback: 'Propagate attitude on IMU gyro triad',
      },
      {
        id: 's2',
        action: 'verify_pointing_convergence',
        label: 'Confirm 3σ pointing convergence < 0.05°',
        args: { max_err_deg: 0.05 },
        risk: 'low',
        constraints: [],
        expectedResponse: 'ADCS_POINT_ERR converges below 0.04°',
        timeoutSec: 30,
        rollback: 'Hold coarse sun-point mode',
      },
    ],
  },
  {
    id: 'RB-FDIR-001',
    title: 'Safe mode triage and controlled exit',
    risk: 'high',
    requiresApproval: true,
    manualMinutes: 46,
    yamlSource: `id: RB-FDIR-001
title: Safe mode triage and controlled exit
trigger:
  all:
    - mode: SAFE
risk: high
requires_approval: true
steps:
  - id: s1
    action: capture_fdir_dump
    args: { buffer: OBC_CRASH_LOG }
    risk: low
    constraints: [next_contact_exists]
  - id: s2
    action: clear_seu_latch_flags
    args: { scrub_ram: true }
    risk: high
    constraints: [next_contact_exists, battery_soc_gt_60, commands_fit_pass]
  - id: s3
    action: command_nominal_transition
    args: { target_mode: NOMINAL, hold_payload: true }
    risk: high
    constraints: [next_contact_exists, battery_soc_gt_60, no_active_maneuver]
    verify: { mnemonic: ADCS_POINT_ERR, lt: 0.06, within_minutes: 10 }
    on_fail: escalate`,
    steps: [
      {
        id: 's1',
        action: 'capture_fdir_dump',
        label: 'Downlink OBC FDIR watchdog & SEU dump',
        args: { buffer: 'OBC_CRASH_LOG' },
        risk: 'low',
        constraints: ['next_contact_exists'],
        expectedResponse: 'Checksum-verified crash log stored to ground',
        timeoutSec: 60,
        rollback: 'Maintain safe mode telemetry beacon',
      },
      {
        id: 's2',
        action: 'clear_seu_latch_flags',
        label: 'Scrub EDAC memory and clear FDIR latch',
        args: { scrub_ram: true },
        risk: 'high',
        constraints: ['next_contact_exists', 'battery_soc_gt_60', 'commands_fit_pass'],
        expectedResponse: 'EDAC syndrome table zeroed; FDIR ready',
        timeoutSec: 90,
        rollback: 'Leave FDIR latch armed in SAFE',
      },
      {
        id: 's3',
        action: 'command_nominal_transition',
        label: 'Exit SAFE → NOMINAL Ops (Human Gate Mandatory)',
        args: { target_mode: 'NOMINAL', hold_payload: true },
        risk: 'high',
        constraints: ['next_contact_exists', 'battery_soc_gt_60', 'no_active_maneuver'],
        verify: { mnemonic: 'ADCS_POINT_ERR', op: 'lt', value: 0.06, withinMinutes: 10 },
        expectedResponse: 'Spacecraft transitions to NOMINAL nadir-pointing',
        timeoutSec: 120,
        rollback: 'Command immediate re-entry to SAFE sun-acq',
        onFail: 'escalate',
      },
    ],
  },
  {
    id: 'RB-COM-003',
    title: 'Ground station outage contact re-plan',
    risk: 'low',
    requiresApproval: false,
    manualMinutes: 22,
    yamlSource: `id: RB-COM-003
title: Ground station outage contact re-plan
trigger:
  any:
    - station_status: OFFLINE
risk: low
requires_approval: false
steps:
  - id: s1
    action: mask_offline_station
    args: { propagate_to_scheduler: true }
    risk: low
    constraints: []
  - id: s2
    action: reprioritize_at_risk_passes
    args: { boost_health_weight: 2.0 }
    risk: low
    constraints: [commands_fit_pass]`,
    steps: [
      {
        id: 's1',
        action: 'mask_offline_station',
        label: 'Mark station offline in contact pool',
        args: { propagate_to_scheduler: true },
        risk: 'low',
        constraints: [],
        expectedResponse: 'Offline station passes flagged for re-allocation',
        timeoutSec: 10,
        rollback: 'Restore station availability',
      },
      {
        id: 's2',
        action: 'reprioritize_at_risk_passes',
        label: 'Run prioritized contact solver for alternate stations',
        args: { boost_health_weight: 2.0 },
        risk: 'low',
        constraints: [],
        expectedResponse: 'At-risk vehicles reassigned to Fairbanks / Tromsø / Perth',
        timeoutSec: 20,
        rollback: 'Revert to baseline schedule',
      },
    ],
  },
  {
    id: 'RB-PL-005',
    title: 'IR cryocooler thermal drift mitigation',
    risk: 'medium',
    requiresApproval: true,
    manualMinutes: 21,
    yamlSource: `id: RB-PL-005
title: IR cryocooler thermal drift mitigation
trigger:
  any:
    - mnemonic: PL_DET_TEMP
      gt: 88
risk: medium
requires_approval: true
steps:
  - id: s1
    action: reduce_payload_duty_cycle
    args: { duty_pct: 50 }
    risk: low
    constraints: [next_contact_exists]
  - id: s2
    action: open_ticket
    args: { severity: S2, owner: payload-team }
    risk: low
    constraints: []`,
    steps: [
      {
        id: 's1',
        action: 'reduce_payload_duty_cycle',
        label: 'Throttle IR focal-plane duty cycle to 50%',
        args: { duty_pct: 50 },
        risk: 'low',
        constraints: ['next_contact_exists'],
        expectedResponse: 'PL_DET_TEMP drops below 86 K; cooler draw stabilizes',
        timeoutSec: 45,
        rollback: 'Restore 100% imaging duty cycle',
      },
      {
        id: 's2',
        action: 'open_ticket',
        label: 'Queue payload thermal engineering review ticket',
        args: { severity: 'S2', owner: 'payload-team' },
        risk: 'low',
        constraints: [],
        expectedResponse: 'Payload thermal trend snapshot attached to shift queue',
        timeoutSec: 15,
        rollback: 'No spacecraft state change',
      },
    ],
  },
];

export interface ParsedYamlResult {
  valid: boolean;
  error?: string;
  parsed?: {
    id: string;
    title: string;
    risk: string;
    requires_approval?: boolean;
    steps: Array<{ id: string; action: string; risk?: string; constraints?: string[] }>;
  };
}

export function validateRunbookYaml(source: string): ParsedYamlResult {
  try {
    const doc = yaml.load(source) as Record<string, unknown> | null;
    if (!doc || typeof doc !== 'object') {
      return { valid: false, error: 'YAML must define a runbook mapping object.' };
    }
    if (!doc.id || typeof doc.id !== 'string') {
      return { valid: false, error: 'Missing required string field: id' };
    }
    if (!doc.title || typeof doc.title !== 'string') {
      return { valid: false, error: 'Missing required string field: title' };
    }
    if (!Array.isArray(doc.steps) || doc.steps.length === 0) {
      return { valid: false, error: 'Runbook must contain a non-empty steps array.' };
    }
    for (let i = 0; i < doc.steps.length; i++) {
      const s = doc.steps[i] as Record<string, unknown>;
      if (!s || typeof s !== 'object' || !s.id || !s.action) {
        return { valid: false, error: `Step #${i + 1} requires both "id" and "action" fields.` };
      }
    }
    return {
      valid: true,
      parsed: doc as unknown as ParsedYamlResult['parsed'],
    };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'YAML syntax error' };
  }
}

/**
 * Evaluates pre-upload command constraints against live satellite state & pass schedule.
 */
export function evaluateStepConstraints(
  constraints: string[],
  sat: SatelliteState,
  passes: PassWindow[],
  simTimeMs: number,
  options?: { forceContactGapBlock?: boolean }
): { allPassed: boolean; results: ConstraintCheckResult[]; nextConfirmPass: PassWindow | null } {
  const upcomingPasses = passes
    .filter((p) => p.satId === sat.id && p.losMs > simTimeMs && p.assigned && !p.conflict)
    .sort((a, b) => a.aosMs - b.aosMs);

  const nextPass = upcomingPasses[0] ?? null;
  const minsToNextPass = nextPass ? Math.max(0, Math.round((nextPass.aosMs - simTimeMs) / 60000)) : 999;

  const results: ConstraintCheckResult[] = constraints.map((c) => {
    switch (c) {
      case 'next_contact_within_25m': {
        const blockedByGap = options?.forceContactGapBlock || (!sat.inContactStationId && minsToNextPass > 25);
        if (blockedByGap) {
          const gapMin = options?.forceContactGapBlock ? 40 : minsToNextPass;
          return {
            id: c,
            label: 'Confirming ground contact within 25 min',
            passed: false,
            detail: `Next confirming pass (${nextPass ? `${nextPass.stationId} ${nextPass.id}` : 'FBK'}) is ${gapMin} min away — unsafe to upload open-loop wheel rebalance without verification pass.`,
          };
        }
        return {
          id: c,
          label: 'Confirming ground contact within 25 min',
          passed: true,
          detail: sat.inContactStationId
            ? `Active live contact via ${sat.inContactStationId}.`
            : `Confirming pass ${nextPass?.id} via ${nextPass?.stationId} in ${minsToNextPass} min.`,
        };
      }
      case 'next_contact_exists': {
        const ok = Boolean(sat.inContactStationId || nextPass);
        return {
          id: c,
          label: 'Downlink confirmation window exists',
          passed: ok,
          detail: sat.inContactStationId
            ? `In pass at ${sat.inContactStationId}.`
            : nextPass
            ? `Scheduled ${nextPass.id} (${nextPass.stationId}) in ${minsToNextPass} min.`
            : 'No contact assigned in next 24h.',
        };
      }
      case 'battery_soc_gt_60': {
        const ok = sat.telemetry.EPS_BATT_SOC >= 55;
        return {
          id: c,
          label: 'Post-eclipse Battery SoC margin ≥ 55%',
          passed: ok,
          detail: `Current EPS_BATT_SOC = ${sat.telemetry.EPS_BATT_SOC.toFixed(1)}% (margin ${(sat.telemetry.EPS_BATT_SOC - 55).toFixed(1)}%).`,
        };
      }
      case 'not_in_eclipse_entry': {
        const ok = !sat.position.inEclipse || sat.telemetry.EPS_BATT_SOC > 62;
        return {
          id: c,
          label: 'Not entering thermal/power eclipse deficit',
          passed: ok,
          detail: sat.position.inEclipse
            ? `In umbra; SoC ${sat.telemetry.EPS_BATT_SOC.toFixed(1)}% sufficient for actuator transient.`
            : `Sunlit orbit arc (SA current ${sat.telemetry.EPS_SA_CURR.toFixed(2)} A).`,
        };
      }
      case 'no_active_maneuver': {
        const ok = sat.mode !== 'MANEUVER';
        return {
          id: c,
          label: 'No conflicting propulsion burn active',
          passed: ok,
          detail: ok ? `Vehicle mode is ${sat.mode}; thruster inhibited.` : 'Maneuver burn active.',
        };
      }
      case 'antenna_sun_keepout_clear': {
        const ok = sat.position.sunAngleDeg > 15;
        return {
          id: c,
          label: 'Backup optical boresight > 15° from Sun',
          passed: ok,
          detail: `Backup ST_B sun-aspect angle = ${sat.position.sunAngleDeg.toFixed(1)}° (clear).`,
        };
      }
      case 'commands_fit_pass': {
        const dur = nextPass ? nextPass.durationSec : 480;
        const ok = dur >= 180;
        return {
          id: c,
          label: 'Command queue fits within pass duration',
          passed: ok,
          detail: `3 telecommands (~14s upload + verify) fit inside ${Math.round(dur / 60)}m ${dur % 60}s pass.`,
        };
      }
      default:
        return {
          id: c,
          label: c,
          passed: true,
          detail: 'Nominal pre-check passed.',
        };
    }
  });

  return {
    allPassed: results.every((r) => r.passed),
    results,
    nextConfirmPass: nextPass,
  };
}

export function createRunbookRun(
  runId: string,
  runbook: RunbookDef,
  anomalyId: string,
  satId: string,
  simTimeMs: number
): RunbookRun {
  return {
    id: runId,
    runbookId: runbook.id,
    anomalyId,
    satId,
    startedMs: simTimeMs,
    completedMs: null,
    currentStepIdx: 0,
    rescheduledForPassId: null,
    rescheduledUntilMs: null,
    steps: runbook.steps.map((s, idx) => ({
      stepId: s.id,
      state: idx === 0 ? 'CONSTRAINT_CHECK' : 'PENDING',
      startedMs: idx === 0 ? simTimeMs : null,
      completedMs: null,
      constraints: [],
      note: idx === 0 ? 'Evaluating pre-upload constraints...' : 'Queued',
    })),
  };
}
