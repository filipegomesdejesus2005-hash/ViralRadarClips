import type { StudioCaptionSegment } from './studio9x16Overlay';

export type CaptionModelQuality = 'fast' | 'accurate';
export type CaptionLanguage = 'pt' | 'en' | 'es';

export interface CaptionGenerationProgress {
  phase: 'checking_cloud' | 'extracting_audio' | 'loading_model' | 'transcribing' | 'done';
  percent: number;
  message: string;
}

interface RawWordChunk {
  text: string;
  timestamp: [number, number | null];
}

/**
 * Agrupa palavras ou trechos do Whisper em blocos curtos e dinâmicos (2 a 4 palavras por batida, ~1.1s a 2.4s),
 * no padrão de retenção de cortes virais (Hormozi / CapCut / TikTok).
 */
export function groupWhisperChunksIntoViralSegments(
  chunks: RawWordChunk[],
  offsetSec = 0,
  maxEndSec?: number
): StudioCaptionSegment[] {
  const cleaned: Array<{ word: string; start: number; end: number }> = [];

  for (let i = 0; i < chunks.length; i += 1) {
    const rawText = String(chunks[i]?.text || '').trim();
    if (!rawText) continue;
    const rawStart = Number(chunks[i]?.timestamp?.[0]);
    const rawEnd = chunks[i]?.timestamp?.[1];
    const start = Number.isFinite(rawStart) && rawStart >= 0 ? rawStart : i * 0.45;
    const fallbackNextStart =
      i + 1 < chunks.length && Number.isFinite(Number(chunks[i + 1]?.timestamp?.[0]))
        ? Number(chunks[i + 1].timestamp[0])
        : start + 0.55;
    const end =
      rawEnd != null && Number.isFinite(Number(rawEnd)) && Number(rawEnd) > start
        ? Number(rawEnd)
        : Math.max(start + 0.28, fallbackNextStart);

    // Se o chunk vier com frase longa (> 5 palavras), fatia proporcionalmente
    const tokens = rawText.split(/\s+/).filter(Boolean);
    if (tokens.length > 5) {
      const dur = Math.max(0.4, end - start);
      const step = dur / tokens.length;
      for (let t = 0; t < tokens.length; t += 1) {
        cleaned.push({
          word: tokens[t],
          start: start + t * step,
          end: start + (t + 1) * step
        });
      }
    } else {
      cleaned.push({ word: rawText, start, end });
    }
  }

  if (cleaned.length === 0) return [];

  const segments: StudioCaptionSegment[] = [];
  let bucket: typeof cleaned = [];

  const flushBucket = () => {
    if (bucket.length === 0) return;
    const text = bucket
      .map((w) => w.word)
      .join(' ')
      .replace(/\s+([,.!?])/g, '$1')
      .trim();
    if (!text) {
      bucket = [];
      return;
    }
    let absStart = Math.round((bucket[0].start + offsetSec) * 100) / 100;
    let absEnd = Math.round((bucket[bucket.length - 1].end + offsetSec) * 100) / 100;
    if (absEnd < absStart + 0.35) {
      absEnd = Math.round((absStart + 0.45) * 100) / 100;
    }
    if (maxEndSec && maxEndSec > offsetSec) {
      absStart = Math.min(absStart, Math.max(offsetSec, maxEndSec - 0.3));
      absEnd = Math.min(maxEndSec, Math.max(absStart + 0.25, absEnd));
    }
    segments.push({
      id: `cap_${Date.now().toString(36)}_${segments.length}_${Math.random().toString(36).slice(2, 5)}`,
      startSec: absStart,
      endSec: absEnd,
      text
    });
    bucket = [];
  };

  for (const item of cleaned) {
    if (bucket.length > 0) {
      const gap = item.start - bucket[bucket.length - 1].end;
      const span = item.end - bucket[0].start;
      const currentWordCount = bucket
        .map((b) => b.word)
        .join(' ')
        .split(/\s+/).length;
      const prevEndsSentence = /[.!?]$/.test(bucket[bucket.length - 1].word);

      if (gap > 0.55 || span > 2.35 || currentWordCount >= 4 || prevEndsSentence) {
        flushBucket();
      }
    }
    bucket.push(item);
  }
  flushBucket();

  // Evita sobreposição entre segmentos consecutivos
  for (let i = 0; i < segments.length - 1; i += 1) {
    if (segments[i].endSec > segments[i + 1].startSec) {
      segments[i].endSec = Math.max(
        segments[i].startSec + 0.2,
        Math.round((segments[i + 1].startSec - 0.02) * 100) / 100
      );
    }
  }

  return segments;
}

/**
 * Distribui texto digitado/colado manualmente em blocos curtos sincronizados ao longo do trecho selecionado.
 */
export function buildAutoTimedSegmentsFromScript(
  rawScript: string,
  startSec: number,
  endSec: number
): StudioCaptionSegment[] {
  const cleanText = rawScript.replace(/\r\n/g, '\n').trim();
  if (!cleanText) return [];

  // Divide por linhas ou grupos de até 4 palavras
  const explicitLines = cleanText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const beats: string[] = [];
  for (const line of explicitLines) {
    const words = line.split(/\s+/).filter(Boolean);
    if (words.length <= 5) {
      beats.push(words.join(' '));
    } else {
      for (let i = 0; i < words.length; i += 4) {
        beats.push(words.slice(i, i + 4).join(' '));
      }
    }
  }

  if (beats.length === 0) return [];
  const safeStart = Math.max(0, startSec);
  const totalDur = Math.max(1.2, endSec > safeStart + 0.4 ? endSec - safeStart : beats.length * 1.6);
  const totalChars = beats.reduce((acc, b) => acc + Math.max(3, b.length), 0);

  let cursor = safeStart;
  return beats.map((beat, idx) => {
    const weight = Math.max(3, beat.length) / totalChars;
    const segDur = Math.max(0.5, totalDur * weight);
    const s = Math.round(cursor * 100) / 100;
    const e =
      idx === beats.length - 1
        ? Math.round((safeStart + totalDur) * 100) / 100
        : Math.round((cursor + segDur - 0.03) * 100) / 100;
    cursor += segDur;
    return {
      id: `cap_m_${Date.now().toString(36)}_${idx}`,
      startSec: s,
      endSec: Math.max(s + 0.25, e),
      text: beat
    };
  });
}

async function extractMono16kHzAudioFromUrl(
  audioSourceUrl: string,
  trimStartSec: number,
  trimEndSec: number
): Promise<{ pcm: Float32Array; effectiveStartSec: number; effectiveEndSec: number }> {
  const res = await fetch(audioSourceUrl);
  if (!res.ok) {
    throw new Error('Não foi possível baixar o áudio do clipe para transcrição.');
  }
  const arrayBuf = await res.arrayBuffer();

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const decodeCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
  } finally {
    void decodeCtx.close().catch(() => {});
  }

  const totalDur = decoded.duration;
  const startSec = Math.max(0, Math.min(totalDur - 0.2, trimStartSec || 0));
  const endSec =
    trimEndSec > startSec + 0.3 ? Math.min(totalDur, trimEndSec) : totalDur;
  const sliceDur = Math.max(0.3, Math.min(120, endSec - startSec));

  const targetRate = 16000;
  const frameCount = Math.max(1600, Math.ceil(sliceDur * targetRate));
  const offline = new OfflineAudioContext(1, frameCount, targetRate);
  const srcNode = offline.createBufferSource();
  srcNode.buffer = decoded;
  srcNode.connect(offline.destination);
  srcNode.start(0, startSec, sliceDur);

  const rendered = await offline.startRendering();
  const channelData = rendered.getChannelData(0);
  // Copia para um Float32Array transferível ao Web Worker
  const pcm = new Float32Array(channelData.length);
  pcm.set(channelData);

  return {
    pcm,
    effectiveStartSec: startSec,
    effectiveEndSec: startSec + sliceDur
  };
}

let sharedWhisperWorker: Worker | null = null;

function getOrCreateWhisperWorker(): Worker {
  if (sharedWhisperWorker) return sharedWhisperWorker;

  const workerCode = `
    let cachedPipeline = null;
    let cachedModelId = null;

    self.onmessage = async (event) => {
      const { id, pcm, language, modelId } = event.data;
      try {
        self.postMessage({ id, type: 'progress', phase: 'loading_model', percent: 18, message: 'Carregando motor neural Whisper IA...' });
        const transformers = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.2');
        transformers.env.allowLocalModels = false;

        if (!cachedPipeline || cachedModelId !== modelId) {
          let hasWebGpu = false;
          try {
            if (self.navigator && self.navigator.gpu) {
              const adapter = await self.navigator.gpu.requestAdapter();
              hasWebGpu = Boolean(adapter);
            }
          } catch {}

          cachedPipeline = await transformers.pipeline(
            'automatic-speech-recognition',
            modelId,
            {
              dtype: hasWebGpu ? 'fp32' : 'q8',
              device: hasWebGpu ? 'webgpu' : 'wasm',
              progress_callback: (info) => {
                if (info && typeof info.progress === 'number') {
                  const pct = Math.min(62, Math.max(18, Math.round(18 + info.progress * 0.44)));
                  self.postMessage({
                    id,
                    type: 'progress',
                    phase: 'loading_model',
                    percent: pct,
                    message: 'Preparando modelo de voz IA (' + Math.round(info.progress) + '%)...'
                  });
                }
              }
            }
          );
          cachedModelId = modelId;
        }

        self.postMessage({ id, type: 'progress', phase: 'transcribing', percent: 70, message: 'Transcrevendo fala do streamer e sincronizando tempos...' });

        const output = await cachedPipeline(pcm, {
          language: language || 'pt',
          task: 'transcribe',
          return_timestamps: 'word',
          chunk_length_s: 24,
          stride_length_s: 4
        });

        self.postMessage({ id, type: 'done', output });
      } catch (err) {
        self.postMessage({
          id,
          type: 'error',
          error: err && err.message ? err.message : 'Falha ao executar transcrição neural no navegador.'
        });
      }
    };
  `;

  const blob = new Blob([workerCode], { type: 'application/javascript' });
  const url = URL.createObjectURL(blob);
  sharedWhisperWorker = new Worker(url, { type: 'module' });
  return sharedWhisperWorker;
}

/**
 * Gera legendas automáticas sincronizadas usando:
 * 1) Cloud Whisper Turbo (/api/integrations/captions/transcribe) quando GROQ_API_KEY / OPENAI_API_KEY estiver configurada no servidor;
 * 2) Whisper Neural 100% gratuito no navegador (Web Worker WebGPU/WASM) sem chave paga e sem pesar a Vercel.
 */
export async function generateAutoCaptionsForClip(params: {
  clipId: string;
  platform: 'twitch' | 'kick';
  clipVideoUrl?: string;
  streamProxyUrl: string;
  trimStartSec: number;
  trimEndSec: number;
  language: CaptionLanguage;
  quality: CaptionModelQuality;
  onProgress?: (p: CaptionGenerationProgress) => void;
}): Promise<{
  engine: 'cloud' | 'browser_neural';
  segments: StudioCaptionSegment[];
}> {
  const {
    clipId,
    platform,
    clipVideoUrl,
    streamProxyUrl,
    trimStartSec,
    trimEndSec,
    language,
    quality,
    onProgress
  } = params;

  onProgress?.({
    phase: 'checking_cloud',
    percent: 8,
    message: 'Iniciando motor de transcrição IA...'
  });

  // 1. Tenta motor Cloud Whisper Turbo se configurado no servidor
  try {
    const cloudRes = await fetch('/api/integrations/captions/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clipId,
        platform,
        videoUrl: clipVideoUrl,
        trimStartSec,
        trimEndSec,
        language
      })
    });

    if (cloudRes.ok) {
      const cloudData = (await cloudRes.json()) as {
        available?: boolean;
        chunks?: RawWordChunk[];
        effectiveStartSec?: number;
        effectiveEndSec?: number;
      };
      if (cloudData.available && Array.isArray(cloudData.chunks)) {
        const segs = groupWhisperChunksIntoViralSegments(
          cloudData.chunks,
          cloudData.effectiveStartSec ?? trimStartSec,
          cloudData.effectiveEndSec ?? (trimEndSec > 0 ? trimEndSec : undefined)
        );
        onProgress?.({
          phase: 'done',
          percent: 100,
          message: `${segs.length} blocos de legenda sincronizados via Cloud Whisper!`
        });
        return { engine: 'cloud', segments: segs };
      }
    }
  } catch {
    // Segue automaticamente para o motor neural local gratuito
  }

  // 2. Motor Neural Whisper gratuito no navegador (Web Worker isolado)
  onProgress?.({
    phase: 'extracting_audio',
    percent: 14,
    message: 'Extraindo faixa de voz 16kHz do trecho selecionado...'
  });

  const { pcm, effectiveStartSec, effectiveEndSec } = await extractMono16kHzAudioFromUrl(
    streamProxyUrl,
    trimStartSec,
    trimEndSec
  );

  const modelId =
    quality === 'accurate' ? 'onnx-community/whisper-base' : 'onnx-community/whisper-tiny';

  const worker = getOrCreateWhisperWorker();
  const reqId = `w_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const rawOutput = await new Promise<{
    text?: string;
    chunks?: RawWordChunk[];
  }>((resolve, reject) => {
    const handleMsg = (evt: MessageEvent) => {
      const data = evt.data;
      if (!data || data.id !== reqId) return;
      if (data.type === 'progress') {
        onProgress?.({
          phase: data.phase,
          percent: data.percent,
          message: data.message
        });
      } else if (data.type === 'done') {
        worker.removeEventListener('message', handleMsg);
        resolve(data.output || {});
      } else if (data.type === 'error') {
        worker.removeEventListener('message', handleMsg);
        reject(new Error(data.error || 'Erro no motor Whisper IA.'));
      }
    };
    worker.addEventListener('message', handleMsg);
    worker.postMessage({ id: reqId, pcm, language, modelId }, [pcm.buffer]);
  });

  const chunks: RawWordChunk[] =
    Array.isArray(rawOutput.chunks) && rawOutput.chunks.length > 0
      ? rawOutput.chunks
      : rawOutput.text
        ? [{ text: rawOutput.text, timestamp: [0, effectiveEndSec - effectiveStartSec] }]
        : [];

  const segments = groupWhisperChunksIntoViralSegments(
    chunks,
    effectiveStartSec,
    effectiveEndSec
  );

  onProgress?.({
    phase: 'done',
    percent: 100,
    message:
      segments.length > 0
        ? `${segments.length} legendas sincronizadas automaticamente!`
        : 'Nenhuma fala nítida detectada neste trecho.'
  });

  return { engine: 'browser_neural', segments };
}
