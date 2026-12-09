import { AdminPortalClient } from '@/components/AdminPortalClient';
import { DemoSwitcherBar } from '@/components/DemoSwitcherBar';
import { PortalAccessGate } from '@/components/PortalAccessGate';
import { getServerActor } from '@/lib/auth';
import { getAdminOverview } from '@/lib/store';
import { hydrateStoreFromDb } from '@/lib/store-db';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const actor = await getServerActor();

  if (!actor || actor.role !== 'SUPER_ADMIN') {
    return (
      <div className="min-h-screen bg-background">
        <DemoSwitcherBar currentActor={actor} />
        <PortalAccessGate
          requiredRole="SUPER_ADMIN"
          title="Super Admin Access Required"
          currentActor={actor}
        />
      </div>
    );
  }

  await hydrateStoreFromDb();
  const overview = getAdminOverview();

  return (
    <div className="min-h-screen bg-background">
      <DemoSwitcherBar currentActor={actor} />
      <AdminPortalClient initial={overview} />
    </div>
  );
}
