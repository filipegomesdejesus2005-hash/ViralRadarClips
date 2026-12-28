import type { Metadata } from 'next';
import { IntegrationsScreen } from '@/components/dashboard/IntegrationsScreen';

export const metadata: Metadata = {
  title: 'Integrações'
};

export default function IntegracoesPage() {
  return <IntegrationsScreen />;
}
