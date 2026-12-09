import { CompanyPortalClient } from '@/components/CompanyPortalClient';
import { DemoSwitcherBar } from '@/components/DemoSwitcherBar';
import { PortalAccessGate } from '@/components/PortalAccessGate';
import { getServerActor } from '@/lib/auth';
import { getCompanyOverview } from '@/lib/store';
import { hydrateStoreFromDb } from '@/lib/store-db';

export const dynamic = 'force-dynamic';

export default async function CompanyPage() {
  const actor = await getServerActor();

  if (!actor || actor.role !== 'COMPANY_ADMIN' || !actor.companyId) {
    return (
      <div className="min-h-screen bg-background">
        <DemoSwitcherBar currentActor={actor} />
        <PortalAccessGate
          requiredRole="COMPANY_ADMIN"
          title="Company Portal Access Required"
          currentActor={actor}
        />
      </div>
    );
  }

  await hydrateStoreFromDb();
  const overview = getCompanyOverview(actor.companyId);

  return (
    <div className="min-h-screen bg-background">
      <DemoSwitcherBar currentActor={actor} />
      <CompanyPortalClient initial={overview} />
    </div>
  );
}
