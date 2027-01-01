export const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-helium',
  'gemini-4-hydrogen'
];

export const DEFAULT_PER_MODEL_TIMEOUT_MS = 9000;

const API_KEY_ERROR_RE = /api[\s_-]*key[\s_-]*(?:not[\s_-]*valid|invalid|expired|missing)|api_key_invalid/i;

export function buildGeminiGenerationConfig(model, responseSchema) {
  const modelId = String(model || '');
  const thinkingLevel = modelId === 'gemini-4-hydrogen' ? 'LOW' : 'MINIMAL';
  return {
    thinkingConfig: { thinkingLevel },
    responseMimeType: 'application/json',
    responseSchema
  };
}

export function isInvalidApiKeyError(status, detail = '') {
  if (status === 401) return true;
  if ((status === 400 || status === 403) && API_KEY_ERROR_RE.test(String(detail || ''))) {
    return true;
  }
  return false;
}

export function shouldFallbackGeminiResponse(status, detail = '') {
  if (isInvalidApiKeyError(status, detail)) return false;
  if (status >= 500) return true;
  if (status === 400 || status === 403 || status === 404 || status === 408 || status === 429) {
    return true;
  }
  return /not found|not supported|unsupported|deprecated|unknown model|quota|resource_exhausted|overloaded|unavailable|timeout|timed out|internal/i.test(
    String(detail || '')
  );
}

export function extractTextFromGeminiResponse(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts
    .filter((part) => !part?.thought && typeof part?.text === 'string')
    .map((part) => part.text)
    .join('')
    .trim();
}

function createAbortError(message = 'Aborted') {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

async function fetchWithModelTimeout(fetchImpl, url, init, externalSignal, timeoutMs) {
  if (externalSignal?.aborted) {
    throw createAbortError('Request aborted');
  }

  const controller = new AbortController();
  let timedOut = false;
  let timerId = null;

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
    timerId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (externalSignal?.aborted) {
      throw createAbortError('Request aborted');
    }
    if (timedOut) {
      const timeoutErr = new Error(`Gemini API timeout (${timeoutMs}ms)`);
      timeoutErr.code = 'GEMINI_TIMEOUT';
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (timerId !== null) clearTimeout(timerId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function requestGeminiJsonWithFallback({
  basePayload,
  responseSchema,
  apiKey,
  models = GEMINI_MODELS,
  perModelTimeoutMs = DEFAULT_PER_MODEL_TIMEOUT_MS,
  signal = null,
  fetchImpl = (...args) => fetch(...args),
  warn = (...args) => console.warn(...args)
}) {
  const modelList = Array.isArray(models) && models.length > 0 ? models : GEMINI_MODELS;
  let lastError = null;

  for (let i = 0; i < modelList.length; i++) {
    const model = modelList[i];
    const hasNext = i < modelList.length - 1;
    const generationConfig = buildGeminiGenerationConfig(model, responseSchema);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    let response;
    try {
      response = await fetchWithModelTimeout(
        fetchImpl,
        url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify({ ...basePayload, generationConfig })
        },
        signal,
        perModelTimeoutMs
      );
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) {
        throw err;
      }
      lastError = err;
      if (hasNext && err?.code === 'GEMINI_TIMEOUT') {
        warn(`Gemini 모델(${model}) 응답 시간 초과, 폴백 모델(${modelList[i + 1]})로 재시도합니다.`);
        continue;
      }
      throw err;
    }

    if (!response.ok) {
      let detail = '';
      try {
        const errJson = await response.json();
        detail = errJson?.error?.message || '';
      } catch (_) {}
      const err = new Error(`Gemini API error: ${response.status}${detail ? ` (${detail})` : ''}`);
      lastError = err;
      if (hasNext && shouldFallbackGeminiResponse(response.status, detail)) {
        warn(`Gemini 모델(${model}) 실패(${response.status}), 폴백 모델(${modelList[i + 1]})로 재시도합니다.`);
        continue;
      }
      throw err;
    }

    let data;
    try {
      data = await response.json();
    } catch (parseErr) {
      const err = new Error(`Invalid Gemini JSON body (${model})`);
      lastError = err;
      if (hasNext) {
        warn(`Gemini 모델(${model}) 응답 본문 파싱 실패, 폴백 모델(${modelList[i + 1]})로 재시도합니다.`);
        continue;
      }
      throw err;
    }

    const rawJson = extractTextFromGeminiResponse(data);
    if (!rawJson) {
      const err = new Error(`Empty Gemini response (${model})`);
      lastError = err;
      if (hasNext) {
        warn(`Gemini 모델(${model}) 빈 응답, 폴백 모델(${modelList[i + 1]})로 재시도합니다.`);
        continue;
      }
      throw err;
    }

    let actions;
    try {
      actions = JSON.parse(rawJson);
    } catch (_) {
      const err = new Error(`Malformed Gemini JSON (${model})`);
      lastError = err;
      if (hasNext) {
        warn(`Gemini 모델(${model}) JSON 형식 오류, 폴백 모델(${modelList[i + 1]})로 재시도합니다.`);
        continue;
      }
      throw err;
    }

    return Array.isArray(actions) ? actions : [actions];
  }

  throw lastError || new Error('Gemini API error');
}
