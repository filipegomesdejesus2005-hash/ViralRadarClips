import type { Metadata } from 'next';
import { TikTokAnalyticsClient } from '@/components/analytics/TikTokAnalyticsClient';

export const metadata: Metadata = {
  title: 'Analytics TikTok',
  description:
    'Acompanhe visualizações, taxa de engajamento, evolução por publicação e recordes dos seus cortes no TikTok.'
};

export default function TikTokAnalyticsPage() {
  return <TikTokAnalyticsClient />;
}
