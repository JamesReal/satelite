export type ModuleId =
  | 'overview'
  | 'satellite'
  | 'scheduler'
  | 'anomalies'
  | 'maneuvers'
  | 'coverage'
  | 'scaler'
  | 'compliance';

export type OperatorMode = 'OBSERVE' | 'APPROVE' | 'AUTO_LOW';

export type SimSpeed = 0 | 1 | 10 | 60 | 600;

export type SatelliteMode = 'NOMINAL' | 'CAUTION' | 'WARNING' | 'SAFE' | 'MANEUVER' | 'COMMISSIONING';

export type HealthSeverity = 'NOMINAL' | 'CAUTION' | 'WARNING' | 'SAFE';

export type MissionType = 'kestrel-ir' | 'talon-rf';

export type StationStatus = 'UP' | 'DEGRADED' | 'MAINTENANCE' | 'OFFLINE';

export type FaultType =
  | 'rw_friction'
  | 'battery_fade'
  | 'star_tracker'
  | 'seu_safe_mode'
  | 'cooler_fault'
  | 'station_outage'
  | 'conjunction'
  | 'checksum_fail';

export type ScenarioId =
  | 'rough_shift'
  | 'nominal'
  | 'rw_friction'
  | 'battery_fade'
  | 'star_tracker'
  | 'seu_safe_mode'
  | 'cooler_fault'
  | 'station_outage'
  | 'conjunction'
  | 'checksum_fail'
  | 'surprise_me';

export interface MnemonicDef {
  key: string;
  label: string;
  subsystem: SubsystemKey;
  unit: string;
  yellowLow?: number;
  yellowHigh?: number;
  redLow?: number;
  redHigh?: number;
  precision: number;
}

export type SubsystemKey =
  | 'power'
  | 'thermal'
  | 'adcs'
  | 'propulsion'
  | 'comms'
  | 'payload'
  | 'cdh';

export interface TelemetrySample {
  timeMs: number;
  // Power
  EPS_BATT_SOC: number;
  EPS_BUS_V: number;
  EPS_SA_CURR: number;
  EPS_ECLIPSE: number;
  // Thermal
  THM_BATT_TEMP: number;
  THM_BUS_TEMP: number;
  PL_DET_TEMP: number;
  PL_COOLER_PWR: number;
  // ADCS
  ADCS_POINT_ERR: number;
  ADCS_RW1_RPM: number;
  ADCS_RW2_RPM: number;
  ADCS_RW3_RPM: number;
  ADCS_RW4_RPM: number;
  ADCS_RW2_CURRENT: number;
  ADCS_MTQ_DUTY: number;
  ADCS_ST_OK: number; // 1 = OK, 0 = BLINDED
  // Propulsion
  PROP_TANK_P: number;
  PROP_MASS_KG: number;
  // Comms
  COM_SNR_DB: number;
  COM_LINK_MARGIN: number;
  COM_LOCK: number; // 1 = locked, 0 = none
  COM_BER: number;
  // Payload
  PL_QUEUE_GB: number;
  PL_FRAMES_MIN: number;
  PL_CHECKSUM_ERR: number;
  // C&DH
  CDH_CPU_PCT: number;
  CDH_MEM_PCT: number;
  CDH_RESET_CNT: number;
  CDH_SEU_CNT: number;
}

export interface OrbitPosition {
  latDeg: number;
  lonDeg: number;
  altKm: number;
  velocityKmS: number;
  inEclipse: boolean;
  shadowFraction: number;
  sunAngleDeg: number;
  eciKm: { x: number; y: number; z: number };
}

export interface GroundTrackPoint {
  latDeg: number;
  lonDeg: number;
  altKm: number;
  timeMs: number;
  inEclipse: boolean;
}

export interface SatelliteFaultState {
  rwFrictionLevel: number; // 0..1
  batteryFadeFactor: number; // 0..0.45
  starTrackerKeepOut: boolean;
  coolerDegradation: number; // 0..1
  checksumErrorRate: number; // 0..1
  seuTriggered: boolean;
  loadShedActive: boolean;
  redundantTrackerActive: boolean;
  dutyCycleReduced: boolean;
}

export interface SatelliteState {
  id: string;
  noradId: number;
  plane: number;
  slotInPlane: number;
  mission: MissionType;
  roleLabel: string;
  mode: SatelliteMode;
  health: number;
  tle: [string, string];
  massKg: number;
  thrusterN: number;
  ispS: number;
  propellantKg: number;
  initialPropellantKg: number;
  altDragLossKm: number;
  inContactStationId: string | null;
  lastContactMs: number;
  nextAosMs: number | null;
  nextAosStationId: string | null;
  dataDownlinkedGbToday: number;
  position: OrbitPosition;
  telemetry: TelemetrySample;
  twin: TelemetrySample;
  history: TelemetrySample[];
  twinHistory: TelemetrySample[];
  faults: SatelliteFaultState;
  ewmaState: Record<string, { mean: number | null; var: number; z: number }>;
  cusumState: Record<string, { pos: number; neg: number }>;
  highRateDetailUntilMs: number;
}

export interface GroundStation {
  id: string;
  name: string;
  country: string;
  lat: number;
  lon: number;
  antennas: number;
  status: StationStatus;
  minElDeg: number;
  maintenanceWindow?: { startMs: number; endMs: number; reason: string };
}

export interface PassWindow {
  id: string;
  satId: string;
  stationId: string;
  aosMs: number;
  losMs: number;
  maxElDeg: number;
  durationSec: number;
  assigned: boolean;
  conflict: boolean;
  antennaIndex: number;
  priorityScore: number;
  scoreBreakdown: {
    dataBacklogScore: number;
    healthUrgencyScore: number;
    slaScore: number;
    slewCost: number;
  };
  estimatedGb: number;
}

export interface AnomalyCause {
  cause: string;
  label: string;
  probability: number;
}

export type AnomalyState =
  | 'NEW'
  | 'TRIAGED'
  | 'AWAITING_APPROVAL'
  | 'BLOCKED'
  | 'EXECUTING'
  | 'RESOLVED'
  | 'ESCALATED';

export interface AnomalyItem {
  id: string;
  satId: string;
  title: string;
  severity: 'CAUTION' | 'WARNING';
  method: 'LIMIT' | 'EWMA_RESIDUAL' | 'CUSUM_DRIFT' | 'RULE_CORRELATION' | 'LOS_TIMER';
  mnemonic: string;
  firstSeenMs: number;
  acknowledgedMs: number | null;
  resolvedMs: number | null;
  confidence: number;
  causes: AnomalyCause[];
  twinDiffSummary: string;
  runbookId: string;
  state: AnomalyState;
  escalationLevel: 0 | 1 | 2 | 3; // 0 none, 1 primary, 2 secondary, 3 manager
  lastEscalatedMs: number | null;
}

export interface ConstraintCheckResult {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export type RunbookStepState =
  | 'PENDING'
  | 'CONSTRAINT_CHECK'
  | 'BLOCKED'
  | 'AWAITING_APPROVAL'
  | 'EXECUTING'
  | 'VERIFYING'
  | 'DONE'
  | 'FAILED';

export interface RunbookStepDef {
  id: string;
  action: string;
  label: string;
  args: Record<string, string | number | boolean>;
  risk: 'low' | 'medium' | 'high';
  constraints: string[];
  verify?: {
    mnemonic: keyof TelemetrySample;
    op: 'lt' | 'gt' | 'eq';
    value: number;
    withinMinutes: number;
  };
  expectedResponse: string;
  timeoutSec: number;
  rollback: string;
  onFail?: 'escalate' | 'abort' | 'continue';
}

export interface RunbookDef {
  id: string;
  title: string;
  risk: 'low' | 'medium' | 'high';
  requiresApproval: boolean;
  manualMinutes: number;
  yamlSource: string;
  steps: RunbookStepDef[];
}

export interface RunbookStepRuntime {
  stepId: string;
  state: RunbookStepState;
  startedMs: number | null;
  completedMs: number | null;
  constraints: ConstraintCheckResult[];
  note: string;
}

export interface RunbookRun {
  id: string;
  runbookId: string;
  anomalyId: string;
  satId: string;
  startedMs: number;
  completedMs: number | null;
  currentStepIdx: number;
  rescheduledForPassId: string | null;
  rescheduledUntilMs: number | null;
  steps: RunbookStepRuntime[];
}

export interface ConjunctionAlert {
  id: string;
  satId: string;
  objectName: string;
  tcaMs: number;
  missDistanceKm: number;
  radialKm: number;
  inTrackKm: number;
  crossTrackKm: number;
  pc: number;
  relativeVelKmS: number;
  status: 'MONITOR' | 'MANEUVER_RECOMMENDED' | 'MITIGATED';
}

export interface PlannedManeuver {
  id: string;
  satId: string;
  goal: 'station_keeping' | 'phasing' | 'collision_avoidance';
  deltaVMps: number;
  burnDurationSec: number;
  propellantKg: number;
  burnTimeMs: number;
  confirmingPassId: string | null;
  executed: boolean;
}

export interface FireIgnitionEvent {
  id: string;
  region: string;
  lat: number;
  lon: number;
  ignitedAtMs: number;
  detectedAtMs: number | null;
  detectedBySatId: string | null;
  downlinkedAtMs: number | null;
  stationId: string | null;
  alertSentAtMs: number | null;
}

export interface EventLogEntry {
  id: string;
  timeMs: number;
  severity: 'INFO' | 'CAUTION' | 'WARNING' | 'EXEC' | 'SAFE';
  source: string;
  message: string;
  detail?: string;
}

export interface ComplianceItem {
  id: string;
  satId: string;
  category: 'ITU_FCC_RF' | 'DEBRIS_PMD' | 'ANOMALY_REPORTING';
  title: string;
  status: 'GREEN' | 'AMBER';
  dueDate: string;
  detail: string;
}

export interface SchedulerDiffEntry {
  passId: string;
  satId: string;
  stationId: string;
  action: 'DROPPED_OUTAGE' | 'REASSIGNED' | 'PROMOTED' | 'KEPT';
  reason: string;
}

export interface AutomationMetrics {
  autoTriagedCount: number;
  totalAnomaliesCount: number;
  autoStepsCount: number;
  totalStepsCount: number;
  operatorMinutesSaved: number;
  detectionToAckSamplesSec: number[];
  timeToResolveSamplesSec: number[];
}
