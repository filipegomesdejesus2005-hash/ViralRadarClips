import type { Metadata } from 'next';
import { LiveMonitoringScreen } from '@/components/dashboard/LiveMonitoringScreen';

export const metadata: Metadata = {
  title: 'Ao Vivo'
};

export default function AoVivoPage() {
  return <LiveMonitoringScreen />;
}
