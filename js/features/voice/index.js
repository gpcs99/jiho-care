import { applyGeminiActions, handleVoiceTranscript } from './executor.js';
import {
  analyzeAudioWithGemini,
  analyzeInlineAudioWithGemini,
  configureGeminiKey,
  getStoredGeminiApiKey
} from './geminiClient.js';
import { startVoiceRecordingFlow } from './recorder.js';

export { configureGeminiKey, handleVoiceTranscript };

export function startVoiceInput() {
  return startVoiceRecordingFlow({
    getApiKey: getStoredGeminiApiKey,
    onAudioBlob: async (audioBlob, apiKey) => {
      const actions = await analyzeAudioWithGemini(audioBlob, apiKey);
      await applyGeminiActions(actions);
    },
    onInlineAudio: async (base64Audio, mimeType, apiKey) => {
      const actions = await analyzeInlineAudioWithGemini(base64Audio, mimeType, apiKey);
      await applyGeminiActions(actions);
    },
    onTranscript: handleVoiceTranscript
  });
}

export const voiceFeature = {
  id: 'voice',
  render: null,
  modals: [],
  windowHandlers: {
    startVoiceInput,
    configureGeminiKey
  }
};
