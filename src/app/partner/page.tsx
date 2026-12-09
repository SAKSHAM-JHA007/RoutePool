import { DemoSwitcherBar } from '@/components/DemoSwitcherBar';
import { PartnerPortalClient } from '@/components/PartnerPortalClient';
import { PortalAccessGate } from '@/components/PortalAccessGate';
import { getServerActor } from '@/lib/auth';
import { getPartnerOverview } from '@/lib/store';
import { hydrateStoreFromDb } from '@/lib/store-db';

export const dynamic = 'force-dynamic';

export default async function PartnerPage() {
  const actor = await getServerActor();

  if (!actor || actor.role !== 'DELIVERY_PARTNER') {
    return (
      <div className="min-h-screen bg-background">
        <DemoSwitcherBar currentActor={actor} />
        <PortalAccessGate
          requiredRole="DELIVERY_PARTNER"
          title="Delivery Partner Access Required"
          currentActor={actor}
        />
      </div>
    );
  }

  await hydrateStoreFromDb();
  const overview = getPartnerOverview(actor.userId);

  return (
    <div className="min-h-screen bg-background">
      <DemoSwitcherBar currentActor={actor} />
      <PartnerPortalClient initial={overview} />
    </div>
  );
}
