import type { Metadata } from 'next';
import { ClipsDiscoveryScreen } from '@/components/dashboard/ClipsDiscoveryScreen';

export const metadata: Metadata = {
  title: 'Clipes Virais'
};

export default function ClipesPage() {
  return <ClipsDiscoveryScreen />;
}
