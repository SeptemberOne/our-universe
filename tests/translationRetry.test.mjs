import assert from 'node:assert/strict';
import test from 'node:test';

import {
  TRANSIENT_BACKOFF_BASE_MS,
  TRANSIENT_BACKOFF_JITTER_MS,
  buildSystemPrompt,
  classifyAiError,
  computeTransientBackoffMs,
  resolveTranslationFailureResponse,
  runTranslationWithFallback,
} from '../functions/api/translate-letter.ts';
import {
  createTranslationRequestDeduplicator,
  executeTranslationFetchWithRetry,
  mapTranslationErrorToKey,
  parseRetryAfterMs,
  resolveRetryForceRegenerate,
  shouldRetryTranslationResponse,
} from '../src/features/loveLetters/letterTranslationLogic.ts';

function validZhResponse(title = '星光下的信', body = '亲爱的，我会一直陪着你。') {
  return {
    response: JSON.stringify({
      title,
      body,
      customOccasion: null,
    }),
  };
}

test('classifyAiError distinguishes rate limits, timeouts, transient upstream and non-retryable errors', () => {
  assert.equal(classifyAiError(new Error('429 Too Many Requests')), 'rateLimit');
  assert.equal(classifyAiError({ status: 429, message: 'quota exceeded' }), 'rateLimit');

  const timeoutErr = new Error('request timed out');
  timeoutErr.name = 'TimeoutError';
  assert.equal(classifyAiError(timeoutErr), 'timeout');
  assert.equal(classifyAiError({ status: 504 }), 'timeout');

  assert.equal(classifyAiError(new Error('503 Service Unavailable')), 'transientUpstream');
  assert.equal(classifyAiError({ status: 502, message: 'bad gateway' }), 'transientUpstream');
  assert.equal(classifyAiError({ code: 3040, message: 'capacity limit reached' }), 'transientUpstream');

  assert.equal(classifyAiError({ status: 400, message: 'bad model schema' }), 'nonRetryable');
  assert.equal(classifyAiError(new Error('invalid input payload')), 'nonRetryable');
});

test('resolveTranslationFailureResponse avoids collapsing all failures to 503 and sets Retry-After appropriately', () => {
  const rateLimit = resolveTranslationFailureResponse(new Set(['rateLimit']));
  assert.equal(rateLimit.status, 429);
  assert.equal(rateLimit.errorKey, 'rateLimited');
  assert.equal(rateLimit.retryAfterSeconds, 5);

  const upstream = resolveTranslationFailureResponse(new Set(['transientUpstream']));
  assert.equal(upstream.status, 503);
  assert.equal(upstream.errorKey, 'serviceUnavailable');
  assert.equal(upstream.retryAfterSeconds, 2);

  const timeout = resolveTranslationFailureResponse(new Set(['timeout']));
  assert.equal(timeout.status, 504);
  assert.equal(timeout.errorKey, 'networkError');
  assert.equal(timeout.retryAfterSeconds, 2);

  const quality = resolveTranslationFailureResponse(new Set(['qualityRejected']));
  assert.equal(quality.status, 422);
  assert.equal(quality.errorKey, 'emptyResponse');
  assert.equal(quality.retryAfterSeconds, undefined);

  const invalid = resolveTranslationFailureResponse(new Set(['invalidOutput']));
  assert.equal(invalid.status, 502);
  assert.equal(invalid.errorKey, 'emptyResponse');
  assert.equal(invalid.retryAfterSeconds, undefined);

  const nonRetryable = resolveTranslationFailureResponse(new Set(['nonRetryable']));
  assert.equal(nonRetryable.status, 502);
  assert.equal(nonRetryable.errorKey, 'serviceUnavailable');
});

test('computeTransientBackoffMs stays within bounded jittered window', () => {
  assert.equal(computeTransientBackoffMs(0, () => 0), TRANSIENT_BACKOFF_BASE_MS);
  assert.equal(
    computeTransientBackoffMs(0, () => 0.999999),
    TRANSIENT_BACKOFF_BASE_MS + TRANSIENT_BACKOFF_JITTER_MS,
  );
});

test('runTranslationWithFallback retries a transient error once on the same model with backoff and succeeds', async () => {
  const calls = [];
  const sleeps = [];
  const diagnostics = [];
  let count = 0;

  const result = await runTranslationWithFallback({
    ai: {
      run: async (model) => {
        calls.push(model);
        count += 1;
        if (count === 1) {
          throw new Error('503 Service Unavailable');
        }
        return validZhResponse();
      },
    },
    models: ['model-primary', 'model-secondary'],
    targetLanguage: 'zh-CN',
    systemPrompt: buildSystemPrompt('zh-CN'),
    userPrompt: '{"title":"Secret Title","body":"Secret Body","customOccasion":null}',
    sourceText: 'Secret Title\nSecret Body',
    expectCustomOccasion: false,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0.5,
    onDiagnostic: (event) => diagnostics.push(event),
  });

  assert.equal(result.ok, true);
  assert.equal(result.model, 'model-primary');
  assert.deepEqual(calls, ['model-primary', 'model-primary']);
  assert.equal(sleeps.length, 1);
  assert.equal(sleeps[0], Math.round(TRANSIENT_BACKOFF_BASE_MS + 0.5 * TRANSIENT_BACKOFF_JITTER_MS));
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].failureKind, 'transientUpstream');
  // Diagnostics must never include letter content or secrets.
  assert.equal(JSON.stringify(diagnostics).includes('Secret'), false);
});

test('runTranslationWithFallback falls back to secondary model after exhausting primary transient retry', async () => {
  const calls = [];
  const sleeps = [];

  const result = await runTranslationWithFallback({
    ai: {
      run: async (model) => {
        calls.push(model);
        if (model === 'model-primary') {
          throw new Error('503 temporarily unavailable');
        }
        return validZhResponse('回退成功', '这是次模型生成的自然中文。');
      },
    },
    models: ['model-primary', 'model-secondary'],
    targetLanguage: 'zh-CN',
    systemPrompt: buildSystemPrompt('zh-CN'),
    userPrompt: '{}',
    sourceText: 'Hello',
    expectCustomOccasion: false,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0.2,
    onDiagnostic: () => {},
  });

  assert.equal(result.ok, true);
  assert.equal(result.model, 'model-secondary');
  assert.deepEqual(calls, ['model-primary', 'model-primary', 'model-secondary']);
  assert.equal(sleeps.length, 1);
});

test('runTranslationWithFallback bounds total transient retries across all models and returns 503 with Retry-After', async () => {
  const calls = [];
  const sleeps = [];

  const result = await runTranslationWithFallback({
    ai: {
      run: async (model) => {
        calls.push(model);
        throw new Error('503 Service Unavailable');
      },
    },
    models: ['model-primary', 'model-secondary'],
    targetLanguage: 'zh-CN',
    systemPrompt: buildSystemPrompt('zh-CN'),
    userPrompt: '{}',
    sourceText: 'Hello',
    expectCustomOccasion: false,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0,
    onDiagnostic: () => {},
  });

  assert.equal(result.ok, false);
  assert.equal(result.failure.status, 503);
  assert.equal(result.failure.retryAfterSeconds, 2);
  // 1 initial + 1 retry per model = 4 total calls, 2 backoffs.
  assert.deepEqual(calls, ['model-primary', 'model-primary', 'model-secondary', 'model-secondary']);
  assert.equal(sleeps.length, 2);
});

test('runTranslationWithFallback distinguishes quality-gate rejection (422) and invalid output (502) from 503', async () => {
  const qualityResult = await runTranslationWithFallback({
    ai: {
      run: async () => validZhResponse('标题', 'trước遇见你之前'),
    },
    models: ['model-primary', 'model-secondary'],
    targetLanguage: 'zh-CN',
    systemPrompt: buildSystemPrompt('zh-CN'),
    userPrompt: '{}',
    sourceText: 'Before I met you',
    expectCustomOccasion: false,
    sleep: async () => {},
    onDiagnostic: () => {},
  });

  assert.equal(qualityResult.ok, false);
  assert.equal(qualityResult.failure.status, 422);
  assert.equal(qualityResult.failure.failureKind, 'qualityRejected');
  assert.equal(qualityResult.failure.errorKey, 'emptyResponse');

  const invalidResult = await runTranslationWithFallback({
    ai: {
      run: async () => ({ response: 'not json at all' }),
    },
    models: ['model-primary'],
    targetLanguage: 'zh-CN',
    systemPrompt: buildSystemPrompt('zh-CN'),
    userPrompt: '{}',
    sourceText: 'Hello',
    expectCustomOccasion: false,
    sleep: async () => {},
    onDiagnostic: () => {},
  });

  assert.equal(invalidResult.ok, false);
  assert.equal(invalidResult.failure.status, 502);
  assert.equal(invalidResult.failure.failureKind, 'invalidOutput');
});

test('runTranslationWithFallback enforces total execution time budget and returns 504 timeout', async () => {
  let fakeClock = 0;
  const calls = [];

  const result = await runTranslationWithFallback({
    ai: {
      run: async (model) => {
        calls.push(model);
        fakeClock += 1200;
        const err = new Error('timed out');
        err.name = 'TimeoutError';
        throw err;
      },
    },
    models: ['model-primary', 'model-secondary'],
    targetLanguage: 'zh-CN',
    systemPrompt: buildSystemPrompt('zh-CN'),
    userPrompt: '{}',
    sourceText: 'Hello',
    expectCustomOccasion: false,
    now: () => fakeClock,
    totalBudgetMs: 1000,
    sleep: async (ms) => {
      fakeClock += ms;
    },
    onDiagnostic: () => {},
  });

  assert.equal(result.ok, false);
  assert.equal(result.failure.status, 504);
  assert.equal(result.failure.errorKey, 'networkError');
  assert.equal(calls.length, 1);
});

test('client parseRetryAfterMs parses seconds, HTTP-date, clamps to ceiling and falls back safely', () => {
  assert.equal(parseRetryAfterMs('1', { maxDelayMs: 2000, defaultDelayMs: 600 }), 1000);
  assert.equal(parseRetryAfterMs('15', { maxDelayMs: 2000, defaultDelayMs: 600 }), 2000);
  assert.equal(parseRetryAfterMs('0', { maxDelayMs: 2000, defaultDelayMs: 600 }), 0);
  assert.equal(parseRetryAfterMs(null, { maxDelayMs: 2000, defaultDelayMs: 600 }), 600);
  assert.equal(parseRetryAfterMs('invalid', { maxDelayMs: 2000, defaultDelayMs: 600 }), 600);

  const nowMs = Date.parse('2026-11-30T14:00:00Z');
  assert.equal(
    parseRetryAfterMs('Mon, 30 Nov 2026 14:00:01 GMT', {
      maxDelayMs: 2000,
      defaultDelayMs: 600,
      nowMs,
    }),
    1000,
  );
});

test('executeTranslationFetchWithRetry performs at most one automatic retry on 502/503 and prevents retry loops', async () => {
  const mkResponse = (status, retryAfter = null) => ({
    status,
    headers: {
      get: (name) => (name.toLowerCase() === 'retry-after' ? retryAfter : null),
    },
  });

  // 503 followed by 200 -> retries once respecting Retry-After
  const sleeps1 = [];
  let calls1 = 0;
  const res1 = await executeTranslationFetchWithRetry({
    performFetch: async () => {
      calls1 += 1;
      return calls1 === 1 ? mkResponse(503, '1') : mkResponse(200);
    },
    sleep: async (ms) => sleeps1.push(ms),
  });
  assert.equal(res1.status, 200);
  assert.equal(calls1, 2);
  assert.deepEqual(sleeps1, [1000]);

  // Persistent 503 -> stops after 1 retry (2 total calls), no loop
  const sleeps2 = [];
  let calls2 = 0;
  const res2 = await executeTranslationFetchWithRetry({
    performFetch: async () => {
      calls2 += 1;
      return mkResponse(503, '10');
    },
    sleep: async (ms) => sleeps2.push(ms),
    maxRetryAfterMs: 1500,
  });
  assert.equal(res2.status, 503);
  assert.equal(calls2, 2);
  assert.deepEqual(sleeps2, [1500]);

  // Non-502/503 errors (429, 422, 401, 504) -> zero automatic retries
  for (const status of [401, 404, 422, 429, 500, 504]) {
    let calls = 0;
    const res = await executeTranslationFetchWithRetry({
      performFetch: async () => {
        calls += 1;
        return mkResponse(status, '1');
      },
      sleep: async () => {
        throw new Error('should not sleep');
      },
    });
    assert.equal(res.status, status);
    assert.equal(calls, 1);
    assert.equal(shouldRetryTranslationResponse(status, 0), false);
  }
});

test('resolveRetryForceRegenerate preserves cache lookup when no cached translation exists', () => {
  assert.equal(resolveRetryForceRegenerate(null), false);
  assert.equal(resolveRetryForceRegenerate(undefined), false);
  assert.equal(
    resolveRetryForceRegenerate({
      id: 't1',
      letterId: 'l1',
      coupleId: 'c1',
      targetLanguage: 'zh-CN',
      translatedTitle: '标题',
      translatedBody: '正文',
      translatedCustomOccasion: null,
      sourceHash: 'a'.repeat(64),
      sourceUpdatedAt: '2026-11-30T14:00:00Z',
      provider: 'cloudflare-workers-ai',
      model: 'm1',
      createdAt: '2026-11-30T14:00:00Z',
      updatedAt: '2026-11-30T14:00:00Z',
    }),
    true,
  );
  assert.equal(mapTranslationErrorToKey({ status: 422 }), 'emptyResponse');
  assert.equal(mapTranslationErrorToKey({ status: 504 }), 'networkError');
});

test('createTranslationRequestDeduplicator coalesces concurrent requests including forced regeneration', async () => {
  const deduper = createTranslationRequestDeduplicator();
  let executions = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });

  const p1 = deduper.run('letter-1:zh-CN:2026-11-30', async () => {
    executions += 1;
    await gate;
    return { ok: true };
  });
  const p2 = deduper.run('letter-1:zh-CN:2026-11-30', async () => {
    executions += 1;
    return { ok: false };
  });

  assert.equal(deduper.pendingCount(), 1);
  release();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(executions, 1);
  assert.deepEqual(r1, { ok: true });
  assert.deepEqual(r2, { ok: true });
  assert.equal(deduper.pendingCount(), 0);
});
