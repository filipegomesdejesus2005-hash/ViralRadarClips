'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, Send, Sparkles, X } from 'lucide-react';
import type { Platform } from '@/types/radar';
import { DirectPublishModal } from '@/components/treg/DirectPublishModal';
import { TikTokPublishModal } from '@/components/treg/TikTokPublishModal';
import { InstagramPublishModal } from './InstagramPublishModal';
import { SocialPublishModal } from './SocialPublishModal';
import type { ProviderConfigStatus, SocialProvider } from '@/lib/integrations/types';
import { SiInstagram, SiTiktok, SiYoutube } from 'react-icons/si';

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface VerticalEditorModalProps {
  clipId: string | null;
  platform: Platform;
  clipTitle?: string;
  socialProviders?: ProviderConfigStatus[];
  onOpenIntegrations?: () => void;
  onRefreshIntegrations?: () => void;
  onClose: () => void;
}

declare global {
  interface Window {
    FaceDetection?: new (config: {
      locateFile: (file: string) => string;
    }) => {
      setOptions: (opts: { model: string; minDetectionConfidence: number }) => void;
      onResults: (
        cb: (results: {
          detections?: Array<{
            score?: number[];
            boundingBox: { xCenter: number; yCenter: number; width: number; height: number };
          }>;
        }) => void
      ) => void;
      send: (input: { image: HTMLCanvasElement }) => Promise<void>;
    };
  }
}

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;

const HANDLE_CLASSES: Record<(typeof HANDLES)[number], string> = {
  nw: '-top-1.5 -left-1.5 cursor-nwse-resize',
  ne: '-top-1.5 -right-1.5 cursor-nesw-resize',
  se: '-bottom-1.5 -right-1.5 cursor-nwse-resize',
  sw: '-bottom-1.5 -left-1.5 cursor-nesw-resize',
  n: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize',
  s: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize',
  e: '-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize',
  w: '-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize'
};

function pickBestVideoMimeType(): { mimeType: string; ext: 'mp4' | 'webm' } {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/webm', ext: 'webm' };
  }
  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4;codecs=avc1',
    'video/mp4'
  ];
  for (const candidate of mp4Candidates) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return { mimeType: candidate, ext: 'mp4' };
    }
  }
  const webmCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
  ];
  for (const candidate of webmCandidates) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return { mimeType: candidate, ext: 'webm' };
    }
  }
  return { mimeType: '', ext: 'webm' };
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VerticalEditorModal({
  clipId,
  platform,
  clipTitle = '',
  socialProviders = [],
  onOpenIntegrations,
  onRefreshIntegrations,
  onClose
}: VerticalEditorModalProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const faceDetectorRef = useRef<InstanceType<NonNullable<Window['FaceDetection']>> | null>(null);
  const isSeekingRef = useRef(false);

  const [camRect, setCamRect] = useState<CropRect>({ x: 0.03, y: 0.05, w: 0.26, h: 0.3 });
  const [gameRect, setGameRect] = useState<CropRect>({ x: 0.26, y: 0.0, w: 0.48, h: 1.0 });
  const [layoutMode, setLayoutMode] = useState<'split' | 'full'>('split');
  const [loadingMsg, setLoadingMsg] = useState('Carregando vídeo para edição...');
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [aiStatus, setAiStatus] = useState('');
  const [exportStatus, setExportStatus] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [exportedBlob, setExportedBlob] = useState<Blob | null>(null);
  const [posterSnapshot, setPosterSnapshot] = useState<string | null>(null);
  const [tiktokModalOpen, setTiktokModalOpen] = useState(false);
  const [instagramModalOpen, setInstagramModalOpen] = useState(false);
  const [socialTargetProvider, setSocialTargetProvider] = useState<SocialProvider | null>(null);

  const camRectRef = useRef(camRect);
  const gameRectRef = useRef(gameRect);
  const layoutModeRef = useRef(layoutMode);

  useEffect(() => {
    camRectRef.current = camRect;
  }, [camRect]);

  useEffect(() => {
    gameRectRef.current = gameRect;
  }, [gameRect]);

  useEffect(() => {
    layoutModeRef.current = layoutMode;
  }, [layoutMode]);

  useEffect(() => {
    if (typeof window === 'undefined' || window.FaceDetection) return;
    if (document.getElementById('mediapipe-face-detection-script')) return;
    const script = document.createElement('script');
    script.id = 'mediapipe-face-detection-script';
    script.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/face_detection/face_detection.js';
    script.crossOrigin = 'anonymous';
    document.body.appendChild(script);
  }, []);

  const renderVerticalFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const vw = video.videoWidth || 1920;
    const vh = video.videoHeight || 1080;
    const cw = canvas.width;
    const ch = canvas.height;

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, cw, ch);

    const gRect = gameRectRef.current;
    const cRect = camRectRef.current;

    if (layoutModeRef.current === 'full') {
      ctx.drawImage(
        video,
        gRect.x * vw,
        gRect.y * vh,
        gRect.w * vw,
        gRect.h * vh,
        0,
        0,
        cw,
        ch
      );
    } else {
      const camAreaH = Math.round(ch * 0.35);
      const gameAreaH = ch - camAreaH;

      ctx.drawImage(
        video,
        gRect.x * vw,
        gRect.y * vh,
        gRect.w * vw,
        gRect.h * vh,
        0,
        camAreaH,
        cw,
        gameAreaH
      );

      ctx.drawImage(
        video,
        cRect.x * vw,
        cRect.y * vh,
        cRect.w * vw,
        cRect.h * vh,
        0,
        0,
        cw,
        camAreaH
      );

      ctx.fillStyle = '#9146ff';
      ctx.fillRect(0, camAreaH - 2, cw, 4);
    }
  }, []);

  const detectWebcamAutomatically = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) {
      setAiStatus('⏳ Aguardando vídeo carregar...');
      return;
    }
    if (!window.FaceDetection) {
      setAiStatus('⚠️ Biblioteca de IA ainda carregando...');
      return;
    }

    if (!faceDetectorRef.current) {
      const detector = new window.FaceDetection({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_detection/${file}`
      });
      detector.setOptions({
        model: 'full',
        minDetectionConfidence: 0.3
      });
      detector.onResults((results) => {
        if (!results.detections || results.detections.length === 0) {
          setAiStatus('⚠️ Rosto não encontrado neste frame. Pause onde o streamer aparece ou arraste manualmente.');
          return;
        }
        const bestFace = results.detections.reduce((prev, curr) => {
          const prevScore = prev.score?.[0] ?? 0;
          const currScore = curr.score?.[0] ?? 0;
          return currScore > prevScore ? curr : prev;
        });

        const box = bestFace.boundingBox;
        const camWidth = Math.min(0.45, Math.max(0.2, box.width * 3.4));
        const camHeight = Math.min(0.5, Math.max(0.22, box.height * 2.8));
        const x = Math.max(0, Math.min(1 - camWidth, box.xCenter - camWidth / 2));
        const y = Math.max(0, Math.min(1 - camHeight, box.yCenter - camHeight * 0.42));

        const nextCam = { x, y, w: camWidth, h: camHeight };
        camRectRef.current = nextCam;
        setCamRect(nextCam);
        renderVerticalFrame();
        setAiStatus('✅ Webcam enquadrada automaticamente!');
      });
      faceDetectorRef.current = detector;
    }

    setAiStatus('🔍 Analisando frame com IA...');
    try {
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = video.videoWidth;
      tempCanvas.height = video.videoHeight;
      const tempCtx = tempCanvas.getContext('2d');
      if (tempCtx) {
        tempCtx.drawImage(video, 0, 0, tempCanvas.width, tempCanvas.height);
        await faceDetectorRef.current.send({ image: tempCanvas });
      }
    } catch (err) {
      setAiStatus(`❌ Erro na IA: ${err instanceof Error ? err.message : 'desconhecido'}`);
    }
  }, [renderVerticalFrame]);

  useEffect(() => {
    if (!clipId) return;

    setIsVideoReady(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setLoadingMsg(
      platform === 'kick'
        ? 'Preparando e convertendo clipe da Kick para edição...'
        : 'Carregando vídeo para edição...'
    );
    setExportStatus('');
    setAiStatus('');
    setExportedBlob(null);
    setPosterSnapshot(null);
    setTiktokModalOpen(false);
    setInstagramModalOpen(false);
    setSocialTargetProvider(null);

    const video = videoRef.current;
    if (!video) return;

    let autoDetected = false;

    const loop = () => {
      if (video && !video.paused && !video.ended) {
        renderVerticalFrame();
      }
      animFrameRef.current = requestAnimationFrame(loop);
    };

    const onTimeUpdate = () => {
      if (!isSeekingRef.current) {
        setCurrentTime(video.currentTime || 0);
      }
    };
    const onLoadedMetadata = () => {
      setDuration(video.duration || 0);
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);

    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);

    video.onerror = () => {
      setLoadingMsg('❌ Erro ao carregar o stream do vídeo. Tente outro clipe.');
    };

    video.oncanplay = () => {
      setIsVideoReady(true);
      setDuration(video.duration || 0);
      video.muted = false;
      video.play().catch(() => {
        video.muted = true;
        video.play().catch(() => {});
      });
      renderVerticalFrame();
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = requestAnimationFrame(loop);

      if (!autoDetected) {
        autoDetected = true;
        setTimeout(() => {
          detectWebcamAutomatically();
        }, 350);
      }
    };

    video.src = `/api/stream-mp4/${encodeURIComponent(clipId)}?platform=${encodeURIComponent(platform)}`;
    video.load();

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [clipId, platform, renderVerticalFrame, detectWebcamAutomatically]);

  useEffect(() => {
    if (!clipId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clipId, onClose]);

  useEffect(() => {
    if (isVideoReady) renderVerticalFrame();
  }, [camRect, gameRect, layoutMode, isVideoReady, renderVerticalFrame]);

  function togglePlayPause() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }

  function handleSeekChange(e: React.ChangeEvent<HTMLInputElement>) {
    const video = videoRef.current;
    if (!video || duration <= 0) return;
    isSeekingRef.current = true;
    const pctVal = parseFloat(e.target.value);
    const target = (pctVal / 100) * duration;
    video.currentTime = target;
    setCurrentTime(target);
    renderVerticalFrame();
  }

  function handleSeekRelease() {
    isSeekingRef.current = false;
  }

  function startDrag(e: React.MouseEvent, target: 'cam' | 'game', dir: string) {
    e.stopPropagation();
    e.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const startRect = target === 'cam' ? { ...camRectRef.current } : { ...gameRectRef.current };

    const onMouseMove = (moveEvt: MouseEvent) => {
      const bounds = stage.getBoundingClientRect();
      const dx = (moveEvt.clientX - startX) / bounds.width;
      const dy = (moveEvt.clientY - startY) / bounds.height;
      const minSize = 0.08;

      let { x, y, w, h } = startRect;

      if (dir === 'move') {
        x = Math.max(0, Math.min(1 - w, x + dx));
        y = Math.max(0, Math.min(1 - h, y + dy));
      } else {
        if (dir.includes('e')) {
          w = Math.max(minSize, Math.min(1 - x, w + dx));
        }
        if (dir.includes('w')) {
          const maxLeft = x + w - minSize;
          const newX = Math.max(0, Math.min(maxLeft, x + dx));
          w += x - newX;
          x = newX;
        }
        if (dir.includes('s')) {
          h = Math.max(minSize, Math.min(1 - y, h + dy));
        }
        if (dir.includes('n')) {
          const maxTop = y + h - minSize;
          const newY = Math.max(0, Math.min(maxTop, y + dy));
          h += y - newY;
          y = newY;
        }
      }

      const next = { x, y, w, h };
      if (target === 'cam') {
        camRectRef.current = next;
        setCamRect(next);
      } else {
        gameRectRef.current = next;
        setGameRect(next);
      }
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }

  function applyPreset(preset: 'tl' | 'tr' | 'bl' | 'br') {
    const w = 0.26;
    const h = 0.32;
    const next: CropRect =
      preset === 'tl'
        ? { x: 0.02, y: 0.04, w, h }
        : preset === 'tr'
          ? { x: 1 - w - 0.02, y: 0.04, w, h }
          : preset === 'bl'
            ? { x: 0.02, y: 1 - h - 0.04, w, h }
            : { x: 1 - w - 0.02, y: 1 - h - 0.04, w, h };
    camRectRef.current = next;
    setCamRect(next);
  }

  /**
   * Grava o canvas 9:16 em tempo real e resolve com o Blob final.
   * Usado tanto pelo download original quanto pelo envio ao TikTok.
   */
  function renderVerticalBlob(): Promise<Blob | null> {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.src || !clipId) return Promise.resolve(null);

    setIsExporting(true);
    setExportStatus('🔴 Gravando vídeo vertical em tempo real... Aguarde o clipe terminar.');

    video.pause();
    video.loop = false;
    video.currentTime = 0;

    const canvasStream = canvas.captureStream(30);
    let combinedStream = canvasStream;

    const captureFn = (video as HTMLVideoElement & { captureStream?: () => MediaStream })
      .captureStream;
    if (captureFn) {
      const videoStream = captureFn.call(video);
      const audioTracks = videoStream.getAudioTracks();
      if (audioTracks.length > 0) {
        combinedStream = new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks]);
      }
    }

    const chunks: BlobPart[] = [];
    const chosen = pickBestVideoMimeType();
    const recorder = chosen.mimeType
      ? new MediaRecorder(combinedStream, {
          mimeType: chosen.mimeType,
          videoBitsPerSecond: 4_500_000
        })
      : new MediaRecorder(combinedStream, { videoBitsPerSecond: 4_500_000 });

    return new Promise<Blob | null>((resolve) => {
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        const outType = chosen.ext === 'mp4' ? 'video/mp4' : 'video/webm';
        const blob = new Blob(chunks, { type: outType });
        setExportedBlob(blob);
        setIsExporting(false);
        video.loop = true;
        video.play().catch(() => {});
        resolve(blob);
      };

      recorder.start();
      video.play().catch(() => {
        if (recorder.state === 'recording') recorder.stop();
      });

      video.onended = () => {
        if (recorder.state === 'recording') {
          recorder.stop();
        }
        video.onended = null;
      };
    });
  }

  function capturePosterSnapshot(): string | null {
    try {
      renderVerticalFrame();
      return canvasRef.current ? canvasRef.current.toDataURL('image/jpeg', 0.85) : null;
    } catch {
      return null;
    }
  }

  async function handleExport() {
    if (!clipId || isExporting) return;
    setIsExporting(true);
    setExportStatus('⚡ Renderizando MP4 9:16 em alta velocidade no servidor...');

    try {
      const res = await fetch('/api/integrations/media/render-9x16', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clipId,
          platform,
          cropConfig: {
            layoutMode: layoutModeRef.current,
            camRect: camRectRef.current,
            gameRect: gameRectRef.current
          }
        })
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Falha ao renderizar MP4 9:16 no servidor.');
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${clipId}-9x16.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setExportStatus('✅ Vídeo 9:16 (.MP4) renderizado e baixado com sucesso!');
    } catch (err) {
      setExportStatus(
        `❌ ${err instanceof Error ? err.message : 'Erro ao renderizar vídeo 9:16.'}`
      );
    } finally {
      setIsExporting(false);
    }
  }

  function handleSendToTikTok() {
    videoRef.current?.pause();
    setPosterSnapshot(capturePosterSnapshot());
    setSocialTargetProvider('tiktok');
  }

  function handleSendToInstagram() {
    videoRef.current?.pause();
    setPosterSnapshot(capturePosterSnapshot());
    setInstagramModalOpen(true);
  }

  function handleSendToYouTube() {
    videoRef.current?.pause();
    setPosterSnapshot(capturePosterSnapshot());
    setSocialTargetProvider('youtube');
  }

  if (!clipId) return null;

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[94vh] overflow-y-auto rounded-2xl border border-white/12 bg-[#121216] p-5 sm:p-6 shadow-[0_30px_80px_rgba(0,0,0,0.85)]">
        {/* Cabeçalho do Estúdio */}
        <div className="mb-5 flex items-center justify-between border-b border-white/[0.08] pb-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-white">
              📱 Estúdio Vertical 9:16
            </h3>
            <p className="text-xs text-zinc-400">
              TikTok · YouTube Shorts · Reels · X (Twitter)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:bg-rose-600 hover:border-rose-600 hover:text-white transition cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Fechar
          </button>
        </div>

        <div className="grid grid-cols-1 gap-7 lg:grid-cols-[1.45fr_0.85fr] items-start">
          {/* Coluna Esquerda: Palco 16:9 + Timeline + Controles */}
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              1. Arraste e redimensione a Webcam (roxa) e a Gameplay (verde):
            </p>

            <div
              ref={stageRef}
              className="relative aspect-video w-full select-none overflow-hidden rounded-xl border border-white/15 bg-black shadow-xl"
            >
              <video
                ref={videoRef}
                crossOrigin="anonymous"
                playsInline
                loop
                muted
                className="h-full w-full object-fill"
              />

              {layoutMode === 'split' && (
                <div
                  onMouseDown={(e) => startDrag(e, 'cam', 'move')}
                  style={{
                    left: `${camRect.x * 100}%`,
                    top: `${camRect.y * 100}%`,
                    width: `${camRect.w * 100}%`,
                    height: `${camRect.h * 100}%`
                  }}
                  className="absolute z-20 cursor-move border-2 border-[#9146ff] bg-[#9146ff]/22"
                >
                  <span className="pointer-events-none absolute top-1 left-1 rounded bg-[#9146ff] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                    📷 WEBCAM
                  </span>
                  {HANDLES.map((dir) => (
                    <div
                      key={dir}
                      onMouseDown={(e) => startDrag(e, 'cam', dir)}
                      className={`absolute z-30 h-2.5 w-2.5 rounded-sm border-2 border-[#09090b] bg-white ${HANDLE_CLASSES[dir]}`}
                    />
                  ))}
                </div>
              )}

              <div
                onMouseDown={(e) => startDrag(e, 'game', 'move')}
                style={{
                  left: `${gameRect.x * 100}%`,
                  top: `${gameRect.y * 100}%`,
                  width: `${gameRect.w * 100}%`,
                  height: `${gameRect.h * 100}%`
                }}
                className="absolute z-10 cursor-move border-2 border-dashed border-[#00e676] bg-[#00e676]/12"
              >
                <span className="pointer-events-none absolute top-1 left-1 rounded bg-[#00e676] px-1.5 py-0.5 text-[10px] font-extrabold text-[#052e16]">
                  🎮 GAMEPLAY
                </span>
                {HANDLES.map((dir) => (
                  <div
                    key={dir}
                    onMouseDown={(e) => startDrag(e, 'game', dir)}
                    className={`absolute z-30 h-2.5 w-2.5 rounded-sm border-2 border-[#09090b] bg-white ${HANDLE_CLASSES[dir]}`}
                  />
                ))}
              </div>
            </div>

            {/* Barra de Timeline com Play/Pause e relógio 00:00 / 00:30 */}
            <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#09090b] px-3 py-2">
              <button
                type="button"
                onClick={togglePlayPause}
                disabled={!isVideoReady}
                aria-label={isPlaying ? 'Pausar vídeo' : 'Reproduzir vídeo'}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#9146ff] text-white hover:brightness-110 transition disabled:opacity-50 cursor-pointer"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              </button>

              <input
                type="range"
                min={0}
                max={100}
                step={0.1}
                value={progressPct}
                onChange={handleSeekChange}
                onMouseUp={handleSeekRelease}
                onTouchEnd={handleSeekRelease}
                disabled={!isVideoReady}
                aria-label="Linha do tempo do clipe"
                className="flex-1 cursor-pointer accent-[#9146ff]"
              />

              <span className="min-w-[96px] text-right font-mono text-xs tabular-nums text-zinc-400">
                {formatClock(currentTime)} / {formatClock(duration)}
              </span>
            </div>

            {/* Presets rápidos dos 4 cantos */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              <span>Presets Webcam:</span>
              {(['tl', 'tr', 'bl', 'br'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#9146ff] hover:bg-[#9146ff]/15 transition cursor-pointer"
                >
                  {p === 'tl'
                    ? '↖ Topo Esq'
                    : p === 'tr'
                      ? '↗ Topo Dir'
                      : p === 'bl'
                        ? '↙ Base Esq'
                        : '↘ Base Dir'}
                </button>
              ))}
            </div>

            {/* Layout + IA MediaPipe */}
            <div className="flex flex-col gap-2.5 rounded-xl border border-white/[0.08] bg-[#09090b] p-4">
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                <label className="text-xs font-semibold text-zinc-400">Layout do Corte:</label>
                <select
                  value={layoutMode}
                  onChange={(e) => setLayoutMode(e.target.value as 'split' | 'full')}
                  className="h-9 rounded-lg border border-white/[0.08] bg-[#121216] px-3 text-xs text-white outline-none focus:border-[#9146ff]"
                >
                  <option value="split">Split: Webcam no Topo + Gameplay</option>
                  <option value="full">Tela Cheia: Gameplay Centralizada</option>
                </select>
              </div>

              <button
                type="button"
                onClick={detectWebcamAutomatically}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#9146ff]/35 bg-[#9146ff]/15 px-3 py-2 text-xs font-semibold text-[#e9d5ff] hover:bg-[#9146ff]/25 transition cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Auto-Detectar Webcam (IA)
              </button>
              {aiStatus && <span className="text-xs text-[#bf94ff]">{aiStatus}</span>}
            </div>
          </div>

          {/* Coluna Direita: Moldura Realista de Smartphone + Botão Exportar */}
          <div className="flex flex-col items-center">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              2. Preview Final (9:16):
            </p>

            {/* Moldura Smartphone */}
            <div className="relative rounded-[34px] border-[3px] border-zinc-700/80 bg-[#050507] p-2.5 shadow-[0_25px_65px_rgba(0,0,0,0.9),0_0_45px_rgba(145,70,255,0.22)]">
              {/* Dynamic Island / Speaker */}
              <div className="pointer-events-none absolute top-4 left-1/2 z-20 h-4 w-20 -translate-x-1/2 rounded-full bg-black ring-1 ring-white/10" />

              <div className="relative aspect-[9/16] w-[252px] overflow-hidden rounded-[24px] bg-black">
                <canvas
                  ref={canvasRef}
                  width={540}
                  height={960}
                  className="h-full w-full block"
                />
                {!isVideoReady && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/88 p-4 text-center text-xs text-zinc-300">
                    {loadingMsg}
                  </div>
                )}
              </div>

              {/* Barra home inferior */}
              <div className="mx-auto mt-2 h-1 w-24 rounded-full bg-zinc-700/70" />
            </div>

            <div className="mt-5 flex w-full max-w-[278px] flex-col gap-2">
              <button
                type="button"
                disabled={isExporting || !isVideoReady}
                onClick={handleExport}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00e676] to-[#00b248] py-3 text-sm font-extrabold text-[#031a0b] shadow-[0_8px_25px_rgba(0,230,118,0.3)] hover:brightness-105 transition disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                {isExporting ? 'Renderizando MP4 9:16...' : 'Renderizar e Baixar 9:16'}
              </button>

              <button
                type="button"
                disabled={isExporting || !isVideoReady}
                onClick={handleSendToTikTok}
                title={
                  exportedBlob
                    ? 'Publicar o vídeo 9:16 já renderizado apenas no TikTok'
                    : 'Renderiza o 9:16 e abre a publicação apenas no TikTok'
                }
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#ff0050] to-[#00f2ea] py-2.5 text-xs font-bold text-zinc-950 shadow-[0_6px_20px_rgba(0,242,234,0.22)] hover:opacity-95 transition disabled:opacity-50 cursor-pointer"
              >
                <SiTiktok className="h-3.5 w-3.5" />
                Publicar no TikTok
              </button>

              <button
                type="button"
                disabled={isExporting || !isVideoReady}
                onClick={handleSendToInstagram}
                title={
                  exportedBlob
                    ? 'Publicar o vídeo 9:16 já renderizado apenas no Instagram Reels'
                    : 'Renderiza o 9:16 e abre a publicação apenas no Instagram Reels'
                }
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] py-2.5 text-xs font-bold text-white shadow-[0_6px_20px_rgba(221,42,123,0.3)] hover:opacity-95 transition disabled:opacity-50 cursor-pointer"
              >
                <SiInstagram className="h-3.5 w-3.5" />
                Publicar no Instagram Reels
              </button>

              <button
                type="button"
                disabled={isExporting || !isVideoReady}
                onClick={handleSendToYouTube}
                title={
                  exportedBlob
                    ? 'Publicar o vídeo 9:16 já renderizado apenas no YouTube Shorts'
                    : 'Renderiza o 9:16 e abre a publicação apenas no YouTube Shorts'
                }
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-xs font-bold text-white shadow-[0_6px_20px_rgba(220,38,38,0.3)] hover:bg-red-500 transition disabled:opacity-50 cursor-pointer"
              >
                <SiYoutube className="h-3.5 w-3.5" />
                Publicar no YouTube Shorts
              </button>
            </div>

            {exportStatus && (
              <p className="mt-2.5 max-w-[278px] text-center text-xs text-[#bf94ff]">
                {exportStatus}
              </p>
            )}
          </div>
        </div>
      </div>

      <DirectPublishModal
        open={publishModalOpen}
        onClose={() => setPublishModalOpen(false)}
        clipId={clipId}
        platform={platform}
        defaultTitle={clipTitle}
      />

      <TikTokPublishModal
        isOpen={tiktokModalOpen}
        onClose={() => setTiktokModalOpen(false)}
        videoBlob={exportedBlob}
        defaultTitle={clipTitle}
      />

      <InstagramPublishModal
        isOpen={instagramModalOpen}
        onClose={() => setInstagramModalOpen(false)}
        videoBlob={null}
        videoUrl={`/api/download-mp4/${encodeURIComponent(clipId)}?platform=${encodeURIComponent(platform)}`}
        previewUrl={`/api/stream-mp4/${encodeURIComponent(clipId)}?platform=${encodeURIComponent(platform)}`}
        posterUrl={posterSnapshot}
        cropConfig={{
          layoutMode,
          camRect,
          gameRect
        }}
        defaultTitle={clipTitle}
        durationSeconds={duration || null}
        onConnectionChanged={onRefreshIntegrations}
      />

      <SocialPublishModal
        isOpen={Boolean(socialTargetProvider)}
        onClose={() => setSocialTargetProvider(null)}
        providers={socialProviders}
        targetProvider={socialTargetProvider}
        onRefreshProviders={onRefreshIntegrations}
        onOpenIntegrations={() => {
          setSocialTargetProvider(null);
          onClose();
          onOpenIntegrations?.();
        }}
        videoBlob={null}
        videoUrl={`/api/download-mp4/${encodeURIComponent(clipId)}?platform=${encodeURIComponent(platform)}`}
        previewUrl={`/api/stream-mp4/${encodeURIComponent(clipId)}?platform=${encodeURIComponent(platform)}`}
        posterUrl={posterSnapshot}
        cropConfig={{
          layoutMode,
          camRect,
          gameRect
        }}
        defaultTitle={clipTitle}
        durationSeconds={duration || null}
      />
    </div>
  );
}
