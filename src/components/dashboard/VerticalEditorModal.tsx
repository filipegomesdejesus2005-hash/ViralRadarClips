'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Camera,
  Captions,
  CheckCircle2,
  Crop,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Gamepad2,
  Hash,
  Loader2,
  Lock,
  Maximize2,
  Pause,
  Pin,
  Play,
  Plus,
  RotateCcw,
  ScanFace,
  Scissors,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Volume1,
  Volume2,
  VolumeX,
  X,
  ZoomIn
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
  exportTimedCaptionSprites,
  loadLogoImageFromDataUrl,
  MAX_LOGO_SCALE,
  MIN_LOGO_SCALE,
  type OverlayHitBox,
  type StudioCaptionSegment,
  type StudioCaptionsConfig,
  type StudioCaptionStyle,
  type StudioLogoOverlay,
  type StudioLogoShape,
  type StudioTextAlign,
  type StudioTextItem,
  type StudioTextStyle,
  validateAndNormalizeLogoFile
} from '@/lib/studio9x16Overlay';
import {
  buildAutoTimedSegmentsFromScript,
  type CaptionGenerationProgress,
  type CaptionLanguage,
  type CaptionModelQuality,
  generateAutoCaptionsForClip
} from '@/lib/browserWhisperCaptions';
import { InstagramPublishModal } from './InstagramPublishModal';
import type { BackgroundUploadItem } from './PublishQueueDock';
import { SocialPublishModal } from './SocialPublishModal';
import {
  buildAutoAppliedTextLayers,
  ensureHashtagPrefix,
  loadSavedScreenPhrases,
  type SavedScreenPhrase,
  saveScreenPhrasesList,
  upsertScreenPhraseFromItem
} from '@/lib/studioPresets';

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

type StudioTab = 'framing' | 'captions' | 'text' | 'logo';
type ActiveCropLayer = 'cam' | 'game';
type AiCamZoomMode = 'frame' | 'tight';

const CAPTION_STYLE_PRESETS: Array<{
  id: StudioCaptionStyle;
  label: string;
  swatchClass: string;
}> = [
  { id: 'hormozi', label: 'Hormozi Amarelo', swatchClass: 'bg-[#facc15] text-zinc-950' },
  { id: 'tiktok_pill', label: 'Pílula TikTok', swatchClass: 'bg-white text-zinc-950' },
  { id: 'kick_neon', label: 'Neon Kick', swatchClass: 'bg-[#53fc18] text-zinc-950' },
  { id: 'twitch_glow', label: 'Roxo Twitch', swatchClass: 'bg-[#7c3aed] text-white' }
];

// Proporções reais das zonas no canvas vertical 720x1280 (celular 9:16)
const PHONE_CANVAS_W = 720;
const PHONE_CANVAS_H = 1280;
const PHONE_SPLIT_CAM_H = 448; // 35% do topo
const PHONE_SPLIT_GAME_H = 832; // 65% da base

/**
 * Retorna a razão normalizada exata (k = w / h no vídeo de origem) para que o recorte preencha
 * a zona correspondente do celular 9:16 com proporção 1:1 real (zero esticamento e zero achatamento).
 */
function getProportionalNormRatio(
  target: ActiveCropLayer,
  mode: 'split' | 'full',
  videoAspect = 16 / 9
): number {
  const safeVideoAspect = Number.isFinite(videoAspect) && videoAspect > 0.2 ? videoAspect : 16 / 9;
  const destAspect =
    target === 'cam'
      ? PHONE_CANVAS_W / PHONE_SPLIT_CAM_H
      : mode === 'full'
        ? PHONE_CANVAS_W / PHONE_CANVAS_H
        : PHONE_CANVAS_W / PHONE_SPLIT_GAME_H;
  return destAspect / safeVideoAspect;
}

function fitProportionalCropRect(params: {
  centerX: number;
  centerY: number;
  targetHeight: number;
  normRatio: number;
  minHeight?: number;
}): CropRect {
  const k = Math.max(0.15, params.normRatio);
  const maxH = Math.min(1, 1 / k);
  const minH = Math.min(maxH, params.minHeight ?? 0.16);
  let h = Math.max(minH, Math.min(maxH, params.targetHeight));
  let w = h * k;
  if (w > 1) {
    w = 1;
    h = w / k;
  }
  const x = Math.max(0, Math.min(1 - w, params.centerX - w / 2));
  const y = Math.max(0, Math.min(1 - h, params.centerY - h / 2));
  return {
    x: Math.round(x * 10000) / 10000,
    y: Math.round(y * 10000) / 10000,
    w: Math.round(w * 10000) / 10000,
    h: Math.round(h * 10000) / 10000
  };
}

function buildWideCropRect(params: {
  centerX?: number;
  centerY?: number;
  width: number;
  height: number;
}): CropRect {
  const w = Math.max(0.14, Math.min(1, params.width));
  const h = Math.max(0.14, Math.min(1, params.height));
  const cx = params.centerX ?? 0.5;
  const cy = params.centerY ?? 0.5;
  const x = Math.max(0, Math.min(1 - w, cx - w / 2));
  const y = Math.max(0, Math.min(1 - h, cy - h / 2));
  return {
    x: Math.round(x * 10000) / 10000,
    y: Math.round(y * 10000) / 10000,
    w: Math.round(w * 10000) / 10000,
    h: Math.round(h * 10000) / 10000
  };
}

function buildDefaultCamRect(videoAspect = 16 / 9): CropRect {
  const k = getProportionalNormRatio('cam', 'split', videoAspect);
  const h = 0.28;
  const w = Math.min(1, h * k);
  return fitProportionalCropRect({
    centerX: 0.025 + w / 2,
    centerY: 0.04 + h / 2,
    targetHeight: h,
    normRatio: k
  });
}

function buildDefaultGameRect(mode: 'split' | 'full', videoAspect = 16 / 9, centerX = 0.5): CropRect {
  const k = getProportionalNormRatio('game', mode, videoAspect);
  // Abre com campo de visão confortável (72% da tela horizontal) em vez de zoom fechado de 31%/48%
  const comfortableWidth = Math.min(1, Math.max(k, 0.72));
  return buildWideCropRect({
    centerX,
    centerY: 0.5,
    width: comfortableWidth,
    height: 1.0
  });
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
  const blurMidCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const blurLowCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const trimTrackRef = useRef<HTMLDivElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const faceDetectorRef = useRef<InstanceType<NonNullable<Window['FaceDetection']>> | null>(null);
  const isSeekingRef = useRef(false);
  const hitBoxesRef = useRef<OverlayHitBox[]>([]);

  const [studioTab, setStudioTab] = useState<StudioTab>('framing');
  const [activeCropLayer, setActiveCropLayer] = useState<ActiveCropLayer>('cam');
  const [videoAspect, setVideoAspect] = useState<number>(16 / 9);
  const [camRect, setCamRect] = useState<CropRect>(() => buildDefaultCamRect(16 / 9));
  const [gameRect, setGameRect] = useState<CropRect>(() => buildDefaultGameRect('split', 16 / 9));
  const [layoutMode, setLayoutMode] = useState<'split' | 'full'>('split');
  const [aiCamZoomMode, setAiCamZoomMode] = useState<AiCamZoomMode>('frame');
  const [isAiScanning, setIsAiScanning] = useState<boolean>(false);
  const [aiConfidencePct, setAiConfidencePct] = useState<number | null>(null);
  const [lastFaceBox, setLastFaceBox] = useState<{
    xCenter: number;
    yCenter: number;
    width: number;
    height: number;
  } | null>(null);

  // Corte de duração do clipe (Início e Fim em segundos)
  const [trimStart, setTrimStart] = useState<number>(0);
  const [trimEnd, setTrimEnd] = useState<number>(0);

  // Controle de Áudio do Clipe (0.0 a 1.0)
  const [clipVolume, setClipVolume] = useState<number>(1);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [browserAutoplayMuted, setBrowserAutoplayMuted] = useState<boolean>(false);

  // Camadas de Texto Livre na Tela 9:16 + Frases Fixas/Recentes
  const [textItems, setTextItems] = useState<StudioTextItem[]>([]);
  const [savedPhrases, setSavedPhrases] = useState<SavedScreenPhrase[]>([]);
  const [quickPhraseDraft, setQuickPhraseDraft] = useState<string>('');
  const [selectedTarget, setSelectedTarget] = useState<{
    kind: 'text' | 'logo' | 'caption';
    id: string;
  } | null>(null);
  const [showSafeZones, setShowSafeZones] = useState<boolean>(false);
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; ySplit: boolean }>({
    x: false,
    ySplit: false
  });

  // Legendas Dinâmicas Automáticas por IA (Whisper Neural / Cloud Turbo)
  const [captionsConfig, setCaptionsConfig] = useState<StudioCaptionsConfig>({
    enabled: true,
    style: 'hormozi',
    y: 0.72,
    fontSize: 44,
    uppercase: true,
    segments: []
  });
  const [captionLang, setCaptionLang] = useState<CaptionLanguage>('pt');
  const [captionQuality, setCaptionQuality] = useState<CaptionModelQuality>('fast');
  const [isGeneratingCaptions, setIsGeneratingCaptions] = useState<boolean>(false);
  const [captionProgress, setCaptionProgress] = useState<CaptionGenerationProgress | null>(null);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [showManualCaptionBox, setShowManualCaptionBox] = useState<boolean>(false);
  const [manualCaptionScript, setManualCaptionScript] = useState<string>('');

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
  const videoAspectRef = useRef(videoAspect);
  const aiCamZoomModeRef = useRef(aiCamZoomMode);
  const textItemsRef = useRef(textItems);
  const logoOverlayRef = useRef(logoOverlay);
  const logoImageElRef = useRef(logoImageEl);
  const captionsConfigRef = useRef(captionsConfig);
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
    videoAspectRef.current = videoAspect;
  }, [videoAspect]);
  useEffect(() => {
    aiCamZoomModeRef.current = aiCamZoomMode;
  }, [aiCamZoomMode]);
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
    captionsConfigRef.current = captionsConfig;
  }, [captionsConfig]);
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

    const drawCropIntoZone = (
      rect: CropRect,
      destX: number,
      destY: number,
      destW: number,
      destH: number
    ) => {
      const sx = Math.max(0, Math.min(vw - 2, rect.x * vw));
      const sy = Math.max(0, Math.min(vh - 2, rect.y * vh));
      const sw = Math.max(2, Math.min(vw - sx, rect.w * vw));
      const sh = Math.max(2, Math.min(vh - sy, rect.h * vh));

      const srcAspect = sw / sh;
      const destAspect = destW / destH;

      // Se a proporção do recorte já coincide com a zona 9:16, desenha preenchido direto
      if (Math.abs(srcAspect - destAspect) / destAspect <= 0.025) {
        ctx.drawImage(video, sx, sy, sw, sh, destX, destY, destW, destH);
        return;
      }

      // Cinema-Fit 1:1 (sem esticar/achatar): fundo desfocado suave + vídeo nítido centralizado
      ctx.save();
      ctx.beginPath();
      ctx.rect(destX, destY, destW, destH);
      ctx.clip();

      const coverScale = Math.max(destW / sw, destH / sh);
      const bgCropW = Math.max(2, Math.min(sw, destW / coverScale));
      const bgCropH = Math.max(2, Math.min(sh, destH / coverScale));
      const bgCropX = sx + (sw - bgCropW) / 2;
      const bgCropY = sy + (sh - bgCropH) / 2;

      if (typeof document !== 'undefined') {
        if (!blurMidCanvasRef.current) {
          blurMidCanvasRef.current = document.createElement('canvas');
        }
        if (!blurLowCanvasRef.current) {
          blurLowCanvasRef.current = document.createElement('canvas');
        }
        const midC = blurMidCanvasRef.current;
        const lowC = blurLowCanvasRef.current;
        const midW = 96;
        const midH = Math.max(48, Math.round(midW / destAspect));
        const lowW = 30;
        const lowH = Math.max(16, Math.round(lowW / destAspect));
        if (midC.width !== midW || midC.height !== midH) {
          midC.width = midW;
          midC.height = midH;
        }
        if (lowC.width !== lowW || lowC.height !== lowH) {
          lowC.width = lowW;
          lowC.height = lowH;
        }
        const midCtx = midC.getContext('2d');
        const lowCtx = lowC.getContext('2d');
        if (midCtx && lowCtx) {
          midCtx.imageSmoothingEnabled = true;
          lowCtx.imageSmoothingEnabled = true;
          midCtx.drawImage(video, bgCropX, bgCropY, bgCropW, bgCropH, 0, 0, midW, midH);
          lowCtx.drawImage(midC, 0, 0, midW, midH, 0, 0, lowW, lowH);
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(lowC, 0, 0, lowW, lowH, destX, destY, destW, destH);
        } else {
          ctx.drawImage(video, bgCropX, bgCropY, bgCropW, bgCropH, destX, destY, destW, destH);
        }
      }

      ctx.fillStyle = 'rgba(0, 0, 0, 0.46)';
      ctx.fillRect(destX, destY, destW, destH);

      const containScale = Math.min(destW / sw, destH / sh);
      const fgW = Math.max(2, Math.round(sw * containScale));
      const fgH = Math.max(2, Math.round(sh * containScale));
      const fgX = destX + Math.round((destW - fgW) / 2);
      const fgY = destY + Math.round((destH - fgH) / 2);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.fillRect(fgX - 1, fgY - 1, fgW + 2, fgH + 2);
      ctx.drawImage(video, sx, sy, sw, sh, fgX, fgY, fgW, fgH);
      ctx.restore();
    };

    if (layoutModeRef.current === 'full') {
      drawCropIntoZone(gRect, 0, 0, cw, ch);
    } else {
      const camAreaH = Math.round(ch * 0.35);
      const gameAreaH = ch - camAreaH;

      drawCropIntoZone(gRect, 0, camAreaH, cw, gameAreaH);
      drawCropIntoZone(cRect, 0, 0, cw, camAreaH);

      ctx.fillStyle = '#9146ff';
      ctx.fillRect(0, camAreaH - 2, cw, 4);
    }

    const capCfg = captionsConfigRef.current;
    let activeCaption = null;
    if (capCfg.enabled && capCfg.segments.length > 0) {
      const t = video.currentTime || 0;
      const matched = capCfg.segments.find(
        (seg) => t >= seg.startSec - 0.03 && t <= seg.endSec + 0.03
      );
      if (matched && matched.text.trim()) {
        activeCaption = {
          text: matched.text,
          style: capCfg.style,
          y: capCfg.y,
          fontSize: capCfg.fontSize,
          uppercase: capCfg.uppercase
        };
      }
    }

    hitBoxesRef.current = drawStudioOverlays(ctx, cw, ch, {
      texts: textItemsRef.current,
      logo: logoOverlayRef.current,
      logoImage: logoImageElRef.current,
      activeCaption,
      showSystemWatermark: true,
      editorGuides: {
        selectedTarget: selectedTargetRef.current,
        showSafeZones: showSafeZonesRef.current,
        snapX: snapGuidesRef.current.x,
        snapYSplit: snapGuidesRef.current.ySplit
      }
    });
  }, []);

  const applyAiFaceBox = useCallback(
    (
      box: { xCenter: number; yCenter: number; width: number; height: number },
      modeOverride?: AiCamZoomMode
    ) => {
      const zoomMode = modeOverride ?? aiCamZoomModeRef.current;
      const camK = getProportionalNormRatio('cam', 'split', videoAspectRef.current);
      const heightMultiplier = zoomMode === 'tight' ? 2.45 : 3.15;
      const minH = zoomMode === 'tight' ? 0.19 : 0.24;
      const maxH = zoomMode === 'tight' ? 0.38 : 0.46;
      const targetHeight = Math.min(maxH, Math.max(minH, box.height * heightMultiplier));

      const nextCam = fitProportionalCropRect({
        centerX: box.xCenter,
        centerY: box.yCenter + box.height * 0.05,
        targetHeight,
        normRatio: camK,
        minHeight: 0.16
      });
      camRectRef.current = nextCam;
      setCamRect(nextCam);
      setActiveCropLayer('cam');
      renderVerticalFrame();
    },
    [renderVerticalFrame]
  );

  const detectWebcamAutomatically = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) {
      setAiStatus('Aguardando frame do vídeo carregar...');
      return;
    }
    if (!window.FaceDetection) {
      setAiStatus('Motor neural carregando — tente novamente em 1s.');
      return;
    }

    if (!faceDetectorRef.current) {
      const detector = new window.FaceDetection({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_detection/${file}`
      });
      detector.setOptions({
        model: 'full',
        minDetectionConfidence: 0.28
      });
      detector.onResults((results) => {
        setIsAiScanning(false);
        if (!results.detections || results.detections.length === 0) {
          setAiConfidencePct(null);
          setAiStatus(
            'Nenhum rosto visível neste instante. Avance para onde o streamer aparece ou posicione nos atalhos.'
          );
          return;
        }
        const bestFace = results.detections.reduce((prev, curr) => {
          const prevScore = prev.score?.[0] ?? 0;
          const currScore = curr.score?.[0] ?? 0;
          return currScore > prevScore ? curr : prev;
        });

        const rawScore = bestFace.score?.[0] ?? 0.92;
        const pct = Math.max(65, Math.min(99, Math.round(rawScore * 100)));
        setAiConfidencePct(pct);
        setLastFaceBox(bestFace.boundingBox);
        applyAiFaceBox(bestFace.boundingBox);
        setAiStatus(`Webcam rastreada com proporção 9:16 preservada (${pct}% precisão)`);
      });
      faceDetectorRef.current = detector;
    }

    setIsAiScanning(true);
    setAiStatus('Escaneando frame em busca da webcam...');
    try {
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = video.videoWidth;
      tempCanvas.height = video.videoHeight;
      const tempCtx = tempCanvas.getContext('2d');
      if (tempCtx) {
        tempCtx.drawImage(video, 0, 0, tempCanvas.width, tempCanvas.height);
        await faceDetectorRef.current.send({ image: tempCanvas });
      } else {
        setIsAiScanning(false);
      }
    } catch (err) {
      setIsAiScanning(false);
      setAiStatus(`Falha ao analisar frame: ${err instanceof Error ? err.message : 'erro desconhecido'}`);
    }
  }, [applyAiFaceBox]);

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
    setIsAiScanning(false);
    setAiConfidencePct(null);
    setLastFaceBox(null);
    setActiveCropLayer('cam');
    setLayoutMode('split');
    layoutModeRef.current = 'split';
    const initialCam = buildDefaultCamRect(16 / 9);
    const initialGame = buildDefaultGameRect('split', 16 / 9);
    camRectRef.current = initialCam;
    gameRectRef.current = initialGame;
    setCamRect(initialCam);
    setGameRect(initialGame);
    setLogoError(null);
    setPosterSnapshot(null);
    setPreparedCropConfig(null);
    setInstagramModalOpen(false);
    setSocialTargetProvider(null);
    setCaptionsConfig((prev) => ({ ...prev, segments: [] }));
    setCaptionProgress(null);
    setCaptionError(null);
    setManualCaptionScript('');
    setShowManualCaptionBox(false);
    const storedPhrases = loadSavedScreenPhrases();
    setSavedPhrases(storedPhrases);
    const autoLayers = buildAutoAppliedTextLayers(storedPhrases);
    setTextItems(autoLayers);
    setSelectedTarget(
      autoLayers.length > 0 ? { kind: 'text', id: autoLayers[0].id } : null
    );
    setStudioTab('framing');

    const video = videoRef.current;
    if (!video) return;

    let autoDetected = false;
    let aspectSynced = false;

    const syncVideoGeometry = () => {
      if (aspectSynced || !video.videoWidth || !video.videoHeight) return;
      const realAspect = video.videoWidth / video.videoHeight;
      if (!Number.isFinite(realAspect) || realAspect <= 0.2) return;
      aspectSynced = true;
      videoAspectRef.current = realAspect;
      setVideoAspect(realAspect);

      const propCam = buildDefaultCamRect(realAspect);
      const propGame = buildDefaultGameRect(layoutModeRef.current, realAspect);
      camRectRef.current = propCam;
      gameRectRef.current = propGame;
      setCamRect(propCam);
      setGameRect(propGame);
    };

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
      syncVideoGeometry();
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
      syncVideoGeometry();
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
    captionsConfig,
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

  function startDrag(
    e: React.PointerEvent<HTMLElement>,
    target: 'cam' | 'game',
    dir: string
  ) {
    e.stopPropagation();
    e.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;

    setActiveCropLayer(target);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer events
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const startRect = target === 'cam' ? { ...camRectRef.current } : { ...gameRectRef.current };
    const k = getProportionalNormRatio(target, layoutModeRef.current, videoAspectRef.current);
    const minW = target === 'cam' ? 0.14 : 0.18;
    const minH = target === 'cam' ? 0.14 : 0.2;

    const onPointerMove = (moveEvt: PointerEvent) => {
      const bounds = stage.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;
      const dx = (moveEvt.clientX - startX) / bounds.width;
      const dy = (moveEvt.clientY - startY) / bounds.height;

      let next: CropRect;

      if (dir === 'move') {
        let nextX = Math.max(0, Math.min(1 - startRect.w, startRect.x + dx));
        const nextY = Math.max(0, Math.min(1 - startRect.h, startRect.y + dy));
        // Imã suave no centro horizontal para manter gameplay alinhada
        if (target === 'game' && Math.abs(nextX + startRect.w / 2 - 0.5) < 0.016) {
          nextX = Math.max(0, Math.min(1 - startRect.w, 0.5 - startRect.w / 2));
        }
        next = {
          x: Math.round(nextX * 10000) / 10000,
          y: Math.round(nextY * 10000) / 10000,
          w: startRect.w,
          h: startRect.h
        };
      } else {
        // Redimensionamento livre até 100% da tela horizontal/vertical (Cinema-Fit evita distorção)
        let nextW = startRect.w;
        let nextH = startRect.h;

        if ((dir === 'e' || dir === 'w') && !dir.includes('n') && !dir.includes('s')) {
          const desiredW = dir === 'e' ? startRect.w + dx : startRect.w - dx;
          nextW = Math.max(minW, Math.min(1, desiredW));
          if (nextW <= k) {
            nextH = Math.max(minH, Math.min(1, nextW / k));
          } else if (startRect.w <= k + 0.01) {
            nextH = 1;
          }
        } else if ((dir === 'n' || dir === 's') && !dir.includes('e') && !dir.includes('w')) {
          const desiredH = dir === 's' ? startRect.h + dy : startRect.h - dy;
          nextH = Math.max(minH, Math.min(1, desiredH));
          if (startRect.w <= startRect.h * k + 0.015) {
            nextW = Math.max(minW, Math.min(1, nextH * k));
          }
        } else {
          const deltaW = dir.includes('e') ? dx : -dx;
          const deltaH = dir.includes('s') ? dy : -dy;
          nextW = Math.max(minW, Math.min(1, startRect.w + deltaW));
          nextH = Math.max(minH, Math.min(1, startRect.h + deltaH));
        }

        const anchorX =
          dir.includes('w') && !dir.includes('e')
            ? startRect.x + startRect.w
            : dir.includes('e') && !dir.includes('w')
              ? startRect.x
              : startRect.x + startRect.w / 2;
        const anchorY =
          dir.includes('n') && !dir.includes('s')
            ? startRect.y + startRect.h
            : dir.includes('s') && !dir.includes('n')
              ? startRect.y
              : startRect.y + startRect.h / 2;

        const rawX =
          dir.includes('w') && !dir.includes('e')
            ? anchorX - nextW
            : dir.includes('e') && !dir.includes('w')
              ? anchorX
              : anchorX - nextW / 2;
        const rawY =
          dir.includes('n') && !dir.includes('s')
            ? anchorY - nextH
            : dir.includes('s') && !dir.includes('n')
              ? anchorY
              : anchorY - nextH / 2;

        next = {
          x: Math.round(Math.max(0, Math.min(1 - nextW, rawX)) * 10000) / 10000,
          y: Math.round(Math.max(0, Math.min(1 - nextH, rawY)) * 10000) / 10000,
          w: Math.round(nextW * 10000) / 10000,
          h: Math.round(nextH * 10000) / 10000
        };
      }

      if (target === 'cam') {
        camRectRef.current = next;
        setCamRect(next);
      } else {
        gameRectRef.current = next;
        setGameRect(next);
      }
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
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
    setStudioTab(
      hit.kind === 'logo' ? 'logo' : hit.kind === 'caption' ? 'captions' : 'text'
    );

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const initialPos =
      hit.kind === 'logo'
        ? { x: logoOverlayRef.current?.x ?? 0.5, y: logoOverlayRef.current?.y ?? 0.35 }
        : hit.kind === 'caption'
          ? { x: 0.5, y: captionsConfigRef.current.y ?? 0.72 }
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

      const snappedX = hit.kind === 'caption' ? true : Math.abs(nextX - 0.5) < 0.026;
      if (snappedX) nextX = 0.5;

      const snappedSplit = layoutModeRef.current === 'split' && Math.abs(nextY - 0.35) < 0.022;
      if (snappedSplit) nextY = 0.35;

      setSnapGuides({ x: hit.kind !== 'caption' && snappedX, ySplit: snappedSplit });

      if (hit.kind === 'logo') {
        setLogoOverlay((prev) => (prev ? { ...prev, x: nextX, y: nextY } : prev));
      } else if (hit.kind === 'caption') {
        const clampedCapY = Math.max(0.1, Math.min(0.9, nextY));
        setCaptionsConfig((prev) => ({ ...prev, y: clampedCapY }));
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

  function applySavedPhraseToCanvas(phrase: SavedScreenPhrase) {
    const clean = phrase.text.trim();
    if (!clean) return;

    setSavedPhrases((prev) =>
      upsertScreenPhraseFromItem(prev, clean, { sourceItem: phrase.presetStyle })
    );

    const active =
      selectedTarget?.kind === 'text'
        ? textItems.find((it) => it.id === selectedTarget.id) || null
        : null;

    const isPlaceholder =
      active &&
      ['ESCREVA SEU TEXTO', 'OLHA ESSE MOMENTO 🔥', '@SEUCANALDECORTES', ''].includes(
        active.text.trim().toUpperCase()
      );

    if (active && isPlaceholder) {
      setTextItems((prev) =>
        prev.map((it) => (it.id === active.id ? { ...it, text: clean } : it))
      );
      setSelectedTarget({ kind: 'text', id: active.id });
      setStudioTab('text');
      return;
    }

    if (textItems.length >= 6 && active) {
      setTextItems((prev) =>
        prev.map((it) => (it.id === active.id ? { ...it, text: clean } : it))
      );
      setStudioTab('text');
      return;
    }

    if (textItems.length >= 6) return;

    const id = `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const isTagOrHandle = clean.startsWith('#') || clean.startsWith('@');
    const nextItem: StudioTextItem = {
      id,
      text: clean,
      x: phrase.presetStyle?.x ?? 0.5,
      y:
        phrase.presetStyle?.y ??
        (isTagOrHandle ? (layoutMode === 'split' ? 0.35 : 0.76) : 0.14 + textItems.length * 0.08),
      fontSize: phrase.presetStyle?.fontSize ?? (isTagOrHandle ? 30 : 40),
      style: phrase.presetStyle?.style ?? (isTagOrHandle ? 'watermark' : 'pill'),
      textColor: phrase.presetStyle?.textColor ?? (isTagOrHandle ? '#ffffff' : '#09090b'),
      bgColor: phrase.presetStyle?.bgColor ?? (isTagOrHandle ? '#18181b' : '#ffffff'),
      uppercase: phrase.presetStyle?.uppercase ?? !isTagOrHandle,
      align: phrase.presetStyle?.align ?? 'center'
    };

    setTextItems((prev) => [...prev, nextItem]);
    setSelectedTarget({ kind: 'text', id });
    setStudioTab('text');
  }

  function handleSaveQuickPhrase(asHashtag: boolean) {
    const raw = quickPhraseDraft.trim();
    if (!raw) return;
    const finalPhrase = asHashtag
      ? raw
          .split(/\s+/)
          .map((w) => ensureHashtagPrefix(w) || w)
          .join(' ')
      : raw;
    if (!finalPhrase) return;

    const updatedList = upsertScreenPhraseFromItem(savedPhrases, finalPhrase, {
      pin: true
    });
    setSavedPhrases(updatedList);
    setQuickPhraseDraft('');

    const found = updatedList.find(
      (p) => p.text.trim().toLowerCase() === finalPhrase.trim().toLowerCase()
    );
    if (found) {
      applySavedPhraseToCanvas(found);
    }
  }

  function persistCurrentLayersToRecent() {
    if (textItems.length === 0) return;
    setSavedPhrases((prev) => {
      let list = prev;
      for (const item of textItems) {
        if (item.text.trim()) {
          list = upsertScreenPhraseFromItem(list, item.text, { sourceItem: item });
        }
      }
      return list;
    });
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

  function handleChangeLayoutMode(nextMode: 'split' | 'full') {
    layoutModeRef.current = nextMode;
    setLayoutMode(nextMode);
    if (nextMode === 'full') {
      setActiveCropLayer('game');
    }
    const prevGame = gameRectRef.current;
    const prevCenterX = prevGame.x + prevGame.w / 2;
    const preservedW = Math.max(0.24, Math.min(1, prevGame.w || 0.72));
    const preservedH = Math.max(0.24, Math.min(1, prevGame.h || 1));
    const nextGame = buildWideCropRect({
      centerX: prevCenterX,
      centerY: prevGame.y + prevGame.h / 2,
      width: preservedW,
      height: preservedH
    });
    gameRectRef.current = nextGame;
    setGameRect(nextGame);
  }

  function applyPreset(preset: 'tl' | 'tc' | 'tr' | 'bl' | 'br') {
    const cur = camRectRef.current;
    const w = Math.max(0.16, Math.min(1, cur.w || 0.26));
    const h = Math.max(0.16, Math.min(1, cur.h || 0.28));
    const padX = w >= 0.96 ? 0 : 0.02;
    const padY = h >= 0.96 ? 0 : 0.035;

    const x =
      preset === 'tl' || preset === 'bl'
        ? padX
        : preset === 'tr' || preset === 'br'
          ? 1 - w - padX
          : (1 - w) / 2;
    const y = preset === 'bl' || preset === 'br' ? 1 - h - padY : padY;

    const next: CropRect = {
      x: Math.round(Math.max(0, Math.min(1 - w, x)) * 10000) / 10000,
      y: Math.round(Math.max(0, Math.min(1 - h, y)) * 10000) / 10000,
      w: Math.round(w * 10000) / 10000,
      h: Math.round(h * 10000) / 10000
    };
    camRectRef.current = next;
    setCamRect(next);
    setActiveCropLayer('cam');
  }

  function applyGameFramingPreset(preset: 'fill' | 'balanced' | 'wide' | 'full16x9') {
    const k = getProportionalNormRatio('game', layoutModeRef.current, videoAspectRef.current);
    const cur = gameRectRef.current;
    const centerX = cur.x + cur.w / 2;
    let next: CropRect;

    if (preset === 'fill') {
      next = fitProportionalCropRect({
        centerX,
        centerY: 0.5,
        targetHeight: 1.0,
        normRatio: k
      });
    } else if (preset === 'balanced') {
      next = buildWideCropRect({
        centerX,
        centerY: 0.5,
        width: Math.max(k, 0.72),
        height: 1.0
      });
    } else if (preset === 'wide') {
      next = buildWideCropRect({
        centerX,
        centerY: 0.5,
        width: Math.max(k, 0.86),
        height: 1.0
      });
    } else {
      next = { x: 0, y: 0, w: 1, h: 1 };
    }

    gameRectRef.current = next;
    setGameRect(next);
    setActiveCropLayer('game');
  }

  function applyGameplayHorizontalAnchor(anchor: 'left' | 'center' | 'right' | 'reset') {
    if (anchor === 'reset') {
      const fresh = buildDefaultGameRect(layoutModeRef.current, videoAspectRef.current, 0.5);
      gameRectRef.current = fresh;
      setGameRect(fresh);
      setActiveCropLayer('game');
      return;
    }
    const cur = gameRectRef.current;
    const w = Math.max(0.18, Math.min(1, cur.w));
    const h = Math.max(0.2, Math.min(1, cur.h));
    const x = anchor === 'left' ? 0 : anchor === 'right' ? 1 - w : (1 - w) / 2;
    const next: CropRect = {
      x: Math.round(Math.max(0, Math.min(1 - w, x)) * 10000) / 10000,
      y: Math.round(Math.max(0, Math.min(1 - h, cur.y)) * 10000) / 10000,
      w: Math.round(w * 10000) / 10000,
      h: Math.round(h * 10000) / 10000
    };
    gameRectRef.current = next;
    setGameRect(next);
    setActiveCropLayer('game');
  }

  function handleLayerWidthPct(target: ActiveCropLayer, widthPct: number) {
    // widthPct controla a largura capturada do vídeo original (16% = close fechado -> 100% = tela toda 16:9 sem cortar nada)
    const minPct = target === 'cam' ? 16 : 20;
    const clampedW = Math.max(minPct, Math.min(100, widthPct)) / 100;
    const k = getProportionalNormRatio(target, layoutModeRef.current, videoAspectRef.current);
    const minH = target === 'cam' ? 0.14 : 0.2;
    const targetH = clampedW <= k ? Math.max(minH, Math.min(1, clampedW / k)) : 1;

    const current = target === 'cam' ? camRectRef.current : gameRectRef.current;
    const fitted = buildWideCropRect({
      centerX: current.x + current.w / 2,
      centerY: target === 'cam' && clampedW < 0.7 ? current.y + current.h / 2 : 0.5,
      width: clampedW,
      height: target === 'cam' && clampedW <= 0.65 ? Math.min(0.65, targetH) : targetH
    });

    if (target === 'cam') {
      camRectRef.current = fitted;
      setCamRect(fitted);
    } else {
      gameRectRef.current = fitted;
      setGameRect(fitted);
    }
    setActiveCropLayer(target);
  }

  function handleSelectAiZoomMode(nextZoomMode: AiCamZoomMode) {
    aiCamZoomModeRef.current = nextZoomMode;
    setAiCamZoomMode(nextZoomMode);
    if (lastFaceBox) {
      applyAiFaceBox(lastFaceBox, nextZoomMode);
    }
  }

  async function handleGenerateAiCaptions() {
    if (!clipId || isGeneratingCaptions) return;
    setIsGeneratingCaptions(true);
    setCaptionError(null);

    const mediaQuery =
      platform === 'kick' && clipVideoUrl
        ? `&media_url=${encodeURIComponent(clipVideoUrl)}`
        : '';
    const streamProxyUrl = `/api/stream-mp4/${encodeURIComponent(clipId)}?platform=${encodeURIComponent(platform)}${mediaQuery}`;
    const effStart = trimStartRef.current || 0;
    const effEnd =
      trimEndRef.current > effStart + 0.3
        ? trimEndRef.current
        : durationRef.current > effStart + 0.3
          ? durationRef.current
          : 0;

    try {
      const result = await generateAutoCaptionsForClip({
        clipId,
        platform,
        clipVideoUrl,
        streamProxyUrl,
        trimStartSec: effStart,
        trimEndSec: effEnd,
        language: captionLang,
        quality: captionQuality,
        onProgress: (p) => setCaptionProgress(p)
      });

      setCaptionsConfig((prev) => ({
        ...prev,
        enabled: true,
        segments: result.segments
      }));

      if (result.segments.length > 0 && videoRef.current) {
        videoRef.current.currentTime = result.segments[0].startSec;
        setCurrentTime(result.segments[0].startSec);
        setSelectedTarget({ kind: 'caption', id: 'dynamic-caption' });
      }
    } catch (err) {
      setCaptionError(
        err instanceof Error
          ? err.message
          : 'Não foi possível gerar as legendas automáticas deste clipe.'
      );
    } finally {
      setIsGeneratingCaptions(false);
    }
  }

  function handleApplyManualCaptionScript() {
    const effStart = trimStartRef.current || 0;
    const effEnd =
      trimEndRef.current > effStart + 0.5
        ? trimEndRef.current
        : durationRef.current > effStart + 0.5
          ? durationRef.current
          : effStart + 15;
    const segs = buildAutoTimedSegmentsFromScript(manualCaptionScript, effStart, effEnd);
    if (segs.length === 0) return;
    setCaptionsConfig((prev) => ({
      ...prev,
      enabled: true,
      segments: segs
    }));
    setCaptionError(null);
    if (videoRef.current) {
      videoRef.current.currentTime = segs[0].startSec;
      setCurrentTime(segs[0].startSec);
      setSelectedTarget({ kind: 'caption', id: 'dynamic-caption' });
    }
  }

  function handleAddCaptionAtCurrentTime() {
    const t = Math.max(trimStartRef.current || 0, currentTime || 0);
    const maxEnd =
      trimEndRef.current > t + 0.3
        ? trimEndRef.current
        : durationRef.current > t + 0.3
          ? durationRef.current
          : t + 2.5;
    const end = Math.round(Math.min(maxEnd, t + 1.8) * 100) / 100;
    const nextSeg: StudioCaptionSegment = {
      id: `cap_manual_${Date.now().toString(36)}`,
      startSec: Math.round(t * 100) / 100,
      endSec: Math.max(Math.round((t + 0.4) * 100) / 100, end),
      text: 'NOVA LEGENDA'
    };
    setCaptionsConfig((prev) => ({
      ...prev,
      enabled: true,
      segments: [...prev.segments, nextSeg].sort((a, b) => a.startSec - b.startSec)
    }));
    setSelectedTarget({ kind: 'caption', id: 'dynamic-caption' });
  }

  function seekToCaptionSegment(seg: StudioCaptionSegment) {
    const targetT = Math.max(0, seg.startSec + 0.05);
    if (videoRef.current) {
      videoRef.current.currentTime = targetT;
    }
    setCurrentTime(targetT);
    setSelectedTarget({ kind: 'caption', id: 'dynamic-caption' });
    renderVerticalFrame();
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
    const effectiveEndForCaptions = hasCustomEnd
      ? tEnd
      : totalDur > 0
        ? totalDur
        : Number.POSITIVE_INFINITY;
    const timedCaptions = exportTimedCaptionSprites(
      captionsConfigRef.current,
      hasCustomStart ? tStart : 0,
      effectiveEndForCaptions
    );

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
      overlayPngDataUrl,
      ...(timedCaptions.length > 0 ? { timedCaptions } : {})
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
    persistCurrentLayersToRecent();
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
    persistCurrentLayersToRecent();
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2.5 sm:p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex h-[94dvh] max-h-[94dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#111114] p-3.5 sm:p-5 shadow-[0_30px_80px_rgba(0,0,0,0.85)]">
        {/* Cabeçalho fixo do Estúdio */}
        <div className="mb-3.5 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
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

        {/* Corpo dividido: apenas a coluna de configurações rola; o celular 9:16 permanece sempre fixo e visível */}
        <div className="flex min-h-0 flex-1 flex-col-reverse gap-3.5 overflow-hidden md:grid md:grid-cols-[minmax(0,1fr)_286px] md:gap-5 lg:grid-cols-[minmax(0,1.5fr)_304px]">
          {/* Coluna Esquerda (única área com rolagem vertical das configurações) */}
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-1.5 pb-4 [scrollbar-width:thin] md:h-full">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#9146ff]/20 font-mono text-[11px] font-bold text-[#c4b5fd]">
                  1
                </span>
                <p className="text-xs font-semibold tracking-wide text-zinc-200">
                  Palco 16:9 com Proporção de Celular Travada
                </p>
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                  <Lock className="h-2.5 w-2.5" />
                  Zero Distorção
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {layoutMode === 'split' && (
                  <button
                    type="button"
                    onClick={() => setActiveCropLayer('cam')}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold transition cursor-pointer',
                      activeCropLayer === 'cam'
                        ? 'border-[#9146ff] bg-[#9146ff]/25 text-white shadow-[0_0_12px_rgba(145,70,255,0.3)]'
                        : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                    )}
                  >
                    <Camera className="h-3 w-3 text-[#bf94ff]" />
                    Webcam
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveCropLayer('game')}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold transition cursor-pointer',
                    activeCropLayer === 'game' || layoutMode === 'full'
                      ? 'border-[#53fc18]/70 bg-[#53fc18]/15 text-[#53fc18] shadow-[0_0_12px_rgba(83,252,24,0.2)]'
                      : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                  )}
                >
                  <Gamepad2 className="h-3 w-3" />
                  Gameplay
                </button>
              </div>
            </div>

            <div
              ref={stageRef}
              className="relative aspect-video w-full select-none overflow-hidden rounded-2xl border border-white/15 bg-black shadow-[0_18px_45px_rgba(0,0,0,0.75)] ring-1 ring-white/[0.04]"
            >
              <video
                ref={videoRef}
                crossOrigin="anonymous"
                playsInline
                className="h-full w-full object-fill"
              />

              {/* Efeito Laser de Scanner IA quando ativo */}
              {isAiScanning && (
                <div className="pointer-events-none absolute inset-0 z-30 bg-gradient-to-b from-[#9146ff]/18 via-cyan-400/12 to-transparent animate-pulse">
                  <div className="absolute inset-x-0 top-1/3 h-0.5 bg-gradient-to-r from-transparent via-cyan-300 to-transparent shadow-[0_0_14px_#22d3ee]" />
                </div>
              )}

              {/* Viewfinder Moderno: WEBCAM */}
              {layoutMode === 'split' && (
                <div
                  onPointerDown={(e) => startDrag(e, 'cam', 'move')}
                  style={{
                    left: `${camRect.x * 100}%`,
                    top: `${camRect.y * 100}%`,
                    width: `${camRect.w * 100}%`,
                    height: `${camRect.h * 100}%`
                  }}
                  className={cn(
                    'group/cam absolute cursor-move touch-none rounded-lg transition-shadow duration-150',
                    activeCropLayer === 'cam'
                      ? 'z-30 border-2 border-[#a855f7] bg-[#9146ff]/18 shadow-[0_0_0_1px_rgba(168,85,247,0.4),0_0_24px_rgba(145,70,255,0.4)]'
                      : 'z-20 border border-[#9146ff]/80 bg-[#9146ff]/10 hover:border-[#a855f7]'
                  )}
                >
                  {/* Cantoneiras estilo Viewfinder Cinema */}
                  <span className="pointer-events-none absolute -top-0.5 -left-0.5 h-3 w-3 rounded-tl-md border-t-2 border-l-2 border-white" />
                  <span className="pointer-events-none absolute -top-0.5 -right-0.5 h-3 w-3 rounded-tr-md border-t-2 border-r-2 border-white" />
                  <span className="pointer-events-none absolute -bottom-0.5 -left-0.5 h-3 w-3 rounded-bl-md border-b-2 border-l-2 border-white" />
                  <span className="pointer-events-none absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-br-md border-b-2 border-r-2 border-white" />

                  {/* Mira sutil de centro */}
                  <Crosshair className="pointer-events-none absolute top-1/2 left-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 text-white/35 opacity-0 transition-opacity group-hover/cam:opacity-100" />

                  {/* Badge Glassmorphic Webcam */}
                  <span className="pointer-events-none absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-md border border-white/20 bg-[#120d1d]/85 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-md backdrop-blur-md">
                    <Camera className="h-2.5 w-2.5 text-[#c084fc]" />
                    <span>WEBCAM</span>
                    {aiConfidencePct && (
                      <span className="ml-0.5 rounded bg-[#9146ff]/40 px-1 font-mono text-[9px] text-cyan-200">
                        IA {aiConfidencePct}%
                      </span>
                    )}
                  </span>

                  {HANDLES.map((dir) => (
                    <div
                      key={dir}
                      onPointerDown={(e) => startDrag(e, 'cam', dir)}
                      className={cn(
                        'absolute z-30 h-3 w-3 rounded-full border-2 border-[#120d1d] bg-white shadow-[0_0_8px_rgba(168,85,247,0.9)] transition-transform hover:scale-125 touch-none',
                        HANDLE_CLASSES[dir]
                      )}
                    />
                  ))}
                </div>
              )}

              {/* Viewfinder Moderno: GAMEPLAY */}
              <div
                onPointerDown={(e) => startDrag(e, 'game', 'move')}
                style={{
                  left: `${gameRect.x * 100}%`,
                  top: `${gameRect.y * 100}%`,
                  width: `${gameRect.w * 100}%`,
                  height: `${gameRect.h * 100}%`
                }}
                className={cn(
                  'group/game absolute cursor-move touch-none rounded-lg transition-shadow duration-150',
                  activeCropLayer === 'game' || layoutMode === 'full'
                    ? 'z-20 border-2 border-[#53fc18] bg-[#53fc18]/[0.07] shadow-[0_0_0_9999px_rgba(0,0,0,0.42),0_0_24px_rgba(83,252,24,0.28)]'
                    : 'z-10 border border-[#53fc18]/65 bg-[#53fc18]/[0.04] shadow-[0_0_0_9999px_rgba(0,0,0,0.34)] hover:border-[#53fc18]'
                )}
              >
                {/* Grade 3x3 sutil de auxílio no hover */}
                <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-0 transition-opacity group-hover/game:opacity-100">
                  <div className="border-r border-b border-white/10" />
                  <div className="border-r border-b border-white/10" />
                  <div className="border-b border-white/10" />
                  <div className="border-r border-b border-white/10" />
                  <div className="border-r border-b border-white/10" />
                  <div className="border-b border-white/10" />
                  <div className="border-r border-white/10" />
                  <div className="border-r border-white/10" />
                  <div />
                </div>

                {/* Cantoneiras Verdes */}
                <span className="pointer-events-none absolute -top-0.5 -left-0.5 h-3.5 w-3.5 rounded-tl-md border-t-2 border-l-2 border-[#53fc18]" />
                <span className="pointer-events-none absolute -top-0.5 -right-0.5 h-3.5 w-3.5 rounded-tr-md border-t-2 border-r-2 border-[#53fc18]" />
                <span className="pointer-events-none absolute -bottom-0.5 -left-0.5 h-3.5 w-3.5 rounded-bl-md border-b-2 border-l-2 border-[#53fc18]" />
                <span className="pointer-events-none absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-br-md border-b-2 border-r-2 border-[#53fc18]" />

                {/* Badge Glassmorphic Gameplay */}
                <span className="pointer-events-none absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-md border border-[#53fc18]/35 bg-[#07190c]/85 px-2 py-0.5 text-[10px] font-bold tracking-wide text-[#53fc18] shadow-md backdrop-blur-md">
                  <Gamepad2 className="h-3 w-3" />
                  <span>
                    {layoutMode === 'full' ? 'TELA 9:16' : 'GAMEPLAY'} · {Math.round(gameRect.w * 100)}%
                  </span>
                </span>

                {HANDLES.map((dir) => (
                  <div
                    key={dir}
                    onPointerDown={(e) => startDrag(e, 'game', dir)}
                    className={cn(
                      'absolute z-30 h-3 w-3 rounded-full border-2 border-[#052e16] bg-[#53fc18] shadow-[0_0_8px_rgba(83,252,24,0.8)] transition-transform hover:scale-125 touch-none',
                      HANDLE_CLASSES[dir]
                    )}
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

            {/* Abas do Estúdio Criativo: Enquadramento | Legendas IA | Textos na Tela | Logo / Marca d'Água */}
            <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5">
              <div className="mb-3.5 grid grid-cols-2 gap-1.5 rounded-lg bg-[#121216] p-1 sm:grid-cols-4">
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
                  onClick={() => setStudioTab('captions')}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold transition cursor-pointer',
                    studioTab === 'captions'
                      ? 'bg-emerald-500 text-zinc-950 shadow'
                      : 'text-zinc-400 hover:text-white'
                  )}
                >
                  <Captions className="h-3.5 w-3.5" />
                  Legendas IA
                  {captionsConfig.segments.length > 0 && (
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.2 font-mono text-[10px]',
                        studioTab === 'captions'
                          ? 'bg-black/25 text-zinc-950'
                          : 'bg-emerald-500/20 text-emerald-300'
                      )}
                    >
                      {captionsConfig.segments.length}
                    </span>
                  )}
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

              {/* ABA 1: ENQUADRAMENTO MODERNO + DETECÇÃO DE CÂMERA COM IA */}
              {studioTab === 'framing' && (
                <div className="space-y-3.5">
                  {/* Cards Visuais de Layout 9:16 (Proporção de Celular Nativa) */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => handleChangeLayoutMode('split')}
                      className={cn(
                        'group flex items-center gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer',
                        layoutMode === 'split'
                          ? 'border-[#9146ff]/80 bg-gradient-to-br from-[#9146ff]/18 via-[#151320] to-[#121216] shadow-[0_0_24px_rgba(145,70,255,0.16)]'
                          : 'border-white/[0.08] bg-[#121216] hover:border-white/20'
                      )}
                    >
                      {/* Mini ilustração 9:16 Split */}
                      <div className="flex h-12 w-7 shrink-0 flex-col overflow-hidden rounded-md border border-white/20 bg-black p-0.5">
                        <div className="h-[36%] w-full rounded-t-[3px] bg-[#9146ff]/75" />
                        <div className="mt-0.5 flex-1 rounded-b-[3px] bg-[#53fc18]/65" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-white">Split Streamer</span>
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold',
                              layoutMode === 'split'
                                ? 'bg-[#9146ff] text-white'
                                : 'bg-zinc-800 text-zinc-400'
                            )}
                          >
                            35% + 65%
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                          Webcam no topo + Gameplay embaixo na medida exata do celular.
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleChangeLayoutMode('full')}
                      className={cn(
                        'group flex items-center gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer',
                        layoutMode === 'full'
                          ? 'border-[#53fc18]/70 bg-gradient-to-br from-[#53fc18]/14 via-[#101913] to-[#121216] shadow-[0_0_24px_rgba(83,252,24,0.12)]'
                          : 'border-white/[0.08] bg-[#121216] hover:border-white/20'
                      )}
                    >
                      {/* Mini ilustração 9:16 Full */}
                      <div className="flex h-12 w-7 shrink-0 flex-col overflow-hidden rounded-md border border-white/20 bg-black p-0.5">
                        <div className="h-full w-full rounded-[3px] bg-gradient-to-b from-[#53fc18]/75 to-emerald-500/50" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-white">Tela Cheia 9:16</span>
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold',
                              layoutMode === 'full'
                                ? 'bg-[#53fc18] text-black'
                                : 'bg-zinc-800 text-zinc-400'
                            )}
                          >
                            100% 9:16
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                          Foco vertical puro no centro da ação sem esticar a imagem.
                        </p>
                      </div>
                    </button>
                  </div>

                  {/* Controles Finos de Camada (Webcam e Gameplay com Zoom Proporcional) */}
                  <div className="rounded-xl border border-white/[0.07] bg-[#121216] p-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#09090b] p-0.5">
                        {layoutMode === 'split' && (
                          <button
                            type="button"
                            onClick={() => setActiveCropLayer('cam')}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold transition cursor-pointer',
                              activeCropLayer === 'cam'
                                ? 'bg-[#9146ff] text-white'
                                : 'text-zinc-400 hover:text-white'
                            )}
                          >
                            <Camera className="h-3 w-3" />
                            Ajustar Webcam
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveCropLayer('game')}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold transition cursor-pointer',
                            activeCropLayer === 'game' || layoutMode === 'full'
                              ? 'bg-[#53fc18] text-zinc-950'
                              : 'text-zinc-400 hover:text-white'
                          )}
                        >
                          <Gamepad2 className="h-3 w-3" />
                          Ajustar Gameplay
                        </button>
                      </div>

                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-400">
                        <Smartphone className="h-3 w-3 text-emerald-400" />
                        Livre até 100% · Zero distorção
                      </span>
                    </div>

                    {layoutMode === 'split' && activeCropLayer === 'cam' ? (
                      <div className="space-y-2.5">
                        {/* Atalhos modernos de canto da Webcam */}
                        <div className="grid grid-cols-5 gap-1.5">
                          {(
                            [
                              { id: 'tl', label: '↖ Topo Esq' },
                              { id: 'tc', label: '↑ Centro' },
                              { id: 'tr', label: '↗ Topo Dir' },
                              { id: 'bl', label: '↙ Base Esq' },
                              { id: 'br', label: '↘ Base Dir' }
                            ] as const
                          ).map((pos) => (
                            <button
                              key={pos.id}
                              type="button"
                              onClick={() => applyPreset(pos.id)}
                              className="rounded-lg border border-white/[0.08] bg-[#09090b] px-2 py-1.5 text-[10px] font-semibold text-zinc-200 hover:border-[#9146ff] hover:bg-[#9146ff]/15 hover:text-white transition cursor-pointer"
                            >
                              {pos.label}
                            </button>
                          ))}
                        </div>

                        {/* Slider de Abertura / Zoom da Webcam (16% até 100% da largura) */}
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                            <ZoomIn className="h-3.5 w-3.5 text-[#bf94ff]" />
                            Abertura Cam:
                          </span>
                          <input
                            type="range"
                            min={16}
                            max={100}
                            step={1}
                            value={Math.round(Math.min(100, Math.max(16, camRect.w * 100)))}
                            onChange={(e) => handleLayerWidthPct('cam', Number(e.target.value))}
                            aria-label="Abertura da webcam"
                            className="flex-1 cursor-pointer accent-[#9146ff]"
                          />
                          <span className="min-w-[38px] text-right font-mono text-[10px] font-semibold tabular-nums text-zinc-300">
                            {Math.round(camRect.w * 100)}%
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const resetCam = buildDefaultCamRect(videoAspect);
                              camRectRef.current = resetCam;
                              setCamRect(resetCam);
                            }}
                            className="rounded-md border border-white/10 bg-zinc-900 px-2 py-1 text-[10px] font-semibold text-zinc-300 hover:text-white cursor-pointer"
                          >
                            Padrão
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {/* Modos rápidos de Abertura / Campo de Visão (do Close até Tela Toda 16:9) */}
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                          {(
                            [
                              {
                                id: 'fill',
                                label: 'Preencher 9:16',
                                hint: 'Sem borda blur',
                                active:
                                  Math.abs(
                                    gameRect.w -
                                      getProportionalNormRatio('game', layoutMode, videoAspect)
                                  ) <= 0.03
                              },
                              {
                                id: 'balanced',
                                label: 'Aberto 72%',
                                hint: 'Ideal (padrão)',
                                active: Math.abs(gameRect.w - 0.72) <= 0.03
                              },
                              {
                                id: 'wide',
                                label: 'Amplo 86%',
                                hint: 'Panorâmico',
                                active: Math.abs(gameRect.w - 0.86) <= 0.03
                              },
                              {
                                id: 'full16x9',
                                label: 'Tela Toda 100%',
                                hint: '16:9 completo',
                                active: gameRect.w >= 0.97 && gameRect.h >= 0.97
                              }
                            ] as const
                          ).map((modeBtn) => (
                            <button
                              key={modeBtn.id}
                              type="button"
                              onClick={() => applyGameFramingPreset(modeBtn.id)}
                              className={cn(
                                'flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition cursor-pointer',
                                modeBtn.active
                                  ? 'border-[#53fc18]/75 bg-[#53fc18]/14 text-white shadow-[0_0_14px_rgba(83,252,24,0.12)]'
                                  : 'border-white/[0.08] bg-[#09090b] text-zinc-200 hover:border-[#53fc18]/45 hover:bg-[#53fc18]/[0.07]'
                              )}
                            >
                              <span className="text-[10px] font-bold leading-tight">
                                {modeBtn.label}
                              </span>
                              <span className="text-[9px] text-zinc-400">{modeBtn.hint}</span>
                            </button>
                          ))}
                        </div>

                        {/* Slider contínuo de Abertura (20% Zoom perto -> 100% Tela Toda) */}
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                            <Maximize2 className="h-3.5 w-3.5 text-[#53fc18]" />
                            Abertura:
                          </span>
                          <input
                            type="range"
                            min={20}
                            max={100}
                            step={1}
                            value={Math.round(Math.min(100, Math.max(20, gameRect.w * 100)))}
                            onChange={(e) => handleLayerWidthPct('game', Number(e.target.value))}
                            aria-label="Abertura horizontal da gameplay"
                            className="flex-1 cursor-pointer accent-[#53fc18]"
                          />
                          <span className="min-w-[40px] text-right font-mono text-[10px] font-bold tabular-nums text-[#53fc18]">
                            {Math.round(gameRect.w * 100)}%
                          </span>
                        </div>

                        {/* Alinhamento rápido quando largura < 100% */}
                        <div className="grid grid-cols-4 gap-1.5">
                          {(
                            [
                              { id: 'left', label: '← Esquerda' },
                              { id: 'center', label: '⊕ Centro' },
                              { id: 'right', label: 'Direita →' },
                              { id: 'reset', label: '↺ Padrão 72%' }
                            ] as const
                          ).map((pos) => (
                            <button
                              key={pos.id}
                              type="button"
                              onClick={() => applyGameplayHorizontalAnchor(pos.id)}
                              className="rounded-lg border border-white/[0.08] bg-[#09090b] px-2 py-1 text-[10px] font-semibold text-zinc-300 hover:border-[#53fc18]/60 hover:bg-[#53fc18]/12 hover:text-[#53fc18] transition cursor-pointer"
                            >
                              {pos.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Card Moderno de Detecção de Câmera por IA */}
                  {layoutMode === 'split' && (
                    <div className="relative overflow-hidden rounded-xl border border-[#9146ff]/35 bg-gradient-to-br from-[#9146ff]/14 via-[#13111c] to-cyan-500/[0.07] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={cn(
                              'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#9146ff]/40 bg-[#9146ff]/20 text-[#d8b4fe] shadow-[0_0_18px_rgba(145,70,255,0.25)]',
                              isAiScanning && 'animate-pulse'
                            )}
                          >
                            <ScanFace className="h-4 w-4" />
                          </span>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-white">
                                Visão IA · Auto-Scanner de Webcam
                              </span>
                              {aiConfidencePct ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                                  <CheckCircle2 className="h-2.5 w-2.5" />
                                  {aiConfidencePct}%
                                </span>
                              ) : (
                                <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[9px] font-semibold text-zinc-400">
                                  Neural Face
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-zinc-400">
                              {aiStatus ||
                                'Localiza o rosto do streamer e aplica o quadro proporcional automaticamente.'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {/* Modo de proximidade da IA */}
                          <div className="inline-flex rounded-lg border border-white/10 bg-black/45 p-0.5 text-[10px]">
                            <button
                              type="button"
                              onClick={() => handleSelectAiZoomMode('frame')}
                              className={cn(
                                'rounded-md px-2 py-1 font-semibold transition cursor-pointer',
                                aiCamZoomMode === 'frame'
                                  ? 'bg-[#9146ff]/40 text-white'
                                  : 'text-zinc-400 hover:text-white'
                              )}
                            >
                              Webcam Completa
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectAiZoomMode('tight')}
                              className={cn(
                                'rounded-md px-2 py-1 font-semibold transition cursor-pointer',
                                aiCamZoomMode === 'tight'
                                  ? 'bg-[#9146ff]/40 text-white'
                                  : 'text-zinc-400 hover:text-white'
                              )}
                            >
                              Close Rosto
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={!isVideoReady || isAiScanning}
                            onClick={detectWebcamAutomatically}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#9146ff] to-[#7c3aed] px-3 py-1.5 text-xs font-bold text-white shadow-[0_6px_18px_rgba(145,70,255,0.35)] hover:brightness-110 disabled:opacity-50 transition cursor-pointer"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            {isAiScanning
                              ? 'Escaneando...'
                              : aiConfidencePct
                                ? 'Re-escanear Frame'
                                : 'Detectar com IA'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ABA 1.5: LEGENDAS DINÂMICAS POR IA (WHISPER NEURAL + GRAVAÇÃO MP4) */}
              {studioTab === 'captions' && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-emerald-400/20 bg-gradient-to-br from-emerald-500/[0.08] via-[#0E1513] to-[#121216] p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                          <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                          Legendas Virais Automáticas (IA)
                        </span>
                        <p className="mt-0.5 text-[11px] text-zinc-400">
                          Transcreve a fala do trecho selecionado em blocos curtos sincronizados e grava direto no MP4 final.
                        </p>
                      </div>

                      {captionsConfig.segments.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setCaptionsConfig((prev) => ({ ...prev, enabled: !prev.enabled }))
                          }
                          className={cn(
                            'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer',
                            captionsConfig.enabled
                              ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                              : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                          )}
                        >
                          {captionsConfig.enabled ? (
                            <>
                              <Eye className="h-3 w-3" />
                              Visíveis no vídeo
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3 w-3" />
                              Ocultas
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {/* Idioma + Qualidade + Botão Gerar IA */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-lg border border-white/10 bg-[#09090b] p-0.5">
                        {(
                          [
                            { id: 'pt', label: 'PT-BR' },
                            { id: 'en', label: 'EN' },
                            { id: 'es', label: 'ES' }
                          ] as const
                        ).map((lang) => (
                          <button
                            key={lang.id}
                            type="button"
                            onClick={() => setCaptionLang(lang.id)}
                            className={cn(
                              'rounded-md px-2 py-1 text-[11px] font-bold transition cursor-pointer',
                              captionLang === lang.id
                                ? 'bg-white/15 text-white'
                                : 'text-zinc-400 hover:text-white'
                            )}
                          >
                            {lang.label}
                          </button>
                        ))}
                      </div>

                      <div className="inline-flex rounded-lg border border-white/10 bg-[#09090b] p-0.5">
                        {(
                          [
                            { id: 'fast', label: 'Turbo' },
                            { id: 'accurate', label: 'Preciso' }
                          ] as const
                        ).map((q) => (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => setCaptionQuality(q.id)}
                            className={cn(
                              'rounded-md px-2 py-1 text-[11px] font-bold transition cursor-pointer',
                              captionQuality === q.id
                                ? 'bg-violet-500/30 text-violet-200'
                                : 'text-zinc-400 hover:text-white'
                            )}
                          >
                            {q.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        disabled={!isVideoReady || isGeneratingCaptions}
                        onClick={handleGenerateAiCaptions}
                        className="inline-flex flex-1 min-w-[200px] items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-zinc-950 shadow-[0_0_20px_rgba(16,185,129,0.25)] transition hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                      >
                        {isGeneratingCaptions ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Transcrevendo áudio com IA...
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3.5 w-3.5" />
                            {captionsConfig.segments.length > 0
                              ? 'Regerar Legendas com IA'
                              : 'Gerar Legendas Automáticas com IA'}
                          </>
                        )}
                      </button>
                    </div>

                    {captionProgress && (isGeneratingCaptions || captionProgress.phase === 'done') && (
                      <div className="space-y-1.5 rounded-lg border border-white/[0.06] bg-black/35 px-3 py-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-emerald-200">{captionProgress.message}</span>
                          <span className="font-mono text-emerald-400">
                            {captionProgress.percent}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            style={{ width: `${captionProgress.percent}%` }}
                            className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-violet-400 transition-all duration-300"
                          />
                        </div>
                      </div>
                    )}

                    {captionError && (
                      <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                        {captionError}
                      </div>
                    )}

                    {/* Estilo visual e tamanho/altura */}
                    <div className="space-y-2.5 border-t border-white/[0.06] pt-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-zinc-300">
                          Estilo das Legendas:
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCaptionsConfig((prev) => ({ ...prev, uppercase: !prev.uppercase }))
                          }
                          className={cn(
                            'rounded-md border px-2 py-0.5 text-[10px] font-bold transition cursor-pointer',
                            captionsConfig.uppercase
                              ? 'border-violet-400/40 bg-violet-500/20 text-violet-200'
                              : 'border-white/10 bg-zinc-900 text-zinc-400'
                          )}
                        >
                          CAIXA ALTA {captionsConfig.uppercase ? 'ON' : 'OFF'}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                        {CAPTION_STYLE_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              setCaptionsConfig((prev) => ({ ...prev, style: preset.id }))
                            }
                            className={cn(
                              'flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer',
                              captionsConfig.style === preset.id
                                ? 'border-emerald-400/60 bg-white/10 text-white shadow'
                                : 'border-white/[0.07] bg-[#09090b] text-zinc-400 hover:text-white'
                            )}
                          >
                            <span
                              className={cn(
                                'inline-block h-2.5 w-2.5 rounded-full',
                                preset.swatchClass
                              )}
                            />
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <label className="space-y-1 text-[11px] text-zinc-400">
                          <div className="flex items-center justify-between">
                            <span>Tamanho da Fonte</span>
                            <span className="font-mono text-zinc-200">
                              {captionsConfig.fontSize}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={28}
                            max={62}
                            step={1}
                            value={captionsConfig.fontSize}
                            onChange={(e) =>
                              setCaptionsConfig((prev) => ({
                                ...prev,
                                fontSize: Number(e.target.value)
                              }))
                            }
                            className="w-full cursor-pointer accent-emerald-400"
                          />
                        </label>

                        <label className="space-y-1 text-[11px] text-zinc-400">
                          <div className="flex items-center justify-between">
                            <span>Altura no Celular (ou arraste)</span>
                            <span className="font-mono text-zinc-200">
                              {Math.round(captionsConfig.y * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={12}
                            max={88}
                            step={1}
                            value={Math.round(captionsConfig.y * 100)}
                            onChange={(e) =>
                              setCaptionsConfig((prev) => ({
                                ...prev,
                                y: Number(e.target.value) / 100
                              }))
                            }
                            className="w-full cursor-pointer accent-emerald-400"
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Opção rápida: Colar fala manual + Lista editável de trechos */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#121216] p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleAddCaptionAtCurrentTime}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:border-emerald-400/40 hover:text-white transition cursor-pointer"
                        >
                          <Plus className="h-3 w-3 text-emerald-400" />
                          + Trecho em {formatPreciseClock(currentTime)}
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowManualCaptionBox((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-zinc-900/70 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:text-white transition cursor-pointer"
                        >
                          Colar fala manual
                        </button>
                      </div>

                      {captionsConfig.segments.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setCaptionsConfig((prev) => ({ ...prev, segments: [] }))
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-300 hover:text-rose-200 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          Limpar tudo
                        </button>
                      )}
                    </div>

                    {showManualCaptionBox && (
                      <div className="space-y-2 rounded-lg border border-white/[0.07] bg-[#09090b] p-2.5">
                        <textarea
                          rows={2}
                          value={manualCaptionScript}
                          onChange={(e) => setManualCaptionScript(e.target.value)}
                          placeholder="Digite ou cole o que o streamer falou e distribuímos automaticamente no tempo do corte..."
                          className="w-full rounded-md border border-white/10 bg-[#121216] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-emerald-400/50"
                        />
                        <button
                          type="button"
                          disabled={!manualCaptionScript.trim()}
                          onClick={handleApplyManualCaptionScript}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-violet-500 disabled:opacity-45 cursor-pointer"
                        >
                          Sincronizar fala no trecho selecionado
                        </button>
                      </div>
                    )}

                    {captionsConfig.segments.length > 0 ? (
                      <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1 [scrollbar-width:thin]">
                        {captionsConfig.segments.map((seg) => {
                          const isActiveNow =
                            currentTime >= seg.startSec - 0.05 && currentTime <= seg.endSec + 0.05;
                          return (
                            <div
                              key={seg.id}
                              className={cn(
                                'flex items-center gap-2 rounded-lg border px-2 py-1.5 transition',
                                isActiveNow
                                  ? 'border-emerald-400/50 bg-emerald-500/10'
                                  : 'border-white/[0.06] bg-[#09090b]'
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => seekToCaptionSegment(seg)}
                                title="Pular vídeo para este trecho"
                                className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                              >
                                {formatPreciseClock(seg.startSec)}
                              </button>

                              <input
                                type="text"
                                value={seg.text}
                                maxLength={80}
                                onFocus={() => seekToCaptionSegment(seg)}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setCaptionsConfig((prev) => ({
                                    ...prev,
                                    segments: prev.segments.map((s) =>
                                      s.id === seg.id ? { ...s, text: val } : s
                                    )
                                  }));
                                }}
                                className="min-w-0 flex-1 bg-transparent text-xs font-medium text-white outline-none"
                              />

                              <button
                                type="button"
                                onClick={() =>
                                  setCaptionsConfig((prev) => ({
                                    ...prev,
                                    segments: prev.segments.filter((s) => s.id !== seg.id)
                                  }))
                                }
                                title="Remover trecho"
                                className="shrink-0 rounded p-1 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="py-2 text-center text-[11px] text-zinc-500">
                        Clique em <strong className="text-emerald-300">Gerar Legendas Automáticas com IA</strong> acima para transcrever a voz do clipe sem custo.
                      </p>
                    )}
                  </div>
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
                    <div className="rounded-lg border border-dashed border-white/12 bg-[#121216] px-4 py-4 text-center text-xs text-zinc-400">
                      Clique em <strong className="text-white">Gancho no Topo</strong>,{' '}
                      <strong className="text-white">@Arroba do Canal</strong>,{' '}
                      <strong className="text-white">Texto Livre</strong> ou em uma{' '}
                      <strong className="text-emerald-300">Frase Fixa / Recente</strong> abaixo para jogar na tela 9:16 em 1 clique.
                    </div>
                  ) : null}

                  {/* Banco de Frases & #Tags Fixas / Recentes (1 clique, sem precisar digitar #) */}
                  <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#0B1110]/90 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                        <Pin className="h-3 w-3" />
                        Frases &amp; #Tags Fixas e Recentes
                      </span>
                      <span className="text-[10px] text-zinc-400">
                        Clique para inserir · <strong className="text-emerald-300">Sempre</strong> entra fixa em todo clipe
                      </span>
                    </div>

                    {/* Criar frase ou #tag sem precisar digitar '#' */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={90}
                        value={quickPhraseDraft}
                        onChange={(e) => setQuickPhraseDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveQuickPhrase(false);
                          }
                        }}
                        placeholder="Digite frase ou palavra sem # (ex: gaules ou SEGUE PRA MAIS)..."
                        className="h-8 min-w-[180px] flex-1 rounded-lg border border-white/10 bg-[#070B0A] px-2.5 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-emerald-400/50"
                      />
                      <button
                        type="button"
                        disabled={!quickPhraseDraft.trim()}
                        onClick={() => handleSaveQuickPhrase(true)}
                        title="Adiciona '#' automaticamente na(s) palavra(s), fixa e insere na tela"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/20 px-2.5 text-[11px] font-semibold text-violet-200 transition hover:bg-[#7C3AED] hover:text-white disabled:opacity-40 cursor-pointer"
                      >
                        <Hash className="h-3 w-3" />
                        +Tag sem #
                      </button>
                      <button
                        type="button"
                        disabled={!quickPhraseDraft.trim()}
                        onClick={() => handleSaveQuickPhrase(false)}
                        title="Salva como frase fixa e insere na tela 9:16"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25 hover:text-white disabled:opacity-40 cursor-pointer"
                      >
                        <Pin className="h-3 w-3" />
                        Fixar frase
                      </button>
                    </div>

                    {savedPhrases.length > 0 ? (
                      <div className="flex max-h-28 flex-wrap items-center gap-1.5 overflow-y-auto pt-0.5 [scrollbar-width:thin]">
                        {savedPhrases.map((phr) => (
                          <div
                            key={phr.id}
                            className={cn(
                              'group inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition',
                              phr.autoApplyOnOpen
                                ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-100'
                                : phr.pinned
                                  ? 'border-violet-400/35 bg-violet-500/15 text-violet-100'
                                  : 'border-white/[0.08] bg-[#121817] text-zinc-300 hover:border-white/20'
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => applySavedPhraseToCanvas(phr)}
                              title={`Inserir "${phr.text}" na tela 9:16`}
                              className="max-w-[175px] truncate font-medium hover:text-white cursor-pointer"
                            >
                              {phr.text}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setSavedPhrases((prev) =>
                                  saveScreenPhrasesList(
                                    prev.map((item) =>
                                      item.id === phr.id
                                        ? {
                                            ...item,
                                            pinned: !item.pinned,
                                            autoApplyOnOpen: !item.pinned
                                              ? item.autoApplyOnOpen
                                              : false
                                          }
                                        : item
                                    )
                                  )
                                )
                              }
                              title={
                                phr.pinned
                                  ? 'Fixada no topo (clique para desafixar)'
                                  : 'Recente (clique para deixar fixa)'
                              }
                              className={cn(
                                'rounded p-0.5 transition cursor-pointer',
                                phr.pinned
                                  ? 'text-violet-300 hover:text-white'
                                  : 'text-zinc-500 hover:text-violet-300'
                              )}
                            >
                              <Pin className="h-2.5 w-2.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setSavedPhrases((prev) =>
                                  saveScreenPhrasesList(
                                    prev.map((item) =>
                                      item.id === phr.id
                                        ? {
                                            ...item,
                                            pinned: true,
                                            autoApplyOnOpen: !item.autoApplyOnOpen
                                          }
                                        : item
                                    )
                                  )
                                )
                              }
                              title={
                                phr.autoApplyOnOpen
                                  ? 'Ativa automaticamente em todo clipe 9:16 (clique para desativar)'
                                  : 'Deixar essa frase já aplicada automaticamente ao abrir qualquer clipe 9:16'
                              }
                              className={cn(
                                'rounded px-1 py-0.2 text-[9px] font-semibold transition cursor-pointer',
                                phr.autoApplyOnOpen
                                  ? 'bg-emerald-400/25 text-emerald-200'
                                  : 'bg-white/[0.05] text-zinc-400 hover:text-emerald-300'
                              )}
                            >
                              Sempre
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setSavedPhrases((prev) =>
                                  saveScreenPhrasesList(prev.filter((item) => item.id !== phr.id))
                                )
                              }
                              title="Remover frase salva"
                              aria-label="Remover frase salva"
                              className="text-zinc-500 hover:text-rose-300 cursor-pointer"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-zinc-500">
                        Suas frases usadas recentemente no 9:16 aparecerão aqui automaticamente para reutilizar com 1 clique.
                      </p>
                    )}
                  </div>

                  {textItems.length > 0 && (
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

                              <div className="flex flex-wrap items-center gap-1">
                                <button
                                  type="button"
                                  title="Adiciona '#' automaticamente na última palavra sem precisar digitar '#'"
                                  onClick={() => {
                                    setSelectedTarget({ kind: 'text', id: activeText.id });
                                    setTextItems((prev) =>
                                      prev.map((it) => {
                                        if (it.id !== activeText.id) return it;
                                        const trimmed = it.text.trimEnd();
                                        if (!trimmed) return { ...it, text: '#' };
                                        const parts = trimmed.split(/(\s+)/);
                                        const last = parts[parts.length - 1];
                                        if (last && !last.startsWith('#') && !/^\s+$/.test(last)) {
                                          parts[parts.length - 1] = `#${last}`;
                                          return { ...it, text: `${parts.join('')} ` };
                                        }
                                        return {
                                          ...it,
                                          text: `${trimmed}${trimmed.endsWith('#') ? '' : ' #'}`
                                        };
                                      })
                                    );
                                  }}
                                  className="inline-flex items-center gap-0.5 rounded bg-violet-500/20 px-2 py-0.5 text-[10px] font-bold text-violet-200 hover:bg-[#7C3AED] hover:text-white transition cursor-pointer"
                                >
                                  <Hash className="h-2.5 w-2.5" />
                                  Tag
                                </button>

                                <button
                                  type="button"
                                  title="Fixar esta frase e estilo atual para reutilizar em 1 clique nos próximos clipes"
                                  onClick={() => {
                                    if (!activeText.text.trim()) return;
                                    setSavedPhrases((prev) =>
                                      upsertScreenPhraseFromItem(prev, activeText.text, {
                                        pin: true,
                                        sourceItem: activeText
                                      })
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/25 hover:text-white transition cursor-pointer"
                                >
                                  <Pin className="h-2.5 w-2.5" />
                                  Fixar
                                </button>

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

          {/* Coluna Direita Fixa: Prévia Smartphone 9:16 (NUNCA desce com a rolagem das configurações) */}
          <div className="flex shrink-0 flex-col items-center border-b border-white/[0.08] pb-3 md:h-full md:min-h-0 md:justify-between md:overflow-y-auto md:border-b-0 md:border-l md:border-white/[0.06] md:pb-0 md:pl-4 [scrollbar-width:none]">
            <div className="flex w-full flex-col items-center">
              <div className="mb-2 flex w-full max-w-[278px] items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  2. Prévia Fixa (9:16):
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

              {/* Moldura Smartphone sempre visível */}
              <div className="relative rounded-[28px] md:rounded-[32px] border-[3px] border-zinc-700/80 bg-[#050507] p-2 shadow-[0_20px_55px_rgba(0,0,0,0.9),0_0_38px_rgba(145,70,255,0.2)]">
                {/* Dynamic Island / Speaker */}
                <div className="pointer-events-none absolute top-3.5 left-1/2 z-20 h-3.5 w-16 md:w-20 -translate-x-1/2 rounded-full bg-black ring-1 ring-white/10" />

                <div className="relative aspect-[9/16] h-[27dvh] max-h-[445px] min-h-[185px] w-auto md:h-[calc(94dvh-318px)] md:min-h-[260px] md:max-w-[250px] overflow-hidden rounded-[20px] md:rounded-[23px] bg-black">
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
                <div className="mx-auto mt-1.5 h-1 w-20 rounded-full bg-zinc-700/70" />
              </div>
            </div>

            <div className="mt-2.5 md:mt-3 flex w-full max-w-[278px] shrink-0 flex-col gap-1.5">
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
                disabled
                aria-disabled="true"
                title="Publicação direta no Instagram Reels — Em breve"
                className="inline-flex w-full items-center justify-between rounded-xl border border-white/[0.08] bg-zinc-900/75 px-3.5 py-2.5 text-xs font-semibold text-zinc-500 opacity-80 cursor-not-allowed select-none"
              >
                <span className="inline-flex items-center gap-2">
                  <SiInstagram className="h-3.5 w-3.5 text-zinc-500" />
                  <span>Instagram Reels</span>
                </span>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Em breve
                </span>
              </button>

              <button
                type="button"
                disabled
                aria-disabled="true"
                title="Publicação direta no YouTube Shorts — Em breve"
                className="inline-flex w-full items-center justify-between rounded-xl border border-white/[0.08] bg-zinc-900/75 px-3.5 py-2.5 text-xs font-semibold text-zinc-500 opacity-80 cursor-not-allowed select-none"
              >
                <span className="inline-flex items-center gap-2">
                  <SiYoutube className="h-3.5 w-3.5 text-zinc-500" />
                  <span>YouTube Shorts</span>
                </span>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Em breve
                </span>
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
