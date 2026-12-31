import type { TimedCaptionSprite } from './integrations/types';

export type StudioTextStyle = 'pill' | 'outline' | 'neon' | 'watermark';
export type StudioTextAlign = 'left' | 'center' | 'right';
export type StudioLogoShape = 'original' | 'circle' | 'rounded';
export type StudioCaptionStyle = 'hormozi' | 'tiktok_pill' | 'kick_neon' | 'twitch_glow';

export interface StudioCaptionSegment {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export interface StudioCaptionsConfig {
  enabled: boolean;
  style: StudioCaptionStyle;
  /** Posição vertical normalizada no palco 9:16 (0.10 a 0.90) */
  y: number;
  /** Tamanho da fonte na referência 720x1280 (26 a 64) */
  fontSize: number;
  uppercase: boolean;
  segments: StudioCaptionSegment[];
}

export interface StudioTextItem {
  id: string;
  text: string;
  /** Posição horizontal normalizada (0.05 a 0.95) no palco 9:16 */
  x: number;
  /** Posição vertical normalizada (0.05 a 0.95) no palco 9:16 */
  y: number;
  /** Tamanho da fonte na referência 720x1280 (20 a 76) */
  fontSize: number;
  style: StudioTextStyle;
  textColor: string;
  bgColor: string;
  uppercase: boolean;
  align: StudioTextAlign;
}

export interface StudioLogoOverlay {
  dataUrl: string;
  fileName: string;
  naturalWidth: number;
  naturalHeight: number;
  /** Posição horizontal normalizada do centro (0.06 a 0.94) */
  x: number;
  /** Posição vertical normalizada do centro (0.06 a 0.94) */
  y: number;
  /** Largura relativa ao canvas 9:16 — estritamente restrita a proporção de logo/marca d'água (0.08 a 0.32) */
  scale: number;
  /** Opacidade (0.20 a 1.0) */
  opacity: number;
  shape: StudioLogoShape;
}

export interface OverlayHitBox {
  kind: 'text' | 'logo' | 'caption';
  id: string;
  /** Coordenadas normalizadas 0..1 da caixa delimitadora */
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MIN_LOGO_SCALE = 0.08;
export const MAX_LOGO_SCALE = 0.32;
export const MAX_LOGO_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
export const DEFAULT_LOGO_STORAGE_KEY = 'vr_studio_default_logo_v1';

const ALLOWED_LOGO_MIMES = new Set([
  'image/png',
  'image/webp',
  'image/svg+xml',
  'image/jpeg',
  'image/jpg'
]);

const ALLOWED_LOGO_EXTS = /\.(png|webp|svg|jpe?g)$/i;

export function clampLogoScale(scale: number): number {
  if (!Number.isFinite(scale)) return 0.18;
  return Math.max(MIN_LOGO_SCALE, Math.min(MAX_LOGO_SCALE, scale));
}

async function inspectFileMagicHeader(file: File): Promise<void> {
  const slice = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (slice.length < 4) {
    throw new Error('Arquivo de imagem vazio ou corrompido.');
  }
  // Bloqueia explicitamente GIF (47 49 46 38) e containers de vídeo MP4/MOV ('ftyp' nos bytes 4..7) ou WebM (1A 45 DF A3)
  const isGif =
    slice[0] === 0x47 && slice[1] === 0x49 && slice[2] === 0x46 && slice[3] === 0x38;
  if (isGif) {
    throw new Error(
      'GIFs não são permitidos nesta área. Envie apenas uma logo estática (PNG transparente, WebP, SVG ou JPG).'
    );
  }
  const isMp4 =
    slice.length >= 8 &&
    slice[4] === 0x66 &&
    slice[5] === 0x74 &&
    slice[6] === 0x79 &&
    slice[7] === 0x70;
  const isWebm =
    slice[0] === 0x1a && slice[1] === 0x45 && slice[2] === 0xdf && slice[3] === 0xa3;
  if (isMp4 || isWebm) {
    throw new Error('Vídeos não são permitidos. Este espaço é restrito a logo ou marca d’água.');
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível decodificar a imagem enviada.'));
    img.src = src;
  });
}

/**
 * Valida rigorosamente que o arquivo enviado seja uma Logo / Marca d'Água estática
 * (PNG, WebP, SVG ou JPG <= 2 MB, sem proporção extrema de papel de parede/banner)
 * e otimiza para PNG RGBA até 512px mantendo transparência e nitidez.
 */
export async function validateAndNormalizeLogoFile(file: File): Promise<{
  dataUrl: string;
  fileName: string;
  width: number;
  height: number;
  imageElement: HTMLImageElement;
}> {
  if (!ALLOWED_LOGO_MIMES.has(file.type.toLowerCase()) || !ALLOWED_LOGO_EXTS.test(file.name)) {
    throw new Error(
      'Formato restrito: envie apenas uma Logo ou Marca d’Água em PNG (recomendado), WebP, SVG ou JPG.'
    );
  }

  if (file.size > MAX_LOGO_FILE_BYTES) {
    throw new Error(
      'Arquivo muito grande para uma logo (máximo 2 MB). Envie apenas o ícone/logo da sua página.'
    );
  }

  await inspectFileMagicHeader(file);

  const objectUrl = URL.createObjectURL(file);
  try {
    const decoded = await loadImageElement(objectUrl);
    const nw = decoded.naturalWidth || decoded.width || 256;
    const nh = decoded.naturalHeight || decoded.height || 256;

    if (nw < 16 || nh < 16) {
      throw new Error('A logo precisa ter pelo menos 16×16 pixels.');
    }

    const ratio = nw / nh;
    if (ratio > 4.2 || ratio < 0.24) {
      throw new Error(
        'Proporção inválida para logo/marca d’água (evite faixas ou capturas de tela inteiras; use um ícone ou logo até 4:1).'
      );
    }

    const maxDim = 512;
    const factor = Math.min(1, maxDim / Math.max(nw, nh));
    const targetW = Math.max(16, Math.round(nw * factor));
    const targetH = Math.max(16, Math.round(nh * factor));

    const off = document.createElement('canvas');
    off.width = targetW;
    off.height = targetH;
    const ctx = off.getContext('2d');
    if (!ctx) {
      throw new Error('Não foi possível processar a logo no navegador.');
    }
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(decoded, 0, 0, targetW, targetH);

    const normalizedDataUrl = off.toDataURL('image/png');
    const finalImg = await loadImageElement(normalizedDataUrl);

    return {
      dataUrl: normalizedDataUrl,
      fileName: file.name,
      width: targetW,
      height: targetH,
      imageElement: finalImg
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function loadLogoImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement | null> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  try {
    return await loadImageElement(dataUrl);
  } catch {
    return null;
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidthPx: number
): string[] {
  const paragraphs = rawText.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidthPx || !current) {
        current = test;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  return lines.slice(0, 5);
}

export interface ActiveDynamicCaptionRender {
  text: string;
  style: StudioCaptionStyle;
  y: number;
  fontSize: number;
  uppercase: boolean;
}

export function drawDynamicCaptionBlock(
  ctx: CanvasRenderingContext2D,
  cw: number,
  ch: number,
  caption: ActiveDynamicCaptionRender
): { boxLeft: number; boxTop: number; blockW: number; blockH: number } | null {
  const rawContent = caption.uppercase ? caption.text.toUpperCase() : caption.text;
  if (!rawContent.trim()) return null;

  const scaleFactor = cw / 720;
  const pxSize = Math.round(Math.max(22, Math.min(72, caption.fontSize)) * scaleFactor);
  ctx.save();
  ctx.font = `900 ${pxSize}px "Montserrat", "Inter", "Arial Black", system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  const maxTextW = cw * 0.84;
  const lines = wrapTextLines(ctx, rawContent, maxTextW).slice(0, 3);
  if (lines.length === 0) {
    ctx.restore();
    return null;
  }

  const lineHeight = Math.round(pxSize * 1.24);
  const lineWidths = lines.map((line) => ctx.measureText(line).width);
  const maxLineW = Math.max(...lineWidths, pxSize);
  const isPill = caption.style === 'tiktok_pill' || caption.style === 'twitch_glow';
  const padX = Math.round(pxSize * (isPill ? 0.46 : 0.34));
  const padY = Math.round(pxSize * (isPill ? 0.26 : 0.22));

  const totalTextH = lines.length * lineHeight;
  const blockW = maxLineW + padX * 2;
  const blockH = totalTextH + padY * 2;

  const centerX = cw / 2;
  const clampedY = Math.max(0.08, Math.min(0.92, caption.y));
  const centerY = clampedY * ch;
  const boxLeft = centerX - blockW / 2;
  const boxTop = centerY - blockH / 2;

  if (isPill) {
    ctx.save();
    ctx.shadowColor =
      caption.style === 'twitch_glow' ? 'rgba(124, 58, 237, 0.55)' : 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 16 * scaleFactor;
    ctx.shadowOffsetY = 4 * scaleFactor;
    ctx.fillStyle = caption.style === 'twitch_glow' ? '#7c3aed' : '#ffffff';

    for (let i = 0; i < lines.length; i += 1) {
      const lw = lineWidths[i] + padX * 2;
      const lh = lineHeight + padY * 0.86;
      const ly = boxTop + padY + i * lineHeight + lineHeight / 2 - lh / 2;
      const lx = centerX - lw / 2;
      drawRoundedRectPath(ctx, lx, ly, lw, lh, Math.min(18 * scaleFactor, lh * 0.36));
      ctx.fill();
    }
    ctx.restore();
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const ly = boxTop + padY + i * lineHeight + lineHeight / 2;

    if (caption.style === 'hormozi') {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
      ctx.shadowBlur = 12 * scaleFactor;
      ctx.shadowOffsetY = 4 * scaleFactor;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = Math.max(4, pxSize * 0.24);
      ctx.strokeStyle = '#000000';
      ctx.strokeText(line, centerX, ly);
      ctx.restore();

      ctx.fillStyle = '#facc15';
      ctx.fillText(line, centerX, ly);
    } else if (caption.style === 'kick_neon') {
      ctx.save();
      ctx.shadowColor = 'rgba(83, 252, 24, 0.68)';
      ctx.shadowBlur = 18 * scaleFactor;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = Math.max(4, pxSize * 0.22);
      ctx.strokeStyle = '#050908';
      ctx.strokeText(line, centerX, ly);
      ctx.restore();

      ctx.fillStyle = '#53fc18';
      ctx.fillText(line, centerX, ly);
    } else {
      ctx.fillStyle = caption.style === 'twitch_glow' ? '#ffffff' : '#09090b';
      ctx.fillText(line, centerX, ly);
    }
  }

  ctx.restore();
  return { boxLeft, boxTop, blockW, blockH };
}

export interface DrawOverlaysOptions {
  texts: StudioTextItem[];
  logo: StudioLogoOverlay | null;
  logoImage: HTMLImageElement | null;
  /** Legenda dinâmica ativa no frame atual do vídeo (renderizada ao vivo no preview 9:16) */
  activeCaption?: ActiveDynamicCaptionRender | null;
  /** Desenha a marca d'água escrita translúcida "Viral Radar" no preview ao vivo (no MP4 final o FFmpeg aplica o PNG oficial uma única vez) */
  showSystemWatermark?: boolean;
  /** Guias visuais exibidas apenas no preview do editor, nunca na exportação PNG/MP4 */
  editorGuides?: {
    selectedTarget: { kind: 'text' | 'logo' | 'caption'; id: string } | null;
    showSafeZones: boolean;
    snapX: boolean;
    snapYSplit: boolean;
  };
}

/**
 * Desenha logo restrita + textos livres sobre um contexto 9:16 (qualquer resolução 9:16, escalando a partir de 720x1280)
 * e retorna as caixas de clique/arraste normalizadas (0..1).
 */
export function drawStudioOverlays(
  ctx: CanvasRenderingContext2D,
  cw: number,
  ch: number,
  options: DrawOverlaysOptions
): OverlayHitBox[] {
  const scaleFactor = cw / 720;
  const hitBoxes: OverlayHitBox[] = [];

  // 1. Guias de Zona Segura TikTok / Reels / Shorts (somente no preview)
  if (options.editorGuides?.showSafeZones) {
    ctx.save();
    ctx.fillStyle = 'rgba(244, 63, 94, 0.14)';
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.55)';
    ctx.lineWidth = Math.max(1, 1.5 * scaleFactor);
    ctx.setLineDash([6 * scaleFactor, 4 * scaleFactor]);

    // Topo (status / busca)
    const topH = ch * 0.08;
    ctx.fillRect(0, 0, cw, topH);
    ctx.beginPath();
    ctx.moveTo(0, topH);
    ctx.lineTo(cw, topH);
    ctx.stroke();

    // Lateral direita (botões Like / Comentários / Compartilhar)
    const rightW = cw * 0.17;
    const rightY = ch * 0.36;
    const rightH = ch * 0.44;
    ctx.fillRect(cw - rightW, rightY, rightW, rightH);
    ctx.strokeRect(cw - rightW, rightY, rightW, rightH);

    // Base inferior (descrição / música)
    const bottomH = ch * 0.2;
    ctx.fillRect(0, ch - bottomH, cw, bottomH);
    ctx.beginPath();
    ctx.moveTo(0, ch - bottomH);
    ctx.lineTo(cw, ch - bottomH);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = `700 ${Math.round(16 * scaleFactor)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('ZONA DA LEGENDA (EVITE TEXTO AQUI)', 18 * scaleFactor, ch - bottomH + 26 * scaleFactor);
    ctx.restore();
  }

  // 2. Logo / Marca d'Água restrita (1 camada, tamanho limitado entre 8% e 32%)
  if (options.logo && options.logoImage) {
    const logo = options.logo;
    const clampedScale = clampLogoScale(logo.scale);
    const drawW = cw * clampedScale;
    const aspect =
      (options.logoImage.naturalHeight || logo.naturalHeight || 1) /
      (options.logoImage.naturalWidth || logo.naturalWidth || 1);
    const drawH =
      logo.shape === 'circle' ? drawW : Math.min(ch * 0.32, Math.max(24 * scaleFactor, drawW * aspect));

    const left = logo.x * cw - drawW / 2;
    const top = logo.y * ch - drawH / 2;

    ctx.save();
    ctx.globalAlpha = Math.max(0.2, Math.min(1, logo.opacity));

    if (logo.shape === 'circle') {
      const r = drawW / 2;
      ctx.beginPath();
      ctx.arc(left + r, top + r, r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(options.logoImage, left, top, drawW, drawW);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = Math.max(0.2, Math.min(1, logo.opacity));
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = Math.max(1.5, 2.5 * scaleFactor);
      ctx.beginPath();
      ctx.arc(left + r, top + r, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (logo.shape === 'rounded') {
      drawRoundedRectPath(ctx, left, top, drawW, drawH, Math.min(drawW, drawH) * 0.22);
      ctx.clip();
      ctx.drawImage(options.logoImage, left, top, drawW, drawH);
    } else {
      ctx.drawImage(options.logoImage, left, top, drawW, drawH);
    }
    ctx.restore();

    hitBoxes.push({
      kind: 'logo',
      id: 'brand-logo',
      x: left / cw,
      y: top / ch,
      w: drawW / cw,
      h: drawH / ch
    });
  }

  // 3. Camadas de Texto Livre
  for (const item of options.texts) {
    const rawContent = item.uppercase ? item.text.toUpperCase() : item.text;
    if (!rawContent.trim()) continue;

    ctx.save();
    const pxSize = Math.round(Math.max(18, Math.min(84, item.fontSize)) * scaleFactor);
    const weight = item.style === 'watermark' ? 700 : 900;
    const fontFamily =
      item.style === 'outline'
        ? '"Montserrat", "Arial Black", "Impact", system-ui, sans-serif'
        : '"Inter", "Montserrat", system-ui, -apple-system, sans-serif';
    ctx.font = `${weight} ${pxSize}px ${fontFamily}`;
    ctx.textBaseline = 'middle';

    const maxTextW = cw * 0.88;
    const lines = wrapTextLines(ctx, rawContent, maxTextW);
    if (lines.length === 0) {
      ctx.restore();
      continue;
    }

    const lineHeight = Math.round(pxSize * 1.24);
    const lineWidths = lines.map((line) => ctx.measureText(line).width);
    const maxLineW = Math.max(...lineWidths, pxSize);
    const padX =
      item.style === 'pill'
        ? Math.round(pxSize * 0.48)
        : item.style === 'watermark'
          ? Math.round(pxSize * 0.42)
          : Math.round(pxSize * 0.22);
    const padY =
      item.style === 'pill' || item.style === 'watermark'
        ? Math.round(pxSize * 0.26)
        : Math.round(pxSize * 0.14);

    const totalTextH = lines.length * lineHeight;
    const blockW = maxLineW + padX * 2;
    const blockH = totalTextH + padY * 2;

    const centerX = item.x * cw;
    const centerY = item.y * ch;
    const boxLeft = centerX - blockW / 2;
    const boxTop = centerY - blockH / 2;

    if (item.style === 'pill') {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 14 * scaleFactor;
      ctx.shadowOffsetY = 4 * scaleFactor;
      ctx.fillStyle = item.bgColor || '#ffffff';

      for (let i = 0; i < lines.length; i += 1) {
        const lw = lineWidths[i] + padX * 2;
        const lh = lineHeight + padY * 0.9;
        const ly = boxTop + padY + i * lineHeight + lineHeight / 2 - lh / 2;
        let lx = centerX - lw / 2;
        if (item.align === 'left') lx = boxLeft;
        if (item.align === 'right') lx = boxLeft + blockW - lw;

        drawRoundedRectPath(ctx, lx, ly, lw, lh, Math.min(18 * scaleFactor, lh * 0.36));
        ctx.fill();
      }
      ctx.restore();
    } else if (item.style === 'watermark') {
      ctx.save();
      ctx.fillStyle = 'rgba(9, 9, 11, 0.68)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = Math.max(1, 1.5 * scaleFactor);
      drawRoundedRectPath(ctx, boxLeft, boxTop, blockW, blockH, blockH / 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const ly = boxTop + padY + i * lineHeight + lineHeight / 2;
      let tx = centerX;
      ctx.textAlign = 'center';
      if (item.align === 'left') {
        ctx.textAlign = 'left';
        tx = boxLeft + padX;
      } else if (item.align === 'right') {
        ctx.textAlign = 'right';
        tx = boxLeft + blockW - padX;
      }

      if (item.style === 'outline') {
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = 10 * scaleFactor;
        ctx.shadowOffsetY = 3 * scaleFactor;
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.lineWidth = Math.max(3, pxSize * 0.22);
        ctx.strokeStyle = item.bgColor || '#000000';
        ctx.strokeText(line, tx, ly);
        ctx.restore();

        ctx.fillStyle = item.textColor || '#ffffff';
        ctx.fillText(line, tx, ly);
      } else if (item.style === 'neon') {
        ctx.save();
        ctx.shadowColor = item.bgColor || '#9146ff';
        ctx.shadowBlur = 22 * scaleFactor;
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(2.5, pxSize * 0.14);
        ctx.strokeStyle = item.bgColor || '#9146ff';
        ctx.strokeText(line, tx, ly);
        ctx.fillStyle = item.textColor || '#ffffff';
        ctx.fillText(line, tx, ly);
        ctx.restore();
      } else {
        ctx.fillStyle = item.textColor || (item.style === 'pill' ? '#09090b' : '#ffffff');
        ctx.fillText(line, tx, ly);
      }
    }

    ctx.restore();

    hitBoxes.push({
      kind: 'text',
      id: item.id,
      x: boxLeft / cw,
      y: boxTop / ch,
      w: blockW / cw,
      h: blockH / ch
    });
  }

  // 3.5. Legenda Dinâmica por IA ativa no segundo atual (arrastável na vertical)
  if (options.activeCaption && options.activeCaption.text.trim()) {
    const capBounds = drawDynamicCaptionBlock(ctx, cw, ch, options.activeCaption);
    if (capBounds) {
      hitBoxes.push({
        kind: 'caption',
        id: 'dynamic-caption',
        x: capBounds.boxLeft / cw,
        y: capBounds.boxTop / ch,
        w: capBounds.blockW / cw,
        h: capBounds.blockH / ch
      });
    }
  }

  // 4. Marca d'água escrita translúcida oficial do Viral Radar (somente no preview; no MP4 final o servidor grava via FFmpeg)
  if (options.showSystemWatermark) {
    ctx.save();
    ctx.font = `700 ${Math.round(21 * scaleFactor)}px "Inter", system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.18)';
    ctx.shadowBlur = 4 * scaleFactor;
    ctx.shadowOffsetY = 1 * scaleFactor;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.29)';
    ctx.fillText('Viral Radar', 28 * scaleFactor, 474 * scaleFactor);
    ctx.restore();
  }

  // 5. Anel de seleção e linhas magnéticas de alinhamento (somente no preview)
  if (options.editorGuides) {
    const { selectedTarget, snapX, snapYSplit } = options.editorGuides;

    if (snapX) {
      ctx.save();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
      ctx.lineWidth = Math.max(1, 1.5 * scaleFactor);
      ctx.setLineDash([5 * scaleFactor, 4 * scaleFactor]);
      ctx.beginPath();
      ctx.moveTo(cw / 2, 0);
      ctx.lineTo(cw / 2, ch);
      ctx.stroke();
      ctx.restore();
    }

    if (snapYSplit) {
      ctx.save();
      ctx.strokeStyle = 'rgba(83, 252, 24, 0.85)';
      ctx.lineWidth = Math.max(1, 1.5 * scaleFactor);
      ctx.setLineDash([5 * scaleFactor, 4 * scaleFactor]);
      ctx.beginPath();
      ctx.moveTo(0, ch * 0.35);
      ctx.lineTo(cw, ch * 0.35);
      ctx.stroke();
      ctx.restore();
    }

    if (selectedTarget) {
      const box = hitBoxes.find(
        (b) => b.kind === selectedTarget.kind && b.id === selectedTarget.id
      );
      if (box) {
        const pad = 6 * scaleFactor;
        ctx.save();
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = Math.max(1.5, 2 * scaleFactor);
        ctx.setLineDash([6 * scaleFactor, 4 * scaleFactor]);
        drawRoundedRectPath(
          ctx,
          box.x * cw - pad,
          box.y * ch - pad,
          box.w * cw + pad * 2,
          box.h * ch + pad * 2,
          10 * scaleFactor
        );
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  return hitBoxes;
}

/**
 * Gera o PNG 720x1280 transparente (sem guias de editor) pronto para ser mesclado pelo FFmpeg no servidor.
 * Retorna null quando não há nenhum texto ativo nem logo adicionada.
 */
export function exportCleanOverlayPngDataUrl(
  texts: StudioTextItem[],
  logo: StudioLogoOverlay | null,
  logoImage: HTMLImageElement | null
): string | null {
  const hasVisibleText = texts.some((t) => t.text.trim().length > 0);
  const hasVisibleLogo = Boolean(logo && logoImage);
  if (!hasVisibleText && !hasVisibleLogo) {
    return null;
  }

  const offscreen = document.createElement('canvas');
  offscreen.width = 720;
  offscreen.height = 1280;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 720, 1280);
  drawStudioOverlays(ctx, 720, 1280, {
    texts,
    logo,
    logoImage
  });

  return offscreen.toDataURL('image/png');
}

export const MAX_TIMED_CAPTION_SPRITES = 40;

/**
 * Rasteriza cada trecho de legenda dinâmica em um sprite PNG RGBA recortado (com margem para sombra/glow),
 * ajustando os tempos `startSec`/`endSec` relativamente ao início do corte (`trimStartSec`) para gravação exata no FFmpeg.
 */
export function exportTimedCaptionSprites(
  config: StudioCaptionsConfig,
  trimStartSec: number,
  trimEndSec: number
): TimedCaptionSprite[] {
  if (
    typeof document === 'undefined' ||
    !config.enabled ||
    !Array.isArray(config.segments) ||
    config.segments.length === 0
  ) {
    return [];
  }

  const effectiveTrimStart =
    Number.isFinite(trimStartSec) && trimStartSec > 0.05 ? trimStartSec : 0;
  const hasTrimEnd =
    Number.isFinite(trimEndSec) && trimEndSec > effectiveTrimStart + 0.5;

  const scratch = document.createElement('canvas');
  scratch.width = 720;
  scratch.height = 1280;
  const scratchCtx = scratch.getContext('2d');
  if (!scratchCtx) return [];

  const cropCanvas = document.createElement('canvas');
  const cropCtx = cropCanvas.getContext('2d');
  if (!cropCtx) return [];

  const sprites: TimedCaptionSprite[] = [];
  const bleed = 22;

  for (const seg of config.segments) {
    if (sprites.length >= MAX_TIMED_CAPTION_SPRITES) break;
    const text = String(seg.text || '').trim();
    if (!text) continue;

    const absStart = Math.max(effectiveTrimStart, Number(seg.startSec) || 0);
    const absEnd = hasTrimEnd
      ? Math.min(trimEndSec, Number(seg.endSec) || 0)
      : Number(seg.endSec) || 0;
    if (absEnd <= absStart + 0.12) continue;

    scratchCtx.clearRect(0, 0, 720, 1280);
    const bounds = drawDynamicCaptionBlock(scratchCtx, 720, 1280, {
      text,
      style: config.style,
      y: config.y,
      fontSize: config.fontSize,
      uppercase: config.uppercase
    });
    if (!bounds) continue;

    const cropX = Math.max(0, Math.floor(bounds.boxLeft - bleed));
    const cropY = Math.max(0, Math.floor(bounds.boxTop - bleed));
    const rawW = Math.min(720 - cropX, Math.ceil(bounds.blockW + bleed * 2));
    const rawH = Math.min(1280 - cropY, Math.ceil(bounds.blockH + bleed * 2));
    const cropW = Math.max(16, rawW % 2 === 0 ? rawW : Math.min(720 - cropX, rawW + 1));
    const cropH = Math.max(16, rawH % 2 === 0 ? rawH : Math.min(1280 - cropY, rawH + 1));

    cropCanvas.width = cropW;
    cropCanvas.height = cropH;
    cropCtx.clearRect(0, 0, cropW, cropH);
    cropCtx.drawImage(scratch, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    const relStart = Math.round((absStart - effectiveTrimStart) * 1000) / 1000;
    const relEnd = Math.round((absEnd - effectiveTrimStart) * 1000) / 1000;

    sprites.push({
      startSec: relStart,
      endSec: relEnd,
      x: cropX,
      y: cropY,
      pngDataUrl: cropCanvas.toDataURL('image/png')
    });
  }

  return sprites;
}
