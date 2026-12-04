import React from 'react';
import { Analytics } from '@vercel/analytics/react';
import { DrawersAndModals } from './components/DrawersAndModals';
import { EventLogDrawer } from './components/EventLogDrawer';
import { LeftRail } from './components/LeftRail';
import { MobileNavBar } from './components/MobileNavBar';
import { ModuleA_FleetOverview } from './components/ModuleA_FleetOverview';
import { ModuleB_SatelliteDetail } from './components/ModuleB_SatelliteDetail';
import { ModuleC_ContactScheduler } from './components/ModuleC_ContactScheduler';
import { ModuleD_AnomalyCenter } from './components/ModuleD_AnomalyCenter';
import { ModuleE_ManeuverPlanner } from './components/ModuleE_ManeuverPlanner';
import { ModuleF_CoverageValue } from './components/ModuleF_CoverageValue';
import { ModuleG_ManifestScaler } from './components/ModuleG_ManifestScaler';
import { ModuleH_ComplianceHandoff } from './components/ModuleH_ComplianceHandoff';
import { OpsAssistantModal } from './components/OpsAssistantModal';
import { TopBar } from './components/TopBar';
import { useVigil, VigilProvider } from './store/useVigilStore';

const VigilShell: React.FC = () => {
  const { activeModule } = useVigil();

  const renderModule = () => {
    switch (activeModule) {
      case 'overview':
        return <ModuleA_FleetOverview />;
      case 'satellite':
        return <ModuleB_SatelliteDetail />;
      case 'scheduler':
        return <ModuleC_ContactScheduler />;
      case 'anomalies':
        return <ModuleD_AnomalyCenter />;
      case 'maneuvers':
        return <ModuleE_ManeuverPlanner />;
      case 'coverage':
        return <ModuleF_CoverageValue />;
      case 'scaler':
        return <ModuleG_ManifestScaler />;
      case 'compliance':
        return <ModuleH_ComplianceHandoff />;
      default:
        return <ModuleA_FleetOverview />;
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#0B0F17] text-[#E6EDF6] flex flex-col">
      <TopBar />
      <MobileNavBar />
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftRail />
        <main className="flex-1 min-w-0 min-h-0 overflow-hidden bg-[#0B0F17]">{renderModule()}</main>
      </div>
      <EventLogDrawer />
      <OpsAssistantModal />
      <DrawersAndModals />
    </div>
  );
};

export default function App() {
  return (
    <VigilProvider>
      <VigilShell />
      <Analytics />
    </VigilProvider>
  );
}
