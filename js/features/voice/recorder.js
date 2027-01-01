import { showToast } from '../../ui/toast.js';

const MAX_RECORDING_MS = 60000;
const IDLE_VOICE_BTN_TEXT = '터치하고 말씀하세요 (음성 입력)';

let activeRecorder = null;
let activeRecognition = null;
let activeNativeRecording = false;
let nativeBridgeBound = false;
let recordingTimer = null;

export function setVoiceBtnText(text) {
  const btnText = document.getElementById('voiceBtnText');
  if (btnText) btnText.textContent = text;
}

export function stopActiveRecognition() {
  if (!activeRecognition) return;
  try {
    activeRecognition.abort();
  } catch (_) {}
  activeRecognition = null;
}

export function startWebSpeechFallback(onTranscript) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    setVoiceBtnText(IDLE_VOICE_BTN_TEXT);
    showToast('현재 브라우저에서는 음성 인식을 지원하지 않습니다. 스마트폰 크롬 또는 사파리에서 이용해 주세요.', { type: 'error', durationMs: 5000 });
    return false;
  }
  stopActiveRecognition();
  const recognition = new SpeechRecognition();
  activeRecognition = recognition;
  recognition.lang = 'ko-KR';
  recognition.interimResults = false;

  setVoiceBtnText('말씀하세요... 듣고 있어요 🎙️');

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    onTranscript(transcript);
  };

  recognition.onerror = () => {
    showToast('음성을 인식하지 못했습니다. 다시 한 번 말씀해 주세요.', { type: 'error', durationMs: 4500 });
  };

  recognition.onend = () => {
    if (activeRecognition === recognition) activeRecognition = null;
    setVoiceBtnText(IDLE_VOICE_BTN_TEXT);
  };

  recognition.start();
  return true;
}

function bindNativeAudioCallbacks({ getApiKey, onInlineAudio, onTranscript }) {
  if (nativeBridgeBound) return;
  nativeBridgeBound = true;

  window.__onNativeAudioStarted = () => {
    activeNativeRecording = true;
    setVoiceBtnText('듣는 중... 말씀이 끝나면 자동 완료 (수동 터치 가능) 🔴');
  };

  window.__onNativeAudioCancelled = (message) => {
    activeNativeRecording = false;
    setVoiceBtnText(IDLE_VOICE_BTN_TEXT);
    if (message) {
      showToast(message, { type: 'info', durationMs: 3500 });
    }
  };

  window.__onNativeAudioResult = async (base64Audio, mimeType) => {
    activeNativeRecording = false;
    const apiKey = getApiKey();
    if (!apiKey || !base64Audio) {
      setVoiceBtnText(IDLE_VOICE_BTN_TEXT);
      return;
    }

    setVoiceBtnText('AI가 음성을 분석하고 있어요... ⏳');
    try {
      await onInlineAudio(base64Audio, mimeType || 'audio/mp4', apiKey);
    } catch (err) {
      console.warn('Gemini 음성 분석 실패:', err);
      setVoiceBtnText(IDLE_VOICE_BTN_TEXT);
      const detail = err?.message || '알 수 없는 오류';
      const hasWebSpeech = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
      if (hasWebSpeech) {
        showToast(`AI 분석 실패로 기본 음성 인식으로 전환합니다. (${detail})`, { type: 'error', durationMs: 5000 });
        startWebSpeechFallback(onTranscript);
      } else {
        showToast(`AI 음성 분석에 실패했어요. (${detail})`, { type: 'error', durationMs: 5500 });
      }
      return;
    }
    setVoiceBtnText(IDLE_VOICE_BTN_TEXT);
  };

  window.__onNativeAudioError = (message) => {
    activeNativeRecording = false;
    const detail = message || '알 수 없는 오류';
    showToast(`AI 마이크 녹음 실패(${detail})로 기본 음성 인식으로 전환합니다.`, { type: 'error', durationMs: 5000 });
    startWebSpeechFallback(onTranscript);
  };
}

export async function startVoiceRecordingFlow({ getApiKey, onAudioBlob, onInlineAudio, onTranscript }) {
  const nativeAudio = window.JihoNativeAudio;
  const hasNativeAudio = Boolean(nativeAudio && typeof nativeAudio.isAvailable === 'function' && nativeAudio.isAvailable());
  if (hasNativeAudio) {
    bindNativeAudioCallbacks({ getApiKey, onInlineAudio, onTranscript });
    if (activeNativeRecording || (typeof nativeAudio.isRecording === 'function' && nativeAudio.isRecording())) {
      activeNativeRecording = false;
      setVoiceBtnText('AI가 음성을 분석하고 있어요... ⏳');
      nativeAudio.stopRecording();
      return;
    }
  }

  // 녹음 중이면 다시 눌러서 즉시 종료 및 전송
  if (activeRecorder && activeRecorder.state === 'recording') {
    clearTimeout(recordingTimer);
    activeRecorder.stop();
    return;
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    startWebSpeechFallback(onTranscript);
    return;
  }

  if (hasNativeAudio) {
    stopActiveRecognition();
    nativeAudio.startRecording();
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    showToast('AI 녹음 미지원(getUserMedia 없음)으로 기본 음성 인식으로 전환합니다.', { type: 'info', durationMs: 4500 });
    startWebSpeechFallback(onTranscript);
    return;
  }
  if (typeof MediaRecorder === 'undefined') {
    showToast('AI 녹음 미지원(MediaRecorder 없음)으로 기본 음성 인식으로 전환합니다.', { type: 'info', durationMs: 4500 });
    startWebSpeechFallback(onTranscript);
    return;
  }

  stopActiveRecognition();
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    const recorder = new MediaRecorder(stream);
    activeRecorder = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = async () => {
      clearTimeout(recordingTimer);
      stream.getTracks().forEach(t => t.stop());
      activeRecorder = null;

      if (chunks.length === 0) {
        setVoiceBtnText(IDLE_VOICE_BTN_TEXT);
        return;
      }

      setVoiceBtnText('AI가 음성을 분석하고 있어요... ⏳');
      try {
        const audioBlob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        await onAudioBlob(audioBlob, apiKey);
      } catch (err) {
        console.warn('Gemini 음성 분석 실패:', err);
        setVoiceBtnText(IDLE_VOICE_BTN_TEXT);
        const detail = err?.message || '알 수 없는 오류';
        const hasWebSpeech = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
        if (hasWebSpeech) {
          showToast(`AI 분석 실패로 기본 음성 인식으로 전환합니다. (${detail})`, { type: 'error', durationMs: 5000 });
          startWebSpeechFallback(onTranscript);
        } else {
          showToast(`AI 음성 분석에 실패했어요. (${detail})`, { type: 'error', durationMs: 5500 });
        }
        return;
      }
      setVoiceBtnText(IDLE_VOICE_BTN_TEXT);
    };

    recorder.start();
    setVoiceBtnText('녹음 중... (완료 시 다시 터치 / 최대 60초) 🔴');
    recordingTimer = setTimeout(() => {
      if (recorder.state === 'recording') recorder.stop();
    }, MAX_RECORDING_MS);
  } catch (err) {
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
    }
    activeRecorder = null;
    console.warn('마이크 녹음 시작 실패, 기본 음성 인식으로 전환합니다:', err);
    const errDetail = [err?.name, err?.message].filter(Boolean).join(': ') || '알 수 없는 오류';
    const toastMsg = err?.name === 'NotReadableError'
      ? '다른 앱/음성 인식이 마이크를 사용 중이라(NotReadableError) 기본 음성 인식으로 전환합니다.'
      : `AI 마이크 녹음 실패(${errDetail})로 기본 음성 인식으로 전환합니다.`;
    showToast(toastMsg, { type: 'error', durationMs: 5000 });
    startWebSpeechFallback(onTranscript);
  }
}
