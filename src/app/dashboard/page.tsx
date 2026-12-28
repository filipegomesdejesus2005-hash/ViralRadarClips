import type { Metadata } from 'next';
import { DashboardOverviewScreen } from '@/components/dashboard/DashboardOverviewScreen';

export const metadata: Metadata = {
  title: 'Visão Geral'
};

export default function DashboardPage() {
  return <DashboardOverviewScreen />;
}
