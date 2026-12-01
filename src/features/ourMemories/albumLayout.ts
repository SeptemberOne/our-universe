import type { PhotoLibraryItem } from '@/features/photos/types';

export const PHOTOS_PER_SPREAD = 4;
export const PHOTOS_PER_PAGE = 2;

export type ScrapbookFrameVariant = 'portrait' | 'landscape' | 'square' | 'tall';

export type ScrapbookDecorationKind =
  | 'washi_tape'
  | 'pressed_flower'
  | 'paper_scrap'
  | 'vintage_stamp'
  | 'ribbon_bow'
  | 'handwritten_doodle';

export type WashiTone = 'sage' | 'dusty_rose' | 'champagne' | 'sky_linen' | 'terracotta' | 'lavender';

export interface ScrapbookPhotoSlot {
  readonly photo: PhotoLibraryItem;
  readonly pageSide: 'left' | 'right';
  readonly slotIndexOnPage: number;
  readonly variant: ScrapbookFrameVariant;
  /** Center position as fraction (0..1) of the single page's width & height. */
  readonly centerXRatio: number;
  readonly centerYRatio: number;
  /** Subtle tilt in degrees (-6.5 .. +6.5). */
  readonly rotationDeg: number;
  /** Tape color & angle placed across top corner/edge of frame. */
  readonly tapeTone: WashiTone;
  readonly tapeRotationDeg: number;
  readonly tapePlacement: 'top_center' | 'top_left' | 'top_right';
  readonly handwritingSeed: number;
}

export interface ScrapbookDecoration {
  readonly id: string;
  readonly pageSide: 'left' | 'right';
  readonly kind: ScrapbookDecorationKind;
  readonly xRatio: number;
  readonly yRatio: number;
  readonly rotationDeg: number;
  readonly scale: number;
  readonly tone: WashiTone;
  readonly variant: number;
}

export interface ScrapbookSpread {
  readonly spreadIndex: number;
  readonly leftPageNumber: number;
  readonly rightPageNumber: number;
  readonly leftSlots: readonly ScrapbookPhotoSlot[];
  readonly rightSlots: readonly ScrapbookPhotoSlot[];
  readonly leftDecorations: readonly ScrapbookDecoration[];
  readonly rightDecorations: readonly ScrapbookDecoration[];
  readonly stainSeed: number;
}

function stableHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function parseTimestampMs(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Order photos chronologically (oldest first) and deduplicate by storage path.
 * Keeping oldest-first guarantees earlier spreads stay stable as new photos arrive.
 */
export function sortPhotosForAlbum(
  photos: readonly PhotoLibraryItem[],
): PhotoLibraryItem[] {
  const deduped = new Map<string, PhotoLibraryItem>();
  for (const photo of photos) {
    if (!photo.path) {
      continue;
    }
    const existing = deduped.get(photo.path);
    if (!existing) {
      deduped.set(photo.path, photo);
    } else if (photo.signedUrl && photo.signedUrl !== existing.signedUrl) {
      deduped.set(photo.path, photo);
    }
  }

  return Array.from(deduped.values()).sort((a, b) => {
    const timeDiff = parseTimestampMs(a.createdAt) - parseTimestampMs(b.createdAt);
    if (timeDiff !== 0) {
      return timeDiff;
    }
    return a.path.localeCompare(b.path);
  });
}

/**
 * Merge newly fetched/synced photos with an existing collection:
 * - Preserves chronological order so existing spreads remain stable.
 * - Updates refreshed signed URLs in place without re-sorting instability.
 * - Appends new photos and removes deleted ones.
 */
export function mergeSyncedPhotos(
  existing: readonly PhotoLibraryItem[],
  incoming: readonly PhotoLibraryItem[],
): PhotoLibraryItem[] {
  if (incoming.length === 0) {
    return [];
  }

  const incomingByPath = new Map<string, PhotoLibraryItem>();
  for (const item of incoming) {
    if (item.path) {
      incomingByPath.set(item.path, item);
    }
  }

  const merged: PhotoLibraryItem[] = [];
  const seen = new Set<string>();

  for (const prev of existing) {
    const fresh = incomingByPath.get(prev.path);
    if (fresh) {
      merged.push(fresh);
      seen.add(prev.path);
    }
  }

  for (const item of sortPhotosForAlbum(incoming)) {
    if (!seen.has(item.path)) {
      merged.push(item);
      seen.add(item.path);
    }
  }

  return sortPhotosForAlbum(merged);
}

/**
 * Update signed URLs for existing photos without losing album order or page position.
 */
export function applyRefreshedSignedUrls(
  existing: readonly PhotoLibraryItem[],
  refreshed: readonly PhotoLibraryItem[],
): PhotoLibraryItem[] {
  const urlByPath = new Map<string, string>();
  for (const item of refreshed) {
    if (item.path && item.signedUrl) {
      urlByPath.set(item.path, item.signedUrl);
    }
  }

  return existing.map((item) => {
    const nextUrl = urlByPath.get(item.path);
    if (nextUrl && nextUrl !== item.signedUrl) {
      return { ...item, signedUrl: nextUrl };
    }
    return item;
  });
}

export function clampSpreadIndex(spreadIndex: number, totalSpreads: number): number {
  if (totalSpreads <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(totalSpreads - 1, Math.floor(spreadIndex)));
}

const WASHI_TONES: readonly WashiTone[] = [
  'sage',
  'dusty_rose',
  'champagne',
  'sky_linen',
  'terracotta',
  'lavender',
];

const TAPE_PLACEMENTS: readonly ScrapbookPhotoSlot['tapePlacement'][] = [
  'top_center',
  'top_left',
  'top_right',
];

interface PageSlotPreset {
  readonly centerXRatio: number;
  readonly centerYRatio: number;
  readonly rotationDeg: number;
  readonly variant: ScrapbookFrameVariant;
}

const LEFT_PAGE_PRESETS: readonly (readonly [PageSlotPreset, PageSlotPreset])[] = [
  [
    { centerXRatio: 0.48, centerYRatio: 0.27, rotationDeg: -4.2, variant: 'landscape' },
    { centerXRatio: 0.54, centerYRatio: 0.69, rotationDeg: 3.1, variant: 'portrait' },
  ],
  [
    { centerXRatio: 0.45, centerYRatio: 0.29, rotationDeg: 3.8, variant: 'portrait' },
    { centerXRatio: 0.55, centerYRatio: 0.71, rotationDeg: -3.5, variant: 'landscape' },
  ],
  [
    { centerXRatio: 0.53, centerYRatio: 0.26, rotationDeg: -2.4, variant: 'square' },
    { centerXRatio: 0.46, centerYRatio: 0.68, rotationDeg: 4.9, variant: 'landscape' },
  ],
  [
    { centerXRatio: 0.49, centerYRatio: 0.28, rotationDeg: -5.3, variant: 'landscape' },
    { centerXRatio: 0.52, centerYRatio: 0.7, rotationDeg: 2.2, variant: 'square' },
  ],
  [
    { centerXRatio: 0.52, centerYRatio: 0.28, rotationDeg: 4.4, variant: 'tall' },
    { centerXRatio: 0.47, centerYRatio: 0.72, rotationDeg: -3.9, variant: 'landscape' },
  ],
];

const RIGHT_PAGE_PRESETS: readonly (readonly [PageSlotPreset, PageSlotPreset])[] = [
  [
    { centerXRatio: 0.53, centerYRatio: 0.3, rotationDeg: 3.7, variant: 'portrait' },
    { centerXRatio: 0.47, centerYRatio: 0.71, rotationDeg: -4.1, variant: 'landscape' },
  ],
  [
    { centerXRatio: 0.47, centerYRatio: 0.27, rotationDeg: -3.3, variant: 'square' },
    { centerXRatio: 0.54, centerYRatio: 0.69, rotationDeg: 4.5, variant: 'portrait' },
  ],
  [
    { centerXRatio: 0.51, centerYRatio: 0.28, rotationDeg: 5.1, variant: 'landscape' },
    { centerXRatio: 0.48, centerYRatio: 0.71, rotationDeg: -2.6, variant: 'square' },
  ],
  [
    { centerXRatio: 0.48, centerYRatio: 0.29, rotationDeg: -4.6, variant: 'tall' },
    { centerXRatio: 0.53, centerYRatio: 0.7, rotationDeg: 3.4, variant: 'landscape' },
  ],
  [
    { centerXRatio: 0.52, centerYRatio: 0.26, rotationDeg: 2.9, variant: 'landscape' },
    { centerXRatio: 0.46, centerYRatio: 0.68, rotationDeg: -4.8, variant: 'portrait' },
  ],
];

function buildDecorationsForSpread(
  spreadIndex: number,
  seed: number,
  hasRightPhotos: boolean,
): {
  readonly left: readonly ScrapbookDecoration[];
  readonly right: readonly ScrapbookDecoration[];
} {
  const toneA = WASHI_TONES[(seed + spreadIndex) % WASHI_TONES.length] ?? 'sage';
  const toneB = WASHI_TONES[(seed + spreadIndex + 2) % WASHI_TONES.length] ?? 'dusty_rose';
  const toneC = WASHI_TONES[(seed + spreadIndex + 4) % WASHI_TONES.length] ?? 'champagne';

  const left: ScrapbookDecoration[] = [
    {
      id: `dec-${spreadIndex}-l-scrap`,
      pageSide: 'left',
      kind: 'paper_scrap',
      xRatio: 0.16,
      yRatio: 0.5,
      rotationDeg: -8 + ((seed % 11) - 5),
      scale: 0.96,
      tone: toneA,
      variant: (spreadIndex + seed) % 3,
    },
    {
      id: `dec-${spreadIndex}-l-flower`,
      pageSide: 'left',
      kind: spreadIndex % 2 === 0 ? 'pressed_flower' : 'ribbon_bow',
      xRatio: 0.82,
      yRatio: 0.48,
      rotationDeg: ((seed >>> 2) % 24) - 12,
      scale: 0.95,
      tone: toneB,
      variant: (spreadIndex + 1) % 3,
    },
    {
      id: `dec-${spreadIndex}-l-doodle`,
      pageSide: 'left',
      kind: 'handwritten_doodle',
      xRatio: 0.2,
      yRatio: 0.9,
      rotationDeg: -4,
      scale: 1,
      tone: toneC,
      variant: spreadIndex % 3,
    },
  ];

  const right: ScrapbookDecoration[] = [
    {
      id: `dec-${spreadIndex}-r-stamp`,
      pageSide: 'right',
      kind: 'vintage_stamp',
      xRatio: 0.8,
      yRatio: 0.11,
      rotationDeg: 6 - (seed % 9),
      scale: 0.92,
      tone: toneC,
      variant: spreadIndex % 3,
    },
    {
      id: `dec-${spreadIndex}-r-flower`,
      pageSide: 'right',
      kind: 'pressed_flower',
      xRatio: 0.19,
      yRatio: hasRightPhotos ? 0.5 : 0.46,
      rotationDeg: ((seed >>> 4) % 22) - 11,
      scale: hasRightPhotos ? 0.95 : 1.15,
      tone: toneA,
      variant: (spreadIndex + 2) % 3,
    },
    {
      id: `dec-${spreadIndex}-r-washi`,
      pageSide: 'right',
      kind: hasRightPhotos ? 'handwritten_doodle' : 'ribbon_bow',
      xRatio: hasRightPhotos ? 0.78 : 0.5,
      yRatio: hasRightPhotos ? 0.9 : 0.62,
      rotationDeg: hasRightPhotos ? 4 : -3,
      scale: 1,
      tone: toneB,
      variant: (spreadIndex + 1) % 3,
    },
  ];

  return { left, right };
}

function buildSlot(
  photo: PhotoLibraryItem,
  pageSide: 'left' | 'right',
  slotIndexOnPage: number,
  preset: PageSlotPreset,
  isSingleOnPage: boolean,
): ScrapbookPhotoSlot {
  const hash = stableHash(photo.path);
  const fineJitterX = ((hash % 7) - 3) * 0.008;
  const fineJitterY = (((hash >>> 3) % 7) - 3) * 0.008;
  const fineAngle = (((hash >>> 6) % 5) - 2) * 0.45;
  const rawRotation = preset.rotationDeg + fineAngle;
  const rotationDeg = Math.max(-6.5, Math.min(6.5, rawRotation));

  const tapeTone = WASHI_TONES[hash % WASHI_TONES.length] ?? 'sage';
  const tapePlacement = TAPE_PLACEMENTS[(hash >>> 8) % TAPE_PLACEMENTS.length] ?? 'top_center';
  const tapeRotationDeg =
    tapePlacement === 'top_left'
      ? -32 + ((hash >>> 10) % 9)
      : tapePlacement === 'top_right'
        ? 32 - ((hash >>> 10) % 9)
        : ((hash >>> 10) % 11) - 5;

  return {
    photo,
    pageSide,
    slotIndexOnPage,
    variant: preset.variant,
    centerXRatio: isSingleOnPage ? 0.5 : preset.centerXRatio + fineJitterX,
    centerYRatio: isSingleOnPage ? 0.47 : preset.centerYRatio + fineJitterY,
    rotationDeg,
    tapeTone,
    tapeRotationDeg,
    tapePlacement,
    handwritingSeed: hash % 1000,
  };
}

/**
 * Build two-page handmade scrapbook spreads from the full photo collection.
 * Preserves every photo without dropping any item when the collection grows.
 */
export function buildScrapbookSpreads(
  rawPhotos: readonly PhotoLibraryItem[],
): ScrapbookSpread[] {
  const photos = sortPhotosForAlbum(rawPhotos);
  if (photos.length === 0) {
    return [];
  }

  const totalSpreads = Math.ceil(photos.length / PHOTOS_PER_SPREAD);
  const spreads: ScrapbookSpread[] = [];

  for (let spreadIndex = 0; spreadIndex < totalSpreads; spreadIndex += 1) {
    const start = spreadIndex * PHOTOS_PER_SPREAD;
    const chunk = photos.slice(start, start + PHOTOS_PER_SPREAD);
    const leftPhotos = chunk.slice(0, PHOTOS_PER_PAGE);
    const rightPhotos = chunk.slice(PHOTOS_PER_PAGE, PHOTOS_PER_SPREAD);

    const templateIdx = spreadIndex % LEFT_PAGE_PRESETS.length;
    const leftPresetPair = LEFT_PAGE_PRESETS[templateIdx];
    const rightPresetPair = RIGHT_PAGE_PRESETS[templateIdx];
    if (!leftPresetPair || !rightPresetPair) {
      continue;
    }

    const leftSlots = leftPhotos.map((photo, idx) =>
      buildSlot(
        photo,
        'left',
        idx,
        idx === 0 ? leftPresetPair[0] : leftPresetPair[1],
        leftPhotos.length === 1,
      ),
    );

    const rightSlots = rightPhotos.map((photo, idx) =>
      buildSlot(
        photo,
        'right',
        idx,
        idx === 0 ? rightPresetPair[0] : rightPresetPair[1],
        rightPhotos.length === 1,
      ),
    );

    const spreadSeed = stableHash(chunk[0]?.path ?? String(spreadIndex));
    const decorations = buildDecorationsForSpread(
      spreadIndex,
      spreadSeed,
      rightSlots.length > 0,
    );

    spreads.push({
      spreadIndex,
      leftPageNumber: spreadIndex * 2 + 1,
      rightPageNumber: spreadIndex * 2 + 2,
      leftSlots,
      rightSlots,
      leftDecorations: decorations.left,
      rightDecorations: decorations.right,
      stainSeed: spreadSeed % 97,
    });
  }

  return spreads;
}

export function formatHandwrittenPhotoDate(isoDate: string, locale: string): string {
  const ms = Date.parse(isoDate);
  if (!Number.isFinite(ms)) {
    return '';
  }

  try {
    const date = new Date(ms);
    if (locale.toLowerCase().startsWith('zh')) {
      return `${date.getFullYear()}.${date.getMonth() + 1}.${date.getDate()}`;
    }
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}
