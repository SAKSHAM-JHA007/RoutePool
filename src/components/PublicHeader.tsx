import { getServerActor } from '@/lib/auth';
import { DemoSwitcherBar } from './DemoSwitcherBar';

export async function PublicHeader({ active }: { active: 'home' | 'about' | 'how' | 'contact' }) {
  const actor = await getServerActor();

  return <DemoSwitcherBar currentActor={actor} active={active} />;
}
