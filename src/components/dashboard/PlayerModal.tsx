'use client';

import React, { useEffect } from 'react';
import type { Platform } from '@/types/radar';

interface PlayerModalProps {
  clipId: string | null;
  platform: Platform;
  videoUrl?: string;
  onClose: () => void;
}

export function PlayerModal({ clipId, platform, videoUrl, onClose }: PlayerModalProps) {
  useEffect(() => {
    if (!clipId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clipId, onClose]);

  if (!clipId) return null;

  const parentDomain =
    typeof window !== 'undefined' ? window.location.hostname || 'localhost' : 'localhost';

  const kickStreamSrc = `/api/stream-mp4/${encodeURIComponent(clipId)}?platform=kick${
    videoUrl ? `&media_url=${encodeURIComponent(videoUrl)}` : ''
  }`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl rounded-2xl border border-white/15 bg-[#11131a] p-5 shadow-2xl">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 bg-[#181b24] px-3 py-1.5 text-sm font-semibold text-slate-300 hover:bg-rose-500 hover:border-rose-500 hover:text-white transition cursor-pointer"
          >
            ✕ Fechar
          </button>
        </div>

        <div className="mt-3 aspect-video w-full overflow-hidden rounded-xl bg-black">
          {platform === 'kick' ? (
            <video
              key={kickStreamSrc}
              controls
              autoPlay
              playsInline
              src={kickStreamSrc}
              className="h-full w-full"
            />
          ) : (
            <iframe
              src={`https://clips.twitch.tv/embed?clip=${encodeURIComponent(clipId)}&parent=${encodeURIComponent(parentDomain)}&autoplay=true`}
              allowFullScreen
              className="h-full w-full border-0"
            />
          )}
        </div>
      </div>
    </div>
  );
}
