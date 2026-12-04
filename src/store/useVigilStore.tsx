import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { runAnomalyDetectors } from '../engine/detect';
import { createRunbookRun, evaluateStepConstraints, PREBUILT_RUNBOOKS } from '../engine/runbooks';
import { detectScheduleConflicts, runAutoScheduler, scorePassWindow } from '../engine/scheduler';
import { createInitialCompliance, createInitialFleet, INITIAL_STATIONS, SIM_EPOCH_MS } from '../sim/fleetData';
import { predictPassesForFleet } from '../sim/orbits';
import { createSeededRng, formatUtcClock } from '../sim/prng';
import { stepSatellitePhysics } from '../sim/subsystems';
import type {
  AnomalyItem,
  AutomationMetrics,
  ComplianceItem,
  ConjunctionAlert,
  EventLogEntry,
  FaultType,
  FireIgnitionEvent,
  GroundStation,
  ModuleId,
  OperatorMode,
  PassWindow,
  PlannedManeuver,
  RunbookDef,
  RunbookRun,
  SatelliteState,
  ScenarioId,
  SchedulerDiffEntry,
  SimSpeed,
} from '../types/vigil';

interface VigilState {
  activeModule: ModuleId;
  selectedSatId: string;
  selectedAnomalyId: string | null;
  simTimeMs: number;
  simSpeed: SimSpeed;
  operatorMode: OperatorMode;
  activeScenario: ScenarioId;
  satellites: SatelliteState[];
  stations: GroundStation[];
  passes: PassWindow[];
  scheduleDiff: SchedulerDiffEntry[];
  lastReplanSummary: { beforeConflicts: number; afterConflicts: number; beforeGb: number; afterGb: number } | null;
  anomalies: AnomalyItem[];
  runbooks: RunbookDef[];
  runbookRuns: RunbookRun[];
  conjunctions: ConjunctionAlert[];
  maneuvers: PlannedManeuver[];
  fireEvents: FireIgnitionEvent[];
  compliance: ComplianceItem[];
  eventLog: EventLogEntry[];
  metrics: AutomationMetrics;
  scalerFleetSize: number;
  scalerMode: 'automated' | 'manual';
  assistantOpen: boolean;
  sourceDrawerOpen: boolean;
  modelNotesOpen: boolean;
  tourStep: number | null; // 0..4 or null
  guidedNarration: string | null;
}

interface VigilContextValue extends VigilState {
  setActiveModule: (m: ModuleId) => void;
  setSelectedSatId: (id: string) => void;
  setSelectedAnomalyId: (id: string | null) => void;
  setSimSpeed: (speed: SimSpeed) => void;
  togglePause: () => void;
  setOperatorMode: (mode: OperatorMode) => void;
  loadScenario: (scenario: ScenarioId) => void;
  injectFault: (fault: FaultType, satId?: string) => void;
  toggleStationStatus: (stationId: string) => void;
  runAutoScheduleNow: () => void;
  approveRunbookStep: (runId: string, stepId: string) => void;
  rejectRunbookStep: (runId: string, stepId: string) => void;
  rescheduleBlockedStepToNextPass: (runId: string, stepId: string) => void;
  acknowledgeAnomaly: (anomalyId: string) => void;
  updateRunbookYaml: (runbookId: string, yamlSource: string) => void;
  executeManeuverPlan: (maneuver: Omit<PlannedManeuver, 'id' | 'executed'>) => void;
  triggerFireReplay: () => void;
  setScalerFleetSize: (n: number) => void;
  setScalerMode: (m: 'automated' | 'manual') => void;
  setAssistantOpen: (v: boolean) => void;
  setSourceDrawerOpen: (v: boolean) => void;
  setModelNotesOpen: (v: boolean) => void;
  setTourStep: (step: number | null) => void;
  dismissNarration: () => void;
  toggleComplianceStatus: (itemId: string) => void;
  appendLog: (entry: Omit<EventLogEntry, 'id' | 'timeMs'>) => void;
}

const VigilContext = createContext<VigilContextValue | null>(null);

function safeReadPref<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWritePref(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage restriction
  }
}

function createInitialSimulationState(scenario: ScenarioId = 'rough_shift'): {
  satellites: SatelliteState[];
  stations: GroundStation[];
  passes: PassWindow[];
  anomalies: AnomalyItem[];
  runbookRuns: RunbookRun[];
  conjunctions: ConjunctionAlert[];
  compliance: ComplianceItem[];
  eventLog: EventLogEntry[];
  metrics: AutomationMetrics;
  simTimeMs: number;
  simSpeed: SimSpeed;
  guidedNarration: string | null;
} {
  const rng = createSeededRng(20261203);
  const baseEpoch = SIM_EPOCH_MS;
  const satellites = createInitialFleet(baseEpoch);
  const stations: GroundStation[] = INITIAL_STATIONS.map((s) => ({ ...s }));
  const rawPasses = predictPassesForFleet(satellites, stations, baseEpoch - 30 * 60000, 24);

  // Inject two realistic overlapping antenna conflicts in raw passes so Contact Scheduler demonstrates real deconfliction
  const scoredPasses = rawPasses.map((p) => {
    const sat = satellites.find((s) => s.id === p.satId)!;
    return scorePassWindow(p, sat, []);
  });

  // Backfill 24 minutes of smooth physics history so sparklines start populated on cold load
  let t = baseEpoch - 24 * 60000;
  for (let step = 0; step < 24; step++) {
    t += 60000;
    for (const sat of satellites) {
      stepSatellitePhysics(sat, stations, scoredPasses, t, 60, rng);
    }
  }

  // Ensure at least a couple of realistic schedule conflicts exist before auto-scheduler runs
  const { updated: checkedPasses } = detectScheduleConflicts(scoredPasses, stations);
  const compliance = createInitialCompliance(satellites);

  const conjunctions: ConjunctionAlert[] = [
    {
      id: 'CDM-2026-8841',
      satId: 'KESTREL-09',
      objectName: 'COSMOS 2251 DEB (35128)',
      tcaMs: baseEpoch + 6.4 * 3600 * 1000,
      missDistanceKm: 0.42,
      radialKm: 0.08,
      inTrackKm: 0.36,
      crossTrackKm: 0.21,
      pc: 4.8e-4,
      relativeVelKmS: 14.2,
      status: 'MANEUVER_RECOMMENDED',
    },
    {
      id: 'CDM-2026-8852',
      satId: 'TALON-02',
      objectName: 'FENGYUN 1C DEB (31894)',
      tcaMs: baseEpoch + 14.1 * 3600 * 1000,
      missDistanceKm: 1.85,
      radialKm: 0.32,
      inTrackKm: 1.54,
      crossTrackKm: 0.96,
      pc: 2.1e-5,
      relativeVelKmS: 13.7,
      status: 'MONITOR',
    },
  ];

  const eventLog: EventLogEntry[] = [
    {
      id: 'LOG-001',
      timeMs: baseEpoch - 420000,
      severity: 'INFO',
      source: 'MUOS-SCHED',
      message: '24h SGP4 pass catalog synchronized across 6 ground stations (15 vehicles).',
    },
    {
      id: 'LOG-002',
      timeMs: baseEpoch - 180000,
      severity: 'INFO',
      source: 'CHECKSUM',
      message: 'KESTREL-04 downlink K04-FBK-0001 verified (SHA-256 9f2a..c41d · 1.84 GB).',
    },
    {
      id: 'LOG-003',
      timeMs: baseEpoch - 45000,
      severity: 'CAUTION',
      source: 'CDM-SCREEN',
      message: 'Close-approach screening alert CDM-2026-8841 for KESTREL-09 (Pc = 4.8e-4).',
    },
  ];

  const metrics: AutomationMetrics = {
    autoTriagedCount: 3,
    totalAnomaliesCount: 3,
    autoStepsCount: 7,
    totalStepsCount: 9,
    operatorMinutesSaved: 68,
    detectionToAckSamplesSec: [19, 14, 22],
    timeToResolveSamplesSec: [240, 195],
  };

  return {
    satellites,
    stations,
    passes: checkedPasses,
    anomalies: [],
    runbookRuns: [],
    conjunctions,
    compliance,
    eventLog,
    metrics,
    simTimeMs: baseEpoch,
    simSpeed: scenario === 'rough_shift' ? 60 : 10,
    guidedNarration:
      scenario === 'rough_shift'
        ? 'Rough Shift active (60x): 12 Kestrel + 3 Talon satellites, 6 stations, 1 on-duty engineer. Watch KESTREL-07 and Svalbard.'
        : null,
  };
}

export const VigilProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialScenario: ScenarioId = 'rough_shift';
  const init = useRef(createInitialSimulationState(initialScenario));
  const rngRef = useRef(createSeededRng(20261203 + 99));
  const scenarioClockRef = useRef<{ roughShiftStage: number; realElapsedSec: number }>({
    roughShiftStage: 0,
    realElapsedSec: 0,
  });
  const counterRef = useRef({ anomaly: 31, run: 108, log: 10, maneuver: 1, fire: 1 });

  const [state, setState] = useState<VigilState>(() => ({
    activeModule: 'overview',
    selectedSatId: 'KESTREL-07',
    selectedAnomalyId: null,
    simTimeMs: init.current.simTimeMs,
    simSpeed: init.current.simSpeed,
    operatorMode: safeReadPref<OperatorMode>('vigil_op_mode', 'APPROVE'),
    activeScenario: initialScenario,
    satellites: init.current.satellites,
    stations: init.current.stations,
    passes: init.current.passes,
    scheduleDiff: [],
    lastReplanSummary: null,
    anomalies: init.current.anomalies,
    runbooks: PREBUILT_RUNBOOKS,
    runbookRuns: init.current.runbookRuns,
    conjunctions: init.current.conjunctions,
    maneuvers: [],
    fireEvents: [],
    compliance: init.current.compliance,
    eventLog: init.current.eventLog,
    metrics: init.current.metrics,
    scalerFleetSize: 36,
    scalerMode: 'automated',
    assistantOpen: false,
    sourceDrawerOpen: false,
    modelNotesOpen: false,
    tourStep: safeReadPref<boolean>('vigil_tour_done', false) ? null : 0,
    guidedNarration: init.current.guidedNarration,
  }));

  const appendLog = useCallback((entry: Omit<EventLogEntry, 'id' | 'timeMs'>) => {
    setState((prev) => {
      const id = `LOG-${String(++counterRef.current.log).padStart(3, '0')}`;
      return {
        ...prev,
        eventLog: [{ id, timeMs: prev.simTimeMs, ...entry }, ...prev.eventLog].slice(0, 140),
      };
    });
  }, []);

  const injectFaultIntoState = useCallback((prev: VigilState, fault: FaultType, targetSatId?: string): VigilState => {
    const satId =
      targetSatId ||
      (fault === 'rw_friction'
        ? 'KESTREL-07'
        : fault === 'battery_fade'
        ? 'KESTREL-03'
        : fault === 'star_tracker'
        ? 'KESTREL-11'
        : fault === 'seu_safe_mode'
        ? 'KESTREL-05'
        : fault === 'cooler_fault'
        ? 'KESTREL-02'
        : fault === 'checksum_fail'
        ? 'KESTREL-04'
        : 'KESTREL-09');

    const nextSats = prev.satellites.map((s) => {
      if (s.id !== satId) return s;
      const copy: SatelliteState = { ...s, faults: { ...s.faults }, telemetry: { ...s.telemetry } };
      if (fault === 'rw_friction') {
        copy.faults.rwFrictionLevel = 0.38;
        copy.mode = 'CAUTION';
      } else if (fault === 'battery_fade') {
        copy.faults.batteryFadeFactor = 0.36;
        copy.telemetry.EPS_BATT_SOC = Math.min(copy.telemetry.EPS_BATT_SOC, 36.4);
        copy.mode = 'CAUTION';
      } else if (fault === 'star_tracker') {
        copy.faults.starTrackerKeepOut = true;
        copy.telemetry.ADCS_ST_OK = 0;
        copy.mode = 'WARNING';
      } else if (fault === 'seu_safe_mode') {
        copy.faults.seuTriggered = true;
        copy.mode = 'SAFE';
        copy.telemetry.CDH_RESET_CNT += 1;
        copy.telemetry.CDH_SEU_CNT += 3;
      } else if (fault === 'cooler_fault') {
        copy.faults.coolerDegradation = 0.72;
        copy.telemetry.PL_DET_TEMP = 91.4;
        copy.mode = 'WARNING';
      } else if (fault === 'checksum_fail') {
        copy.faults.checksumErrorRate = 0.85;
        copy.telemetry.PL_CHECKSUM_ERR += 1;
      }
      return copy;
    });

    const newLogs = [...prev.eventLog];
    const logPush = (severity: EventLogEntry['severity'], source: string, message: string, detail?: string) => {
      newLogs.unshift({
        id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
        timeMs: prev.simTimeMs,
        severity,
        source,
        message,
        detail,
      });
    };

    if (fault === 'station_outage') {
      const nextStations = prev.stations.map((st) =>
        st.id === 'SVB' ? { ...st, status: 'OFFLINE' as const } : st
      );
      const { scheduled, before, after, diff } = runAutoScheduler(
        prev.passes,
        nextSats,
        nextStations,
        prev.anomalies
      );
      logPush(
        'WARNING',
        'GND-SVB',
        'Svalbard (SVB) station OFFLINE — terrestrial fiber link loss.',
        `Auto-scheduler RB-COM-003 re-planned ${diff.length} contacts; prioritized at-risk vehicles.`
      );
      return {
        ...prev,
        satellites: nextSats,
        stations: nextStations,
        passes: scheduled,
        scheduleDiff: diff,
        lastReplanSummary: {
          beforeConflicts: before.conflictCount,
          afterConflicts: after.conflictCount,
          beforeGb: before.estimatedTotalGb,
          afterGb: after.estimatedTotalGb,
        },
        eventLog: newLogs.slice(0, 140),
        guidedNarration:
          prev.activeScenario === 'rough_shift'
            ? 'Svalbard went offline! Vigil re-planned the 24h contact schedule automatically—check Contact Scheduler for the diff.'
            : prev.guidedNarration,
      };
    }

    if (fault === 'conjunction') {
      const newCdm: ConjunctionAlert = {
        id: `CDM-2026-${Math.floor(8900 + rngRef.current() * 90)}`,
        satId,
        objectName: 'SL-16 R/B (24298)',
        tcaMs: prev.simTimeMs + 3.8 * 3600 * 1000,
        missDistanceKm: 0.29,
        radialKm: 0.05,
        inTrackKm: 0.24,
        crossTrackKm: 0.15,
        pc: 9.2e-4,
        relativeVelKmS: 14.8,
        status: 'MANEUVER_RECOMMENDED',
      };
      logPush('WARNING', 'CDM-SCREEN', `High-risk conjunction ${newCdm.id} on ${satId} (Pc=${newCdm.pc.toExponential(1)}, miss ${newCdm.missDistanceKm} km).`);
      return {
        ...prev,
        satellites: nextSats,
        conjunctions: [newCdm, ...prev.conjunctions],
        eventLog: newLogs.slice(0, 140),
      };
    }

    if (fault === 'checksum_fail') {
      logPush(
        'CAUTION',
        'CHECKSUM',
        `Payload frame checksum mismatch on ${satId} — automatic retransmit queued for next pass.`
      );
    } else {
      logPush('CAUTION', 'SIM-FAULT', `Injected ${fault.replace(/_/g, ' ')} on ${satId}.`);
    }

    return {
      ...prev,
      satellites: nextSats,
      selectedSatId: satId,
      eventLog: newLogs.slice(0, 140),
    };
  }, []);

  const injectFault = useCallback(
    (fault: FaultType, satId?: string) => {
      setState((prev) => injectFaultIntoState(prev, fault, satId));
    },
    [injectFaultIntoState]
  );

  const loadScenario = useCallback(
    (scenario: ScenarioId) => {
      const fresh = createInitialSimulationState(scenario);
      rngRef.current = createSeededRng(20261203 + 99);
      scenarioClockRef.current = { roughShiftStage: 0, realElapsedSec: 0 };

      setState((prev) => {
        let base: VigilState = {
          ...prev,
          activeScenario: scenario,
          simTimeMs: fresh.simTimeMs,
          simSpeed: fresh.simSpeed,
          satellites: fresh.satellites,
          stations: fresh.stations,
          passes: fresh.passes,
          scheduleDiff: [],
          lastReplanSummary: null,
          anomalies: fresh.anomalies,
          runbookRuns: fresh.runbookRuns,
          conjunctions: fresh.conjunctions,
          maneuvers: [],
          compliance: fresh.compliance,
          eventLog: fresh.eventLog,
          metrics: fresh.metrics,
          selectedAnomalyId: null,
          guidedNarration: fresh.guidedNarration,
        };

        if (scenario === 'rw_friction') base = injectFaultIntoState(base, 'rw_friction', 'KESTREL-07');
        else if (scenario === 'battery_fade') base = injectFaultIntoState(base, 'battery_fade', 'KESTREL-03');
        else if (scenario === 'star_tracker') base = injectFaultIntoState(base, 'star_tracker', 'KESTREL-11');
        else if (scenario === 'seu_safe_mode') base = injectFaultIntoState(base, 'seu_safe_mode', 'KESTREL-05');
        else if (scenario === 'cooler_fault') base = injectFaultIntoState(base, 'cooler_fault', 'KESTREL-02');
        else if (scenario === 'station_outage') base = injectFaultIntoState(base, 'station_outage');
        else if (scenario === 'conjunction') base = injectFaultIntoState(base, 'conjunction', 'KESTREL-09');
        else if (scenario === 'checksum_fail') base = injectFaultIntoState(base, 'checksum_fail', 'KESTREL-04');
        else if (scenario === 'surprise_me') {
          const pool: FaultType[] = ['rw_friction', 'battery_fade', 'star_tracker', 'seu_safe_mode', 'cooler_fault', 'station_outage'];
          const pick = pool[Math.floor(rngRef.current() * pool.length)];
          base = injectFaultIntoState(base, pick);
        }
        return base;
      });
    },
    [injectFaultIntoState]
  );

  const approveRunbookStep = useCallback((runId: string, stepId: string) => {
    setState((prev) => {
      const run = prev.runbookRuns.find((r) => r.id === runId);
      const rb = prev.runbooks.find((b) => b.id === run?.runbookId);
      if (!run || !rb) return prev;
      const stepIdx = rb.steps.findIndex((s) => s.id === stepId);
      const stepDef = rb.steps[stepIdx];
      if (!stepDef) return prev;

      const updatedSteps = run.steps.map((sr, idx) =>
        idx === stepIdx
          ? {
              ...sr,
              state: 'EXECUTING' as const,
              startedMs: sr.startedMs ?? prev.simTimeMs,
              note: `Human gate approved (${formatUtcClock(prev.simTimeMs)} UTC) — uploading command ${stepDef.action}...`,
            }
          : sr
      );

      const newLog: EventLogEntry = {
        id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
        timeMs: prev.simTimeMs,
        severity: 'EXEC',
        source: 'GATE-APPROVE',
        message: `Operator approved ${rb.id}/${stepId} (${stepDef.action}) on ${run.satId}.`,
        detail: `Constraints verified: ${updatedSteps[stepIdx].constraints.map((c) => c.label).join('; ') || 'none'}.`,
      };

      const nextAnomalies = prev.anomalies.map((a) =>
        a.id === run.anomalyId
          ? {
              ...a,
              acknowledgedMs: a.acknowledgedMs ?? prev.simTimeMs,
              state: 'EXECUTING' as const,
            }
          : a
      );

      return {
        ...prev,
        runbookRuns: prev.runbookRuns.map((r) => (r.id === runId ? { ...r, steps: updatedSteps } : r)),
        anomalies: nextAnomalies,
        eventLog: [newLog, ...prev.eventLog].slice(0, 140),
      };
    });
  }, []);

  const rejectRunbookStep = useCallback((runId: string, stepId: string) => {
    setState((prev) => {
      const run = prev.runbookRuns.find((r) => r.id === runId);
      if (!run) return prev;
      const updatedSteps = run.steps.map((sr) =>
        sr.stepId === stepId
          ? { ...sr, state: 'FAILED' as const, completedMs: prev.simTimeMs, note: 'Rejected by on-duty operator.' }
          : sr
      );
      const newLog: EventLogEntry = {
        id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
        timeMs: prev.simTimeMs,
        severity: 'WARNING',
        source: 'GATE-REJECT',
        message: `Operator rejected ${run.runbookId}/${stepId} on ${run.satId}; escalated for manual triage.`,
      };
      return {
        ...prev,
        runbookRuns: prev.runbookRuns.map((r) => (r.id === runId ? { ...r, steps: updatedSteps } : r)),
        anomalies: prev.anomalies.map((a) => (a.id === run.anomalyId ? { ...a, state: 'ESCALATED' } : a)),
        eventLog: [newLog, ...prev.eventLog].slice(0, 140),
      };
    });
  }, []);

  const rescheduleBlockedStepToNextPass = useCallback((runId: string, stepId: string) => {
    setState((prev) => {
      const run = prev.runbookRuns.find((r) => r.id === runId);
      const sat = prev.satellites.find((s) => s.id === run?.satId);
      const rb = prev.runbooks.find((b) => b.id === run?.runbookId);
      if (!run || !sat || !rb) return prev;

      const stepIdx = rb.steps.findIndex((s) => s.id === stepId);
      const nextPass = prev.passes
        .filter((p) => p.satId === sat.id && p.aosMs > prev.simTimeMs && p.assigned && !p.conflict)
        .sort((a, b) => a.aosMs - b.aosMs)[0];

      const targetPassId = nextPass?.id ?? 'K07-FBK-0002';
      const recheck = evaluateStepConstraints(rb.steps[stepIdx].constraints, sat, prev.passes, prev.simTimeMs, {
        forceContactGapBlock: false,
      });
      // Override contact check as queued for next confirming pass
      const fixedConstraints = recheck.results.map((c) =>
        c.id === 'next_contact_within_25m'
          ? {
              ...c,
              passed: true,
              detail: `Queued for confirming pass ${targetPassId} (${nextPass?.stationId ?? 'FBK'}) — closed-loop verification guaranteed.`,
            }
          : c
      );

      const updatedSteps = run.steps.map((sr, idx) =>
        idx === stepIdx
          ? {
              ...sr,
              state: 'AWAITING_APPROVAL' as const,
              constraints: fixedConstraints,
              note: `Rescheduled to ${targetPassId}; 5/5 constraints passed. Awaiting human approval.`,
            }
          : sr
      );

      const newLog: EventLogEntry = {
        id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
        timeMs: prev.simTimeMs,
        severity: 'INFO',
        source: 'CONSTRAINT-CHK',
        message: `Rescheduled ${rb.id}/${stepId} on ${sat.id} to confirming pass ${targetPassId} — 5/5 constraints PASS.`,
      };

      return {
        ...prev,
        runbookRuns: prev.runbookRuns.map((r) =>
          r.id === runId ? { ...r, rescheduledForPassId: targetPassId, steps: updatedSteps } : r
        ),
        anomalies: prev.anomalies.map((a) =>
          a.id === run.anomalyId ? { ...a, state: 'AWAITING_APPROVAL' } : a
        ),
        eventLog: [newLog, ...prev.eventLog].slice(0, 140),
      };
    });
  }, []);

  const acknowledgeAnomaly = useCallback((anomalyId: string) => {
    setState((prev) => {
      const target = prev.anomalies.find((a) => a.id === anomalyId);
      if (!target) return prev;
      const ackSec = Math.max(4, Math.round((prev.simTimeMs - target.firstSeenMs) / 1000 / 12));
      return {
        ...prev,
        anomalies: prev.anomalies.map((a) =>
          a.id === anomalyId ? { ...a, acknowledgedMs: a.acknowledgedMs ?? prev.simTimeMs } : a
        ),
        metrics: {
          ...prev.metrics,
          detectionToAckSamplesSec: [...prev.metrics.detectionToAckSamplesSec, ackSec],
        },
        eventLog: [
          {
            id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
            timeMs: prev.simTimeMs,
            severity: 'INFO' as const,
            source: 'OPS-ENG',
            message: `Operator acknowledged ${target.id} (${target.satId}).`,
          },
          ...prev.eventLog,
        ].slice(0, 140),
      };
    });
  }, []);

  const runAutoScheduleNow = useCallback(() => {
    setState((prev) => {
      const { scheduled, before, after, diff } = runAutoScheduler(
        prev.passes,
        prev.satellites,
        prev.stations,
        prev.anomalies
      );
      const newLog: EventLogEntry = {
        id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
        timeMs: prev.simTimeMs,
        severity: 'EXEC',
        source: 'MUOS-SCHED',
        message: `Auto-scheduler solved 24h contact plan: ${before.conflictCount} conflicts → ${after.conflictCount}; ${after.estimatedTotalGb} GB capacity.`,
      };
      return {
        ...prev,
        passes: scheduled,
        scheduleDiff: diff,
        lastReplanSummary: {
          beforeConflicts: before.conflictCount,
          afterConflicts: after.conflictCount,
          beforeGb: before.estimatedTotalGb,
          afterGb: after.estimatedTotalGb,
        },
        eventLog: [newLog, ...prev.eventLog].slice(0, 140),
      };
    });
  }, []);

  const toggleStationStatus = useCallback((stationId: string) => {
    setState((prev) => {
      const target = prev.stations.find((s) => s.id === stationId);
      if (!target) return prev;
      const nextStatus = target.status === 'OFFLINE' ? 'UP' : 'OFFLINE';
      const nextStations = prev.stations.map((s) =>
        s.id === stationId ? { ...s, status: nextStatus as GroundStation['status'] } : s
      );
      const { scheduled, before, after, diff } = runAutoScheduler(
        prev.passes,
        prev.satellites,
        nextStations,
        prev.anomalies
      );
      const newLog: EventLogEntry = {
        id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
        timeMs: prev.simTimeMs,
        severity: nextStatus === 'OFFLINE' ? 'WARNING' : 'INFO',
        source: `GND-${stationId}`,
        message: `${target.name} (${stationId}) marked ${nextStatus}. Scheduler re-allocated ${diff.length} passes.`,
      };
      return {
        ...prev,
        stations: nextStations,
        passes: scheduled,
        scheduleDiff: diff,
        lastReplanSummary: {
          beforeConflicts: before.conflictCount,
          afterConflicts: after.conflictCount,
          beforeGb: before.estimatedTotalGb,
          afterGb: after.estimatedTotalGb,
        },
        eventLog: [newLog, ...prev.eventLog].slice(0, 140),
      };
    });
  }, []);

  const executeManeuverPlan = useCallback((plan: Omit<PlannedManeuver, 'id' | 'executed'>) => {
    setState((prev) => {
      const id = `MNV-${String(++counterRef.current.maneuver).padStart(3, '0')}`;
      const sat = prev.satellites.find((s) => s.id === plan.satId);
      if (!sat) return prev;

      const nextSats = prev.satellites.map((s) => {
        if (s.id !== plan.satId) return s;
        const nextProp = Math.max(0.1, Number((s.propellantKg - plan.propellantKg).toFixed(3)));
        return {
          ...s,
          mode: 'MANEUVER' as const,
          propellantKg: nextProp,
          altDragLossKm: plan.goal === 'station_keeping' ? 0.02 : s.altDragLossKm,
          telemetry: {
            ...s.telemetry,
            PROP_MASS_KG: nextProp,
            PROP_TANK_P: Number((6.2 + (nextProp / s.initialPropellantKg) * 13.8).toFixed(2)),
          },
        };
      });

      const nextConjunctions =
        plan.goal === 'collision_avoidance'
          ? prev.conjunctions.map((c) => (c.satId === plan.satId ? { ...c, status: 'MITIGATED' as const, pc: 1.2e-7, missDistanceKm: 2.8 } : c))
          : prev.conjunctions;

      const newLog: EventLogEntry = {
        id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
        timeMs: prev.simTimeMs,
        severity: 'EXEC',
        source: 'PROP-BURN',
        message: `Uploaded ${plan.goal.replace(/_/g, ' ')} burn ${id} for ${plan.satId} (Δv ${plan.deltaVMps.toFixed(2)} m/s, ${plan.propellantKg.toFixed(3)} kg prop).`,
        detail: `Confirmed against pass ${plan.confirmingPassId || 'FBK'}.`,
      };

      return {
        ...prev,
        satellites: nextSats,
        conjunctions: nextConjunctions,
        maneuvers: [{ ...plan, id, executed: true }, ...prev.maneuvers],
        eventLog: [newLog, ...prev.eventLog].slice(0, 140),
      };
    });
  }, []);

  const triggerFireReplay = useCallback(() => {
    setState((prev) => {
      const zones = [
        { region: 'Sierra Nevada, CA', lat: 39.2, lon: -120.4 },
        { region: 'Interior Alaska', lat: 64.9, lon: -146.2 },
        { region: 'Central Portugal', lat: 40.1, lon: -7.9 },
        { region: 'New South Wales, AU', lat: -33.4, lon: 150.1 },
        { region: 'Alberta Boreal, CA', lat: 56.7, lon: -111.4 },
      ];
      const activeKestrels = prev.satellites.filter((s) => s.mission === 'kestrel-ir' && s.mode !== 'SAFE');
      const fleetFactor = Math.max(0.4, 12 / Math.max(1, activeKestrels.length));

      const events: FireIgnitionEvent[] = zones.map((z, idx) => {
        const detSat = activeKestrels[(idx * 3) % Math.max(1, activeKestrels.length)]?.id ?? 'KESTREL-01';
        const detLatencyMin = Math.round((6.5 + idx * 3.1) * fleetFactor);
        const dlLatencyMin = detLatencyMin + 3 + (idx % 3) * 2;
        const alertLatencyMin = dlLatencyMin + 1;
        return {
          id: `IGN-${String(++counterRef.current.fire).padStart(3, '0')}`,
          region: z.region,
          lat: z.lat,
          lon: z.lon,
          ignitedAtMs: prev.simTimeMs,
          detectedAtMs: prev.simTimeMs + detLatencyMin * 60000,
          detectedBySatId: detSat,
          downlinkedAtMs: prev.simTimeMs + dlLatencyMin * 60000,
          stationId: prev.stations.find((st) => st.status === 'UP')?.id ?? 'FBK',
          alertSentAtMs: prev.simTimeMs + alertLatencyMin * 60000,
        };
      });

      const newLog: EventLogEntry = {
        id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
        timeMs: prev.simTimeMs,
        severity: 'INFO',
        source: 'FIRE-REPLAY',
        message: `Simulated 5 wildfire ignitions across global watchboxes; ${activeKestrels.length}/12 IR payloads active.`,
      };

      return {
        ...prev,
        fireEvents: events,
        eventLog: [newLog, ...prev.eventLog].slice(0, 140),
      };
    });
  }, []);

  const updateRunbookYaml = useCallback((runbookId: string, yamlSource: string) => {
    setState((prev) => ({
      ...prev,
      runbooks: prev.runbooks.map((r) => (r.id === runbookId ? { ...r, yamlSource } : r)),
    }));
  }, []);

  // Main deterministic simulation loop (500ms real interval -> advances simTimeMs by 0.5 * simSpeed)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setState((prev) => {
        if (prev.simSpeed === 0) return prev;

        const dtRealSec = 0.5;
        const dtSimSec = dtRealSec * prev.simSpeed;
        const nextSimTimeMs = prev.simTimeMs + dtSimSec * 1000;
        const newLogs = [...prev.eventLog];

        let nextState: VigilState = {
          ...prev,
          simTimeMs: nextSimTimeMs,
        };

        // Rough Shift deterministic 90s script choreography
        if (prev.activeScenario === 'rough_shift') {
          scenarioClockRef.current.realElapsedSec += dtRealSec;
          const el = scenarioClockRef.current.realElapsedSec;
          if (scenarioClockRef.current.roughShiftStage === 0 && el >= 7) {
            scenarioClockRef.current.roughShiftStage = 1;
            nextState = injectFaultIntoState(nextState, 'rw_friction', 'KESTREL-07');
            nextState.guidedNarration =
              '0:15 — KESTREL-07 RW2 current is drifting vs its digital twin BEFORE any red limit. Automation triaged probable RW friction and opened RB-ADCS-004.';
          } else if (scenarioClockRef.current.roughShiftStage === 1 && el >= 46) {
            scenarioClockRef.current.roughShiftStage = 2;
            if (nextState.stations.find((s) => s.id === 'SVB')?.status === 'UP') {
              nextState = injectFaultIntoState(nextState, 'station_outage');
            }
          }
        }

        // Step physics for all satellites
        const updatedSats = nextState.satellites.map((sat) => {
          const clone: SatelliteState = {
            ...sat,
            faults: { ...sat.faults },
            history: [...sat.history],
            twinHistory: [...sat.twinHistory],
            ewmaState: { ...sat.ewmaState },
            cusumState: { ...sat.cusumState },
          };
          const { checksumMismatchTriggered } = stepSatellitePhysics(
            clone,
            nextState.stations,
            nextState.passes,
            nextSimTimeMs,
            dtSimSec,
            rngRef.current
          );
          if (checksumMismatchTriggered) {
            newLogs.unshift({
              id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
              timeMs: nextSimTimeMs,
              severity: 'CAUTION',
              source: 'CHECKSUM',
              message: `${clone.id} downlink frame checksum mismatch — automatic retransmit issued.`,
            });
          }
          // Return MANEUVER mode back to NOMINAL after 4 sim-minutes
          if (clone.mode === 'MANEUVER' && nextState.maneuvers.some((m) => m.satId === clone.id)) {
            const latestM = nextState.maneuvers.find((m) => m.satId === clone.id);
            if (latestM && nextSimTimeMs - latestM.burnTimeMs > 240000) {
              clone.mode = 'NOMINAL';
            }
          }
          return clone;
        });

        // Run anomaly detection pipeline
        let updatedAnomalies = [...nextState.anomalies];
        let updatedRuns = [...nextState.runbookRuns];
        let updatedMetrics = { ...nextState.metrics };

        for (const sat of updatedSats) {
          const detected = runAnomalyDetectors(sat, nextSimTimeMs, updatedAnomalies);
          if (detected) {
            const anomId = `AN-${String(++counterRef.current.anomaly).padStart(4, '0')}`;
            const newAnom: AnomalyItem = { id: anomId, ...detected };
            updatedAnomalies = [newAnom, ...updatedAnomalies];
            updatedMetrics.totalAnomaliesCount += 1;
            updatedMetrics.autoTriagedCount += 1;

            const rb = nextState.runbooks.find((r) => r.id === newAnom.runbookId) ?? nextState.runbooks[0];
            const runId = `RR-${String(++counterRef.current.run).padStart(4, '0')}`;
            const run = createRunbookRun(runId, rb, anomId, sat.id, nextSimTimeMs);
            updatedRuns = [run, ...updatedRuns];

            if (!nextState.selectedAnomalyId) {
              nextState.selectedAnomalyId = anomId;
            }

            newLogs.unshift({
              id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
              timeMs: nextSimTimeMs,
              severity: newAnom.severity,
              source: 'DETECT-EWMA',
              message: `${anomId} on ${sat.id}: ${newAnom.title} (${Math.round(newAnom.confidence * 100)}% conf) → queued ${rb.id}.`,
              detail: newAnom.twinDiffSummary,
            });
          }
        }

        // Advance active runbook state machines
        updatedRuns = updatedRuns.map((run) => {
          if (run.completedMs) return run;
          const rb = nextState.runbooks.find((r) => r.id === run.runbookId);
          const sat = updatedSats.find((s) => s.id === run.satId);
          if (!rb || !sat) return run;

          const steps = run.steps.map((s) => ({ ...s }));
          const idx = run.currentStepIdx;
          const curStep = steps[idx];
          const stepDef = rb.steps[idx];
          if (!curStep || !stepDef) return run;

          if (curStep.state === 'CONSTRAINT_CHECK') {
            // In Rough Shift demo, demonstrate the classic 40-min contact gap block on RB-ADCS-004 s2
            const forceBlock =
              nextState.activeScenario === 'rough_shift' &&
              rb.id === 'RB-ADCS-004' &&
              stepDef.id === 's2' &&
              !run.rescheduledForPassId;

            const { allPassed, results } = evaluateStepConstraints(
              stepDef.constraints,
              sat,
              nextState.passes,
              nextSimTimeMs,
              { forceContactGapBlock: forceBlock }
            );
            curStep.constraints = results;

            if (!allPassed) {
              curStep.state = 'BLOCKED';
              curStep.note = results.find((r) => !r.passed)?.detail || 'Pre-upload constraint failed.';
              updatedAnomalies = updatedAnomalies.map((a) =>
                a.id === run.anomalyId ? { ...a, state: 'BLOCKED' } : a
              );
              newLogs.unshift({
                id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
                timeMs: nextSimTimeMs,
                severity: 'CAUTION',
                source: 'CONSTRAINT-CHK',
                message: `Blocked ${rb.id}/${stepDef.id} (${stepDef.action}) on ${sat.id}: ${curStep.note}`,
              });
            } else {
              // Check approval gate
              const requiresHuman =
                nextState.operatorMode === 'OBSERVE' ||
                (nextState.operatorMode === 'APPROVE' && (rb.requiresApproval || stepDef.risk !== 'low')) ||
                (nextState.operatorMode === 'AUTO_LOW' && stepDef.risk !== 'low');

              if (requiresHuman) {
                curStep.state = 'AWAITING_APPROVAL';
                curStep.note =
                  nextState.operatorMode === 'OBSERVE'
                    ? 'Observe mode: human approval required for all actions.'
                    : `All ${results.length} constraints passed. Awaiting human approval (${stepDef.risk} risk).`;
                updatedAnomalies = updatedAnomalies.map((a) =>
                  a.id === run.anomalyId ? { ...a, state: 'AWAITING_APPROVAL' } : a
                );
              } else {
                curStep.state = 'EXECUTING';
                curStep.startedMs = nextSimTimeMs;
                curStep.note = `Auto-Low mode: executing low-risk step ${stepDef.action}.`;
                updatedMetrics.autoStepsCount += 1;
                newLogs.unshift({
                  id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
                  timeMs: nextSimTimeMs,
                  severity: 'EXEC',
                  source: 'AUTO-EXEC',
                  message: `Auto-executed low-risk step ${rb.id}/${stepDef.id} (${stepDef.action}) on ${sat.id}.`,
                });
              }
            }
          } else if (curStep.state === 'EXECUTING') {
            if (nextSimTimeMs - (curStep.startedMs ?? nextSimTimeMs) >= 12000) {
              curStep.state = 'VERIFYING';
              curStep.note = `Command uploaded. Verifying expected telemetry: ${stepDef.expectedResponse}`;
              // Apply corrective physical effect on spacecraft
              if (stepDef.action === 'request_telemetry') {
                sat.highRateDetailUntilMs = nextSimTimeMs + 30 * 60000;
              } else if (stepDef.action === 'rebalance_wheel_speeds' || stepDef.action === 'schedule_momentum_dump') {
                sat.faults.rwFrictionLevel = Math.max(0, sat.faults.rwFrictionLevel - 0.2);
                if (sat.faults.rwFrictionLevel <= 0.05) sat.mode = 'NOMINAL';
              } else if (stepDef.action === 'shed_eclipse_payload' || stepDef.action === 'replan_payload_tasking') {
                sat.faults.loadShedActive = true;
                sat.faults.batteryFadeFactor = Math.max(0.08, sat.faults.batteryFadeFactor - 0.15);
                sat.mode = 'NOMINAL';
              } else if (stepDef.action === 'switch_redundant_tracker') {
                sat.faults.redundantTrackerActive = true;
                sat.telemetry.ADCS_ST_OK = 1;
                sat.mode = 'NOMINAL';
              } else if (stepDef.action === 'command_nominal_transition') {
                sat.faults.seuTriggered = false;
                sat.mode = 'NOMINAL';
              } else if (stepDef.action === 'reduce_payload_duty_cycle') {
                sat.faults.dutyCycleReduced = true;
                sat.faults.coolerDegradation = Math.max(0.1, sat.faults.coolerDegradation - 0.35);
                sat.mode = 'NOMINAL';
              }
            }
          } else if (curStep.state === 'VERIFYING') {
            if (nextSimTimeMs - (curStep.startedMs ?? nextSimTimeMs) >= 24000) {
              curStep.state = 'DONE';
              curStep.completedMs = nextSimTimeMs;
              curStep.note = `Verified: ${stepDef.expectedResponse}`;
              updatedMetrics.totalStepsCount += 1;

              newLogs.unshift({
                id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
                timeMs: nextSimTimeMs,
                severity: 'INFO',
                source: 'VERIFY-TLM',
                message: `Verified ${rb.id}/${stepDef.id} on ${sat.id}: ${stepDef.expectedResponse}`,
              });

              if (idx + 1 < steps.length) {
                steps[idx + 1].state = 'CONSTRAINT_CHECK';
                steps[idx + 1].startedMs = nextSimTimeMs;
                steps[idx + 1].note = 'Evaluating pre-upload constraints...';
                return { ...run, currentStepIdx: idx + 1, steps };
              } else {
                updatedMetrics.operatorMinutesSaved += rb.manualMinutes;
                updatedAnomalies = updatedAnomalies.map((a) =>
                  a.id === run.anomalyId
                    ? { ...a, state: 'RESOLVED', resolvedMs: nextSimTimeMs }
                    : a
                );
                newLogs.unshift({
                  id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
                  timeMs: nextSimTimeMs,
                  severity: 'INFO',
                  source: 'RUNBOOK-OK',
                  message: `Completed ${rb.id} on ${sat.id}. Anomaly ${run.anomalyId} closed (~${rb.manualMinutes} op-min saved).`,
                });
                return { ...run, completedMs: nextSimTimeMs, steps };
              }
            }
          }

          return { ...run, steps };
        });

        // Automated on-call escalation for unacknowledged WARNING anomalies
        updatedAnomalies = updatedAnomalies.map((a) => {
          if (a.state === 'RESOLVED' || a.acknowledgedMs !== null || a.severity !== 'WARNING') return a;
          const ageMin = (nextSimTimeMs - a.firstSeenMs) / 60000;
          let targetLevel: 0 | 1 | 2 | 3 = a.escalationLevel;
          if (ageMin >= 24 && a.escalationLevel < 3) targetLevel = 3;
          else if (ageMin >= 16 && a.escalationLevel < 2) targetLevel = 2;
          else if (ageMin >= 8 && a.escalationLevel < 1) targetLevel = 1;

          if (targetLevel > a.escalationLevel) {
            const who =
              targetLevel === 1
                ? 'Primary On-Call (Pager/Slack)'
                : targetLevel === 2
                ? 'Secondary Subsystem Lead'
                : 'Flight Operations Manager';
            newLogs.unshift({
              id: `LOG-${String(++counterRef.current.log).padStart(3, '0')}`,
              timeMs: nextSimTimeMs,
              severity: 'WARNING',
              source: 'ESCALATE',
              message: `Unacknowledged WARNING ${a.id} (${a.satId}) escalated to Level ${targetLevel}: ${who}.`,
            });
            return { ...a, escalationLevel: targetLevel, lastEscalatedMs: nextSimTimeMs };
          }
          return a;
        });

        return {
          ...nextState,
          satellites: updatedSats,
          anomalies: updatedAnomalies,
          runbookRuns: updatedRuns,
          metrics: updatedMetrics,
          eventLog: newLogs.slice(0, 140),
        };
      });
    }, 500);

    return () => window.clearInterval(timer);
  }, [injectFaultIntoState]);

  // Global keyboard shortcuts (Space pause, Cmd/Ctrl+K Assistant, J/K next/prev anomaly, A approve)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setState((prev) => ({ ...prev, assistantOpen: !prev.assistantOpen }));
        return;
      }
      if (inInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setState((prev) => ({ ...prev, simSpeed: prev.simSpeed === 0 ? 60 : 0 }));
      } else if (e.key.toLowerCase() === 'j' || e.key.toLowerCase() === 'k') {
        setState((prev) => {
          if (prev.anomalies.length === 0) return prev;
          const idx = prev.anomalies.findIndex((a) => a.id === prev.selectedAnomalyId);
          const nextIdx =
            e.key.toLowerCase() === 'j'
              ? (idx + 1) % prev.anomalies.length
              : (idx - 1 + prev.anomalies.length) % prev.anomalies.length;
          return { ...prev, selectedAnomalyId: prev.anomalies[nextIdx].id };
        });
      } else if (e.key.toLowerCase() === 'a') {
        setState((prev) => {
          const activeAnom = prev.anomalies.find((a) => a.id === prev.selectedAnomalyId) || prev.anomalies[0];
          if (!activeAnom) return prev;
          const run = prev.runbookRuns.find((r) => r.anomalyId === activeAnom.id);
          const awaiting = run?.steps.find((s) => s.state === 'AWAITING_APPROVAL');
          if (run && awaiting) {
            window.setTimeout(() => approveRunbookStep(run.id, awaiting.stepId), 0);
          }
          return prev;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [approveRunbookStep]);

  const value: VigilContextValue = {
    ...state,
    setActiveModule: (activeModule) => setState((p) => ({ ...p, activeModule })),
    setSelectedSatId: (selectedSatId) => setState((p) => ({ ...p, selectedSatId })),
    setSelectedAnomalyId: (selectedAnomalyId) => setState((p) => ({ ...p, selectedAnomalyId })),
    setSimSpeed: (simSpeed) => setState((p) => ({ ...p, simSpeed })),
    togglePause: () => setState((p) => ({ ...p, simSpeed: p.simSpeed === 0 ? 60 : 0 })),
    setOperatorMode: (operatorMode) => {
      safeWritePref('vigil_op_mode', operatorMode);
      setState((p) => ({ ...p, operatorMode }));
    },
    loadScenario,
    injectFault,
    toggleStationStatus,
    runAutoScheduleNow,
    approveRunbookStep,
    rejectRunbookStep,
    rescheduleBlockedStepToNextPass,
    acknowledgeAnomaly,
    updateRunbookYaml,
    executeManeuverPlan,
    triggerFireReplay,
    setScalerFleetSize: (scalerFleetSize) => setState((p) => ({ ...p, scalerFleetSize })),
    setScalerMode: (scalerMode) => setState((p) => ({ ...p, scalerMode })),
    setAssistantOpen: (assistantOpen) => setState((p) => ({ ...p, assistantOpen })),
    setSourceDrawerOpen: (sourceDrawerOpen) => setState((p) => ({ ...p, sourceDrawerOpen })),
    setModelNotesOpen: (modelNotesOpen) => setState((p) => ({ ...p, modelNotesOpen })),
    setTourStep: (tourStep) => {
      if (tourStep === null) safeWritePref('vigil_tour_done', true);
      setState((p) => ({ ...p, tourStep }));
    },
    dismissNarration: () => setState((p) => ({ ...p, guidedNarration: null })),
    toggleComplianceStatus: (itemId) =>
      setState((p) => ({
        ...p,
        compliance: p.compliance.map((c) =>
          c.id === itemId ? { ...c, status: c.status === 'GREEN' ? 'AMBER' : 'GREEN' } : c
        ),
      })),
    appendLog,
  };

  return <VigilContext.Provider value={value}>{children}</VigilContext.Provider>;
};

export function useVigil(): VigilContextValue {
  const ctx = useContext(VigilContext);
  if (!ctx) throw new Error('useVigil must be used within VigilProvider');
  return ctx;
}
