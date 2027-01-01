import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGeminiGenerationConfig,
  GEMINI_MODELS,
  isInvalidApiKeyError,
  requestGeminiJsonWithFallback,
  shouldFallbackGeminiResponse
} from '../js/features/voice/geminiTransport.js';

const SAMPLE_SCHEMA = { type: 'ARRAY', items: { type: 'OBJECT', properties: { type: { type: 'STRING' } } } };
const SAMPLE_PAYLOAD = {
  systemInstruction: { parts: [{ text: 'test' }] },
  contents: [{ parts: [{ inlineData: { mimeType: 'audio/mp4', data: 'AAAA' } }] }]
};

function makeJsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  };
}

test('default GEMINI_MODELS prioritizes gemini-3.5-flash-lite, then gemini-helium, then gemini-4-hydrogen', () => {
  assert.deepEqual(GEMINI_MODELS, [
    'gemini-3.5-flash-lite',
    'gemini-helium',
    'gemini-4-hydrogen'
  ]);
});

test('buildGeminiGenerationConfig omits deprecated temperature and selects valid thinkingLevel per model', () => {
  const liteCfg = buildGeminiGenerationConfig('gemini-3.5-flash-lite', SAMPLE_SCHEMA);
  assert.equal(liteCfg.thinkingConfig.thinkingLevel, 'MINIMAL');
  assert.equal('temperature' in liteCfg, false);
  assert.equal(liteCfg.responseMimeType, 'application/json');

  const heliumCfg = buildGeminiGenerationConfig('gemini-helium', SAMPLE_SCHEMA);
  assert.equal(heliumCfg.thinkingConfig.thinkingLevel, 'MINIMAL');
  assert.equal('temperature' in heliumCfg, false);

  const hydrogenCfg = buildGeminiGenerationConfig('gemini-4-hydrogen', SAMPLE_SCHEMA);
  assert.equal(hydrogenCfg.thinkingConfig.thinkingLevel, 'LOW');
  assert.equal('temperature' in hydrogenCfg, false);
});

test('isInvalidApiKeyError and shouldFallbackGeminiResponse classify errors accurately', () => {
  assert.equal(isInvalidApiKeyError(401, 'Unauthorized'), true);
  assert.equal(isInvalidApiKeyError(400, 'API key not valid. Please pass a valid API key.'), true);
  assert.equal(isInvalidApiKeyError(403, 'Request rejected in accordance with our terms of use'), false);

  assert.equal(shouldFallbackGeminiResponse(401, 'Unauthorized'), false);
  assert.equal(shouldFallbackGeminiResponse(400, 'API key not valid'), false);
  assert.equal(shouldFallbackGeminiResponse(403, 'Request rejected in accordance with our terms of use'), true);
  assert.equal(shouldFallbackGeminiResponse(404, 'Not found'), true);
  assert.equal(shouldFallbackGeminiResponse(429, 'RESOURCE_EXHAUSTED'), true);
  assert.equal(shouldFallbackGeminiResponse(500, 'Internal error'), true);
  assert.equal(shouldFallbackGeminiResponse(503, 'Service unavailable'), true);
});

test('falls back to next model when primary model hangs past perModelTimeoutMs', async () => {
  const calledModels = [];
  const fetchImpl = (url, init) => {
    const model = url.match(/models\/([^:]+):generateContent/)?.[1];
    calledModels.push(model);

    if (model === 'gemini-3.5-flash-lite') {
      return new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        }, { once: true });
      });
    }

    return Promise.resolve(
      makeJsonResponse(200, {
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: 'reasoning...' },
                { text: '[{"type":"meal","category":"우유","note":"우유 150ml"}]' }
              ]
            }
          }
        ]
      })
    );
  };

  const actions = await requestGeminiJsonWithFallback({
    basePayload: SAMPLE_PAYLOAD,
    responseSchema: SAMPLE_SCHEMA,
    apiKey: 'test-key',
    perModelTimeoutMs: 25,
    fetchImpl,
    warn: () => {}
  });

  assert.deepEqual(calledModels, ['gemini-3.5-flash-lite', 'gemini-helium']);
  assert.deepEqual(actions, [{ type: 'meal', category: '우유', note: '우유 150ml' }]);
});

test('falls back across 500, model-specific 403, empty response, and malformed JSON', async () => {
  const calledModels = [];
  const fetchImpl = async (url) => {
    const model = url.match(/models\/([^:]+):generateContent/)?.[1];
    calledModels.push(model);

    if (model === 'gemini-3.5-flash-lite') {
      return makeJsonResponse(500, { error: { message: 'Internal server error' } });
    }
    if (model === 'gemini-helium') {
      return makeJsonResponse(403, { error: { message: 'Request rejected in accordance with our terms of use' } });
    }
    return makeJsonResponse(200, {
      candidates: [{ content: { parts: [{ text: '[{"type":"sleep","action":"start"}]' }] } }]
    });
  };

  const actions = await requestGeminiJsonWithFallback({
    basePayload: SAMPLE_PAYLOAD,
    responseSchema: SAMPLE_SCHEMA,
    apiKey: 'test-key',
    fetchImpl,
    warn: () => {}
  });

  assert.deepEqual(calledModels, ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen']);
  assert.deepEqual(actions, [{ type: 'sleep', action: 'start' }]);
});

test('falls back when model returns empty text or invalid JSON', async () => {
  const calledModels = [];
  const fetchImpl = async (url) => {
    const model = url.match(/models\/([^:]+):generateContent/)?.[1];
    calledModels.push(model);

    if (model === 'gemini-3.5-flash-lite') {
      return makeJsonResponse(200, { candidates: [{ content: { parts: [{ thought: true, text: 'only thought' }] } }] });
    }
    if (model === 'gemini-helium') {
      return makeJsonResponse(200, { candidates: [{ content: { parts: [{ text: '{bad json' }] } }] });
    }
    return makeJsonResponse(200, {
      candidates: [{ content: { parts: [{ text: '[{"type":"checklist","text":"물티슈"}]' }] } }]
    });
  };

  const actions = await requestGeminiJsonWithFallback({
    basePayload: SAMPLE_PAYLOAD,
    responseSchema: SAMPLE_SCHEMA,
    apiKey: 'test-key',
    fetchImpl,
    warn: () => {}
  });

  assert.deepEqual(calledModels, ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen']);
  assert.deepEqual(actions, [{ type: 'checklist', text: '물티슈' }]);
});

test('stops immediately without fallback on invalid API key (401 or 400 invalid key)', async () => {
  const calledModels = [];
  const fetchImpl = async (url) => {
    const model = url.match(/models\/([^:]+):generateContent/)?.[1];
    calledModels.push(model);
    return makeJsonResponse(400, { error: { message: 'API key not valid. Please pass a valid API key.' } });
  };

  await assert.rejects(
    () =>
      requestGeminiJsonWithFallback({
        basePayload: SAMPLE_PAYLOAD,
        responseSchema: SAMPLE_SCHEMA,
        apiKey: 'bad-key',
        fetchImpl,
        warn: () => {}
      }),
    /Gemini API error: 400/
  );
  assert.deepEqual(calledModels, ['gemini-3.5-flash-lite']);
});

test('propagates external AbortSignal immediately without falling back to next model', async () => {
  const externalController = new AbortController();
  const calledModels = [];

  const fetchImpl = (url, init) => {
    const model = url.match(/models\/([^:]+):generateContent/)?.[1];
    calledModels.push(model);
    return new Promise((_, reject) => {
      init.signal.addEventListener('abort', () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      }, { once: true });
      setTimeout(() => externalController.abort(), 15);
    });
  };

  await assert.rejects(
    () =>
      requestGeminiJsonWithFallback({
        basePayload: SAMPLE_PAYLOAD,
        responseSchema: SAMPLE_SCHEMA,
        apiKey: 'test-key',
        perModelTimeoutMs: 5000,
        signal: externalController.signal,
        fetchImpl,
        warn: () => {}
      }),
    (err) => err?.name === 'AbortError'
  );
  assert.deepEqual(calledModels, ['gemini-3.5-flash-lite']);
});
