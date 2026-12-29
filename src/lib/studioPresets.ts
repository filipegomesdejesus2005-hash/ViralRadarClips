import type { StudioTextAlign, StudioTextItem, StudioTextStyle } from './studio9x16Overlay';

export const STUDIO_SCREEN_PHRASES_KEY = 'vr_studio916_phrases_v1';
export const PUBLISH_PRESETS_STORAGE_KEY = 'vr_publish_presets_v1';

export interface SavedScreenPhrase {
  id: string;
  text: string;
  pinned: boolean;
  /** Quando true, essa frase já entra aplicada na tela 9:16 ao abrir um novo clipe */
  autoApplyOnOpen: boolean;
  lastUsedAt: number;
  presetStyle?: {
    x: number;
    y: number;
    fontSize: number;
    style: StudioTextStyle;
    textColor: string;
    bgColor: string;
    uppercase: boolean;
    align: StudioTextAlign;
  };
}

export interface SavedCaptionPhrase {
  id: string;
  text: string;
  pinned: boolean;
  /** Quando true, anexa automaticamente essa frase fixa ao final da legenda de novos clipes */
  autoAppend: boolean;
  lastUsedAt: number;
}

export interface SavedHashtagChip {
  tag: string; // Sempre normalizado com '#' no início (ex: '#fyp')
  pinned: boolean;
  lastUsedAt: number;
}

export interface PublishPresetsState {
  keepPinnedHashtagsActive: boolean;
  pinnedHashtagsBlock: string;
  hashtags: SavedHashtagChip[];
  captionPhrases: SavedCaptionPhrase[];
}

const DEFAULT_PUBLISH_PRESETS: PublishPresetsState = {
  keepPinnedHashtagsActive: true,
  pinnedHashtagsBlock: '',
  hashtags: [
    { tag: '#fyp', pinned: true, lastUsedAt: 5 },
    { tag: '#viral', pinned: true, lastUsedAt: 4 },
    { tag: '#clips', pinned: true, lastUsedAt: 3 },
    { tag: '#cortes', pinned: true, lastUsedAt: 2 },
    { tag: '#live', pinned: false, lastUsedAt: 1 }
  ],
  captionPhrases: [
    {
      id: 'default-cta-1',
      text: 'Segue pra mais cortes todos os dias! 🔥',
      pinned: true,
      autoAppend: false,
      lastUsedAt: 2
    }
  ]
};

/**
 * Converte qualquer palavra ou lista de palavras (com ou sem '#') em hashtags válidas com '#',
 * evitando que o usuário precise digitar '#' toda vez.
 * Ex.: "gaules, kickbrasil fyp #viral" -> ["#gaules", "#kickbrasil", "#fyp", "#viral"]
 */
export function normalizeHashtagTokens(raw: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const pieces = raw
    .split(/[\s,;]+/)
    .map((token) => token.trim())
    .filter(Boolean);

  const out: string[] = [];
  const seenLower = new Set<string>();

  for (const piece of pieces) {
    const stripped = piece.replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '');
    if (!stripped) continue;
    const formatted = `#${stripped}`;
    const lower = formatted.toLowerCase();
    if (!seenLower.has(lower)) {
      seenLower.add(lower);
      out.push(formatted);
    }
  }
  return out;
}

export function formatHashtagInputString(raw: string, preserveTrailingSpace = false): string {
  const hasTrailingDelimiter = preserveTrailingSpace && /[\s,;]$/.test(raw);
  const tokens = normalizeHashtagTokens(raw);
  if (tokens.length === 0) return '';
  return `${tokens.join(' ')}${hasTrailingDelimiter ? ' ' : ''}`;
}

export function ensureHashtagPrefix(word: string): string {
  const tokens = normalizeHashtagTokens(word);
  return tokens[0] || '';
}

function makeShortId(): string {
  return `phr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function sortScreenPhrases(list: SavedScreenPhrase[]): SavedScreenPhrase[] {
  return [...list].sort((a, b) => {
    if (a.autoApplyOnOpen !== b.autoApplyOnOpen) return a.autoApplyOnOpen ? -1 : 1;
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return (b.lastUsedAt || 0) - (a.lastUsedAt || 0);
  });
}

export function loadSavedScreenPhrases(): SavedScreenPhrase[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STUDIO_SCREEN_PHRASES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortScreenPhrases(
      parsed.filter(
        (item): item is SavedScreenPhrase =>
          Boolean(item && typeof item.text === 'string' && item.text.trim())
      )
    );
  } catch {
    return [];
  }
}

export function saveScreenPhrasesList(list: SavedScreenPhrase[]): SavedScreenPhrase[] {
  const sorted = sortScreenPhrases(list).slice(0, 24);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STUDIO_SCREEN_PHRASES_KEY, JSON.stringify(sorted));
    } catch {
      // ignore quota errors
    }
  }
  return sorted;
}

const DEFAULT_PLACEHOLDER_TEXTS = new Set([
  'ESCREVA SEU TEXTO',
  'OLHA ESSE MOMENTO 🔥',
  '@SEUCANALDECORTES'
]);

export function upsertScreenPhraseFromItem(
  current: SavedScreenPhrase[],
  text: string,
  options: {
    pin?: boolean;
    autoApplyOnOpen?: boolean;
    sourceItem?: Partial<StudioTextItem>;
  } = {}
): SavedScreenPhrase[] {
  const trimmed = text.trim();
  if (!trimmed) return current;
  if (!options.pin && DEFAULT_PLACEHOLDER_TEXTS.has(trimmed.toUpperCase())) {
    return current;
  }

  const now = Date.now();
  const norm = trimmed.toLowerCase();
  const existingIdx = current.findIndex((p) => p.text.trim().toLowerCase() === norm);

  const presetStyle = options.sourceItem
    ? {
        x: options.sourceItem.x ?? 0.5,
        y: options.sourceItem.y ?? 0.14,
        fontSize: options.sourceItem.fontSize ?? 40,
        style: options.sourceItem.style ?? 'pill',
        textColor: options.sourceItem.textColor ?? '#09090b',
        bgColor: options.sourceItem.bgColor ?? '#ffffff',
        uppercase: options.sourceItem.uppercase ?? true,
        align: options.sourceItem.align ?? 'center'
      }
    : undefined;

  const next = [...current];
  if (existingIdx >= 0) {
    const prev = next[existingIdx];
    next[existingIdx] = {
      ...prev,
      text: trimmed,
      pinned: options.pin !== undefined ? options.pin : prev.pinned,
      autoApplyOnOpen:
        options.autoApplyOnOpen !== undefined ? options.autoApplyOnOpen : prev.autoApplyOnOpen,
      lastUsedAt: now,
      presetStyle: presetStyle || prev.presetStyle
    };
  } else {
    next.unshift({
      id: makeShortId(),
      text: trimmed,
      pinned: Boolean(options.pin),
      autoApplyOnOpen: Boolean(options.autoApplyOnOpen),
      lastUsedAt: now,
      presetStyle
    });
  }

  return saveScreenPhrasesList(next);
}

export function buildAutoAppliedTextLayers(phrases: SavedScreenPhrase[]): StudioTextItem[] {
  return phrases
    .filter((p) => p.autoApplyOnOpen && p.text.trim())
    .slice(0, 4)
    .map((p, idx) => ({
      id: `auto_${p.id}_${idx}`,
      text: p.text,
      x: p.presetStyle?.x ?? 0.5,
      y: p.presetStyle?.y ?? (idx === 0 ? 0.12 : 0.76),
      fontSize: p.presetStyle?.fontSize ?? 38,
      style: p.presetStyle?.style ?? 'pill',
      textColor: p.presetStyle?.textColor ?? '#09090b',
      bgColor: p.presetStyle?.bgColor ?? '#ffffff',
      uppercase: p.presetStyle?.uppercase ?? false,
      align: p.presetStyle?.align ?? 'center'
    }));
}

export function loadPublishPresets(): PublishPresetsState {
  if (typeof window === 'undefined') return DEFAULT_PUBLISH_PRESETS;
  try {
    const raw = localStorage.getItem(PUBLISH_PRESETS_STORAGE_KEY);
    if (!raw) return DEFAULT_PUBLISH_PRESETS;
    const parsed = JSON.parse(raw) as Partial<PublishPresetsState>;
    const hashtags = Array.isArray(parsed.hashtags)
      ? parsed.hashtags
          .map((h) => ({
            tag: ensureHashtagPrefix(h.tag || ''),
            pinned: Boolean(h.pinned),
            lastUsedAt: Number(h.lastUsedAt) || 0
          }))
          .filter((h) => Boolean(h.tag))
      : DEFAULT_PUBLISH_PRESETS.hashtags;

    const captionPhrases = Array.isArray(parsed.captionPhrases)
      ? parsed.captionPhrases.filter(
          (c): c is SavedCaptionPhrase =>
            Boolean(c && typeof c.text === 'string' && c.text.trim())
        )
      : DEFAULT_PUBLISH_PRESETS.captionPhrases;

    return {
      keepPinnedHashtagsActive:
        typeof parsed.keepPinnedHashtagsActive === 'boolean'
          ? parsed.keepPinnedHashtagsActive
          : true,
      pinnedHashtagsBlock:
        typeof parsed.pinnedHashtagsBlock === 'string'
          ? formatHashtagInputString(parsed.pinnedHashtagsBlock)
          : '',
      hashtags: sortHashtagChips(hashtags),
      captionPhrases: sortCaptionPhrases(captionPhrases)
    };
  } catch {
    return DEFAULT_PUBLISH_PRESETS;
  }
}

export function sortHashtagChips(list: SavedHashtagChip[]): SavedHashtagChip[] {
  return [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return (b.lastUsedAt || 0) - (a.lastUsedAt || 0);
  });
}

export function sortCaptionPhrases(list: SavedCaptionPhrase[]): SavedCaptionPhrase[] {
  return [...list].sort((a, b) => {
    if (a.autoAppend !== b.autoAppend) return a.autoAppend ? -1 : 1;
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return (b.lastUsedAt || 0) - (a.lastUsedAt || 0);
  });
}

export function savePublishPresets(next: PublishPresetsState): PublishPresetsState {
  const normalized: PublishPresetsState = {
    keepPinnedHashtagsActive: next.keepPinnedHashtagsActive,
    pinnedHashtagsBlock: formatHashtagInputString(next.pinnedHashtagsBlock),
    hashtags: sortHashtagChips(next.hashtags).slice(0, 30),
    captionPhrases: sortCaptionPhrases(next.captionPhrases).slice(0, 20)
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PUBLISH_PRESETS_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore storage errors
    }
  }
  return normalized;
}

export function recordUsedPublishCaptionAndTags(
  current: PublishPresetsState,
  opts: {
    caption: string;
    defaultClipTitle: string;
    hashtagsRaw: string;
  }
): PublishPresetsState {
  const now = Date.now();
  const usedTags = normalizeHashtagTokens(opts.hashtagsRaw);
  const tagMap = new Map<string, SavedHashtagChip>();

  for (const existing of current.hashtags) {
    tagMap.set(existing.tag.toLowerCase(), existing);
  }
  for (const t of usedTags) {
    const key = t.toLowerCase();
    const prev = tagMap.get(key);
    tagMap.set(key, {
      tag: prev?.tag || t,
      pinned: prev?.pinned ?? false,
      lastUsedAt: now
    });
  }

  // Salva frase recente caso o usuário tenha escrito uma frase própria além do título original do clipe
  let nextPhrases = [...current.captionPhrases];
  const cleanCaption = opts.caption.trim();
  const cleanTitle = opts.defaultClipTitle.trim();

  if (cleanCaption && cleanCaption.toLowerCase() !== cleanTitle.toLowerCase()) {
    // Se a legenda começa com o título + quebra/frase extra, extrai a frase extra reutilizável; senão salva a frase inteira
    let candidate = cleanCaption;
    if (cleanTitle && cleanCaption.startsWith(cleanTitle)) {
      const suffix = cleanCaption.slice(cleanTitle.length).trim();
      if (suffix.length >= 3) {
        candidate = suffix;
      }
    }
    if (candidate.length >= 3 && candidate.length <= 240) {
      const lowerCand = candidate.toLowerCase();
      const idx = nextPhrases.findIndex((p) => p.text.trim().toLowerCase() === lowerCand);
      if (idx >= 0) {
        nextPhrases[idx] = { ...nextPhrases[idx], lastUsedAt: now };
      } else {
        nextPhrases.unshift({
          id: makeShortId(),
          text: candidate,
          pinned: false,
          autoAppend: false,
          lastUsedAt: now
        });
      }
    }
  }

  const nextBlock =
    current.keepPinnedHashtagsActive && usedTags.length > 0
      ? usedTags.join(' ')
      : current.pinnedHashtagsBlock;

  return savePublishPresets({
    ...current,
    pinnedHashtagsBlock: nextBlock,
    hashtags: Array.from(tagMap.values()),
    captionPhrases: nextPhrases
  });
}

export function upsertSavedCaptionPhrase(
  current: PublishPresetsState,
  phraseText: string,
  opts: { pin?: boolean; autoAppend?: boolean } = {}
): PublishPresetsState {
  const trimmed = phraseText.trim();
  if (!trimmed) return current;
  const now = Date.now();
  const lower = trimmed.toLowerCase();
  const list = [...current.captionPhrases];
  const idx = list.findIndex((p) => p.text.trim().toLowerCase() === lower);

  if (idx >= 0) {
    list[idx] = {
      ...list[idx],
      text: trimmed,
      pinned: opts.pin !== undefined ? opts.pin : list[idx].pinned,
      autoAppend: opts.autoAppend !== undefined ? opts.autoAppend : list[idx].autoAppend,
      lastUsedAt: now
    };
  } else {
    list.unshift({
      id: makeShortId(),
      text: trimmed,
      pinned: opts.pin ?? true,
      autoAppend: opts.autoAppend ?? false,
      lastUsedAt: now
    });
  }

  return savePublishPresets({
    ...current,
    captionPhrases: list
  });
}

export function upsertSavedHashtagChip(
  current: PublishPresetsState,
  rawWord: string,
  pin = true
): PublishPresetsState {
  const formatted = ensureHashtagPrefix(rawWord);
  if (!formatted) return current;
  const now = Date.now();
  const lower = formatted.toLowerCase();
  const list = [...current.hashtags];
  const idx = list.findIndex((h) => h.tag.toLowerCase() === lower);

  if (idx >= 0) {
    list[idx] = {
      ...list[idx],
      pinned: pin,
      lastUsedAt: now
    };
  } else {
    list.unshift({
      tag: formatted,
      pinned: pin,
      lastUsedAt: now
    });
  }

  return savePublishPresets({
    ...current,
    hashtags: list
  });
}
