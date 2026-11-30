import type {
  GuessGameState,
  MemoryPromptErrorKey,
  MemoryPromptRecord,
  MemoryPromptRow,
  MemoryPromptValidationErrorKey,
} from './types';

const QUESTION_MAX_LENGTH = 280;
const ANSWER_MAX_LENGTH = 400;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STRICT_LOWERCASE_PHOTO_FILE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|heic|heif)$/;

export function isValidMemoryUuid(value: string): boolean {
  return UUID_PATTERN.test(value.trim());
}

/**
 * Validate that a referenced photo path strictly matches `<couple_uuid>/<photo_uuid>.<ext>`
 * in lowercase (aligned with the database CHECK constraint) and never contains URLs or traversal.
 */
export function isValidMemoryPhotoPath(photoPath: string, coupleId: string): boolean {
  const cleanCoupleId = coupleId.trim().toLowerCase();

  if (
    !isValidMemoryUuid(cleanCoupleId) ||
    !photoPath ||
    photoPath !== photoPath.trim() ||
    photoPath.includes('://') ||
    photoPath.includes('..') ||
    photoPath.includes('\\')
  ) {
    return false;
  }

  const segments = photoPath.split('/');
  if (segments.length !== 2) {
    return false;
  }

  const [folder, fileName] = segments;
  if (!folder || !fileName) {
    return false;
  }

  return folder === cleanCoupleId && STRICT_LOWERCASE_PHOTO_FILE_PATTERN.test(fileName);
}

export function validateMemoryPromptInput(input: {
  readonly coupleId: string;
  readonly photoPath: string;
  readonly question: string;
  readonly answer: string;
}):
  | {
      readonly ok: true;
      readonly value: {
        readonly photoPath: string;
        readonly question: string;
        readonly answer: string;
      };
    }
  | {
      readonly ok: false;
      readonly errorKey: MemoryPromptValidationErrorKey;
    } {
  const trimmedPhotoPath = input.photoPath.trim();
  if (!trimmedPhotoPath) {
    return { ok: false, errorKey: 'photoRequired' };
  }

  if (!isValidMemoryPhotoPath(trimmedPhotoPath, input.coupleId)) {
    return { ok: false, errorKey: 'invalidPhotoPath' };
  }

  const trimmedQuestion = input.question.trim();
  if (!trimmedQuestion) {
    return { ok: false, errorKey: 'questionRequired' };
  }
  if (trimmedQuestion.length > QUESTION_MAX_LENGTH) {
    return { ok: false, errorKey: 'questionTooLong' };
  }

  const trimmedAnswer = input.answer.trim();
  if (!trimmedAnswer) {
    return { ok: false, errorKey: 'answerRequired' };
  }
  if (trimmedAnswer.length > ANSWER_MAX_LENGTH) {
    return { ok: false, errorKey: 'answerTooLong' };
  }

  return {
    ok: true,
    value: {
      photoPath: trimmedPhotoPath,
      question: trimmedQuestion,
      answer: trimmedAnswer,
    },
  };
}

export function mapMemoryPromptErrorToKey(
  message?: string,
  code?: string,
): MemoryPromptErrorKey {
  const normalizedCode = (code ?? '').trim().toUpperCase();
  const normalizedMsg = (message ?? '').trim().toLowerCase();

  if (
    normalizedCode === '42P01' ||
    normalizedCode === 'PGRST205' ||
    normalizedMsg.includes('does not exist') ||
    normalizedMsg.includes('schema cache')
  ) {
    return 'schemaNotReady';
  }

  if (
    normalizedCode === '42501' ||
    normalizedMsg.includes('row-level security') ||
    normalizedMsg.includes('permission denied') ||
    normalizedMsg.includes('not authorized')
  ) {
    return 'notAuthorized';
  }

  if (
    normalizedCode === '23514' ||
    normalizedMsg.includes('photo_path') ||
    normalizedMsg.includes('invalid_photo_path')
  ) {
    return 'invalidPhotoPath';
  }

  if (
    normalizedCode === 'PGRST116' ||
    normalizedMsg.includes('not found') ||
    normalizedMsg.includes('0 rows')
  ) {
    return 'notFound';
  }

  if (
    normalizedMsg.includes('jwt') ||
    normalizedMsg.includes('not authenticated') ||
    normalizedMsg.includes('auth session')
  ) {
    return 'notAuthenticated';
  }

  if (
    normalizedMsg.includes('fetch') ||
    normalizedMsg.includes('network') ||
    normalizedMsg.includes('timeout') ||
    normalizedMsg.includes('offline')
  ) {
    return 'networkError';
  }

  return 'unknown';
}

export function mapRowToMemoryPrompt(row: MemoryPromptRow): MemoryPromptRecord {
  return {
    id: row.id,
    coupleId: row.couple_id,
    createdBy: row.created_by,
    photoPath: row.photo_path,
    question: row.question,
    answer: row.answer,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface MemoryPromptRepository {
  readonly listByCouple: (
    coupleId: string,
  ) => Promise<
    | { readonly ok: true; readonly rows: readonly MemoryPromptRow[] }
    | { readonly ok: false; readonly errorKey: MemoryPromptErrorKey }
  >;
  readonly insertPrompt: (input: {
    readonly coupleId: string;
    readonly userId: string;
    readonly photoPath: string;
    readonly question: string;
    readonly answer: string;
  }) => Promise<
    | { readonly ok: true; readonly row: MemoryPromptRow }
    | { readonly ok: false; readonly errorKey: MemoryPromptErrorKey }
  >;
  readonly updatePrompt: (input: {
    readonly id: string;
    readonly coupleId: string;
    readonly photoPath: string;
    readonly question: string;
    readonly answer: string;
  }) => Promise<
    | { readonly ok: true; readonly row: MemoryPromptRow }
    | { readonly ok: false; readonly errorKey: MemoryPromptErrorKey }
  >;
  readonly deletePrompt: (input: {
    readonly id: string;
    readonly coupleId: string;
  }) => Promise<
    | { readonly ok: true }
    | { readonly ok: false; readonly errorKey: MemoryPromptErrorKey }
  >;
}

export type MemoryPromptResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly errorKey: MemoryPromptErrorKey };

export async function executeListMemoryPrompts(
  repo: MemoryPromptRepository,
  coupleId: string,
): Promise<MemoryPromptResult<MemoryPromptRecord[]>> {
  const cleanCoupleId = coupleId.trim().toLowerCase();
  if (!isValidMemoryUuid(cleanCoupleId)) {
    return { ok: false, errorKey: 'coupleRequired' };
  }

  const res = await repo.listByCouple(cleanCoupleId);
  if (!res.ok) {
    return res;
  }

  return {
    ok: true,
    data: res.rows.map(mapRowToMemoryPrompt),
  };
}

export async function executeCreateMemoryPrompt(
  repo: MemoryPromptRepository,
  input: {
    readonly coupleId: string;
    readonly userId: string;
    readonly photoPath: string;
    readonly question: string;
    readonly answer: string;
  },
): Promise<MemoryPromptResult<MemoryPromptRecord>> {
  const cleanCoupleId = input.coupleId.trim().toLowerCase();
  const cleanUserId = input.userId.trim().toLowerCase();
  if (!isValidMemoryUuid(cleanCoupleId)) {
    return { ok: false, errorKey: 'coupleRequired' };
  }
  if (!isValidMemoryUuid(cleanUserId)) {
    return { ok: false, errorKey: 'notAuthenticated' };
  }

  const validation = validateMemoryPromptInput({
    coupleId: cleanCoupleId,
    photoPath: input.photoPath,
    question: input.question,
    answer: input.answer,
  });
  if (!validation.ok) {
    return {
      ok: false,
      errorKey: validation.errorKey === 'invalidPhotoPath' ? 'invalidPhotoPath' : 'invalidInput',
    };
  }

  const res = await repo.insertPrompt({
    coupleId: cleanCoupleId,
    userId: cleanUserId,
    photoPath: validation.value.photoPath,
    question: validation.value.question,
    answer: validation.value.answer,
  });

  if (!res.ok) {
    return res;
  }

  return { ok: true, data: mapRowToMemoryPrompt(res.row) };
}

export async function executeUpdateMemoryPrompt(
  repo: MemoryPromptRepository,
  input: {
    readonly id: string;
    readonly coupleId: string;
    readonly photoPath: string;
    readonly question: string;
    readonly answer: string;
  },
): Promise<MemoryPromptResult<MemoryPromptRecord>> {
  const cleanCoupleId = input.coupleId.trim().toLowerCase();
  const cleanId = input.id.trim().toLowerCase();
  if (!isValidMemoryUuid(cleanCoupleId)) {
    return { ok: false, errorKey: 'coupleRequired' };
  }
  if (!isValidMemoryUuid(cleanId)) {
    return { ok: false, errorKey: 'notFound' };
  }

  const validation = validateMemoryPromptInput({
    coupleId: cleanCoupleId,
    photoPath: input.photoPath,
    question: input.question,
    answer: input.answer,
  });
  if (!validation.ok) {
    return {
      ok: false,
      errorKey: validation.errorKey === 'invalidPhotoPath' ? 'invalidPhotoPath' : 'invalidInput',
    };
  }

  const res = await repo.updatePrompt({
    id: cleanId,
    coupleId: cleanCoupleId,
    photoPath: validation.value.photoPath,
    question: validation.value.question,
    answer: validation.value.answer,
  });

  if (!res.ok) {
    return res;
  }

  return { ok: true, data: mapRowToMemoryPrompt(res.row) };
}

export async function executeDeleteMemoryPrompt(
  repo: MemoryPromptRepository,
  input: {
    readonly id: string;
    readonly coupleId: string;
  },
): Promise<MemoryPromptResult<null>> {
  const cleanCoupleId = input.coupleId.trim().toLowerCase();
  const cleanId = input.id.trim().toLowerCase();
  if (!isValidMemoryUuid(cleanCoupleId)) {
    return { ok: false, errorKey: 'coupleRequired' };
  }
  if (!isValidMemoryUuid(cleanId)) {
    return { ok: false, errorKey: 'notFound' };
  }

  const res = await repo.deletePrompt({
    id: cleanId,
    coupleId: cleanCoupleId,
  });
  if (!res.ok) {
    return res;
  }

  return { ok: true, data: null };
}

// ---------------------------------------------------------------------------
// Guess the Memory gameplay state helpers
// ---------------------------------------------------------------------------

function normalizeUniqueIds(ids: readonly string[]): string[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const clean = id.trim();
    if (!clean || seen.has(clean)) {
      continue;
    }
    seen.add(clean);
    unique.push(clean);
  }
  return unique;
}

export function createGuessGameState(
  memoryIds: readonly string[],
  startId?: string,
): GuessGameState {
  const orderIds = normalizeUniqueIds(memoryIds);
  const requestedIndex = startId ? orderIds.indexOf(startId) : 0;
  return {
    orderIds,
    currentIndex: requestedIndex >= 0 ? requestedIndex : 0,
    isAnswerRevealed: false,
    seenIds: [],
  };
}

export function getCurrentMemoryId(state: GuessGameState): string | null {
  return state.orderIds[state.currentIndex] ?? null;
}

export function revealMemoryAnswer(state: GuessGameState): GuessGameState {
  const currentId = getCurrentMemoryId(state);
  if (!currentId || state.isAnswerRevealed) {
    return state;
  }

  const nextSeen = state.seenIds.includes(currentId)
    ? state.seenIds
    : [...state.seenIds, currentId];

  return {
    ...state,
    isAnswerRevealed: true,
    seenIds: nextSeen,
  };
}

export function advanceToNextMemory(state: GuessGameState): GuessGameState {
  if (state.orderIds.length === 0) {
    return state;
  }
  if (state.orderIds.length === 1) {
    return {
      ...state,
      currentIndex: 0,
      isAnswerRevealed: false,
    };
  }
  return {
    ...state,
    currentIndex: (state.currentIndex + 1) % state.orderIds.length,
    isAnswerRevealed: false,
  };
}

export function goToPreviousMemory(state: GuessGameState): GuessGameState {
  if (state.orderIds.length === 0) {
    return state;
  }
  if (state.orderIds.length === 1) {
    return {
      ...state,
      currentIndex: 0,
      isAnswerRevealed: false,
    };
  }
  return {
    ...state,
    currentIndex: (state.currentIndex - 1 + state.orderIds.length) % state.orderIds.length,
    isAnswerRevealed: false,
  };
}

export function shuffleGuessGame(
  memoryIds: readonly string[],
  randomFn: () => number = Math.random,
): GuessGameState {
  const copy = normalizeUniqueIds(memoryIds);
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const raw = randomFn();
    const bounded = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 1 - Number.EPSILON) : 0;
    const swapIdx = Math.floor(bounded * (i + 1));
    const current = copy[i];
    const target = copy[swapIdx];
    if (current !== undefined && target !== undefined) {
      copy[i] = target;
      copy[swapIdx] = current;
    }
  }
  return {
    orderIds: copy,
    currentIndex: 0,
    isAnswerRevealed: false,
    seenIds: [],
  };
}

export function reconcileGuessGameState(
  state: GuessGameState,
  availableIds: readonly string[],
): GuessGameState {
  const cleanAvailable = normalizeUniqueIds(availableIds);
  if (cleanAvailable.length === 0) {
    return {
      orderIds: [],
      currentIndex: 0,
      isAnswerRevealed: false,
      seenIds: [],
    };
  }

  const availableSet = new Set(cleanAvailable);
  const currentId = getCurrentMemoryId(state);

  // Preserve existing relative order for still-present memories and append newly created ones.
  const preservedOrder = state.orderIds.filter((id) => availableSet.has(id));
  const preservedSet = new Set(preservedOrder);
  const nextOrder = [
    ...preservedOrder,
    ...cleanAvailable.filter((id) => !preservedSet.has(id)),
  ];

  const nextIndex = currentId ? nextOrder.indexOf(currentId) : -1;
  const resolvedIndex = nextIndex >= 0 ? nextIndex : 0;
  const keepsSameCurrent = nextIndex >= 0;

  return {
    orderIds: nextOrder,
    currentIndex: resolvedIndex,
    isAnswerRevealed: keepsSameCurrent ? state.isAnswerRevealed : false,
    seenIds: state.seenIds.filter((id) => availableSet.has(id)),
  };
}
