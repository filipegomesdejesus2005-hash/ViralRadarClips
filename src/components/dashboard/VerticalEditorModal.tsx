'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Crop,
  Download,
  Eye,
  EyeOff,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Volume1,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { SiInstagram, SiTiktok, SiYoutube } from 'react-icons/si';
import { cn } from '@/lib/utils';
import type { Platform } from '@/types/radar';
import type {
  ProviderConfigStatus,
  SocialProvider,
  VerticalCropConfig
} from '@/lib/integrations/types';
import {
  clampLogoScale,
  DEFAULT_LOGO_STORAGE_KEY,
  drawStudioOverlays,
  exportCleanOverlayPngDataUrl,
  loadLogoImageFromDataUrl,
  MAX_LOGO_SCALE,
  MIN_LOGO_SCALE,
  type OverlayHitBox,
  type StudioLogoOverlay,
  type StudioLogoShape,
  type StudioTextAlign,
  type StudioTextItem,
  type StudioTextStyle,
  validateAndNormalizeLogoFile
} from '@/lib/studio9x16Overlay';
import { InstagramPublishModal } from './InstagramPublishModal';
import type { BackgroundUploadItem } from './PublishQueueDock';
import { SocialPublishModal } from './SocialPublishModal';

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
  clipVideoUrl?: string;
  socialProviders?: ProviderConfigStatus[];
  onOpenIntegrations?: () => void;
  onRefreshIntegrations?: () => void;
  onEnqueueUpload?: (item: BackgroundUploadItem) => void;
  onUpdateUpload?: (id: string, patch: Partial<BackgroundUploadItem>) => void;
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

type StudioTab = 'framing' | 'text' | 'logo';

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

const QUICK_EMOJIS = ['🔥', '💀', '😂', '😱', '🚨', '👀', '🐐', '✂️'];

const COLOR_SWATCHES = [
  { label: 'Branco', hex: '#ffffff' },
  { label: 'Preto', hex: '#09090b' },
  { label: 'Amarelo Viral', hex: '#facc15' },
  { label: 'Verde Kick', hex: '#53fc18' },
  { label: 'Roxo Twitch', hex: '#9146ff' },
  { label: 'Vermelho Alerta', hex: '#ef4444' },
  { label: 'Ciano', hex: '#22d3ee' }
];

const TEXT_STYLES: Array<{
  id: StudioTextStyle;
  label: string;
  defaultText: string;
  defaultBg: string;
}> = [
  { id: 'pill', label: 'Pílula TikTok', defaultText: '#09090b', defaultBg: '#ffffff' },
  { id: 'outline', label: 'Impacto Cortes', defaultText: '#facc15', defaultBg: '#09090b' },
  { id: 'neon', label: 'Neon Glow', defaultText: '#ffffff', defaultBg: '#9146ff' },
  { id: 'watermark', label: 'Assinatura @', defaultText: '#efeff1', defaultBg: '#18181b' }
];

const CLIP_VOLUME_STORAGE_KEY = 'vr_studio_clip_volume_v1';

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatPreciseClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00.0';
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  const tenths = Math.floor((sec - Math.floor(sec)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function makeTextId(): string {
  return `txt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function VerticalEditorModal({
  clipId,
  platform,
  clipTitle = '',
  clipVideoUrl,
  socialProviders = [],
  onOpenIntegrations,
  onRefreshIntegrations,
  onEnqueueUpload,
  onUpdateUpload,
  onClose
}: VerticalEditorModalProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const trimTrackRef = useRef<HTMLDivElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const faceDetectorRef = useRef<InstanceType<NonNullable<Window['FaceDetection']>> | null>(null);
  const isSeekingRef = useRef(false);
  const hitBoxesRef = useRef<OverlayHitBox[]>([]);

  const [studioTab, setStudioTab] = useState<StudioTab>('framing');
  const [camRect, setCamRect] = useState<CropRect>({ x: 0.03, y: 0.05, w: 0.26, h: 0.3 });
  const [gameRect, setGameRect] = useState<CropRect>({ x: 0.26, y: 0.0, w: 0.48, h: 1.0 });
  const [layoutMode, setLayoutMode] = useState<'split' | 'full'>('split');

  // Corte de duração do clipe (Início e Fim em segundos)
  const [trimStart, setTrimStart] = useState<number>(0);
  const [trimEnd, setTrimEnd] = useState<number>(0);

  // Controle de Áudio do Clipe (0.0 a 1.0)
  const [clipVolume, setClipVolume] = useState<number>(1);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [browserAutoplayMuted, setBrowserAutoplayMuted] = useState<boolean>(false);

  // Camadas de Texto Livre na Tela 9:16
  const [textItems, setTextItems] = useState<StudioTextItem[]>([]);
  const [selectedTarget, setSelectedTarget] = useState<{
    kind: 'text' | 'logo';
    id: string;
  } | null>(null);
  const [showSafeZones, setShowSafeZones] = useState<boolean>(false);
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; ySplit: boolean }>({
    x: false,
    ySplit: false
  });

  // Camada Restrita de Logo / Marca d'Água (máx 1 logo estática, 8% a 32% da tela)
  const [logoOverlay, setLogoOverlay] = useState<StudioLogoOverlay | null>(null);
  const [logoImageEl, setLogoImageEl] = useState<HTMLImageElement | null>(null);
  const [saveAsDefaultLogo, setSaveAsDefaultLogo] = useState<boolean>(true);
  const [logoError, setLogoError] = useState<string | null>(null);

  const [loadingMsg, setLoadingMsg] = useState('Carregando vídeo para edição...');
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [aiStatus, setAiStatus] = useState('');
  const [exportStatus, setExportStatus] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [posterSnapshot, setPosterSnapshot] = useState<string | null>(null);
  const [preparedCropConfig, setPreparedCropConfig] = useState<VerticalCropConfig | null>(null);
  const [instagramModalOpen, setInstagramModalOpen] = useState(false);
  const [socialTargetProvider, setSocialTargetProvider] = useState<SocialProvider | null>(null);

  // Refs sincronizados para renderização a 60fps sem recriar loops do vídeo
  const camRectRef = useRef(camRect);
  const gameRectRef = useRef(gameRect);
  const layoutModeRef = useRef(layoutMode);
  const textItemsRef = useRef(textItems);
  const logoOverlayRef = useRef(logoOverlay);
  const logoImageElRef = useRef(logoImageEl);
  const selectedTargetRef = useRef(selectedTarget);
  const showSafeZonesRef = useRef(showSafeZones);
  const snapGuidesRef = useRef(snapGuides);
  const clipVolumeRef = useRef(clipVolume);
  const isMutedRef = useRef(isMuted);
  const trimStartRef = useRef(trimStart);
  const trimEndRef = useRef(trimEnd);
  const durationRef = useRef(duration);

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
    textItemsRef.current = textItems;
  }, [textItems]);
  useEffect(() => {
    logoOverlayRef.current = logoOverlay;
  }, [logoOverlay]);
  useEffect(() => {
    logoImageElRef.current = logoImageEl;
  }, [logoImageEl]);
  useEffect(() => {
    selectedTargetRef.current = selectedTarget;
  }, [selectedTarget]);
  useEffect(() => {
    showSafeZonesRef.current = showSafeZones;
  }, [showSafeZones]);
  useEffect(() => {
    snapGuidesRef.current = snapGuides;
  }, [snapGuides]);
  useEffect(() => {
    clipVolumeRef.current = clipVolume;
    isMutedRef.current = isMuted;
  }, [clipVolume, isMuted]);
  useEffect(() => {
    trimStartRef.current = trimStart;
  }, [trimStart]);
  useEffect(() => {
    trimEndRef.current = trimEnd;
  }, [trimEnd]);
  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  // Carrega volume preferido da sessão e logo padrão salva do canal
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedVol = sessionStorage.getItem(CLIP_VOLUME_STORAGE_KEY);
      if (savedVol !== null) {
        const parsed = Number(savedVol);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) {
          setClipVolume(parsed);
          setIsMuted(parsed === 0);
        }
      }
    } catch {
      // ignore storage errors
    }

    try {
      const rawLogo = localStorage.getItem(DEFAULT_LOGO_STORAGE_KEY);
      if (rawLogo) {
        const parsed = JSON.parse(rawLogo) as StudioLogoOverlay;
        if (parsed?.dataUrl?.startsWith('data:image/png;base64,')) {
          const safeLogo: StudioLogoOverlay = {
            ...parsed,
            scale: clampLogoScale(parsed.scale),
            opacity: Math.max(0.2, Math.min(1, Number(parsed.opacity) || 0.9))
          };
          void loadLogoImageFromDataUrl(safeLogo.dataUrl).then((img) => {
            if (img) {
              setLogoOverlay(safeLogo);
              setLogoImageEl(img);
            }
          });
        }
      }
    } catch {
      // ignore invalid stored logo
    }
  }, []);

  // Sincroniza volume/mute real do elemento <video> imediatamente quando o usuário mexe no slider
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const effectiveMuted = isMuted || clipVolume <= 0 || browserAutoplayMuted;
    video.volume = Math.max(0, Math.min(1, clipVolume));
    video.muted = effectiveMuted;
  }, [clipVolume, isMuted, browserAutoplayMuted, isVideoReady]);

  // Salva alterações da logo padrão quando o toggle estiver ativo
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!saveAsDefaultLogo) return;
    try {
      if (logoOverlay) {
        localStorage.setItem(DEFAULT_LOGO_STORAGE_KEY, JSON.stringify(logoOverlay));
      }
    } catch {
      // ignore quota exceeded
    }
  }, [logoOverlay, saveAsDefaultLogo]);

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

    hitBoxesRef.current = drawStudioOverlays(ctx, cw, ch, {
      texts: textItemsRef.current,
      logo: logoOverlayRef.current,
      logoImage: logoImageElRef.current,
      showSystemWatermark: true,
      editorGuides: {
        selectedTarget: selectedTargetRef.current,
        showSafeZones: showSafeZonesRef.current,
        snapX: snapGuidesRef.current.x,
        snapYSplit: snapGuidesRef.current.ySplit
      }
    });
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
          setAiStatus(
            '⚠️ Rosto não encontrado neste frame. Pause onde o streamer aparece ou arraste manualmente.'
          );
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
    durationRef.current = 0;
    setTrimStart(0);
    setTrimEnd(0);
    trimStartRef.current = 0;
    trimEndRef.current = 0;
    setBrowserAutoplayMuted(false);
    setLoadingMsg(
      platform === 'kick'
        ? 'Preparando e convertendo clipe da Kick para edição...'
        : 'Carregando vídeo para edição...'
    );
    setExportStatus('');
    setAiStatus('');
    setLogoError(null);
    setPosterSnapshot(null);
    setPreparedCropConfig(null);
    setInstagramModalOpen(false);
    setSocialTargetProvider(null);
    setTextItems([]);
    setSelectedTarget(null);
    setStudioTab('framing');

    const video = videoRef.current;
    if (!video) return;

    let autoDetected = false;

    const syncInitialDuration = (rawDur: number) => {
      if (!Number.isFinite(rawDur) || rawDur <= 0) return;
      durationRef.current = rawDur;
      setDuration(rawDur);
      if (trimEndRef.current <= 0 || trimEndRef.current > rawDur) {
        trimEndRef.current = rawDur;
        setTrimEnd(rawDur);
      }
    };

    const loop = () => {
      if (video && !video.paused && !video.ended) {
        renderVerticalFrame();
      }
      animFrameRef.current = requestAnimationFrame(loop);
    };

    const onTimeUpdate = () => {
      const cur = video.currentTime || 0;
      const tStart = trimStartRef.current;
      const tEnd = trimEndRef.current;

      if (!isSeekingRef.current && tEnd > tStart + 0.2) {
        if (cur >= tEnd - 0.04) {
          video.currentTime = tStart;
          setCurrentTime(tStart);
          renderVerticalFrame();
          return;
        }
        if (cur < tStart - 0.25) {
          video.currentTime = tStart;
          setCurrentTime(tStart);
          renderVerticalFrame();
          return;
        }
      }

      if (!isSeekingRef.current) {
        setCurrentTime(cur);
      }
    };
    const onLoadedMetadata = () => {
      syncInitialDuration(video.duration || 0);
    };
    const onEnded = () => {
      const restartAt = trimStartRef.current || 0;
      video.currentTime = restartAt;
      setCurrentTime(restartAt);
      video.play().catch(() => {});
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);

    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('ended', onEnded);
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);

    video.onerror = () => {
      setLoadingMsg('❌ Erro ao carregar o stream do vídeo. Tente outro clipe.');
    };

    video.oncanplay = () => {
      setIsVideoReady(true);
      syncInitialDuration(video.duration || 0);
      const targetVol = Math.max(0, Math.min(1, clipVolumeRef.current));
      const wantMuted = isMutedRef.current || targetVol <= 0;
      video.volume = targetVol;
      video.muted = wantMuted;

      video.play().catch(() => {
        video.muted = true;
        setBrowserAutoplayMuted(true);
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

    const mediaQuery =
      platform === 'kick' && clipVideoUrl
        ? `&media_url=${encodeURIComponent(clipVideoUrl)}`
        : '';
    video.src = `/api/stream-mp4/${encodeURIComponent(clipId)}?platform=${encodeURIComponent(platform)}${mediaQuery}`;
    video.load();

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [clipId, platform, clipVideoUrl, renderVerticalFrame, detectWebcamAutomatically]);

  useEffect(() => {
    if (!clipId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !instagramModalOpen && !socialTargetProvider) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clipId, onClose, instagramModalOpen, socialTargetProvider]);

  // Re-renderiza o preview imediatamente quando o vídeo estiver pausado e o usuário editar textos/logo/recorte
  useEffect(() => {
    if (isVideoReady) renderVerticalFrame();
  }, [
    camRect,
    gameRect,
    layoutMode,
    textItems,
    logoOverlay,
    logoImageEl,
    selectedTarget,
    showSafeZones,
    snapGuides,
    isVideoReady,
    renderVerticalFrame
  ]);

  function getMinTrimSpan(totalDur: number): number {
    if (!Number.isFinite(totalDur) || totalDur <= 0) return 1;
    return Math.min(3, Math.max(0.5, totalDur));
  }

  function applyTrimStart(nextRaw: number, seekVideo = true) {
    const totalDur = durationRef.current;
    if (totalDur <= 0) return;
    const minSpan = getMinTrimSpan(totalDur);
    const curEnd = trimEndRef.current > 0 ? trimEndRef.current : totalDur;
    const clamped = Math.max(
      0,
      Math.min(Math.max(0, curEnd - minSpan), Math.round(nextRaw * 10) / 10)
    );
    trimStartRef.current = clamped;
    setTrimStart(clamped);

    const video = videoRef.current;
    if (video && (seekVideo || video.currentTime < clamped)) {
      video.currentTime = clamped;
      setCurrentTime(clamped);
      renderVerticalFrame();
    }
  }

  function applyTrimEnd(nextRaw: number, seekVideo = true) {
    const totalDur = durationRef.current;
    if (totalDur <= 0) return;
    const minSpan = getMinTrimSpan(totalDur);
    const curStart = trimStartRef.current;
    const clamped = Math.min(
      totalDur,
      Math.max(Math.min(totalDur, curStart + minSpan), Math.round(nextRaw * 10) / 10)
    );
    trimEndRef.current = clamped;
    setTrimEnd(clamped);

    const video = videoRef.current;
    if (video && (seekVideo || video.currentTime > clamped)) {
      const previewPos = seekVideo ? Math.max(curStart, clamped - 0.08) : clamped;
      video.currentTime = previewPos;
      setCurrentTime(previewPos);
      renderVerticalFrame();
    }
  }

  function resetTrimRange() {
    const totalDur = durationRef.current;
    trimStartRef.current = 0;
    trimEndRef.current = totalDur;
    setTrimStart(0);
    setTrimEnd(totalDur);
  }

  function startTrimHandleDrag(
    e: React.PointerEvent<HTMLButtonElement>,
    which: 'start' | 'end'
  ) {
    e.stopPropagation();
    e.preventDefault();
    const track = trimTrackRef.current;
    if (!track || durationRef.current <= 0) return;

    isSeekingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);

    const updateFromClientX = (clientX: number) => {
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const targetSec = ratio * durationRef.current;
      if (which === 'start') {
        applyTrimStart(targetSec, true);
      } else {
        applyTrimEnd(targetSec, true);
      }
    };

    const onPointerMove = (moveEvt: PointerEvent) => {
      updateFromClientX(moveEvt.clientX);
    };

    const onPointerUp = () => {
      isSeekingRef.current = false;
      if (which === 'end' && videoRef.current && !videoRef.current.paused) {
        videoRef.current.currentTime = trimStartRef.current;
      }
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }

  function handleTrimTrackClick(e: React.MouseEvent<HTMLDivElement>) {
    const track = trimTrackRef.current;
    const video = videoRef.current;
    if (!track || !video || duration <= 0) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const rawTarget = ratio * duration;
    const activeEnd = trimEnd > 0 ? trimEnd : duration;
    const clampedTarget = Math.max(trimStart, Math.min(activeEnd, rawTarget));
    video.currentTime = clampedTarget;
    setCurrentTime(clampedTarget);
    renderVerticalFrame();
  }

  function togglePlayPause() {
    const video = videoRef.current;
    if (!video) return;
    if (browserAutoplayMuted && !isMuted && clipVolume > 0) {
      setBrowserAutoplayMuted(false);
      video.muted = false;
    }
    if (video.paused) {
      const tStart = trimStartRef.current;
      const tEnd = trimEndRef.current;
      if (video.currentTime < tStart || (tEnd > tStart && video.currentTime >= tEnd - 0.06)) {
        video.currentTime = tStart;
        setCurrentTime(tStart);
      }
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }

  function handleVolumeChange(nextVol: number) {
    const clamped = Math.max(0, Math.min(1, Math.round(nextVol * 100) / 100));
    setBrowserAutoplayMuted(false);
    setClipVolume(clamped);
    setIsMuted(clamped === 0);
    try {
      sessionStorage.setItem(CLIP_VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // ignore
    }
  }

  function toggleMute() {
    if (browserAutoplayMuted) {
      setBrowserAutoplayMuted(false);
      setIsMuted(false);
      if (clipVolume === 0) setClipVolume(0.5);
      return;
    }
    if (isMuted || clipVolume === 0) {
      const restored = clipVolume > 0 ? clipVolume : 0.6;
      setClipVolume(restored);
      setIsMuted(false);
    } else {
      setIsMuted(true);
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

  // Arraste direto de Textos e da Logo na tela do celular 9:16 (mouse + touch)
  function handlePhoneCanvasPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;

    // Verifica do elemento mais ao topo até o primeiro
    const boxes = [...hitBoxesRef.current].reverse();
    const hit = boxes.find(
      (b) => px >= b.x - 0.02 && px <= b.x + b.w + 0.02 && py >= b.y - 0.02 && py <= b.y + b.h + 0.02
    );

    if (!hit) {
      setSelectedTarget(null);
      return;
    }

    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    setSelectedTarget({ kind: hit.kind, id: hit.id });
    setStudioTab(hit.kind === 'logo' ? 'logo' : 'text');

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const initialPos =
      hit.kind === 'logo'
        ? { x: logoOverlayRef.current?.x ?? 0.5, y: logoOverlayRef.current?.y ?? 0.35 }
        : (() => {
            const found = textItemsRef.current.find((t) => t.id === hit.id);
            return { x: found?.x ?? 0.5, y: found?.y ?? 0.15 };
          })();

    const onPointerMove = (moveEvt: PointerEvent) => {
      const bounds = canvas.getBoundingClientRect();
      const dx = (moveEvt.clientX - startClientX) / bounds.width;
      const dy = (moveEvt.clientY - startClientY) / bounds.height;

      let nextX = Math.max(0.06, Math.min(0.94, initialPos.x + dx));
      let nextY = Math.max(0.05, Math.min(0.94, initialPos.y + dy));

      const snappedX = Math.abs(nextX - 0.5) < 0.026;
      if (snappedX) nextX = 0.5;

      const snappedSplit = layoutModeRef.current === 'split' && Math.abs(nextY - 0.35) < 0.022;
      if (snappedSplit) nextY = 0.35;

      setSnapGuides({ x: snappedX, ySplit: snappedSplit });

      if (hit.kind === 'logo') {
        setLogoOverlay((prev) => (prev ? { ...prev, x: nextX, y: nextY } : prev));
      } else {
        setTextItems((prev) =>
          prev.map((item) => (item.id === hit.id ? { ...item, x: nextX, y: nextY } : item))
        );
      }
    };

    const onPointerUp = () => {
      setSnapGuides({ x: false, ySplit: false });
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }

  function addTextLayer(presetKind: 'hook' | 'handle' | 'free') {
    if (textItems.length >= 6) return;
    const id = makeTextId();
    const newItem: StudioTextItem =
      presetKind === 'hook'
        ? {
            id,
            text: clipTitle ? clipTitle.slice(0, 42) : 'OLHA ESSE MOMENTO 🔥',
            x: 0.5,
            y: 0.12,
            fontSize: 40,
            style: 'pill',
            textColor: '#09090b',
            bgColor: '#ffffff',
            uppercase: true,
            align: 'center'
          }
        : presetKind === 'handle'
          ? {
              id,
              text: '@seucanaldecortes',
              x: 0.5,
              y: layoutMode === 'split' ? 0.35 : 0.76,
              fontSize: 28,
              style: 'watermark',
              textColor: '#ffffff',
              bgColor: '#18181b',
              uppercase: false,
              align: 'center'
            }
          : {
              id,
              text: 'ESCREVA SEU TEXTO',
              x: 0.5,
              y: 0.52,
              fontSize: 42,
              style: 'outline',
              textColor: '#facc15',
              bgColor: '#09090b',
              uppercase: true,
              align: 'center'
            };

    setTextItems((prev) => [...prev, newItem]);
    setSelectedTarget({ kind: 'text', id });
    setStudioTab('text');
  }

  function updateSelectedText(patch: Partial<StudioTextItem>) {
    if (selectedTarget?.kind !== 'text') return;
    setTextItems((prev) =>
      prev.map((item) => (item.id === selectedTarget.id ? { ...item, ...patch } : item))
    );
  }

  function removeTextLayer(id: string) {
    setTextItems((prev) => {
      const remaining = prev.filter((item) => item.id !== id);
      if (selectedTarget?.kind === 'text' && selectedTarget.id === id) {
        setSelectedTarget(
          remaining.length > 0 ? { kind: 'text', id: remaining[remaining.length - 1].id } : null
        );
      }
      return remaining;
    });
  }

  async function handleLogoUploadChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);

    try {
      const validated = await validateAndNormalizeLogoFile(file);
      const nextLogo: StudioLogoOverlay = {
        dataUrl: validated.dataUrl,
        fileName: validated.fileName,
        naturalWidth: validated.width,
        naturalHeight: validated.height,
        x: logoOverlay?.x ?? 0.5,
        y: logoOverlay?.y ?? (layoutMode === 'split' ? 0.35 : 0.12),
        scale: clampLogoScale(logoOverlay?.scale ?? 0.18),
        opacity: logoOverlay?.opacity ?? 0.92,
        shape: logoOverlay?.shape ?? 'original'
      };
      setLogoOverlay(nextLogo);
      setLogoImageEl(validated.imageElement);
      setSelectedTarget({ kind: 'logo', id: 'brand-logo' });
      setStudioTab('logo');
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Arquivo inválido para logo.');
    }
  }

  function handleRemoveLogo() {
    setLogoOverlay(null);
    setLogoImageEl(null);
    setLogoError(null);
    if (selectedTarget?.kind === 'logo') {
      setSelectedTarget(null);
    }
    try {
      localStorage.removeItem(DEFAULT_LOGO_STORAGE_KEY);
    } catch {
      // ignore
    }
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

  function buildFinalCropConfig(): VerticalCropConfig {
    const overlayPngDataUrl = exportCleanOverlayPngDataUrl(
      textItemsRef.current,
      logoOverlayRef.current,
      logoImageElRef.current
    );
    const effectiveVolume = isMutedRef.current ? 0 : clipVolumeRef.current;
    const totalDur = durationRef.current;
    const tStart = trimStartRef.current;
    const tEnd = trimEndRef.current;

    const hasCustomStart = Number.isFinite(tStart) && tStart > 0.05;
    const hasCustomEnd =
      totalDur > 0 && Number.isFinite(tEnd) && tEnd > 0 && tEnd < totalDur - 0.05;

    return {
      layoutMode: layoutModeRef.current,
      camRect: camRectRef.current,
      gameRect: gameRectRef.current,
      ...(hasCustomStart ? { trimStartSec: Math.round(tStart * 100) / 100 } : {}),
      ...(hasCustomEnd
        ? { trimEndSec: Math.round((hasCustomEnd ? tEnd : totalDur) * 100) / 100 }
        : hasCustomStart && totalDur > 0
          ? { trimEndSec: Math.round(totalDur * 100) / 100 }
          : {}),
      clipVolume: Math.round(effectiveVolume * 100) / 100,
      overlayPngDataUrl
    };
  }

  function captureCleanPosterSnapshot(): string | null {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return null;
    try {
      const prevSel = selectedTargetRef.current;
      const prevSafe = showSafeZonesRef.current;
      selectedTargetRef.current = null;
      showSafeZonesRef.current = false;
      renderVerticalFrame();
      const snap = canvas.toDataURL('image/jpeg', 0.86);
      selectedTargetRef.current = prevSel;
      showSafeZonesRef.current = prevSafe;
      renderVerticalFrame();
      return snap;
    } catch {
      return null;
    }
  }

  async function handleExport() {
    if (!clipId || isExporting) return;
    setIsExporting(true);
    setExportStatus('⚡ Renderizando MP4 9:16 com o trecho selecionado, textos, logo e áudio...');

    try {
      const finalCropConfig = buildFinalCropConfig();
      const res = await fetch('/api/integrations/media/render-9x16', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clipId,
          platform,
          mediaUrl: clipVideoUrl,
          cropConfig: finalCropConfig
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

  function prepareAndOpenPublish(target: 'tiktok' | 'instagram' | 'youtube') {
    videoRef.current?.pause();
    setPreparedCropConfig(buildFinalCropConfig());
    setPosterSnapshot(captureCleanPosterSnapshot());
    if (target === 'instagram') {
      setInstagramModalOpen(true);
    } else {
      setSocialTargetProvider(target);
    }
  }

  if (!clipId) return null;

  const mediaQueryParam =
    platform === 'kick' && clipVideoUrl ? `&media_url=${encodeURIComponent(clipVideoUrl)}` : '';
  const effectiveTrimEnd = trimEnd > 0 ? Math.min(duration || trimEnd, trimEnd) : duration;
  const selectedDuration =
    duration > 0 && effectiveTrimEnd > trimStart
      ? Math.round((effectiveTrimEnd - trimStart) * 10) / 10
      : duration || 0;
  const isTrimmed =
    duration > 0 &&
    (trimStart > 0.08 || (effectiveTrimEnd > 0 && effectiveTrimEnd < duration - 0.08));
  const trimStartPct = duration > 0 ? Math.min(100, Math.max(0, (trimStart / duration) * 100)) : 0;
  const trimEndPct =
    duration > 0 ? Math.min(100, Math.max(trimStartPct, (effectiveTrimEnd / duration) * 100)) : 100;

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const activeText =
    selectedTarget?.kind === 'text'
      ? textItems.find((item) => item.id === selectedTarget.id) || textItems[0] || null
      : textItems[0] || null;
  const displayVolPct = isMuted ? 0 : Math.round(clipVolume * 100);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-6xl max-h-[95vh] overflow-y-auto rounded-2xl border border-white/12 bg-[#121216] p-4 sm:p-6 shadow-[0_30px_80px_rgba(0,0,0,0.85)]">
        {/* Cabeçalho do Estúdio */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
          <div>
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-white">
              📱 Estúdio Vertical 9:16 Pro
            </h3>
            <p className="text-xs text-zinc-400">
              Corte de Trecho · Enquadramento IA · Textos Virais · Marca d&apos;Água · Controle de Áudio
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

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.48fr_0.88fr] items-start">
          {/* Coluna Esquerda: Palco 16:9 + Timeline & Áudio + Abas Criativas */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                1. Recorte 16:9 (Webcam roxa + Gameplay verde):
              </p>
              <span className="text-[11px] text-zinc-500">
                Dica: arraste textos e logo direto no celular à direita →
              </span>
            </div>

            <div
              ref={stageRef}
              className="relative aspect-video w-full select-none overflow-hidden rounded-xl border border-white/15 bg-black shadow-xl"
            >
              <video
                ref={videoRef}
                crossOrigin="anonymous"
                playsInline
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

            {/* Barra de Timeline + Corte de Trecho (Início/Fim) + Controle de Volume */}
            <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#09090b] p-3">
              {/* Linha 1: Play/Pause + Scrubber + Relógio */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={togglePlayPause}
                  disabled={!isVideoReady}
                  aria-label={isPlaying ? 'Pausar vídeo' : 'Reproduzir vídeo'}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#9146ff] text-white hover:brightness-110 transition disabled:opacity-50 cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="h-3.5 w-3.5" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current" />
                  )}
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

                <span className="min-w-[92px] text-right font-mono text-xs tabular-nums text-zinc-400">
                  {formatClock(currentTime)} / {formatClock(duration)}
                </span>
              </div>

              {/* Linha 2: Cortar Duração do Clipe (Selecionar Início e Fim para Baixar / Postar) */}
              <div className="space-y-2 border-t border-white/[0.06] pt-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs">
                    <Scissors className="h-3.5 w-3.5 text-[#53fc18]" />
                    <span className="font-bold text-zinc-200">Cortar Trecho:</span>
                    <span
                      className={cn(
                        'rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums',
                        isTrimmed
                          ? 'border border-[#53fc18]/40 bg-[#53fc18]/12 text-[#53fc18]'
                          : 'bg-zinc-900 text-zinc-400'
                      )}
                    >
                      {formatPreciseClock(trimStart)} → {formatPreciseClock(effectiveTrimEnd)} (
                      {selectedDuration.toFixed(1)}s)
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      disabled={!isVideoReady}
                      onClick={() => applyTrimStart(currentTime, false)}
                      title="Define o início do corte exatamente no ponto atual do vídeo"
                      className="rounded-md border border-white/10 bg-zinc-900 px-2 py-1 font-mono text-[10px] font-bold text-zinc-200 hover:border-[#53fc18]/60 hover:text-[#53fc18] disabled:opacity-45 transition cursor-pointer"
                    >
                      [ Início aqui
                    </button>
                    <button
                      type="button"
                      disabled={!isVideoReady}
                      onClick={() => applyTrimEnd(currentTime, false)}
                      title="Define o fim do corte exatamente no ponto atual do vídeo"
                      className="rounded-md border border-white/10 bg-zinc-900 px-2 py-1 font-mono text-[10px] font-bold text-zinc-200 hover:border-[#53fc18]/60 hover:text-[#53fc18] disabled:opacity-45 transition cursor-pointer"
                    >
                      Fim aqui ]
                    </button>
                    {isTrimmed && (
                      <button
                        type="button"
                        onClick={resetTrimRange}
                        title="Restaurar duração completa do clipe"
                        className="inline-flex items-center gap-1 rounded-md border border-amber-400/35 bg-amber-500/12 px-2 py-1 text-[10px] font-bold text-amber-300 hover:bg-amber-500/20 transition cursor-pointer"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        Clipe Inteiro
                      </button>
                    )}
                  </div>
                </div>

                {/* Trilha Visual Interativa com Alças de Início e Fim */}
                <div
                  ref={trimTrackRef}
                  onClick={handleTrimTrackClick}
                  className={cn(
                    'relative h-8 w-full select-none rounded-lg border border-white/10 bg-[#141419] px-0 overflow-visible',
                    isVideoReady ? 'cursor-pointer' : 'opacity-50 pointer-events-none'
                  )}
                >
                  {/* Áreas descartadas (esquerda e direita) */}
                  <div
                    style={{ width: `${trimStartPct}%` }}
                    className="pointer-events-none absolute inset-y-0 left-0 rounded-l-lg bg-black/75"
                  />
                  <div
                    style={{ left: `${trimEndPct}%`, width: `${Math.max(0, 100 - trimEndPct)}%` }}
                    className="pointer-events-none absolute inset-y-0 rounded-r-lg bg-black/75"
                  />

                  {/* Faixa selecionada ativa */}
                  <div
                    style={{
                      left: `${trimStartPct}%`,
                      width: `${Math.max(1, trimEndPct - trimStartPct)}%`
                    }}
                    className="pointer-events-none absolute inset-y-0 border-y-2 border-[#53fc18] bg-gradient-to-r from-[#9146ff]/30 via-[#9146ff]/20 to-[#53fc18]/25"
                  />

                  {/* Agulha de reprodução atual */}
                  <div
                    style={{ left: `${progressPct}%` }}
                    className="pointer-events-none absolute -top-0.5 -bottom-0.5 z-10 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_6px_#fff]"
                  />

                  {/* Alça Esquerda (INÍCIO) */}
                  <button
                    type="button"
                    aria-label="Arrastar início do corte"
                    title={`Início: ${formatPreciseClock(trimStart)}`}
                    onPointerDown={(e) => startTrimHandleDrag(e, 'start')}
                    onClick={(e) => e.stopPropagation()}
                    style={{ left: `${trimStartPct}%` }}
                    className="absolute inset-y-0 z-20 flex w-3.5 -translate-x-1/2 items-center justify-center rounded-md bg-[#53fc18] text-black shadow-[0_0_10px_rgba(83,252,24,0.45)] cursor-ew-resize touch-none"
                  >
                    <span className="h-3.5 w-0.5 rounded-full bg-black/80" />
                  </button>

                  {/* Alça Direita (FIM) */}
                  <button
                    type="button"
                    aria-label="Arrastar fim do corte"
                    title={`Fim: ${formatPreciseClock(effectiveTrimEnd)}`}
                    onPointerDown={(e) => startTrimHandleDrag(e, 'end')}
                    onClick={(e) => e.stopPropagation()}
                    style={{ left: `${trimEndPct}%` }}
                    className="absolute inset-y-0 z-20 flex w-3.5 -translate-x-1/2 items-center justify-center rounded-md bg-[#53fc18] text-black shadow-[0_0_10px_rgba(83,252,24,0.45)] cursor-ew-resize touch-none"
                  >
                    <span className="h-3.5 w-0.5 rounded-full bg-black/80" />
                  </button>
                </div>
              </div>

              {/* Linha 2: Controle de Volume do Áudio do Clipe (Tempo Real + Exportação MP4) */}
              <div className="flex flex-wrap items-center gap-2.5 border-t border-white/[0.06] pt-2.5">
                <button
                  type="button"
                  onClick={toggleMute}
                  title={isMuted || browserAutoplayMuted ? 'Ativar som do clipe' : 'Silenciar clipe'}
                  className={cn(
                    'inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition cursor-pointer',
                    isMuted || displayVolPct === 0 || browserAutoplayMuted
                      ? 'border-rose-500/35 bg-rose-500/12 text-rose-300'
                      : 'border-white/10 bg-zinc-900 text-zinc-200 hover:border-[#53fc18]/50'
                  )}
                >
                  {isMuted || displayVolPct === 0 || browserAutoplayMuted ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : displayVolPct < 50 ? (
                    <Volume1 className="h-3.5 w-3.5 text-[#53fc18]" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-[#53fc18]" />
                  )}
                  <span>Áudio: {browserAutoplayMuted ? 'Toque p/ ouvir' : `${displayVolPct}%`}</span>
                </button>

                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={displayVolPct}
                  onChange={(e) => handleVolumeChange(Number(e.target.value) / 100)}
                  aria-label="Volume do áudio do clipe"
                  className="min-w-[110px] flex-1 cursor-pointer accent-[#53fc18]"
                />

                {/* Presets rápidos de volume para clipadores */}
                <div className="flex items-center gap-1">
                  {[
                    { label: 'Mudo', val: 0 },
                    { label: '20% Fundo', val: 0.2 },
                    { label: '50%', val: 0.5 },
                    { label: '100%', val: 1 }
                  ].map((preset) => {
                    const active = !browserAutoplayMuted && Math.abs(displayVolPct - preset.val * 100) <= 2;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => handleVolumeChange(preset.val)}
                        className={cn(
                          'rounded-md px-2 py-1 font-mono text-[10px] font-semibold transition cursor-pointer',
                          active
                            ? 'bg-[#53fc18] text-black'
                            : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-white'
                        )}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Abas do Estúdio Criativo: Enquadramento | Textos na Tela | Logo / Marca d'Água */}
            <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5">
              <div className="mb-3.5 grid grid-cols-3 gap-1.5 rounded-lg bg-[#121216] p-1">
                <button
                  type="button"
                  onClick={() => setStudioTab('framing')}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold transition cursor-pointer',
                    studioTab === 'framing'
                      ? 'bg-[#9146ff] text-white shadow'
                      : 'text-zinc-400 hover:text-white'
                  )}
                >
                  <Crop className="h-3.5 w-3.5" />
                  Enquadramento
                </button>

                <button
                  type="button"
                  onClick={() => setStudioTab('text')}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold transition cursor-pointer',
                    studioTab === 'text'
                      ? 'bg-[#9146ff] text-white shadow'
                      : 'text-zinc-400 hover:text-white'
                  )}
                >
                  <Type className="h-3.5 w-3.5" />
                  Textos
                  {textItems.length > 0 && (
                    <span className="rounded-full bg-black/35 px-1.5 py-0.2 font-mono text-[10px]">
                      {textItems.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setStudioTab('logo')}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold transition cursor-pointer',
                    studioTab === 'logo'
                      ? 'bg-[#9146ff] text-white shadow'
                      : 'text-zinc-400 hover:text-white'
                  )}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Logo / Marca
                  {logoOverlay && <span className="h-2 w-2 rounded-full bg-[#53fc18]" />}
                </button>
              </div>

              {/* ABA 1: ENQUADRAMENTO + IA */}
              {studioTab === 'framing' && (
                <div className="space-y-3">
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

                  {layoutMode === 'split' && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                      <span className="mr-1">Posição da Webcam:</span>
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
                  )}

                  <button
                    type="button"
                    onClick={detectWebcamAutomatically}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#9146ff]/35 bg-[#9146ff]/15 px-3 py-2 text-xs font-semibold text-[#e9d5ff] hover:bg-[#9146ff]/25 transition cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Auto-Detectar Webcam com IA
                  </button>
                  {aiStatus && <p className="text-xs text-[#bf94ff]">{aiStatus}</p>}
                </div>
              )}

              {/* ABA 2: TEXTOS LIVRES NA TELA */}
              {studioTab === 'text' && (
                <div className="space-y-3">
                  {/* Botões rápidos para criar camadas */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={textItems.length >= 6}
                      onClick={() => addTextLayer('hook')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#9146ff] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#772ce8] disabled:opacity-45 transition cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Gancho no Topo
                    </button>
                    <button
                      type="button"
                      disabled={textItems.length >= 6}
                      onClick={() => addTextLayer('handle')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-[#53fc18]/50 hover:text-white disabled:opacity-45 transition cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5 text-[#53fc18]" />
                      @Arroba do Canal
                    </button>
                    <button
                      type="button"
                      disabled={textItems.length >= 6}
                      onClick={() => addTextLayer('free')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 disabled:opacity-45 transition cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Texto Livre
                    </button>
                  </div>

                  {textItems.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/12 bg-[#121216] px-4 py-5 text-center text-xs text-zinc-400">
                      Clique em <strong className="text-white">Gancho no Topo</strong>,{' '}
                      <strong className="text-white">@Arroba do Canal</strong> ou{' '}
                      <strong className="text-white">Texto Livre</strong> para escrever na tela 9:16 e arraste para onde quiser no celular.
                    </div>
                  ) : (
                    <>
                      {/* Seletor de camadas ativas */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {textItems.map((item, idx) => {
                          const isSel = activeText?.id === item.id;
                          return (
                            <div
                              key={item.id}
                              className={cn(
                                'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition',
                                isSel
                                  ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-100'
                                  : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => setSelectedTarget({ kind: 'text', id: item.id })}
                                className="max-w-[130px] truncate font-medium cursor-pointer"
                              >
                                #{idx + 1} {item.text.trim() || 'Texto vazio'}
                              </button>
                              <button
                                type="button"
                                onClick={() => removeTextLayer(item.id)}
                                aria-label="Remover camada de texto"
                                className="ml-1 text-zinc-400 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {activeText && (
                        <div className="space-y-3 rounded-lg border border-white/[0.07] bg-[#121216] p-3">
                          {/* Campo de texto + barra de emojis rápidos */}
                          <div>
                            <textarea
                              rows={2}
                              maxLength={140}
                              value={activeText.text}
                              onFocus={() =>
                                setSelectedTarget({ kind: 'text', id: activeText.id })
                              }
                              onChange={(e) => {
                                setSelectedTarget({ kind: 'text', id: activeText.id });
                                setTextItems((prev) =>
                                  prev.map((it) =>
                                    it.id === activeText.id ? { ...it, text: e.target.value } : it
                                  )
                                );
                              }}
                              placeholder="Digite o que quiser aparecer na tela..."
                              className="w-full resize-none rounded-lg border border-white/12 bg-[#09090b] px-3 py-2 text-xs font-semibold text-white outline-none focus:border-cyan-400"
                            />
                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1">
                                {QUICK_EMOJIS.map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    onClick={() => {
                                      setSelectedTarget({ kind: 'text', id: activeText.id });
                                      setTextItems((prev) =>
                                        prev.map((it) =>
                                          it.id === activeText.id
                                            ? { ...it, text: `${it.text}${it.text.endsWith(' ') || !it.text ? '' : ' '}${em}` }
                                            : it
                                        )
                                      );
                                    }}
                                    className="rounded bg-zinc-900 px-1.5 py-0.5 text-xs hover:bg-zinc-800 cursor-pointer"
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedTarget({ kind: 'text', id: activeText.id });
                                    setTextItems((prev) =>
                                      prev.map((it) =>
                                        it.id === activeText.id
                                          ? { ...it, uppercase: !it.uppercase }
                                          : it
                                      )
                                    );
                                  }}
                                  className={cn(
                                    'rounded px-2 py-0.5 font-mono text-[10px] font-bold transition cursor-pointer',
                                    activeText.uppercase
                                      ? 'bg-[#9146ff] text-white'
                                      : 'bg-zinc-900 text-zinc-400 hover:text-white'
                                  )}
                                >
                                  MAIÚSCULAS
                                </button>

                                {(
                                  [
                                    { id: 'left', icon: AlignLeft },
                                    { id: 'center', icon: AlignCenter },
                                    { id: 'right', icon: AlignRight }
                                  ] as Array<{ id: StudioTextAlign; icon: typeof AlignCenter }>
                                ).map(({ id, icon: Icon }) => (
                                  <button
                                    key={id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedTarget({ kind: 'text', id: activeText.id });
                                      setTextItems((prev) =>
                                        prev.map((it) =>
                                          it.id === activeText.id ? { ...it, align: id } : it
                                        )
                                      );
                                    }}
                                    className={cn(
                                      'rounded p-1 transition cursor-pointer',
                                      activeText.align === id
                                        ? 'bg-zinc-700 text-white'
                                        : 'bg-zinc-900 text-zinc-400 hover:text-white'
                                    )}
                                  >
                                    <Icon className="h-3 w-3" />
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Estilos Virais */}
                          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                            {TEXT_STYLES.map((st) => {
                              const active = activeText.style === st.id;
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedTarget({ kind: 'text', id: activeText.id });
                                    setTextItems((prev) =>
                                      prev.map((it) =>
                                        it.id === activeText.id
                                          ? {
                                              ...it,
                                              style: st.id,
                                              textColor: st.defaultText,
                                              bgColor: st.defaultBg
                                            }
                                          : it
                                      )
                                    );
                                  }}
                                  className={cn(
                                    'rounded-lg border px-2 py-1.5 text-[11px] font-bold transition cursor-pointer',
                                    active
                                      ? 'border-[#9146ff] bg-[#9146ff]/20 text-white'
                                      : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                                  )}
                                >
                                  {st.label}
                                </button>
                              );
                            })}
                          </div>

                          {/* Tamanho + Cores + Posição rápida */}
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 flex items-center justify-between text-[11px] text-zinc-400">
                                <span>Tamanho da Fonte</span>
                                <span className="font-mono text-zinc-300">
                                  {activeText.fontSize}px
                                </span>
                              </label>
                              <input
                                type="range"
                                min={20}
                                max={76}
                                step={1}
                                value={activeText.fontSize}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  setSelectedTarget({ kind: 'text', id: activeText.id });
                                  setTextItems((prev) =>
                                    prev.map((it) =>
                                      it.id === activeText.id ? { ...it, fontSize: val } : it
                                    )
                                  );
                                }}
                                className="w-full cursor-pointer accent-[#9146ff]"
                              />
                            </div>

                            <div>
                              <span className="mb-1 block text-[11px] text-zinc-400">
                                Posição Rápida (ou arraste no celular):
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {[
                                  { label: 'Topo', x: 0.5, y: 0.12 },
                                  { label: 'Divisória', x: 0.5, y: 0.35 },
                                  { label: 'Centro', x: 0.5, y: 0.54 },
                                  { label: 'Base Segura', x: 0.5, y: 0.76 }
                                ].map((pos) => (
                                  <button
                                    key={pos.label}
                                    type="button"
                                    onClick={() => {
                                      setSelectedTarget({ kind: 'text', id: activeText.id });
                                      updateSelectedText({ x: pos.x, y: pos.y });
                                    }}
                                    className="rounded bg-zinc-900 px-2 py-1 text-[10px] font-semibold text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
                                  >
                                    {pos.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Cores de Texto e Destaque/Fundo */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-[11px]">
                            <div className="flex items-center gap-1.5">
                              <span className="text-zinc-400">Texto:</span>
                              {COLOR_SWATCHES.map((sw) => (
                                <button
                                  key={`fg-${sw.hex}`}
                                  type="button"
                                  title={sw.label}
                                  onClick={() => {
                                    setSelectedTarget({ kind: 'text', id: activeText.id });
                                    setTextItems((prev) =>
                                      prev.map((it) =>
                                        it.id === activeText.id ? { ...it, textColor: sw.hex } : it
                                      )
                                    );
                                  }}
                                  style={{ backgroundColor: sw.hex }}
                                  className={cn(
                                    'h-4 w-4 rounded-full border cursor-pointer',
                                    activeText.textColor.toLowerCase() === sw.hex
                                      ? 'ring-2 ring-cyan-400 border-white'
                                      : 'border-white/25'
                                  )}
                                />
                              ))}
                              <input
                                type="color"
                                value={activeText.textColor}
                                onChange={(e) => {
                                  const hex = e.target.value;
                                  setSelectedTarget({ kind: 'text', id: activeText.id });
                                  setTextItems((prev) =>
                                    prev.map((it) =>
                                      it.id === activeText.id ? { ...it, textColor: hex } : it
                                    )
                                  );
                                }}
                                aria-label="Cor personalizada do texto"
                                className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                              />
                            </div>

                            {activeText.style !== 'watermark' && (
                              <div className="flex items-center gap-1.5">
                                <span className="text-zinc-400">
                                  {activeText.style === 'pill'
                                    ? 'Fundo:'
                                    : activeText.style === 'neon'
                                      ? 'Brilho:'
                                      : 'Contorno:'}
                                </span>
                                {COLOR_SWATCHES.map((sw) => (
                                  <button
                                    key={`bg-${sw.hex}`}
                                    type="button"
                                    title={sw.label}
                                    onClick={() => {
                                      setSelectedTarget({ kind: 'text', id: activeText.id });
                                      setTextItems((prev) =>
                                        prev.map((it) =>
                                          it.id === activeText.id ? { ...it, bgColor: sw.hex } : it
                                        )
                                      );
                                    }}
                                    style={{ backgroundColor: sw.hex }}
                                    className={cn(
                                      'h-4 w-4 rounded-full border cursor-pointer',
                                      activeText.bgColor.toLowerCase() === sw.hex
                                        ? 'ring-2 ring-cyan-400 border-white'
                                        : 'border-white/25'
                                    )}
                                  />
                                ))}
                                <input
                                  type="color"
                                  value={activeText.bgColor}
                                  onChange={(e) => {
                                    const hex = e.target.value;
                                    setSelectedTarget({ kind: 'text', id: activeText.id });
                                    setTextItems((prev) =>
                                      prev.map((it) =>
                                        it.id === activeText.id ? { ...it, bgColor: hex } : it
                                      )
                                    );
                                  }}
                                  aria-label="Cor personalizada do fundo ou contorno"
                                  className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* ABA 3: LOGO / MARCA D'ÁGUA (ESTRITAMENTE RESTRITA A ISSO) */}
              {studioTab === 'logo' && (
                <div className="space-y-3">
                  <div className="flex items-start gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2 text-[11px] text-emerald-200/90">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#53fc18]" />
                    <span>
                      <strong>Área restrita a Logo / Marca d&apos;Água do canal:</strong> aceita apenas 1 logo estática (PNG transparente, WebP, SVG ou JPG de até 2 MB), limitada entre 8% e 32% da tela.
                    </span>
                  </div>

                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/webp,image/svg+xml,image/jpeg"
                    onChange={handleLogoUploadChange}
                    className="hidden"
                  />

                  {logoError && (
                    <div className="rounded-lg border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
                      ⚠️ {logoError}
                    </div>
                  )}

                  {!logoOverlay ? (
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/20 bg-[#121216] py-6 text-xs text-zinc-300 hover:border-[#53fc18]/60 hover:bg-white/[0.03] transition cursor-pointer"
                    >
                      <Upload className="h-5 w-5 text-[#53fc18]" />
                      <span className="font-bold text-white">Enviar Logo ou Marca d&apos;Água</span>
                      <span className="text-[11px] text-zinc-500">
                        PNG com fundo transparente recomendado (máx. 2 MB)
                      </span>
                    </button>
                  ) : (
                    <div className="space-y-3 rounded-lg border border-white/[0.07] bg-[#121216] p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <img
                            src={logoOverlay.dataUrl}
                            alt="Logo do canal"
                            className="h-10 w-10 shrink-0 rounded-lg border border-white/15 bg-zinc-900 object-contain p-1"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-white">
                              {logoOverlay.fileName}
                            </p>
                            <p className="font-mono text-[10px] text-zinc-400">
                              {logoOverlay.naturalWidth}×{logoOverlay.naturalHeight}px · Marca d&apos;Água ativa
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => logoInputRef.current?.click()}
                            className="rounded-lg border border-white/12 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                          >
                            Trocar
                          </button>
                          <button
                            type="button"
                            onClick={handleRemoveLogo}
                            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          >
                            Remover
                          </button>
                        </div>
                      </div>

                      {/* Formato da Logo */}
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'original', label: 'Original (PNG)' },
                            { id: 'circle', label: 'Circular (Avatar)' },
                            { id: 'rounded', label: 'Arredondada' }
                          ] as Array<{ id: StudioLogoShape; label: string }>
                        ).map((sh) => (
                          <button
                            key={sh.id}
                            type="button"
                            onClick={() => {
                              setSelectedTarget({ kind: 'logo', id: 'brand-logo' });
                              setLogoOverlay((prev) => (prev ? { ...prev, shape: sh.id } : prev));
                            }}
                            className={cn(
                              'rounded-lg border py-1.5 text-[11px] font-bold transition cursor-pointer',
                              logoOverlay.shape === sh.id
                                ? 'border-[#53fc18] bg-[#53fc18]/15 text-[#53fc18]'
                                : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                            )}
                          >
                            {sh.label}
                          </button>
                        ))}
                      </div>

                      {/* Sliders de Tamanho (8% a 32%) e Opacidade (20% a 100%) */}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 flex items-center justify-between text-[11px] text-zinc-400">
                            <span>Tamanho (Restrito a Logo)</span>
                            <span className="font-mono text-zinc-300">
                              {Math.round(logoOverlay.scale * 100)}%
                            </span>
                          </label>
                          <input
                            type="range"
                            min={Math.round(MIN_LOGO_SCALE * 100)}
                            max={Math.round(MAX_LOGO_SCALE * 100)}
                            step={1}
                            value={Math.round(logoOverlay.scale * 100)}
                            onChange={(e) => {
                              const nextScale = clampLogoScale(Number(e.target.value) / 100);
                              setSelectedTarget({ kind: 'logo', id: 'brand-logo' });
                              setLogoOverlay((prev) =>
                                prev ? { ...prev, scale: nextScale } : prev
                              );
                            }}
                            className="w-full cursor-pointer accent-[#53fc18]"
                          />
                        </div>

                        <div>
                          <label className="mb-1 flex items-center justify-between text-[11px] text-zinc-400">
                            <span>Opacidade da Marca d&apos;Água</span>
                            <span className="font-mono text-zinc-300">
                              {Math.round(logoOverlay.opacity * 100)}%
                            </span>
                          </label>
                          <input
                            type="range"
                            min={20}
                            max={100}
                            step={2}
                            value={Math.round(logoOverlay.opacity * 100)}
                            onChange={(e) => {
                              const nextOp = Number(e.target.value) / 100;
                              setSelectedTarget({ kind: 'logo', id: 'brand-logo' });
                              setLogoOverlay((prev) =>
                                prev ? { ...prev, opacity: nextOp } : prev
                              );
                            }}
                            className="w-full cursor-pointer accent-[#53fc18]"
                          />
                        </div>
                      </div>

                      {/* Posições rápidas + Memorizar logo padrão */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="mr-1 text-[11px] text-zinc-400">Posição:</span>
                          {[
                            { label: '↖ Topo Esq', x: 0.16, y: 0.11 },
                            { label: '↗ Topo Dir', x: 0.84, y: 0.11 },
                            { label: '⊕ Divisória', x: 0.5, y: 0.35 },
                            { label: '↙ Base Esq', x: 0.18, y: 0.74 }
                          ].map((pos) => (
                            <button
                              key={pos.label}
                              type="button"
                              onClick={() => {
                                setSelectedTarget({ kind: 'logo', id: 'brand-logo' });
                                setLogoOverlay((prev) =>
                                  prev ? { ...prev, x: pos.x, y: pos.y } : prev
                                );
                              }}
                              className="rounded bg-zinc-900 px-2 py-1 text-[10px] font-semibold text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
                            >
                              {pos.label}
                            </button>
                          ))}
                        </div>

                        <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={saveAsDefaultLogo}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSaveAsDefaultLogo(checked);
                              try {
                                if (checked && logoOverlay) {
                                  localStorage.setItem(
                                    DEFAULT_LOGO_STORAGE_KEY,
                                    JSON.stringify(logoOverlay)
                                  );
                                } else if (!checked) {
                                  localStorage.removeItem(DEFAULT_LOGO_STORAGE_KEY);
                                }
                              } catch {
                                // ignore
                              }
                            }}
                            className="rounded border-white/20 bg-zinc-900 accent-[#53fc18]"
                          />
                          Fixar como minha logo padrão
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Coluna Direita: Moldura Realista Interativa 9:16 + Botões Exportar/Publicar */}
          <div className="flex flex-col items-center">
            <div className="mb-2.5 flex w-full max-w-[278px] items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                2. Tela Interativa (9:16):
              </p>
              <button
                type="button"
                onClick={() => setShowSafeZones((prev) => !prev)}
                title="Mostrar áreas ocupadas pelos botões e legendas do TikTok/Reels/Shorts"
                className={cn(
                  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer',
                  showSafeZones
                    ? 'border-rose-400/50 bg-rose-500/15 text-rose-200'
                    : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                )}
              >
                {showSafeZones ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                Zona Segura
              </button>
            </div>

            {/* Moldura Smartphone */}
            <div className="relative rounded-[34px] border-[3px] border-zinc-700/80 bg-[#050507] p-2.5 shadow-[0_25px_65px_rgba(0,0,0,0.9),0_0_45px_rgba(145,70,255,0.22)]">
              {/* Dynamic Island / Speaker */}
              <div className="pointer-events-none absolute top-4 left-1/2 z-20 h-4 w-20 -translate-x-1/2 rounded-full bg-black ring-1 ring-white/10" />

              <div className="relative aspect-[9/16] w-[256px] overflow-hidden rounded-[24px] bg-black">
                <canvas
                  ref={canvasRef}
                  width={720}
                  height={1280}
                  onPointerDown={handlePhoneCanvasPointerDown}
                  className={cn(
                    'block h-full w-full touch-none',
                    textItems.length > 0 || logoOverlay ? 'cursor-grab active:cursor-grabbing' : ''
                  )}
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

            <div className="mt-4 flex w-full max-w-[278px] flex-col gap-2">
              {isTrimmed && (
                <div className="flex items-center justify-center gap-1.5 rounded-lg border border-[#53fc18]/35 bg-[#53fc18]/10 px-2.5 py-1.5 text-center font-mono text-[11px] font-semibold text-[#53fc18]">
                  <Scissors className="h-3 w-3 shrink-0" />
                  <span>
                    Trecho selecionado: {formatPreciseClock(trimStart)} até{' '}
                    {formatPreciseClock(effectiveTrimEnd)} ({selectedDuration.toFixed(1)}s)
                  </span>
                </div>
              )}

              <button
                type="button"
                disabled={isExporting || !isVideoReady}
                onClick={handleExport}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00e676] to-[#00b248] py-3 text-sm font-extrabold text-[#031a0b] shadow-[0_8px_25px_rgba(0,230,118,0.3)] hover:brightness-105 transition disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                {isExporting
                  ? 'Renderizando MP4 9:16...'
                  : isTrimmed
                    ? `Baixar Trecho 9:16 (${selectedDuration.toFixed(1)}s)`
                    : 'Renderizar e Baixar 9:16'}
              </button>

              <button
                type="button"
                disabled={isExporting || !isVideoReady}
                onClick={() => prepareAndOpenPublish('tiktok')}
                title="Renderiza o 9:16 com o trecho selecionado, textos, logo e áudio ajustado e abre publicação no TikTok"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#ff0050] to-[#00f2ea] py-2.5 text-xs font-bold text-zinc-950 shadow-[0_6px_20px_rgba(0,242,234,0.22)] hover:opacity-95 transition disabled:opacity-50 cursor-pointer"
              >
                <SiTiktok className="h-3.5 w-3.5" />
                {isTrimmed
                  ? `Publicar Trecho (${selectedDuration.toFixed(1)}s) no TikTok`
                  : 'Publicar no TikTok'}
              </button>

              <button
                type="button"
                disabled={isExporting || !isVideoReady}
                onClick={() => prepareAndOpenPublish('instagram')}
                title="Renderiza o 9:16 com o trecho selecionado, textos, logo e áudio ajustado e abre publicação no Instagram Reels"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] py-2.5 text-xs font-bold text-white shadow-[0_6px_20px_rgba(221,42,123,0.3)] hover:opacity-95 transition disabled:opacity-50 cursor-pointer"
              >
                <SiInstagram className="h-3.5 w-3.5" />
                {isTrimmed
                  ? `Publicar Trecho (${selectedDuration.toFixed(1)}s) no Reels`
                  : 'Publicar no Instagram Reels'}
              </button>

              <button
                type="button"
                disabled={isExporting || !isVideoReady}
                onClick={() => prepareAndOpenPublish('youtube')}
                title="Renderiza o 9:16 com o trecho selecionado, textos, logo e áudio ajustado e abre publicação no YouTube Shorts"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-xs font-bold text-white shadow-[0_6px_20px_rgba(220,38,38,0.3)] hover:bg-red-500 transition disabled:opacity-50 cursor-pointer"
              >
                <SiYoutube className="h-3.5 w-3.5" />
                {isTrimmed
                  ? `Publicar Trecho (${selectedDuration.toFixed(1)}s) no Shorts`
                  : 'Publicar no YouTube Shorts'}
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

      <InstagramPublishModal
        isOpen={instagramModalOpen}
        onClose={() => setInstagramModalOpen(false)}
        videoBlob={null}
        videoUrl={`/api/download-mp4/${encodeURIComponent(clipId)}?platform=${encodeURIComponent(platform)}${mediaQueryParam}`}
        previewUrl={`/api/stream-mp4/${encodeURIComponent(clipId)}?platform=${encodeURIComponent(platform)}${mediaQueryParam}`}
        posterUrl={posterSnapshot}
        cropConfig={
          preparedCropConfig || {
            layoutMode,
            camRect,
            gameRect
          }
        }
        defaultTitle={clipTitle}
        durationSeconds={selectedDuration || duration || null}
        onConnectionChanged={onRefreshIntegrations}
        onEnqueueUpload={onEnqueueUpload}
        onUpdateUpload={onUpdateUpload}
      />

      <SocialPublishModal
        isOpen={Boolean(socialTargetProvider)}
        onClose={() => setSocialTargetProvider(null)}
        providers={socialProviders}
        targetProvider={socialTargetProvider}
        onRefreshProviders={onRefreshIntegrations}
        onEnqueueUpload={onEnqueueUpload}
        onUpdateUpload={onUpdateUpload}
        onOpenIntegrations={() => {
          setSocialTargetProvider(null);
          onClose();
          onOpenIntegrations?.();
        }}
        videoBlob={null}
        videoUrl={`/api/download-mp4/${encodeURIComponent(clipId)}?platform=${encodeURIComponent(platform)}${mediaQueryParam}`}
        previewUrl={`/api/stream-mp4/${encodeURIComponent(clipId)}?platform=${encodeURIComponent(platform)}${mediaQueryParam}`}
        posterUrl={posterSnapshot}
        cropConfig={
          preparedCropConfig || {
            layoutMode,
            camRect,
            gameRect
          }
        }
        defaultTitle={clipTitle}
        durationSeconds={selectedDuration || duration || null}
      />
    </div>
  );
}
