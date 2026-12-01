export type RewardGameType = 'memory_match' | 'photo_jigsaw' | 'mahjong';
export type LegacyRewardGameType = RewardGameType | 'guess_the_memory';

export type DecorationCategory = 'nature' | 'celestial' | 'garden_features';

export type GardenDecorationId =
  | 'small_flower'
  | 'glowing_flower'
  | 'rose_bush'
  | 'cherry_blossom_tree'
  | 'moonflower_tree'
  | 'star_lantern'
  | 'crescent_moon_ornament'
  | 'floating_constellation'
  | 'shooting_star_fountain'
  | 'small_pond'
  | 'moonlit_fountain'
  | 'stone_pathway'
  | 'magical_archway';

export interface GardenDecorationItem {
  readonly id: GardenDecorationId;
  readonly category: DecorationCategory;
  readonly price: number;
  readonly sortOrder: number;
  readonly accentColor: string;
  readonly glowColor: string;
  readonly symbol: string;
}

export interface GardenPlacement {
  readonly decorationId: GardenDecorationId;
  readonly gridCol: number;
  readonly gridRow: number;
}

export interface StarRewardClaimRecord {
  readonly id: string;
  readonly coupleId: string;
  readonly userId: string;
  readonly gameType: LegacyRewardGameType;
  readonly rewardDate: string;
  readonly starsAwarded: number;
  readonly createdAt: string;
}

export interface StarRewardClaimOutcome {
  readonly awarded: boolean;
  readonly alreadyClaimed: boolean;
  readonly starsAwarded: number;
  readonly starBalance: number;
  readonly lifetimeStars: number;
  readonly gameType: RewardGameType;
  readonly rewardDate: string;
}

export interface PurchaseDecorationOutcome {
  readonly purchased: boolean;
  readonly decorationId: GardenDecorationId;
  readonly pricePaid: number;
  readonly starBalance: number;
  readonly lifetimeStars: number;
}

export interface DreamGardenSnapshot {
  readonly starBalance: number;
  readonly lifetimeStars: number;
  readonly ownedIds: readonly GardenDecorationId[];
  readonly placements: readonly GardenPlacement[];
  readonly recentClaims: readonly StarRewardClaimRecord[];
}

export type DreamGardenErrorKey =
  | 'notConfigured'
  | 'notAuthenticated'
  | 'coupleRequired'
  | 'insufficientStars'
  | 'alreadyOwned'
  | 'decorationNotOwned'
  | 'invalidDecoration'
  | 'invalidCoordinates'
  | 'invalidPlacements'
  | 'notAuthorized'
  | 'networkError'
  | 'schemaNotReady'
  | 'unknown';
