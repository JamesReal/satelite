import React from 'react';
import { X, Code2, BookOpen, Compass, ArrowRight } from 'lucide-react';
import { PYTHON_AUTOMATION_SOURCE } from '../engine/detect';
import { useVigil } from '../store/useVigilStore';
import type { ModuleId } from '../types/vigil';

const TOUR_STEPS: Array<{ title: string; body: string; module: ModuleId }> = [
  {
    title: '1/5 · Constellation & Ground Network',
    body: 'Vigil monitors 12 Kestrel IR satellites + 3 Talon RF formation vehicles across 6 stations. Click any vehicle on the 3D globe or Fleet List to inspect its ground track and health.',
    module: 'overview',
  },
  {
    title: '2/5 · Digital-Twin Residual Detection',
    body: 'Open Satellite Detail to compare live telemetry (solid) against the parallel Digital Twin (dashed). EWMA and CUSUM detectors catch reaction-wheel drift before red limits trip.',
    module: 'satellite',
  },
  {
    title: '3/5 · Constraint-Checked Runbooks & Approval Gate',
    body: 'In Anomaly Center, watch Vigil run pre-upload checks—blocking commands when no confirming contact exists—and gating medium/high-risk steps behind explicit human approval.',
    module: 'anomalies',
  },
  {
    title: '4/5 · Outage-Resilient Contact Scheduler',
    body: 'Simulate a Svalbard station outage or run Auto-Schedule to resolve antenna overlaps and inspect the pass-by-pass priority diff.',
    module: 'scheduler',
  },
  {
    title: '5/5 · Manifest Scaler & Shift Handoff',
    body: 'Drag the Manifest Scaler from 3 to 50 satellites to compare manual vs automated operator load, then generate a printable Shift Handoff Report.',
    module: 'scaler',
  },
];

export const DrawersAndModals: React.FC = () => {
  const {
    sourceDrawerOpen,
    setSourceDrawerOpen,
    modelNotesOpen,
    setModelNotesOpen,
    tourStep,
    setTourStep,
    setActiveModule,
  } = useVigil();

  return (
    <>
      {/* 1. Automation Source Viewer */}
      {sourceDrawerOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-[#05080F]/75 flex items-center justify-center p-4"
          onClick={() => setSourceDrawerOpen(false)}
        >
          <div
            className="w-full max-w-3xl bg-[#121826] border border-[#2B3A52] rounded-md overflow-hidden max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#1E293B] flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#E6EDF6]">
                <Code2 className="w-4 h-4 text-[#3DD6F5]" />
                <span>Automation Engine Reference Implementation (Python)</span>
              </div>
              <button
                type="button"
                onClick={() => setSourceDrawerOpen(false)}
                className="text-[#8FA0B8] hover:text-[#E6EDF6]"
                aria-label="Close source viewer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              <div className="bg-[#0B0F17] border border-[#1E293B] rounded p-2.5 font-mono text-[#94A3B8]">
                Pipeline: ingest telemetry → evaluate limits → residual vs twin → correlate → classify → select runbook → constraint check → approval gate → execute → verify → close or escalate
              </div>
              <pre className="bg-[#090D14] border border-[#1E293B] rounded p-3.5 overflow-x-auto font-mono text-xs leading-relaxed text-[#E6EDF6]">
                <code>{PYTHON_AUTOMATION_SOURCE}</code>
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* 2. Model Notes & Physics Simplifications */}
      {modelNotesOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-[#05080F]/75 flex items-center justify-center p-4"
          onClick={() => setModelNotesOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-[#121826] border border-[#2B3A52] rounded-md overflow-hidden max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#1E293B] flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#E6EDF6]">
                <BookOpen className="w-4 h-4 text-[#3DD6F5]" />
                <span>Simulation Model Notes & Simplifications</span>
              </div>
              <button
                type="button"
                onClick={() => setModelNotesOpen(false)}
                className="text-[#8FA0B8] hover:text-[#E6EDF6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 text-xs text-[#CBD5E1] leading-relaxed">
              <p className="text-[#F59E0B] font-medium">
                Simulated data only. Independent portfolio demonstration, not affiliated with Muon Space.
              </p>
              <ul className="space-y-2 list-disc pl-4">
                <li>
                  <strong className="text-[#E6EDF6]">Orbit Propagation:</strong> Uses genuine SGP4 propagation via{' '}
                  <code className="font-mono text-[#3DD6F5]">satellite.js</code> on synthetic Sun-Synchronous TLEs (~600 km, 97.8° inc for Kestrel; ~540 km formation for Talon).
                </li>
                <li>
                  <strong className="text-[#E6EDF6]">Eclipse & Sun Geometry:</strong> Uses low-precision solar ephemeris and cylindrical/penumbral Earth shadow geometry.
                </li>
                <li>
                  <strong className="text-[#E6EDF6]">Subsystems & Digital Twin:</strong> First-order lumped thermal nodes, integrated ampere-hour battery SoC, and simplified reaction-wheel torque/friction dynamics.
                </li>
                <li>
                  <strong className="text-[#E6EDF6]">Maneuvers & Conjunctions:</strong> Tsiolkovsky rocket equation for Δv/propellant sizing; illustrative conjunction miss distances and collision probabilities (Pc).
                </li>
                <li>
                  <strong className="text-[#E6EDF6]">Manifest Scaler:</strong> Parametric shift-load model with all assumptions exposed in the collapsible panel on Module G.
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* 3. Non-blocking 5-step Guided Tour Card */}
      {tourStep !== null && TOUR_STEPS[tourStep] && (
        <div className="no-print fixed bottom-12 right-4 z-40 w-80 bg-[#121826] border border-[#3DD6F5]/50 rounded-md p-3.5 shadow-lg space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#3DD6F5] flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" />
              <span>{TOUR_STEPS[tourStep].title}</span>
            </span>
            <button
              type="button"
              onClick={() => setTourStep(null)}
              className="text-[11px] text-[#8FA0B8] hover:text-[#E6EDF6]"
            >
              Skip
            </button>
          </div>

          <p className="text-xs text-[#CBD5E1] leading-relaxed">{TOUR_STEPS[tourStep].body}</p>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              disabled={tourStep === 0}
              onClick={() => {
                const prev = Math.max(0, tourStep - 1);
                setTourStep(prev);
                setActiveModule(TOUR_STEPS[prev].module);
              }}
              className="text-xs text-[#94A3B8] hover:text-[#E6EDF6] disabled:opacity-40"
            >
              Back
            </button>

            <button
              type="button"
              onClick={() => {
                if (tourStep + 1 < TOUR_STEPS.length) {
                  const nxt = tourStep + 1;
                  setTourStep(nxt);
                  setActiveModule(TOUR_STEPS[nxt].module);
                } else {
                  setTourStep(null);
                }
              }}
              className="px-3 py-1 text-xs font-semibold bg-[#3DD6F5] text-[#070B12] rounded inline-flex items-center gap-1"
            >
              <span>{tourStep + 1 < TOUR_STEPS.length ? 'Next' : 'Finish'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
