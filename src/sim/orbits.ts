import * as satellite from 'satellite.js';
import type { GroundStation, GroundTrackPoint, OrbitPosition, PassWindow, SatelliteState } from '../types/vigil';

const EARTH_RADIUS_KM = 6378.137;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * Compute TLE line checksum (modulo 10, '-' counts as 1).
 */
function tleChecksum(lineWithoutChecksum: string): number {
  let sum = 0;
  for (let i = 0; i < lineWithoutChecksum.length; i++) {
    const ch = lineWithoutChecksum[i];
    if (ch >= '0' && ch <= '9') {
      sum += Number(ch);
    } else if (ch === '-') {
      sum += 1;
    }
  }
  return sum % 10;
}

function padNum(val: number, width: number, decimals: number): string {
  const fixed = val.toFixed(decimals);
  return fixed.padStart(width, ' ');
}

/**
 * Generates a syntactically valid TLE pair with correct checksums for SGP4 propagation.
 */
export function generateSsoTle(params: {
  noradId: number;
  intlDes: string;
  epochMs: number;
  inclinationDeg: number;
  raanDeg: number;
  eccentricity: number;
  argPerigeeDeg: number;
  meanAnomalyDeg: number;
  meanMotionRevPerDay: number;
}): [string, string] {
  const d = new Date(params.epochMs);
  const year2 = String(d.getUTCFullYear() % 100).padStart(2, '0');
  const startOfYear = Date.UTC(d.getUTCFullYear(), 0, 1);
  const doyFloat = (d.getTime() - startOfYear) / 86400000 + 1;
  const doyStr = doyFloat.toFixed(8).padStart(12, '0');

  const noradStr = String(params.noradId).padStart(5, '0');
  const intlStr = params.intlDes.padEnd(8, ' ');
  // Line 1: 68 chars before checksum
  const l1Body = `1 ${noradStr}U ${intlStr} ${year2}${doyStr}  .00002180  00000-0  11200-3 0  999`;
  const l1 = `${l1Body}${tleChecksum(l1Body)}`;

  const eccStr = params.eccentricity.toFixed(7).slice(2); // 7 digits without "0."
  const incStr = padNum(((params.inclinationDeg % 360) + 360) % 360, 8, 4);
  const raanStr = padNum(((params.raanDeg % 360) + 360) % 360, 8, 4);
  const argpStr = padNum(((params.argPerigeeDeg % 360) + 360) % 360, 8, 4);
  const maStr = padNum(((params.meanAnomalyDeg % 360) + 360) % 360, 8, 4);
  const mmStr = params.meanMotionRevPerDay.toFixed(8).padStart(11, ' ');
  const revNum = '01240';

  const l2Body = `2 ${noradStr} ${incStr} ${raanStr} ${eccStr} ${argpStr} ${maStr} ${mmStr}${revNum}`;
  const l2 = `${l2Body}${tleChecksum(l2Body)}`;
  return [l1, l2];
}

const satrecCache = new Map<string, satellite.SatRec>();

export function getSatRec(tle: [string, string]): satellite.SatRec {
  const key = `${tle[0]}|${tle[1]}`;
  let rec = satrecCache.get(key);
  if (!rec) {
    rec = satellite.twoline2satrec(tle[0], tle[1]);
    satrecCache.set(key, rec);
  }
  return rec;
}

export function propagatePosition(tle: [string, string], timeMs: number): OrbitPosition {
  const date = new Date(timeMs);
  const satrec = getSatRec(tle);
  const pv = satellite.propagate(satrec, date);
  if (!pv || !pv.position || typeof pv.position === 'boolean') {
    return {
      latDeg: 0,
      lonDeg: 0,
      altKm: 600,
      velocityKmS: 7.56,
      inEclipse: false,
      shadowFraction: 0,
      sunAngleDeg: 25,
      eciKm: { x: 6978, y: 0, z: 0 },
    };
  }

  const posEci = pv.position;
  const velEci = pv.velocity && typeof pv.velocity !== 'boolean' ? pv.velocity : { x: 0, y: 7.56, z: 0 };
  const gmst = satellite.gstime(date);
  const geo = satellite.eciToGeodetic(posEci, gmst);

  const jd = satellite.jday(date);
  const sun = satellite.sunPos(jd);
  const shadow = satellite.shadowFraction(sun.rsun, posEci);

  // Sun angle relative to zenith normal
  const sunVec = sun.rsun;
  const sunLen = Math.hypot(sunVec.x, sunVec.y, sunVec.z) || 1;
  const posLen = Math.hypot(posEci.x, posEci.y, posEci.z) || 1;
  const dot = (sunVec.x * posEci.x + sunVec.y * posEci.y + sunVec.z * posEci.z) / (sunLen * posLen);
  const sunAngleDeg = Math.acos(Math.max(-1, Math.min(1, dot))) * RAD2DEG;

  const latDeg = satellite.degreesLat(geo.latitude);
  const lonDeg = satellite.degreesLong(geo.longitude);
  const speed = Math.hypot(velEci.x, velEci.y, velEci.z);

  return {
    latDeg,
    lonDeg,
    altKm: geo.height,
    velocityKmS: speed,
    inEclipse: shadow > 0.5,
    shadowFraction: shadow,
    sunAngleDeg,
    eciKm: posEci,
  };
}

export function computeGroundTrack(
  tle: [string, string],
  centerTimeMs: number,
  pastMinutes = 20,
  futureMinutes = 90,
  stepSec = 60
): { past: GroundTrackPoint[]; future: GroundTrackPoint[] } {
  const past: GroundTrackPoint[] = [];
  const future: GroundTrackPoint[] = [];

  for (let m = -pastMinutes * 60; m <= 0; m += stepSec) {
    const t = centerTimeMs + m * 1000;
    const p = propagatePosition(tle, t);
    past.push({
      latDeg: p.latDeg,
      lonDeg: p.lonDeg,
      altKm: p.altKm,
      timeMs: t,
      inEclipse: p.inEclipse,
    });
  }

  for (let m = 0; m <= futureMinutes * 60; m += stepSec) {
    const t = centerTimeMs + m * 1000;
    const p = propagatePosition(tle, t);
    future.push({
      latDeg: p.latDeg,
      lonDeg: p.lonDeg,
      altKm: p.altKm,
      timeMs: t,
      inEclipse: p.inEclipse,
    });
  }

  return { past, future };
}

export function getSubsolarPoint(timeMs: number): { latDeg: number; lonDeg: number; sunEciUnit: [number, number, number] } {
  const date = new Date(timeMs);
  const jd = satellite.jday(date);
  const sun = satellite.sunPos(jd);
  const gmst = satellite.gstime(date);
  const ecf = satellite.eciToEcf(
    { x: sun.rsun.x * 149597870.7, y: sun.rsun.y * 149597870.7, z: sun.rsun.z * 149597870.7 },
    gmst
  );
  const r = Math.hypot(ecf.x, ecf.y, ecf.z) || 1;
  const latDeg = Math.asin(Math.max(-1, Math.min(1, ecf.z / r))) * RAD2DEG;
  const lonDeg = Math.atan2(ecf.y, ecf.x) * RAD2DEG;
  return {
    latDeg,
    lonDeg,
    sunEciUnit: [ecf.x / r, ecf.y / r, ecf.z / r],
  };
}

export function computeLookAngles(
  tle: [string, string],
  station: GroundStation,
  timeMs: number
): { azimuthDeg: number; elevationDeg: number; rangeKm: number } {
  const date = new Date(timeMs);
  const satrec = getSatRec(tle);
  const pv = satellite.propagate(satrec, date);
  if (!pv || !pv.position || typeof pv.position === 'boolean') {
    return { azimuthDeg: 0, elevationDeg: -90, rangeKm: 9999 };
  }
  const gmst = satellite.gstime(date);
  const ecf = satellite.eciToEcf(pv.position, gmst);
  const observerGd = {
    longitude: station.lon * DEG2RAD,
    latitude: station.lat * DEG2RAD,
    height: 0.05,
  };
  const look = satellite.ecfToLookAngles(observerGd, ecf);
  return {
    azimuthDeg: look.azimuth * RAD2DEG,
    elevationDeg: look.elevation * RAD2DEG,
    rangeKm: look.rangeSat,
  };
}

/**
 * Predicts visibility passes over a 24h-48h horizon with 30s coarse scan and 5s AOS/LOS refinement.
 */
export function predictPassesForFleet(
  satellites: Pick<SatelliteState, 'id' | 'tle' | 'health' | 'telemetry'>[],
  stations: GroundStation[],
  startTimeMs: number,
  horizonHours = 24
): PassWindow[] {
  const passes: PassWindow[] = [];
  const endTimeMs = startTimeMs + horizonHours * 3600 * 1000;
  const stepMs = 30 * 1000;

  for (const sat of satellites) {
    const satrec = getSatRec(sat.tle);
    for (const st of stations) {
      const observerGd = {
        longitude: st.lon * DEG2RAD,
        latitude: st.lat * DEG2RAD,
        height: 0.05,
      };
      let inPass = false;
      let aosMs = 0;
      let maxEl = 0;
      let passIdx = 1;

      for (let t = startTimeMs; t <= endTimeMs; t += stepMs) {
        const d = new Date(t);
        const pv = satellite.propagate(satrec, d);
        if (!pv || !pv.position || typeof pv.position === 'boolean') continue;
        const gmst = satellite.gstime(d);
        const ecf = satellite.eciToEcf(pv.position, gmst);
        const elDeg = satellite.ecfToLookAngles(observerGd, ecf).elevation * RAD2DEG;

        if (!inPass && elDeg >= st.minElDeg) {
          inPass = true;
          // Refine AOS back up to 25s
          aosMs = t;
          for (let rt = t - stepMs + 5000; rt <= t; rt += 5000) {
            const rd = new Date(rt);
            const rpv = satellite.propagate(satrec, rd);
            if (rpv && rpv.position && typeof rpv.position !== 'boolean') {
              const rel = satellite.ecfToLookAngles(observerGd, satellite.eciToEcf(rpv.position, satellite.gstime(rd))).elevation * RAD2DEG;
              if (rel >= st.minElDeg) {
                aosMs = rt;
                break;
              }
            }
          }
          maxEl = elDeg;
        } else if (inPass) {
          if (elDeg > maxEl) maxEl = elDeg;
          if (elDeg < st.minElDeg || t + stepMs > endTimeMs) {
            // Refine LOS
            let losMs = t;
            for (let rt = t - stepMs; rt <= t; rt += 5000) {
              const rd = new Date(rt);
              const rpv = satellite.propagate(satrec, rd);
              if (rpv && rpv.position && typeof rpv.position !== 'boolean') {
                const rel = satellite.ecfToLookAngles(observerGd, satellite.eciToEcf(rpv.position, satellite.gstime(rd))).elevation * RAD2DEG;
                if (rel < st.minElDeg) {
                  losMs = rt;
                  break;
                }
              }
            }
            const durationSec = Math.max(60, Math.round((losMs - aosMs) / 1000));
            const satCode = sat.id.startsWith('KESTREL')
              ? `K${sat.id.split('-')[1]}`
              : `T${sat.id.split('-')[1]}`;
            const passId = `${satCode}-${st.id}-${String(passIdx).padStart(4, '0')}`;
            passIdx++;

            passes.push({
              id: passId,
              satId: sat.id,
              stationId: st.id,
              aosMs,
              losMs,
              maxElDeg: Number(maxEl.toFixed(1)),
              durationSec,
              assigned: true,
              conflict: false,
              antennaIndex: 0,
              priorityScore: 0,
              scoreBreakdown: {
                dataBacklogScore: 0,
                healthUrgencyScore: 0,
                slaScore: 0,
                slewCost: 1,
              },
              estimatedGb: Number(((durationSec * 0.042 * Math.min(1.2, maxEl / 35))).toFixed(2)),
            });
            inPass = false;
            maxEl = 0;
          }
        }
      }
    }
  }

  return passes.sort((a, b) => a.aosMs - b.aosMs);
}

/**
 * Computes approximate ground visibility cone radius (degrees on surface) for a station min elevation.
 */
export function stationVisibilityRadiusDeg(altKm = 600, minElDeg = 10): number {
  const elRad = minElDeg * DEG2RAD;
  const rho = Math.asin((EARTH_RADIUS_KM / (EARTH_RADIUS_KM + altKm)) * Math.cos(elRad));
  const lambdaRad = Math.PI / 2 - elRad - rho;
  return lambdaRad * RAD2DEG;
}
