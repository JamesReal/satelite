export interface ScalerAssumptions {
  alertsPerSatPerDay: number;
  falsePositiveRateManual: number;
  autoFilterEfficiency: number;
  manualMinutesPerAlert: number;
  autoMinutesPerAlert: number;
  fixedShiftOverheadHours: number;
  hoursPerOperatorShift: number;
  mttaManualMin: number;
  mttaAutoSec: number;
}

export const DEFAULT_SCALER_ASSUMPTIONS: ScalerAssumptions = {
  alertsPerSatPerDay: 1.45,
  falsePositiveRateManual: 0.35,
  autoFilterEfficiency: 0.78,
  manualMinutesPerAlert: 26,
  autoMinutesPerAlert: 5.2,
  fixedShiftOverheadHours: 2.2,
  hoursPerOperatorShift: 8.0,
  mttaManualMin: 14.5,
  mttaAutoSec: 18,
};

export interface ScalerPoint {
  satellites: number;
  alertsPerDayManual: number;
  alertsPerDayAuto: number;
  operatorHoursManual: number;
  operatorHoursAuto: number;
  operatorsNeededManual: number;
  operatorsNeededAuto: number;
  satsPerOperatorManual: number;
  satsPerOperatorAuto: number;
  mttaManualMin: number;
  mttaAutoMin: number;
}

/**
 * Computes transparent scaling metrics from 3 to 50 satellites.
 * Manual scales super-linearly slightly due to context switching; Vigil automation
 * amortizes triage, pass scheduling, and low-risk execution across the fleet.
 */
export function computeScalerMetrics(
  satCount: number,
  a: ScalerAssumptions = DEFAULT_SCALER_ASSUMPTIONS
): ScalerPoint {
  const n = Math.max(3, Math.min(50, satCount));

  // Manual: every raw alert + pass-conflict check requires human touch, plus context-switch overhead
  const contextSwitchPenalty = 1 + Math.max(0, n - 8) * 0.009;
  const rawAlerts = n * a.alertsPerSatPerDay;
  const alertsPerDayManual = Number((rawAlerts * (1 + a.falsePositiveRateManual)).toFixed(1));
  const operatorHoursManual = Number(
    (
      a.fixedShiftOverheadHours +
      (alertsPerDayManual * a.manualMinutesPerAlert * contextSwitchPenalty) / 60 +
      (n * 11 * contextSwitchPenalty) / 60 // manual contact planning + handoff per sat
    ).toFixed(1)
  );

  // Automated with Vigil: 78% of noisy/low-risk alerts auto-triaged/resolved, pass scheduling automated
  const alertsPerDayAuto = Number(
    (rawAlerts * (1 - a.autoFilterEfficiency * 0.72) + Math.sqrt(n) * 0.8).toFixed(1)
  );
  const operatorHoursAuto = Number(
    (
      a.fixedShiftOverheadHours * 0.7 +
      (alertsPerDayAuto * a.autoMinutesPerAlert) / 60 +
      Math.log2(n + 1) * 0.45 // review exception queue & approvals
    ).toFixed(1)
  );

  const operatorsNeededManual = Number((operatorHoursManual / a.hoursPerOperatorShift).toFixed(1));
  const operatorsNeededAuto = Number(Math.max(0.5, operatorHoursAuto / a.hoursPerOperatorShift).toFixed(1));

  const satsPerOperatorManual = Number((n / Math.max(0.5, operatorsNeededManual)).toFixed(1));
  const satsPerOperatorAuto = Number((n / Math.max(0.5, operatorsNeededAuto)).toFixed(1));

  const mttaManualMin = Number((a.mttaManualMin * (1 + Math.max(0, n - 6) * 0.022)).toFixed(1));
  const mttaAutoMin = Number((a.mttaAutoSec / 60).toFixed(2));

  return {
    satellites: n,
    alertsPerDayManual,
    alertsPerDayAuto,
    operatorHoursManual,
    operatorHoursAuto,
    operatorsNeededManual,
    operatorsNeededAuto,
    satsPerOperatorManual,
    satsPerOperatorAuto,
    mttaManualMin,
    mttaAutoMin,
  };
}

export function generateScalerCurve(a: ScalerAssumptions = DEFAULT_SCALER_ASSUMPTIONS): ScalerPoint[] {
  const points: ScalerPoint[] = [];
  for (let n = 3; n <= 50; n += 1) {
    points.push(computeScalerMetrics(n, a));
  }
  return points;
}
