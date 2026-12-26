export const TIKTOK_SINGLE_CHUNK_MAX_BYTES: number;
export const TIKTOK_MULTI_CHUNK_SIZE: number;

export interface TikTokChunkRange {
  index: number;
  start: number;
  end: number;
  size: number;
  contentRange: string;
}

export interface TikTokChunkPlan {
  videoSize: number;
  chunkSize: number;
  totalChunkCount: number;
  chunks: TikTokChunkRange[];
}

export function computeTikTokChunkPlan(videoSize: number): TikTokChunkPlan;
