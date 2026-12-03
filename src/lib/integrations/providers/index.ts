import type { SocialProvider, SocialProviderAdapter } from '../types';
import { instagramAdapter } from './instagram';
import { tiktokAdapter } from './tiktok';
import { youtubeAdapter } from './youtube';

const ADAPTERS: Record<SocialProvider, SocialProviderAdapter> = {
  tiktok: tiktokAdapter,
  youtube: youtubeAdapter,
  instagram: instagramAdapter
};

export function getProviderAdapter(provider: SocialProvider): SocialProviderAdapter {
  return ADAPTERS[provider];
}

export function listProviderAdapters(): SocialProviderAdapter[] {
  return [tiktokAdapter, youtubeAdapter, instagramAdapter];
}
