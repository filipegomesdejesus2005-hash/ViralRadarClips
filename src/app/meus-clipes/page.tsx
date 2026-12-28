import type { Metadata } from 'next';
import { MyClipsScreen } from '@/components/dashboard/MyClipsScreen';

export const metadata: Metadata = {
  title: 'Meus Clipes'
};

export default function MeusClipesPage() {
  return <MyClipsScreen />;
}
