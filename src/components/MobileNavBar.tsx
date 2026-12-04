import React from 'react';
import { useVigil } from '../store/useVigilStore';
import type { ModuleId } from '../types/vigil';

const TABS: Array<{ id: ModuleId; label: string }> = [
  { id: 'overview', label: 'Fleet' },
  { id: 'satellite', label: 'Telemetry' },
  { id: 'scheduler', label: 'Scheduler' },
  { id: 'anomalies', label: 'Anomalies' },
  { id: 'maneuvers', label: 'Maneuvers' },
  { id: 'coverage', label: 'Coverage' },
  { id: 'scaler', label: 'Scaler' },
  { id: 'compliance', label: 'Handoff' },
];

export const MobileNavBar: React.FC = () => {
  const { activeModule, setActiveModule } = useVigil();
  return (
    <nav
      className="no-print lg:hidden bg-[#0E131D] border-b border-[#1E293B] px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto shrink-0"
      aria-label="Mobile module navigation"
    >
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => setActiveModule(t.id)}
          className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
            activeModule === t.id
              ? 'bg-[#3DD6F5]/15 text-[#3DD6F5]'
              : 'text-[#94A3B8] hover:text-[#E6EDF6]'
          }`}
        >
          {t.label}
        </button>
      ))}
    </nav>
  );
};
