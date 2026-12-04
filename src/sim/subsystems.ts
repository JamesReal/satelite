import type { GroundStation, PassWindow, SatelliteState, TelemetrySample } from '../types/vigil';
import { clamp } from './prng';
import { computeLookAngles, propagatePosition } from './orbits';

/**
 * Advances spacecraft physics AND parallel nominal digital-twin prediction by dtSimSec.
 * Residuals = measured - twin drive anomaly detection before hard red limits trip.
 */
export function stepSatellitePhysics(
  sat: SatelliteState,
  stations: GroundStation[],
  passes: PassWindow[],
  simTimeMs: number,
  dtSimSec: number,
  rng: () => number
): {
  checksumMismatchTriggered: boolean;
  contactEnteredStationId: string | null;
} {
  const dtMin = dtSimSec / 60;
  const dtHours = dtSimSec / 3600;
  const pos = propagatePosition(sat.tle, simTimeMs);
  sat.position = pos;

  // Determine live contact status with active assigned pass or geometric elevation
  let activeStation: GroundStation | null = null;
  let bestElevation = -90;
  let activeRangeKm = 2500;

  for (const st of stations) {
    if (st.status === 'OFFLINE') continue;
    if (st.maintenanceWindow && simTimeMs >= st.maintenanceWindow.startMs && simTimeMs <= st.maintenanceWindow.endMs) {
      continue;
    }
    const look = computeLookAngles(sat.tle, st, simTimeMs);
    if (look.elevationDeg >= st.minElDeg && look.elevationDeg > bestElevation) {
      bestElevation = look.elevationDeg;
      activeStation = st;
      activeRangeKm = look.rangeKm;
    }
  }

  let contactEnteredStationId: string | null = null;
  const prevStation = sat.inContactStationId;
  sat.inContactStationId = activeStation ? activeStation.id : null;
  if (activeStation) {
    sat.lastContactMs = simTimeMs;
    if (!prevStation) {
      contactEnteredStationId = activeStation.id;
    }
  }

  // Next scheduled/predicted AOS
  const nextPass = passes.find(
    (p) => p.satId === sat.id && p.aosMs > simTimeMs && p.assigned && !p.conflict
  ) || passes.find((p) => p.satId === sat.id && p.aosMs > simTimeMs);
  sat.nextAosMs = nextPass ? nextPass.aosMs : null;
  sat.nextAosStationId = nextPass ? nextPass.stationId : null;

  const prev = sat.telemetry;
  const prevTwin = sat.twin;
  const f = sat.faults;

  // 1. POWER SUBSYSTEM
  const cosInc = Math.max(0, Math.cos((Math.min(86, pos.sunAngleDeg) * Math.PI) / 180));
  const saCurrentTwin = pos.inEclipse ? 0 : 5.3 * (0.45 + 0.55 * cosInc);
  const saCurrentMeas = Math.max(0, saCurrentTwin + (rng() - 0.5) * 0.08);

  const isPayloadActive = !f.loadShedActive && !f.dutyCycleReduced && sat.mode !== 'SAFE';
  const baseLoadA = sat.mode === 'SAFE' ? 1.15 : isPayloadActive ? 2.85 : 1.75;
  const commsLoadA = activeStation ? 1.1 : 0.08;
  const twinLoadA = (sat.mode === 'SAFE' ? 1.15 : 2.85) + (activeStation ? 1.1 : 0.08);

  const battCapacityAh = 24.0;
  const effCapacityAh = battCapacityAh * (1 - f.batteryFadeFactor);
  const netCurrentMeas = saCurrentMeas - (baseLoadA + commsLoadA);
  const netCurrentTwin = saCurrentTwin - twinLoadA;

  const socTwin = clamp(prevTwin.EPS_BATT_SOC + (netCurrentTwin * dtHours / battCapacityAh) * 100, 12, 99.5);
  const socMeas = clamp(
    prev.EPS_BATT_SOC + (netCurrentMeas * dtHours / effCapacityAh) * 100 + (rng() - 0.5) * 0.04,
    8,
    99.5
  );

  const busVTwin = 26.2 + (socTwin / 100) * 2.55 + (pos.inEclipse ? -0.25 : 0.28);
  const busVMeas = 26.2 + (socMeas / 100) * 2.55 + (pos.inEclipse ? -0.28 : 0.26) + (rng() - 0.5) * 0.03;

  // 2. THERMAL SUBSYSTEM (1st-order lumped node)
  const kCool = 0.06 * dtMin;
  const battTargetTwin = pos.inEclipse ? 12.5 : 23.0;
  const battTempTwin = prevTwin.THM_BATT_TEMP + (battTargetTwin - prevTwin.THM_BATT_TEMP) * kCool;
  const battTempMeas = prev.THM_BATT_TEMP + (battTargetTwin + f.batteryFadeFactor * 14 - prev.THM_BATT_TEMP) * kCool + (rng() - 0.5) * 0.05;

  const busTargetTwin = pos.inEclipse ? 17.5 : 30.5;
  const busTempTwin = prevTwin.THM_BUS_TEMP + (busTargetTwin - prevTwin.THM_BUS_TEMP) * kCool;
  const busTempMeas = prev.THM_BUS_TEMP + (busTargetTwin - prev.THM_BUS_TEMP) * kCool + (rng() - 0.5) * 0.05;

  // IR Detector FPA thermal (K)
  const detTargetTwin = sat.mission === 'kestrel-ir' ? 81.2 : 286.0;
  const detFaultDelta = sat.mission === 'kestrel-ir' ? f.coolerDegradation * 17.5 * (f.dutyCycleReduced ? 0.55 : 1) : 0;
  const detTempTwin = prevTwin.PL_DET_TEMP + (detTargetTwin - prevTwin.PL_DET_TEMP) * 0.09 * dtMin;
  const detTempMeas = prev.PL_DET_TEMP + (detTargetTwin + detFaultDelta - prev.PL_DET_TEMP) * 0.09 * dtMin + (rng() - 0.5) * 0.08;
  const coolerPwrTwin = sat.mission === 'kestrel-ir' ? 24.5 : 4.2;
  const coolerPwrMeas = coolerPwrTwin + f.coolerDegradation * 18.2 * (f.dutyCycleReduced ? 0.6 : 1) + (rng() - 0.5) * 0.25;

  // 3. ADCS SUBSYSTEM
  const rw2FrictionCurrent = f.rwFrictionLevel * 0.44;
  const rw2Jitter = f.rwFrictionLevel * 185 * (rng() - 0.5);
  const rw2CurrentTwin = 0.34 + 0.04 * Math.sin(simTimeMs / 600000);
  const rw2CurrentMeas = rw2CurrentTwin + rw2FrictionCurrent + (rng() - 0.5) * 0.012;

  const rw1Rpm = prev.ADCS_RW1_RPM + (rng() - 0.5) * 8 + (pos.inEclipse ? -1.2 : 1.4) * dtMin;
  const rw2RpmTwin = 2380 + 45 * Math.sin(simTimeMs / 900000);
  const rw2RpmMeas = clamp(prev.ADCS_RW2_RPM + f.rwFrictionLevel * 95 * dtMin + rw2Jitter * 0.15, -6000, 6000);
  const rw3Rpm = prev.ADCS_RW3_RPM + (rng() - 0.5) * 8;
  const rw4Rpm = prev.ADCS_RW4_RPM + (rng() - 0.5) * 6;

  const stOk = f.starTrackerKeepOut && !f.redundantTrackerActive ? 0 : 1;
  const pointErrTwin = 0.018 + (pos.inEclipse ? 0.004 : 0);
  const pointErrFault =
    f.rwFrictionLevel * 0.095 +
    (stOk === 0 ? 0.145 : f.redundantTrackerActive && f.starTrackerKeepOut ? 0.018 : 0) +
    (sat.mode === 'SAFE' ? 0.35 : 0);
  const pointErrMeas = Math.max(0.005, pointErrTwin + pointErrFault + (rng() - 0.5) * 0.004);
  const mtqDuty = clamp(14 + f.rwFrictionLevel * 28 + (rng() - 0.5) * 2, 0, 100);

  // 4. PROPULSION & DRAG
  sat.altDragLossKm = Number((sat.altDragLossKm + 0.0004 * dtHours).toFixed(4));
  const propMass = sat.propellantKg;
  const tankP = 6.2 + (propMass / sat.initialPropellantKg) * 13.8;

  // 5. COMMS & CHECKSUMS
  let snrDb = 0;
  let linkMargin = 0;
  let ber = 0;
  let lock = 0;
  let checksumMismatchTriggered = false;

  if (activeStation) {
    lock = 1;
    const elFactor = clamp((bestElevation - 10) / 70, 0, 1);
    const rangePenalty = (activeRangeKm - 600) / 1400;
    const degradedPenalty = activeStation.status === 'DEGRADED' ? 3.5 : 0;
    snrDb = Number((10.5 + elFactor * 8.2 - rangePenalty * 2.1 - degradedPenalty + (rng() - 0.5) * 0.4).toFixed(2));
    linkMargin = Number((snrDb - 6.6).toFixed(2));
    ber = Number((1e-7 * Math.pow(10, Math.max(0, 6 - linkMargin) * 0.4)).toExponential(2));
  }

  // 6. PAYLOAD QUEUE & DOWNLINK
  const captureRateGbPerMin =
    sat.mode === 'SAFE' || f.loadShedActive
      ? 0
      : (sat.mission === 'kestrel-ir' ? 0.068 : 0.045) * (f.dutyCycleReduced ? 0.5 : 1);

  let queueGb = prev.PL_QUEUE_GB + captureRateGbPerMin * dtMin;
  let checksumErr = prev.PL_CHECKSUM_ERR;

  if (activeStation && queueGb > 0.05) {
    const downlinkRateGbPerMin = 2.45 * (activeStation.status === 'DEGRADED' ? 0.6 : 1);
    const potentialGb = Math.min(queueGb, downlinkRateGbPerMin * dtMin);
    if (f.checksumErrorRate > 0 && rng() < f.checksumErrorRate * 0.45) {
      checksumErr += 1;
      checksumMismatchTriggered = true;
      // Retransmit absorbs half the window without retiring queue
      queueGb -= potentialGb * 0.25;
      sat.dataDownlinkedGbToday += potentialGb * 0.25;
    } else {
      queueGb -= potentialGb;
      sat.dataDownlinkedGbToday += potentialGb;
    }
  }
  queueGb = clamp(queueGb, 0, 64);

  // 7. C&DH
  const cpuPct = clamp((sat.mode === 'SAFE' ? 19 : 34) + (activeStation ? 14 : 0) + (rng() - 0.5) * 4, 5, 99);
  const memPct = clamp(46 + (queueGb / 64) * 18 + (rng() - 0.5) * 1.2, 20, 95);

  const measured: TelemetrySample = {
    timeMs: simTimeMs,
    EPS_BATT_SOC: Number(socMeas.toFixed(2)),
    EPS_BUS_V: Number(busVMeas.toFixed(2)),
    EPS_SA_CURR: Number(saCurrentMeas.toFixed(2)),
    EPS_ECLIPSE: pos.inEclipse ? 1 : 0,
    THM_BATT_TEMP: Number(battTempMeas.toFixed(2)),
    THM_BUS_TEMP: Number(busTempMeas.toFixed(2)),
    PL_DET_TEMP: Number(detTempMeas.toFixed(2)),
    PL_COOLER_PWR: Number(coolerPwrMeas.toFixed(2)),
    ADCS_POINT_ERR: Number(pointErrMeas.toFixed(4)),
    ADCS_RW1_RPM: Math.round(rw1Rpm),
    ADCS_RW2_RPM: Math.round(rw2RpmMeas),
    ADCS_RW3_RPM: Math.round(rw3Rpm),
    ADCS_RW4_RPM: Math.round(rw4Rpm),
    ADCS_RW2_CURRENT: Number(rw2CurrentMeas.toFixed(3)),
    ADCS_MTQ_DUTY: Math.round(mtqDuty),
    ADCS_ST_OK: stOk,
    PROP_TANK_P: Number(tankP.toFixed(2)),
    PROP_MASS_KG: Number(propMass.toFixed(2)),
    COM_SNR_DB: snrDb,
    COM_LINK_MARGIN: linkMargin,
    COM_LOCK: lock,
    COM_BER: ber,
    PL_QUEUE_GB: Number(queueGb.toFixed(2)),
    PL_FRAMES_MIN: isPayloadActive ? (sat.mission === 'kestrel-ir' ? (f.dutyCycleReduced ? 21 : 42) : 18) : 0,
    PL_CHECKSUM_ERR: checksumErr,
    CDH_CPU_PCT: Math.round(cpuPct),
    CDH_MEM_PCT: Math.round(memPct),
    CDH_RESET_CNT: prev.CDH_RESET_CNT,
    CDH_SEU_CNT: prev.CDH_SEU_CNT,
  };

  const twin: TelemetrySample = {
    ...measured,
    EPS_BATT_SOC: Number(socTwin.toFixed(2)),
    EPS_BUS_V: Number(busVTwin.toFixed(2)),
    EPS_SA_CURR: Number(saCurrentTwin.toFixed(2)),
    THM_BATT_TEMP: Number(battTempTwin.toFixed(2)),
    THM_BUS_TEMP: Number(busTempTwin.toFixed(2)),
    PL_DET_TEMP: Number(detTempTwin.toFixed(2)),
    PL_COOLER_PWR: Number(coolerPwrTwin.toFixed(2)),
    ADCS_POINT_ERR: Number(pointErrTwin.toFixed(4)),
    ADCS_RW2_RPM: Math.round(rw2RpmTwin),
    ADCS_RW2_CURRENT: Number(rw2CurrentTwin.toFixed(3)),
    ADCS_MTQ_DUTY: 14,
    ADCS_ST_OK: 1,
    PL_CHECKSUM_ERR: 0,
  };

  sat.telemetry = measured;
  sat.twin = twin;
  sat.history.push(measured);
  sat.twinHistory.push(twin);
  if (sat.history.length > 90) sat.history.shift();
  if (sat.twinHistory.length > 90) sat.twinHistory.shift();

  // Compute health score (0-100)
  let health = 99;
  health -= f.rwFrictionLevel * 24;
  health -= f.batteryFadeFactor * 48;
  if (stOk === 0) health -= 22;
  health -= f.coolerDegradation * 18;
  if (sat.mode === 'SAFE') health = Math.min(health, 42);
  if (socMeas < 38) health -= 14;
  if (pointErrMeas > 0.08) health -= 10;
  sat.health = Math.round(clamp(health, 18, 100));

  return { checksumMismatchTriggered, contactEnteredStationId };
}
