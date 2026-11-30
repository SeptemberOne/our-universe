export const MAX_MEMORY_QUESTION_LENGTH = 280;
export const MAX_MEMORY_ANSWER_LENGTH = 400;

export interface MemoryPromptRecord {
  readonly id: string;
  readonly coupleId: string;
  readonly createdBy: string;
  readonly photoPath: string;
  readonly question: string;
  readonly answer: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface MemoryPromptRow {
  readonly id: string;
  readonly couple_id: string;
  readonly created_by: string;
  readonly photo_path: string;
  readonly question: string;
  readonly answer: string;
  readonly created_at: string;
  readonly updated_at: string;
}

export type MemoryPromptValidationErrorKey =
  | 'photoRequired'
  | 'invalidPhotoPath'
  | 'questionRequired'
  | 'questionTooLong'
  | 'answerRequired'
  | 'answerTooLong';

export type MemoryPromptErrorKey =
  | 'notConfigured'
  | 'notAuthenticated'
  | 'coupleRequired'
  | 'invalidInput'
  | 'invalidPhotoPath'
  | 'notAuthorized'
  | 'notFound'
  | 'networkError'
  | 'schemaNotReady'
  | 'unknown';

export interface GuessGameState {
  readonly orderIds: readonly string[];
  readonly currentIndex: number;
  readonly isAnswerRevealed: boolean;
  readonly seenIds: readonly string[];
}
