import { getSupabaseClient } from '@/lib/supabase';
import {
  executeCreateMemoryPrompt,
  executeDeleteMemoryPrompt,
  executeListMemoryPrompts,
  executeUpdateMemoryPrompt,
  mapMemoryPromptErrorToKey,
  type MemoryPromptRepository,
  type MemoryPromptResult,
} from './memoryPromptLogic';
import type { MemoryPromptRecord } from './types';

const MEMORY_PROMPT_COLUMNS =
  'id, couple_id, created_by, photo_path, question, answer, created_at, updated_at';

function createSupabaseMemoryPromptRepository(): MemoryPromptRepository | null {
  const client = getSupabaseClient();
  if (!client) {
    return null;
  }

  return {
    async listByCouple(coupleId) {
      try {
        const { data, error } = await client
          .from('memory_prompts')
          .select(MEMORY_PROMPT_COLUMNS)
          .eq('couple_id', coupleId)
          .order('created_at', { ascending: false });

        if (error) {
          return { ok: false, errorKey: mapMemoryPromptErrorToKey(error.message, error.code) };
        }

        return { ok: true, rows: data ?? [] };
      } catch (error) {
        const message = error instanceof Error ? error.message : undefined;
        return { ok: false, errorKey: mapMemoryPromptErrorToKey(message) };
      }
    },

    async insertPrompt(input) {
      try {
        const { data, error } = await client
          .from('memory_prompts')
          .insert({
            couple_id: input.coupleId,
            created_by: input.userId,
            photo_path: input.photoPath,
            question: input.question,
            answer: input.answer,
          })
          .select(MEMORY_PROMPT_COLUMNS)
          .single();

        if (error || !data) {
          return {
            ok: false,
            errorKey: mapMemoryPromptErrorToKey(error?.message, error?.code),
          };
        }

        return { ok: true, row: data };
      } catch (error) {
        const message = error instanceof Error ? error.message : undefined;
        return { ok: false, errorKey: mapMemoryPromptErrorToKey(message) };
      }
    },

    async updatePrompt(input) {
      try {
        const { data, error } = await client
          .from('memory_prompts')
          .update({
            photo_path: input.photoPath,
            question: input.question,
            answer: input.answer,
          })
          .eq('id', input.id)
          .eq('couple_id', input.coupleId)
          .select(MEMORY_PROMPT_COLUMNS)
          .single();

        if (error || !data) {
          return {
            ok: false,
            errorKey: mapMemoryPromptErrorToKey(error?.message, error?.code),
          };
        }

        return { ok: true, row: data };
      } catch (error) {
        const message = error instanceof Error ? error.message : undefined;
        return { ok: false, errorKey: mapMemoryPromptErrorToKey(message) };
      }
    },

    async deletePrompt(input) {
      try {
        const { data, error } = await client
          .from('memory_prompts')
          .delete()
          .eq('id', input.id)
          .eq('couple_id', input.coupleId)
          .select('id');

        if (error) {
          return { ok: false, errorKey: mapMemoryPromptErrorToKey(error.message, error.code) };
        }

        if (!data || data.length === 0) {
          return { ok: false, errorKey: 'notFound' };
        }

        return { ok: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : undefined;
        return { ok: false, errorKey: mapMemoryPromptErrorToKey(message) };
      }
    },
  };
}

export async function listMemoryPrompts(
  coupleId: string,
): Promise<MemoryPromptResult<MemoryPromptRecord[]>> {
  const repo = createSupabaseMemoryPromptRepository();
  if (!repo) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  return executeListMemoryPrompts(repo, coupleId);
}

export async function createMemoryPrompt(input: {
  readonly coupleId: string;
  readonly userId: string;
  readonly photoPath: string;
  readonly question: string;
  readonly answer: string;
}): Promise<MemoryPromptResult<MemoryPromptRecord>> {
  const repo = createSupabaseMemoryPromptRepository();
  if (!repo) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  return executeCreateMemoryPrompt(repo, input);
}

export async function updateMemoryPrompt(input: {
  readonly id: string;
  readonly coupleId: string;
  readonly photoPath: string;
  readonly question: string;
  readonly answer: string;
}): Promise<MemoryPromptResult<MemoryPromptRecord>> {
  const repo = createSupabaseMemoryPromptRepository();
  if (!repo) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  return executeUpdateMemoryPrompt(repo, input);
}

export async function deleteMemoryPrompt(input: {
  readonly id: string;
  readonly coupleId: string;
}): Promise<MemoryPromptResult<null>> {
  const repo = createSupabaseMemoryPromptRepository();
  if (!repo) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  return executeDeleteMemoryPrompt(repo, input);
}
