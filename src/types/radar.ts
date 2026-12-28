export type Platform = 'twitch' | 'kick';
export type PlatformFilter = 'all' | Platform | 'multistream';
export type SortMode = 'velocity' | 'views' | 'date' | 'az';
export type LiveViewDensity = 'cards' | 'compact' | 'list';

export interface FollowedChannel {
  id?: string;
  platform: Platform;
  login?: string;
  slug: string;
  name: string;
  avatar: string;
  broadcaster_user_id?: number | string | null;
  is_live?: boolean;
  viewer_count?: number;
  profile_url?: string;
}

export interface LivestreamItem {
  platform: Platform;
  id: string;
  broadcaster_user_id?: number | string | null;
  slug: string;
  streamer_name: string;
  profile_picture: string;
  thumbnail_url: string;
  title: string;
  category: string;
  viewer_count: number;
  is_live: boolean;
  started_at: string | null;
  stream_url: string;
  profile_url: string;
  is_followed?: boolean;
}

export interface ClipCategory {
  id: number | null;
  name: string;
  slug: string;
}

export interface ClipItem {
  id: string;
  platform: Platform;
  title: string;
  url: string;
  channel_url?: string;
  video_url?: string;
  broadcaster_name: string;
  broadcaster_slug?: string;
  broadcaster_avatar?: string;
  creator_id?: string | null;
  creator_name: string;
  view_count: number;
  likes_count?: number;
  thumbnail_url: string;
  duration: number;
  vod_offset?: number | null;
  created_at?: string | null;
  category?: ClipCategory | null;
  views_per_hour: number;
  is_followed?: boolean;
}

export interface KickUser {
  user_id: number | null;
  name: string;
  username: string;
  profile_picture: string;
}

export interface KickSessionState {
  configured: boolean;
  authenticated: boolean;
  expired: boolean;
  user: KickUser | null;
  message?: string;
}

export interface AuthStatus {
  authenticated: boolean;
  provider: string | null;
  quickUser: string | null;
  kickAuthenticated: boolean;
}
