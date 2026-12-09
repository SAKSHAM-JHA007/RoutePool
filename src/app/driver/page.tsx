import { DemoSwitcherBar } from '@/components/DemoSwitcherBar';
import { DriverPortalClient } from '@/components/DriverPortalClient';
import { PortalAccessGate } from '@/components/PortalAccessGate';
import { getServerActor } from '@/lib/auth';
import { getDriverOverview } from '@/lib/store';
import { hydrateStoreFromDb } from '@/lib/store-db';

export const dynamic = 'force-dynamic';

export default async function DriverPage() {
  const actor = await getServerActor();

  if (!actor || actor.role !== 'DRIVER' || !actor.driverId) {
    return (
      <div className="min-h-screen bg-background">
        <DemoSwitcherBar currentActor={actor} />
        <PortalAccessGate
          requiredRole="DRIVER"
          title="Driver Portal Access Required"
          currentActor={actor}
        />
      </div>
    );
  }

  await hydrateStoreFromDb();
  const overview = getDriverOverview(actor.driverId);

  return (
    <div className="min-h-screen bg-background">
      <DemoSwitcherBar currentActor={actor} />
      <DriverPortalClient initial={overview} />
    </div>
  );
}
