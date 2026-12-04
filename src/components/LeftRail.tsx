import React from 'react';
import {
  Globe,
  Cpu,
  CalendarClock,
  ShieldAlert,
  Navigation,
  Flame,
  TrendingUp,
  ClipboardCheck,
  Code2,
  BookOpen,
  Compass,
} from 'lucide-react';
import { useVigil } from '../store/useVigilStore';
import type { ModuleId } from '../types/vigil';

const NAV_ITEMS: Array<{ id: ModuleId; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'overview', label: 'Fleet Overview', icon: Globe },
  { id: 'satellite', label: 'Satellite Detail', icon: Cpu },
  { id: 'scheduler', label: 'Contact Scheduler', icon: CalendarClock },
  { id: 'anomalies', label: 'Anomaly & Runbooks', icon: ShieldAlert },
  { id: 'maneuvers', label: 'Maneuver Planner', icon: Navigation },
  { id: 'coverage', label: 'Coverage & Fire', icon: Flame },
  { id: 'scaler', label: 'Manifest Scaler', icon: TrendingUp },
  { id: 'compliance', label: 'Compliance & Handoff', icon: ClipboardCheck },
];

export const LeftRail: React.FC = () => {
  const {
    activeModule,
    setActiveModule,
    anomalies,
    passes,
    setSourceDrawerOpen,
    setModelNotesOpen,
    setTourStep,
  } = useVigil();

  const openAnomaliesCount = anomalies.filter((a) => a.state !== 'RESOLVED').length;
  const conflictCount = passes.filter((p) => p.assigned && p.conflict).length;

  return (
    <aside className="no-print w-56 bg-[#0E131D] border-r border-[#1E293B] hidden lg:flex flex-col justify-between shrink-0 select-none">
      <nav className="p-3 space-y-1" aria-label="Mission modules">
        <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[#64748B]">
          Mission Consoles
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveModule(item.id)}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded text-[13px] font-medium transition-colors text-left ${
                active
                  ? 'bg-[#3DD6F5]/12 text-[#3DD6F5] border border-[#3DD6F5]/30'
                  : 'text-[#94A3B8] hover:text-[#E6EDF6] hover:bg-[#121826] border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'anomalies' && openAnomaliesCount > 0 && (
                <span className="font-mono text-[11px] tabular-nums text-[#F59E0B] font-semibold ml-1.5">
                  {openAnomaliesCount}
                </span>
              )}
              {item.id === 'scheduler' && conflictCount > 0 && (
                <span className="font-mono text-[11px] tabular-nums text-[#EF4444] font-semibold ml-1.5">
                  {conflictCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#1E293B] space-y-1">
        <div className="px-2.5 pb-1 text-[11px] font-medium text-[#64748B]">
          Architecture & Tour
        </div>
        <button
          type="button"
          onClick={() => setSourceDrawerOpen(true)}
          className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded text-xs text-[#94A3B8] hover:text-[#E6EDF6] hover:bg-[#121826] transition-colors"
        >
          <Code2 className="w-3.5 h-3.5 text-[#3DD6F5]" />
          <span>View Automation Source</span>
        </button>
        <button
          type="button"
          onClick={() => setModelNotesOpen(true)}
          className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded text-xs text-[#94A3B8] hover:text-[#E6EDF6] hover:bg-[#121826] transition-colors"
        >
          <BookOpen className="w-3.5 h-3.5 text-[#94A3B8]" />
          <span>Model Notes & Limits</span>
        </button>
        <button
          type="button"
          onClick={() => setTourStep(0)}
          className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded text-xs text-[#94A3B8] hover:text-[#E6EDF6] hover:bg-[#121826] transition-colors"
        >
          <Compass className="w-3.5 h-3.5 text-[#94A3B8]" />
          <span>Replay Guided Tour</span>
        </button>

        <div className="pt-2 px-2.5 text-[10px] leading-snug text-[#64748B] border-t border-[#1E293B]/60 mt-2">
          Simulated data. Independent portfolio project, not affiliated with Muon Space.
        </div>
      </div>
    </aside>
  );
};
