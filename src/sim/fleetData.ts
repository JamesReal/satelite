import type { ComplianceItem, GroundStation, MnemonicDef, SatelliteState, TelemetrySample } from '../types/vigil';
import { generateSsoTle, propagatePosition } from './orbits';

export const SIM_EPOCH_MS = Date.UTC(2026, 11, 3, 14, 0, 0); // 2026-12-03T14:00:00Z

export const MNEMONIC_DEFS: MnemonicDef[] = [
  { key: 'EPS_BATT_SOC', label: 'Battery State of Charge', subsystem: 'power', unit: '%', yellowLow: 38, redLow: 25, precision: 1 },
  { key: 'EPS_BUS_V', label: 'Main Bus Voltage', subsystem: 'power', unit: 'V', yellowLow: 26.8, redLow: 25.5, yellowHigh: 30.2, redHigh: 31.0, precision: 2 },
  { key: 'EPS_SA_CURR', label: 'Solar Array Current', subsystem: 'power', unit: 'A', precision: 2 },
  { key: 'THM_BATT_TEMP', label: 'Battery Pack Temp', subsystem: 'thermal', unit: '°C', yellowLow: 2, redLow: -5, yellowHigh: 34, redHigh: 42, precision: 1 },
  { key: 'THM_BUS_TEMP', label: 'Avionics Deck Temp', subsystem: 'thermal', unit: '°C', yellowLow: -5, redLow: -15, yellowHigh: 45, redHigh: 55, precision: 1 },
  { key: 'PL_DET_TEMP', label: 'IR Detector FPA Temp', subsystem: 'thermal', unit: 'K', yellowHigh: 88, redHigh: 94, precision: 1 },
  { key: 'PL_COOLER_PWR', label: 'Cryocooler Draw', subsystem: 'payload', unit: 'W', yellowHigh: 42, redHigh: 50, precision: 1 },
  { key: 'ADCS_POINT_ERR', label: 'Pointing Error (3σ)', subsystem: 'adcs', unit: 'deg', yellowHigh: 0.08, redHigh: 0.18, precision: 3 },
  { key: 'ADCS_RW2_RPM', label: 'Reaction Wheel 2 Speed', subsystem: 'adcs', unit: 'RPM', yellowHigh: 5200, redHigh: 5800, precision: 0 },
  { key: 'ADCS_RW2_CURRENT', label: 'Reaction Wheel 2 Current', subsystem: 'adcs', unit: 'A', yellowHigh: 0.72, redHigh: 0.95, precision: 3 },
  { key: 'ADCS_MTQ_DUTY', label: 'Magnetorquer Duty', subsystem: 'adcs', unit: '%', yellowHigh: 75, redHigh: 92, precision: 0 },
  { key: 'PROP_TANK_P', label: 'Propellant Tank Pressure', subsystem: 'propulsion', unit: 'bar', yellowLow: 11.0, redLow: 8.5, precision: 2 },
  { key: 'PROP_MASS_KG', label: 'Propellant Remaining', subsystem: 'propulsion', unit: 'kg', yellowLow: 0.75, redLow: 0.35, precision: 2 },
  { key: 'COM_LINK_MARGIN', label: 'X/S-Band Link Margin', subsystem: 'comms', unit: 'dB', yellowLow: 4.0, redLow: 2.0, precision: 1 },
  { key: 'COM_SNR_DB', label: 'Downlink Eb/N0', subsystem: 'comms', unit: 'dB', yellowLow: 8.0, redLow: 5.0, precision: 1 },
  { key: 'PL_QUEUE_GB', label: 'Onboard Payload Queue', subsystem: 'payload', unit: 'GB', yellowHigh: 42, redHigh: 56, precision: 1 },
  { key: 'CDH_CPU_PCT', label: 'Flight Computer Load', subsystem: 'cdh', unit: '%', yellowHigh: 78, redHigh: 92, precision: 0 },
  { key: 'CDH_SEU_CNT', label: 'SEU Scrub Events', subsystem: 'cdh', unit: 'cnt', yellowHigh: 3, redHigh: 6, precision: 0 },
];

export const INITIAL_STATIONS: GroundStation[] = [
  { id: 'FBK', name: 'Fairbanks', country: 'US-AK', lat: 64.859, lon: -147.849, antennas: 2, status: 'UP', minElDeg: 10 },
  { id: 'SVB', name: 'Svalbard', country: 'NO-SJ', lat: 78.229, lon: 15.407, antennas: 2, status: 'UP', minElDeg: 10 },
  { id: 'PAR', name: 'Punta Arenas', country: 'CL', lat: -53.135, lon: -70.881, antennas: 1, status: 'UP', minElDeg: 10 },
  { id: 'HNL', name: 'Hawaii', country: 'US-HI', lat: 21.557, lon: -158.244, antennas: 1, status: 'UP', minElDeg: 10 },
  { id: 'PER', name: 'Perth', country: 'AU', lat: -31.802, lon: 115.885, antennas: 2, status: 'UP', minElDeg: 10 },
  {
    id: 'TRO',
    name: 'Tromsø',
    country: 'NO',
    lat: 69.662,
    lon: 18.940,
    antennas: 1,
    status: 'MAINTENANCE',
    minElDeg: 10,
    maintenanceWindow: {
      startMs: SIM_EPOCH_MS + 3 * 3600 * 1000,
      endMs: SIM_EPOCH_MS + 5 * 3600 * 1000,
      reason: 'S/X feed horn calibration',
    },
  },
];

export function createNominalTelemetry(timeMs: number, inEclipse: boolean, sunAngleDeg: number, inContact: boolean, mission: 'kestrel-ir' | 'talon-rf'): TelemetrySample {
  const cosInc = Math.max(0, Math.cos((Math.min(85, sunAngleDeg) * Math.PI) / 180));
  const saCurr = inEclipse ? 0 : Number((5.2 * (0.45 + 0.55 * cosInc)).toFixed(2));
  return {
    timeMs,
    EPS_BATT_SOC: inEclipse ? 71.5 : 83.2,
    EPS_BUS_V: inEclipse ? 27.95 : 28.42,
    EPS_SA_CURR: saCurr,
    EPS_ECLIPSE: inEclipse ? 1 : 0,
    THM_BATT_TEMP: inEclipse ? 14.2 : 21.6,
    THM_BUS_TEMP: inEclipse ? 19.8 : 28.4,
    PL_DET_TEMP: mission === 'kestrel-ir' ? 81.4 : 286.2,
    PL_COOLER_PWR: mission === 'kestrel-ir' ? 24.5 : 4.2,
    ADCS_POINT_ERR: 0.018,
    ADCS_RW1_RPM: 1920,
    ADCS_RW2_RPM: 2380,
    ADCS_RW3_RPM: -1740,
    ADCS_RW4_RPM: 1210,
    ADCS_RW2_CURRENT: 0.34,
    ADCS_MTQ_DUTY: 14,
    ADCS_ST_OK: 1,
    PROP_TANK_P: 18.4,
    PROP_MASS_KG: 3.18,
    COM_SNR_DB: inContact ? 14.6 : 0,
    COM_LINK_MARGIN: inContact ? 7.8 : 0,
    COM_LOCK: inContact ? 1 : 0,
    COM_BER: inContact ? 1.2e-7 : 0,
    PL_QUEUE_GB: 14.2,
    PL_FRAMES_MIN: mission === 'kestrel-ir' ? 42 : 18,
    PL_CHECKSUM_ERR: 0,
    CDH_CPU_PCT: 34,
    CDH_MEM_PCT: 46,
    CDH_RESET_CNT: 0,
    CDH_SEU_CNT: 0,
  };
}

export function createInitialFleet(epochMs = SIM_EPOCH_MS): SatelliteState[] {
  const satellites: SatelliteState[] = [];
  const planeRaan = [22, 142, 262]; // 3 SSO planes spaced 120 deg

  for (let i = 0; i < 12; i++) {
    const num = i + 1;
    const plane = Math.floor(i / 4) + 1;
    const slotInPlane = i % 4;
    const id = `KESTREL-${String(num).padStart(2, '0')}`;
    const noradId = 61201 + i;

    const tle = generateSsoTle({
      noradId,
      intlDes: `2504${String(plane)}A`,
      epochMs,
      inclinationDeg: 97.79,
      raanDeg: planeRaan[plane - 1],
      eccentricity: 0.00045,
      argPerigeeDeg: 88 + slotInPlane * 4,
      meanAnomalyDeg: slotInPlane * 90 + (plane - 1) * 28,
      meanMotionRevPerDay: 14.8972, // ~600 km SSO
    });

    const pos = propagatePosition(tle, epochMs);
    const nom = createNominalTelemetry(epochMs, pos.inEclipse, pos.sunAngleDeg, false, 'kestrel-ir');
    // Slight deterministic variation across vehicles
    const propRem = Number((3.05 + ((i * 17) % 9) * 0.04).toFixed(2));
    nom.PROP_MASS_KG = propRem;
    nom.PL_QUEUE_GB = Number((8.5 + ((i * 7) % 14)).toFixed(1));
    nom.EPS_BATT_SOC = Number((pos.inEclipse ? 69 + (i % 6) : 81 + (i % 7)).toFixed(1));

    satellites.push({
      id,
      noradId,
      plane,
      slotInPlane,
      mission: 'kestrel-ir',
      roleLabel: 'Multispectral IR · Wildfire',
      mode: num === 12 ? 'COMMISSIONING' : 'NOMINAL',
      health: num === 12 ? 96 : 98 - (i % 3),
      tle,
      massKg: 124,
      thrusterN: 0.5,
      ispS: 220,
      propellantKg: propRem,
      initialPropellantKg: 3.6,
      altDragLossKm: Number((0.4 + (i % 5) * 0.45).toFixed(2)),
      inContactStationId: null,
      lastContactMs: epochMs - (12 + (i % 4) * 11) * 60000,
      nextAosMs: null,
      nextAosStationId: null,
      dataDownlinkedGbToday: Number((18.4 + i * 1.9).toFixed(1)),
      position: pos,
      telemetry: { ...nom },
      twin: { ...nom },
      history: [{ ...nom }],
      twinHistory: [{ ...nom }],
      faults: {
        rwFrictionLevel: 0,
        batteryFadeFactor: 0,
        starTrackerKeepOut: false,
        coolerDegradation: 0,
        checksumErrorRate: 0,
        seuTriggered: false,
        loadShedActive: false,
        redundantTrackerActive: false,
        dutyCycleReduced: false,
      },
      ewmaState: {},
      cusumState: {},
      highRateDetailUntilMs: 0,
    });
  }

  // 3 TALON RF formation satellites (echoing multi-mission formation ops)
  for (let j = 0; j < 3; j++) {
    const num = j + 1;
    const id = `TALON-0${num}`;
    const noradId = 62101 + j;
    const tle = generateSsoTle({
      noradId,
      intlDes: `26011${String.fromCharCode(65 + j)}`,
      epochMs,
      inclinationDeg: 97.52,
      raanDeg: 82,
      eccentricity: 0.00038,
      argPerigeeDeg: 92,
      meanAnomalyDeg: 145 + j * 1.9, // Tight along-track formation
      meanMotionRevPerDay: 15.095, // ~540 km
    });

    const pos = propagatePosition(tle, epochMs);
    const nom = createNominalTelemetry(epochMs, pos.inEclipse, pos.sunAngleDeg, false, 'talon-rf');
    nom.PROP_MASS_KG = 2.84;
    nom.PL_QUEUE_GB = 6.2 + j * 1.4;

    satellites.push({
      id,
      noradId,
      plane: 4,
      slotInPlane: j,
      mission: 'talon-rf',
      roleLabel: 'RF Geolocation Formation · ISL',
      mode: 'NOMINAL',
      health: 99 - j,
      tle,
      massKg: 145,
      thrusterN: 0.45,
      ispS: 215,
      propellantKg: 2.84,
      initialPropellantKg: 3.4,
      altDragLossKm: 0.35 + j * 0.12,
      inContactStationId: null,
      lastContactMs: epochMs - (8 + j * 7) * 60000,
      nextAosMs: null,
      nextAosStationId: null,
      dataDownlinkedGbToday: Number((14.2 + j * 1.6).toFixed(1)),
      position: pos,
      telemetry: { ...nom },
      twin: { ...nom },
      history: [{ ...nom }],
      twinHistory: [{ ...nom }],
      faults: {
        rwFrictionLevel: 0,
        batteryFadeFactor: 0,
        starTrackerKeepOut: false,
        coolerDegradation: 0,
        checksumErrorRate: 0,
        seuTriggered: false,
        loadShedActive: false,
        redundantTrackerActive: false,
        dutyCycleReduced: false,
      },
      ewmaState: {},
      cusumState: {},
      highRateDetailUntilMs: 0,
    });
  }

  return satellites;
}

export function createInitialCompliance(satellites: SatelliteState[]): ComplianceItem[] {
  return satellites.map((sat, idx) => {
    const hasPendingReview = sat.id === 'KESTREL-07' || sat.id === 'KESTREL-12';
    return [
      {
        id: `CMP-${sat.id}-RF`,
        satId: sat.id,
        category: 'ITU_FCC_RF' as const,
        title: `X-Band 8210 MHz / S-Band 2245 MHz EIRP Filing`,
        status: 'GREEN' as const,
        dueDate: '2027-03-15',
        detail: `Licensed EIRP 31.4 dBW (+1.9 dB margin); ITU API/CR filing active (illustrative).`,
      },
      {
        id: `CMP-${sat.id}-PMD`,
        satId: sat.id,
        category: 'DEBRIS_PMD' as const,
        title: `5-Year Post-Mission Disposal Propellant Reserve`,
        status: sat.propellantKg < 1.2 || idx === 11 ? ('AMBER' as const) : ('GREEN' as const),
        dueDate: '2027-01-31',
        detail: `Reserved Δv ≥ 118 m/s for controlled de-orbit under 5-yr FCC rule (illustrative).`,
      },
      {
        id: `CMP-${sat.id}-OPS`,
        satId: sat.id,
        category: 'ANOMALY_REPORTING' as const,
        title: `Out-of-Family Telemetry & Conjunction Notification`,
        status: hasPendingReview ? ('AMBER' as const) : ('GREEN' as const),
        dueDate: '2026-12-10',
        detail: hasPendingReview
          ? `Commissioning / trend closeout memo queued for shift sign-off.`
          : `All quarterly orbital-safety logs reconciled.`,
      },
    ];
  }).flat();
}
