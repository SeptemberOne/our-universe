import type {
  DecorationCategory,
  DreamGardenErrorKey,
  GardenDecorationId,
  GardenDecorationItem,
  GardenPlacement,
  LegacyRewardGameType,
  PurchaseDecorationOutcome,
  RewardGameType,
  StarRewardClaimOutcome,
  StarRewardClaimRecord,
} from './types';

export const GARDEN_GRID_COLS = 6;
export const GARDEN_GRID_ROWS = 5;

export const GAME_STAR_REWARDS: Readonly<Record<RewardGameType, number>> = {
  memory_match: 5,
  photo_jigsaw: 5,
  mahjong: 5,
};

export const DECORATION_CATEGORIES: readonly DecorationCategory[] = [
  'nature',
  'celestial',
  'garden_features',
];

export const GARDEN_DECORATION_CATALOGUE: readonly GardenDecorationItem[] = [
  // Nature
  {
    id: 'small_flower',
    category: 'nature',
    price: 2,
    sortOrder: 1,
    accentColor: '#F6B8D0',
    glowColor: 'rgba(246, 184, 208, 0.28)',
    symbol: '✿',
  },
  {
    id: 'glowing_flower',
    category: 'nature',
    price: 4,
    sortOrder: 2,
    accentColor: '#F7D08A',
    glowColor: 'rgba(247, 208, 138, 0.36)',
    symbol: '❀',
  },
  {
    id: 'rose_bush',
    category: 'nature',
    price: 7,
    sortOrder: 3,
    accentColor: '#F28FB1',
    glowColor: 'rgba(242, 143, 177, 0.30)',
    symbol: '❁',
  },
  {
    id: 'cherry_blossom_tree',
    category: 'nature',
    price: 15,
    sortOrder: 4,
    accentColor: '#F8BBD0',
    glowColor: 'rgba(248, 187, 208, 0.34)',
    symbol: '✿',
  },
  {
    id: 'moonflower_tree',
    category: 'nature',
    price: 18,
    sortOrder: 5,
    accentColor: '#C5B8FF',
    glowColor: 'rgba(197, 184, 255, 0.36)',
    symbol: '✾',
  },
  // Celestial
  {
    id: 'star_lantern',
    category: 'celestial',
    price: 4,
    sortOrder: 6,
    accentColor: '#F7D08A',
    glowColor: 'rgba(247, 208, 138, 0.42)',
    symbol: '✦',
  },
  {
    id: 'crescent_moon_ornament',
    category: 'celestial',
    price: 8,
    sortOrder: 7,
    accentColor: '#FDE6A8',
    glowColor: 'rgba(253, 230, 168, 0.38)',
    symbol: '☾',
  },
  {
    id: 'floating_constellation',
    category: 'celestial',
    price: 12,
    sortOrder: 8,
    accentColor: '#9ED2FF',
    glowColor: 'rgba(158, 210, 255, 0.38)',
    symbol: '✧',
  },
  {
    id: 'shooting_star_fountain',
    category: 'celestial',
    price: 18,
    sortOrder: 9,
    accentColor: '#F7D08A',
    glowColor: 'rgba(247, 208, 138, 0.44)',
    symbol: '✵',
  },
  // Garden features
  {
    id: 'small_pond',
    category: 'garden_features',
    price: 12,
    sortOrder: 10,
    accentColor: '#7FD6E8',
    glowColor: 'rgba(127, 214, 232, 0.34)',
    symbol: '≈',
  },
  {
    id: 'moonlit_fountain',
    category: 'garden_features',
    price: 20,
    sortOrder: 11,
    accentColor: '#8EC5FF',
    glowColor: 'rgba(142, 197, 255, 0.40)',
    symbol: '◈',
  },
  {
    id: 'stone_pathway',
    category: 'garden_features',
    price: 8,
    sortOrder: 12,
    accentColor: '#B8C4E8',
    glowColor: 'rgba(184, 196, 232, 0.24)',
    symbol: '❖',
  },
  {
    id: 'magical_archway',
    category: 'garden_features',
    price: 16,
    sortOrder: 13,
    accentColor: '#D6B8FF',
    glowColor: 'rgba(214, 184, 255, 0.36)',
    symbol: '⋂',
  },
];

const DECORATION_BY_ID = new Map<string, GardenDecorationItem>(
  GARDEN_DECORATION_CATALOGUE.map((item) => [item.id, item]),
);

const VALID_GAME_TYPES = new Set<string>(['memory_match', 'photo_jigsaw', 'mahjong']);
const VALID_CLAIM_RECORD_GAME_TYPES = new Set<string>([
  'memory_match',
  'photo_jigsaw',
  'mahjong',
  'guess_the_memory',
]);

export function isValidRewardGameType(value: unknown): value is RewardGameType {
  return typeof value === 'string' && VALID_GAME_TYPES.has(value);
}

export function isValidClaimRecordGameType(value: unknown): value is LegacyRewardGameType {
  return typeof value === 'string' && VALID_CLAIM_RECORD_GAME_TYPES.has(value);
}

export function isValidDecorationId(value: unknown): value is GardenDecorationId {
  return typeof value === 'string' && DECORATION_BY_ID.has(value);
}

export function getDecorationById(id: string): GardenDecorationItem | null {
  return DECORATION_BY_ID.get(id) ?? null;
}

export function getRewardForGame(gameType: RewardGameType): number {
  return GAME_STAR_REWARDS[gameType];
}

export function isValidGridCell(col: number, row: number): boolean {
  return (
    Number.isInteger(col) &&
    Number.isInteger(row) &&
    col >= 0 &&
    col < GARDEN_GRID_COLS &&
    row >= 0 &&
    row < GARDEN_GRID_ROWS
  );
}

export function canPurchaseDecoration(input: {
  readonly decorationId: string;
  readonly starBalance: number;
  readonly ownedIds: readonly GardenDecorationId[];
}):
  | { readonly ok: true; readonly item: GardenDecorationItem }
  | {
      readonly ok: false;
      readonly reason: 'invalidDecoration' | 'alreadyOwned' | 'insufficientStars';
    } {
  const item = getDecorationById(input.decorationId);
  if (!item) {
    return { ok: false, reason: 'invalidDecoration' };
  }
  if (input.ownedIds.includes(item.id)) {
    return { ok: false, reason: 'alreadyOwned' };
  }
  if (!Number.isFinite(input.starBalance) || input.starBalance < item.price) {
    return { ok: false, reason: 'insufficientStars' };
  }
  return { ok: true, item };
}

export type PlaceMutationResult =
  | { readonly ok: true; readonly placements: readonly GardenPlacement[] }
  | {
      readonly ok: false;
      readonly reason: 'invalidDecoration' | 'decorationNotOwned' | 'invalidCoordinates' | 'cellOccupied';
    };

/**
 * Place an owned decoration at (gridCol, gridRow) or move it if already placed elsewhere.
 */
export function placeOrMoveDecoration(
  currentPlacements: readonly GardenPlacement[],
  ownedIds: readonly GardenDecorationId[],
  input: {
    readonly decorationId: GardenDecorationId;
    readonly gridCol: number;
    readonly gridRow: number;
  },
): PlaceMutationResult {
  if (!isValidDecorationId(input.decorationId)) {
    return { ok: false, reason: 'invalidDecoration' };
  }
  if (!ownedIds.includes(input.decorationId)) {
    return { ok: false, reason: 'decorationNotOwned' };
  }
  if (!isValidGridCell(input.gridCol, input.gridRow)) {
    return { ok: false, reason: 'invalidCoordinates' };
  }

  const occupiedByOther = currentPlacements.some(
    (item) =>
      item.gridCol === input.gridCol &&
      item.gridRow === input.gridRow &&
      item.decorationId !== input.decorationId,
  );
  if (occupiedByOther) {
    return { ok: false, reason: 'cellOccupied' };
  }

  const withoutTarget = currentPlacements.filter(
    (item) => item.decorationId !== input.decorationId,
  );

  return {
    ok: true,
    placements: [
      ...withoutTarget,
      {
        decorationId: input.decorationId,
        gridCol: input.gridCol,
        gridRow: input.gridRow,
      },
    ],
  };
}

export function removeDecorationFromGarden(
  currentPlacements: readonly GardenPlacement[],
  decorationId: GardenDecorationId,
): readonly GardenPlacement[] {
  return currentPlacements.filter((item) => item.decorationId !== decorationId);
}

export function arePlacementsEqual(
  a: readonly GardenPlacement[],
  b: readonly GardenPlacement[],
): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const mapA = new Map<string, string>();
  for (const item of a) {
    mapA.set(item.decorationId, `${item.gridCol}:${item.gridRow}`);
  }
  for (const item of b) {
    if (mapA.get(item.decorationId) !== `${item.gridCol}:${item.gridRow}`) {
      return false;
    }
  }
  return true;
}

export function getUtcDateString(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function hasClaimedGameToday(
  claims: readonly StarRewardClaimRecord[],
  userId: string,
  gameType: RewardGameType,
  todayUtcDate: string = getUtcDateString(),
): boolean {
  return claims.some(
    (claim) =>
      claim.userId === userId &&
      claim.gameType === gameType &&
      claim.rewardDate === todayUtcDate,
  );
}

export function createGameCompletionRewardClaimer<TResult extends { readonly ok: boolean }>(
  executeClaim: (gameType: RewardGameType, completionId: string) => Promise<TResult>,
) {
  const inFlight = new Map<string, Promise<TResult>>();
  const settled = new Map<string, TResult>();

  return function claim(gameType: RewardGameType, completionId: string): Promise<TResult> {
    const key = `${gameType}:${completionId}`;
    const existingSettled = settled.get(key);
    if (existingSettled) {
      return Promise.resolve(existingSettled);
    }

    const existingInFlight = inFlight.get(key);
    if (existingInFlight) {
      return existingInFlight;
    }

    const work = executeClaim(gameType, completionId)
      .then((res) => {
        if (res.ok) {
          settled.set(key, res);
        }
        return res;
      })
      .finally(() => {
        if (inFlight.get(key) === work) {
          inFlight.delete(key);
        }
      });

    inFlight.set(key, work);
    return work;
  };
}

export function mapDreamGardenErrorToKey(input: {
  readonly code?: string;
  readonly message?: string;
}): DreamGardenErrorKey {
  const code = (input.code ?? '').trim().toUpperCase();
  const message = (input.message ?? '').trim().toLowerCase();

  if (
    code === '42P01' ||
    code === '42883' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    message.includes('does not exist') ||
    message.includes('schema cache')
  ) {
    return 'schemaNotReady';
  }
  if (message.includes('not_authenticated') || message.includes('jwt')) {
    return 'notAuthenticated';
  }
  if (message.includes('couple_required')) {
    return 'coupleRequired';
  }
  if (message.includes('insufficient_stars')) {
    return 'insufficientStars';
  }
  if (message.includes('already_owned')) {
    return 'alreadyOwned';
  }
  if (message.includes('decoration_not_owned')) {
    return 'decorationNotOwned';
  }
  if (message.includes('invalid_decoration')) {
    return 'invalidDecoration';
  }
  if (message.includes('invalid_coordinates')) {
    return 'invalidCoordinates';
  }
  if (message.includes('invalid_placements')) {
    return 'invalidPlacements';
  }
  if (code === '42501' || message.includes('permission denied') || message.includes('row-level')) {
    return 'notAuthorized';
  }
  if (
    message.includes('fetch') ||
    message.includes('network') ||
    message.includes('timeout') ||
    message.includes('offline')
  ) {
    return 'networkError';
  }

  return 'unknown';
}

export function parseStarRewardClaimResponse(
  payload: unknown,
): StarRewardClaimOutcome | null {
  if (typeof payload !== 'object' || payload === null) {
    return null;
  }
  const obj = payload as Record<string, unknown>;
  if (
    typeof obj['awarded'] !== 'boolean' ||
    typeof obj['alreadyClaimed'] !== 'boolean' ||
    typeof obj['starsAwarded'] !== 'number' ||
    typeof obj['starBalance'] !== 'number' ||
    typeof obj['lifetimeStars'] !== 'number' ||
    !isValidRewardGameType(obj['gameType']) ||
    typeof obj['rewardDate'] !== 'string'
  ) {
    return null;
  }

  return {
    awarded: obj['awarded'],
    alreadyClaimed: obj['alreadyClaimed'],
    starsAwarded: obj['starsAwarded'],
    starBalance: obj['starBalance'],
    lifetimeStars: obj['lifetimeStars'],
    gameType: obj['gameType'],
    rewardDate: obj['rewardDate'],
  };
}

export function parsePurchaseResponse(
  payload: unknown,
): PurchaseDecorationOutcome | null {
  if (typeof payload !== 'object' || payload === null) {
    return null;
  }
  const obj = payload as Record<string, unknown>;
  if (
    obj['purchased'] !== true ||
    !isValidDecorationId(obj['decorationId']) ||
    typeof obj['pricePaid'] !== 'number' ||
    typeof obj['starBalance'] !== 'number' ||
    typeof obj['lifetimeStars'] !== 'number'
  ) {
    return null;
  }

  return {
    purchased: true,
    decorationId: obj['decorationId'],
    pricePaid: obj['pricePaid'],
    starBalance: obj['starBalance'],
    lifetimeStars: obj['lifetimeStars'],
  };
}
