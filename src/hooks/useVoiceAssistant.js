import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, synthesizeSpeechBlob } from '../services/apiClient.js';
import { getOrCreateInternalIdentity } from '../services/deviceService.js';
import { fetchAssistantSettings, updateAssistantSettings } from '../services/settingsService.js';

const VOICE_MODE_KEY = 'jarvis_voice_mode';
const AUTO_SPEAK_KEY = 'jarvis_auto_speak';
const CONVERSATION_ID_KEY = 'tejas_conversation_id';
const INACTIVITY_TO_STANDBY_MS = 25000;
const BAR_COUNT = 22;

const ENVELOPE = Array.from({ length: BAR_COUNT }, (_, i) => {
  const norm = i / (BAR_COUNT - 1);
  return 0.25 + 0.75 * Math.sin(Math.PI * norm);
});

const IDLE_LEVELS = ENVELOPE.map((w) => Number((0.06 + w * 0.08).toFixed(3)));

const WAKE_WORDS = ['jarvisss', 'jarvish', 'jarves', 'jarvis', 'जार्विस'];
const END_COMMAND_REGEX = /^(?:(?:hey\s+)?jarvis[\s,.:;!?-]+terminate|terminate(?:\s+jarvis)?|(?:(?:hey\s+)?jarvis\s+)?(?:end(?:\s+(?:conversation|session|now|jarvis|please))?|stop\s+(?:listening|conversation)|bye(?:\s+jarvis)?|बंद कर|समाप्त))(?:\s+(?:now|jarvis|please))?[.!?]*$/i;
const SCREEN_INSPECTION_INTENT_REGEX = /\b(read|explain|summarize|what(?:'s| is)\s+(?:on|displayed|shown)|describe|check)\b.*\b(screen|display|page|tab|error|window|document)\b/i;
const NEGATION_WORD_REGEX = /\b(?:no|nope|nah|not|never|don'?t|do not|cancel|stop|deny|reject|abort|nahi|mat|nako)\b/i;
const APPROVAL_YES_REGEX = /^(?:(?:yes|yeah|yep|yup|sure|ok|okay|alright|fine|of course|definitely|haan|ha|ho|ji)(?:\s+(?:please|confirm|approve(?:d| it)?|go ahead|do it|send(?: it| that| now)?|connect(?: it)?|kar do|bhej do|thik hai|theek hai))?|confirm|approved?|go ahead|do it|please do|please send(?: it)?|send(?: it| that| now)?|connect(?: it)?|kar do|bhej do|thik hai|theek hai)(?:\s+(?:please|now))?[.!?]*$/i;
const APPROVAL_NO_REGEX = /^(?:(?:no|nope|nah|nahi|nako)(?:\s+(?:please|cancel(?: it)?|stop|deny|reject|don'?t|do not|mat kar|mat bhej|rehne do))?|cancel(?: it)?|stop|deny|reject|abort|don'?t(?:\s+(?:send|do it|connect))?|do not(?:\s+(?:send|do it|connect))?|mat kar|mat bhej|rehne do)(?:\s+please)?[.!?]*$/i;

export function parseApprovalVoiceDecision(transcript) {
  const cleaned = String(transcript || '')
    .trim()
    .replace(/^(?:hey\s+)?(?:jarvis|jarvish|jarves|जार्विस)[\s,.:;!?-]*/i, '')
    .trim();
  if (!cleaned) return null;
  if (APPROVAL_NO_REGEX.test(cleaned)) return 'DENY';
  if (APPROVAL_YES_REGEX.test(cleaned)) return 'APPROVE';
  if (/^(?:yes|yeah|yep|yup|sure|ok|okay|haan|ha)\b/i.test(cleaned) && !NEGATION_WORD_REGEX.test(cleaned)) {
    return 'APPROVE';
  }
  return null;
}

export function parseWakeUtterance(transcript) {
  const cleaned = transcript.trim();
  if (!cleaned) return { isWake: false, query: '' };

  const lower = cleaned.toLowerCase();
  for (const wake of WAKE_WORDS) {
    const idx = lower.indexOf(wake);
    if (idx !== -1) {
      const after = cleaned
        .slice(idx + wake.length)
        .replace(/^[\s,.:;!?-]+/, '')
        .trim();
      return { isWake: true, query: after };
    }
  }
  return { isWake: false, query: '' };
}

export function isEndCommand(transcript) {
  return END_COMMAND_REGEX.test(transcript.trim());
}

function isMobileOrAndroidClient() {
  if (typeof navigator === 'undefined') return false;
  return /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent || '');
}

export function useVoiceAssistant(getLocationContext, options = {}) {
  const { isOverlay = false, canAccessProtected = true } = options;
  const SpeechRecognitionCtor = typeof window !== 'undefined'
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : null;
  const isSupported = Boolean(SpeechRecognitionCtor);

  const [voiceState, setVoiceState] = useState('IDLE');
  const [voiceMode, setVoiceModeState] = useState(
    () => localStorage.getItem(VOICE_MODE_KEY) || 'CONTINUOUS',
  );
  const [autoSpeak, setAutoSpeakState] = useState(
    () => localStorage.getItem(AUTO_SPEAK_KEY) !== 'false',
  );
  const [standbyTimeoutSec, setStandbyTimeoutSecState] = useState(25);
  const [assistantMeta, setAssistantMeta] = useState({
    assistantName: 'Jarvis',
    preferredVoiceLang: 'en-IN',
  });
  const [settingsSyncError, setSettingsSyncError] = useState('');
  const [statusMessage, setStatusMessage] = useState('How can I help you today?');
  const [audioLevels, setAudioLevels] = useState(IDLE_LEVELS);
  const [taskStatus, setTaskStatus] = useState(null);
  const [pendingApproval, setPendingApproval] = useState(null);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [screenInspecting, setScreenInspecting] = useState(false);

  const recognitionRef = useRef(null);
  const restartTimerRef = useRef(null);
  const standbyTimerRef = useRef(null);
  const speakTimerRef = useRef(null);
  const audioPlayerRef = useRef(null);
  const audioObjectUrlRef = useRef(null);
  const speechSeqRef = useRef(0);
  const modeRef = useRef(voiceMode);
  const stateRef = useRef(voiceState);
  const audioCtxRef = useRef(null);
  const micStreamRef = useRef(null);
  const rafRef = useRef(null);
  const smoothedRef = useRef(IDLE_LEVELS);
  const inspectIntentRef = useRef(false);
  const pendingApprovalRef = useRef(null);
  const approvalBusyRef = useRef(false);
  const decideApprovalRef = useRef(null);
  const recognitionStartedAtRef = useRef(0);
  const cycleHadResultRef = useRef(false);
  const consecutiveLoopErrorsRef = useRef(0);
  const lastErrorCodeRef = useRef('');
  const audioCaptureConflictRef = useRef(false);
  const conversationIdRef = useRef((() => {
    const saved = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(CONVERSATION_ID_KEY) : null;
    const parsed = saved ? Number(saved) : null;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  })());

  useEffect(() => {
    pendingApprovalRef.current = pendingApproval;
  }, [pendingApproval]);

  useEffect(() => {
    approvalBusyRef.current = approvalBusy;
  }, [approvalBusy]);

  useEffect(() => {
    modeRef.current = voiceMode;
    localStorage.setItem(VOICE_MODE_KEY, voiceMode);
  }, [voiceMode]);

  useEffect(() => {
    if (voiceState !== 'PROCESSING' || !inspectIntentRef.current) {
      setScreenInspecting(false);
      return undefined;
    }
    let cancelled = false;
    const pollAgentStatus = async () => {
      try {
        const res = await apiRequest('/agent/status');
        if (!cancelled) {
          setScreenInspecting(Boolean(res?.screenInspecting));
        }
      } catch {
        // Ignore transient status probe failures during processing.
      }
    };
    pollAgentStatus();
    const timerId = setInterval(pollAgentStatus, 750);
    return () => {
      cancelled = true;
      clearInterval(timerId);
    };
  }, [voiceState]);

  useEffect(() => {
    localStorage.setItem(AUTO_SPEAK_KEY, String(autoSpeak));
  }, [autoSpeak]);

  useEffect(() => {
    if (!canAccessProtected) {
      return undefined;
    }
    let active = true;
    fetchAssistantSettings()
      .then((remote) => {
        if (!active || !remote) return;
        if (remote.voiceMode) {
          setVoiceModeState(remote.voiceMode);
          modeRef.current = remote.voiceMode;
          localStorage.setItem(VOICE_MODE_KEY, remote.voiceMode);
        }
        if (typeof remote.autoSpeak === 'boolean') {
          setAutoSpeakState(remote.autoSpeak);
          localStorage.setItem(AUTO_SPEAK_KEY, String(remote.autoSpeak));
        }
        if (typeof remote.standbyTimeoutSec === 'number' && remote.standbyTimeoutSec >= 5) {
          setStandbyTimeoutSecState(remote.standbyTimeoutSec);
        }
        setAssistantMeta({
          assistantName: remote.assistantName || 'Jarvis',
          preferredVoiceLang: remote.preferredVoiceLang || 'en-IN',
        });
        setSettingsSyncError('');
      })
      .catch(() => {
        // Keep localStorage preferences when backend settings are unreachable
      });
    return () => {
      active = false;
    };
  }, [canAccessProtected]);

  const persistRemoteSettings = useCallback(async (nextMode, nextAutoSpeak, nextTimeoutSec) => {
    setSettingsSyncError('');
    try {
      await updateAssistantSettings({
        assistantName: assistantMeta.assistantName || 'Tejas',
        preferredVoiceLang: assistantMeta.preferredVoiceLang || 'en-IN',
        voiceMode: nextMode,
        autoSpeak: nextAutoSpeak,
        standbyTimeoutSec: nextTimeoutSec,
        defaultLocation: null,
      });
    } catch (err) {
      setSettingsSyncError(err?.message || 'Unable to save settings to server.');
    }
  }, [assistantMeta]);

  const changeVoiceMode = useCallback((nextMode) => {
    setVoiceModeState(nextMode);
    modeRef.current = nextMode;
    localStorage.setItem(VOICE_MODE_KEY, nextMode);
    persistRemoteSettings(nextMode, autoSpeak, standbyTimeoutSec);
  }, [autoSpeak, persistRemoteSettings, standbyTimeoutSec]);

  const toggleAutoSpeak = useCallback((nextAutoSpeak) => {
    setAutoSpeakState(nextAutoSpeak);
    localStorage.setItem(AUTO_SPEAK_KEY, String(nextAutoSpeak));
    persistRemoteSettings(voiceMode, nextAutoSpeak, standbyTimeoutSec);
  }, [persistRemoteSettings, standbyTimeoutSec, voiceMode]);

  const changeStandbyTimeout = useCallback((nextTimeoutSec) => {
    const bounded = Math.min(60, Math.max(5, Number(nextTimeoutSec) || 25));
    setStandbyTimeoutSecState(bounded);
    persistRemoteSettings(voiceMode, autoSpeak, bounded);
  }, [autoSpeak, persistRemoteSettings, voiceMode]);

  const setPhase = useCallback((nextPhase) => {
    stateRef.current = nextPhase;
    setVoiceState(nextPhase);
  }, []);

  const clearTimers = useCallback(() => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (standbyTimerRef.current) {
      clearTimeout(standbyTimerRef.current);
      standbyTimerRef.current = null;
    }
    if (speakTimerRef.current) {
      clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
  }, []);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    smoothedRef.current = IDLE_LEVELS;
    setAudioLevels(IDLE_LEVELS);
  }, []);

  const startAudioMeter = useCallback(async () => {
    if (
      isMobileOrAndroidClient()
      || audioCaptureConflictRef.current
      || typeof navigator === 'undefined'
      || !navigator.mediaDevices?.getUserMedia
      || micStreamRef.current
    ) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (stateRef.current !== 'LISTENING') {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      micStreamRef.current = stream;

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (stateRef.current !== 'LISTENING') return;
        analyser.getByteFrequencyData(dataArray);
        const nextLevels = Array.from({ length: BAR_COUNT }, (_, idx) => {
          const bin = dataArray[(idx + 1) % dataArray.length] || 0;
          const energy = Math.min(1, bin / 165);
          const shaped = Math.max(IDLE_LEVELS[idx], (0.14 + energy * 0.86) * ENVELOPE[idx]);
          const prev = smoothedRef.current[idx] || IDLE_LEVELS[idx];
          return prev * 0.42 + shaped * 0.58;
        });
        smoothedRef.current = nextLevels;
        setAudioLevels(nextLevels);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // SpeechRecognition handles microphone availability
    }
  }, []);

  const stopRecognitionOnly = useCallback(() => {
    const current = recognitionRef.current;
    recognitionRef.current = null;
    if (current) {
      // Detach handlers first so old instances never trigger restart loops on stop()
      current.onresult = null;
      current.onerror = null;
      current.onend = null;
      try {
        current.stop();
      } catch {
        // Ignore already-stopped instance
      }
    }
  }, []);

  const cancelActiveSpeech = useCallback(() => {
    speechSeqRef.current += 1;
    if (speakTimerRef.current) {
      clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    if (audioPlayerRef.current) {
      try {
        audioPlayerRef.current.onended = null;
        audioPlayerRef.current.onerror = null;
        audioPlayerRef.current.pause();
        audioPlayerRef.current.src = '';
      } catch {
        // Ignore audio cleanup errors
      }
      audioPlayerRef.current = null;
    }
    if (audioObjectUrlRef.current && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(audioObjectUrlRef.current);
      } catch {
        // Ignore URL cleanup errors
      }
      audioObjectUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }
  }, []);

  const stopVoice = useCallback((customMessage) => {
    clearTimers();
    stopAudioMeter();
    setPhase('IDLE');
    stopRecognitionOnly();
    cancelActiveSpeech();
    setStatusMessage(customMessage || 'Voice standby paused.');
  }, [cancelActiveSpeech, clearTimers, setPhase, stopAudioMeter, stopRecognitionOnly]);

  const speakWithBrowserFallback = useCallback((text, seq, onDone) => {
    if (seq !== speechSeqRef.current) return;
    if (typeof window === 'undefined' || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') {
      onDone?.();
      return;
    }
    let settled = false;
    const finishSpeech = () => {
      if (settled) return;
      settled = true;
      if (speakTimerRef.current) {
        clearTimeout(speakTimerRef.current);
        speakTimerRef.current = null;
      }
      onDone?.();
    };
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.onend = finishSpeech;
    utterance.onerror = finishSpeech;
    const maxSpeakMs = Math.min(18000, Math.max(4000, String(text || '').length * 95));
    speakTimerRef.current = setTimeout(() => {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors
      }
      finishSpeech();
    }, maxSpeakMs);
    window.speechSynthesis.speak(utterance);
  }, []);

  const speakResponse = useCallback((text, onDone) => {
    if (!autoSpeak || !String(text || '').trim()) {
      onDone?.();
      return;
    }
    cancelActiveSpeech();
    const seq = speechSeqRef.current;
    setPhase('SPEAKING');

    const canPlayAudio =
      typeof window !== 'undefined'
      && typeof window.Audio === 'function'
      && typeof URL !== 'undefined'
      && typeof URL.createObjectURL === 'function';

    if (!canPlayAudio) {
      speakWithBrowserFallback(text, seq, onDone);
      return;
    }

    synthesizeSpeechBlob(text)
      .then((blob) => {
        if (seq !== speechSeqRef.current) return;
        const objectUrl = URL.createObjectURL(blob);
        audioObjectUrlRef.current = objectUrl;
        const audio = new window.Audio(objectUrl);
        audioPlayerRef.current = audio;

        let settled = false;
        const finishAudio = () => {
          if (settled) return;
          settled = true;
          if (speakTimerRef.current) {
            clearTimeout(speakTimerRef.current);
            speakTimerRef.current = null;
          }
          if (audioPlayerRef.current === audio) {
            audioPlayerRef.current = null;
          }
          if (audioObjectUrlRef.current === objectUrl) {
            try {
              URL.revokeObjectURL(objectUrl);
            } catch {
              // Ignore revoke errors
            }
            audioObjectUrlRef.current = null;
          }
          if (seq === speechSeqRef.current) {
            onDone?.();
          }
        };

        audio.onended = finishAudio;
        audio.onerror = () => {
          finishAudio();
        };

        const armAudioSafetyTimer = (durationSec) => {
          if (speakTimerRef.current) {
            clearTimeout(speakTimerRef.current);
          }
          const timeoutMs =
            Number.isFinite(durationSec) && durationSec > 0
              ? Math.ceil(durationSec * 1000) + 5000
              : 120000;
          speakTimerRef.current = setTimeout(() => {
            try {
              audio.pause();
            } catch {
              // Ignore pause errors
            }
            finishAudio();
          }, timeoutMs);
        };

        audio.onloadedmetadata = () => {
          if (!settled && seq === speechSeqRef.current) {
            armAudioSafetyTimer(audio.duration);
          }
        };
        armAudioSafetyTimer(NaN);

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            if (seq !== speechSeqRef.current) return;
            cancelActiveSpeech();
            speakWithBrowserFallback(text, speechSeqRef.current, onDone);
          });
        }
      })
      .catch(() => {
        if (seq !== speechSeqRef.current) return;
        speakWithBrowserFallback(text, seq, onDone);
      });
  }, [autoSpeak, cancelActiveSpeech, setPhase, speakWithBrowserFallback]);

  const beginRecognitionCycleRef = useRef(null);

  const armInactivityFallback = useCallback(() => {
    if (standbyTimerRef.current) {
      clearTimeout(standbyTimerRef.current);
      standbyTimerRef.current = null;
    }
    // Keep CONTINUOUS conversation awake until the user explicitly says "end ojas" / "end".
    if (modeRef.current === 'CONTINUOUS') {
      return;
    }
    const timeoutMs = (standbyTimeoutSec || 25) * 1000;
    standbyTimerRef.current = setTimeout(() => {
      if (stateRef.current === 'LISTENING' && modeRef.current !== 'CONTINUOUS') {
        stopAudioMeter();
        setPhase('STANDBY');
        setStatusMessage('How can I help you today?');
        if (!recognitionRef.current) {
          beginRecognitionCycleRef.current?.();
        }
      }
    }, timeoutMs);
  }, [setPhase, standbyTimeoutSec, stopAudioMeter]);

  const processUserQuery = useCallback(async (queryText) => {
    clearTimers();
    stopAudioMeter();
    stopRecognitionOnly();
    inspectIntentRef.current = SCREEN_INSPECTION_INTENT_REGEX.test(queryText);
    setPhase('PROCESSING');
    setStatusMessage(`Processing: "${queryText}"`);

    try {
      const identity = getOrCreateInternalIdentity();
      const contextPayload = getLocationContext ? getLocationContext() : {};
      const reply = await apiRequest('/chat', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: conversationIdRef.current,
          deviceUid: identity.internalUid,
          message: queryText,
          inputMode: 'VOICE',
          ...contextPayload,
        }),
      });
      if (reply?.conversationId) {
        conversationIdRef.current = reply.conversationId;
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(CONVERSATION_ID_KEY, String(reply.conversationId));
        }
      }

      if (stateRef.current === 'IDLE') {
        return;
      }

      const nextApproval = reply?.pendingApproval || null;
      pendingApprovalRef.current = nextApproval;
      setTaskStatus(reply?.taskStatus || 'COMPLETED');
      setPendingApproval(nextApproval);
      setPhase('EXECUTING');
      const responseText = reply?.reply || 'Done.';
      setStatusMessage(responseText);

      speakResponse(responseText, () => {
        if (stateRef.current === 'IDLE') return;

        if (modeRef.current === 'CONTINUOUS' || pendingApprovalRef.current) {
          setPhase('LISTENING');
          startAudioMeter();
          armInactivityFallback();
          beginRecognitionCycleRef.current?.();
        } else {
          setPhase('STANDBY');
          beginRecognitionCycleRef.current?.();
        }
      });
    } catch (err) {
      if (stateRef.current === 'IDLE') return;
      const errText = err?.message || 'Unable to reach cognitive service.';
      if (isMobileOrAndroidClient()) {
        stopVoice(errText);
        return;
      }
      setStatusMessage(errText);
      setPhase('STANDBY');
      beginRecognitionCycleRef.current?.();
    }
  }, [
    armInactivityFallback,
    clearTimers,
    getLocationContext,
    setPhase,
    speakResponse,
    startAudioMeter,
    stopAudioMeter,
    stopRecognitionOnly,
    stopVoice,
  ]);

  const beginRecognitionCycle = useCallback(() => {
    if (!SpeechRecognitionCtor || (stateRef.current !== 'STANDBY' && stateRef.current !== 'LISTENING')) {
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }

    stopRecognitionOnly();
    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = (typeof navigator !== 'undefined' && navigator.language) ? navigator.language : 'en-IN';
    recognitionRef.current = recognition;
    recognitionStartedAtRef.current = Date.now();
    cycleHadResultRef.current = false;
    lastErrorCodeRef.current = '';
    let cycleErrored = false;

    const scheduleRestart = (delayMs) => {
      if (restartTimerRef.current) return;
      restartTimerRef.current = setTimeout(() => {
        restartTimerRef.current = null;
        if (
          !recognitionRef.current
          && (stateRef.current === 'STANDBY' || stateRef.current === 'LISTENING')
          && (typeof document === 'undefined' || document.visibilityState !== 'hidden')
        ) {
          beginRecognitionCycleRef.current?.();
        }
      }, delayMs);
    };

    recognition.onresult = async (event) => {
      if (recognitionRef.current !== recognition) return;

      const result = event.results?.[event.results.length - 1];
      const transcript = result?.[0]?.transcript?.trim() || '';
      if (!transcript) return;

      cycleHadResultRef.current = true;
      consecutiveLoopErrorsRef.current = 0;

      if (!result.isFinal) {
        if (stateRef.current === 'LISTENING') {
          setStatusMessage(`Hearing: "${transcript}"`);
        }
        return;
      }

      if (isEndCommand(transcript)) {
        stopVoice('Voice standby paused.');
        return;
      }

      if (pendingApprovalRef.current && !approvalBusyRef.current) {
        const directDecision = parseApprovalVoiceDecision(transcript);
        if (directDecision && (stateRef.current === 'LISTENING' || parseWakeUtterance(transcript).isWake)) {
          const pending = pendingApprovalRef.current;
          pendingApprovalRef.current = null;
          await decideApprovalRef.current?.(pending.id, directDecision === 'APPROVE');
          return;
        }
      }

      if (stateRef.current === 'STANDBY') {
        const { isWake, query } = parseWakeUtterance(transcript);
        if (!isWake) {
          return;
        }
        if (query) {
          await processUserQuery(query);
          return;
        }
        setPhase('LISTENING');
        setStatusMessage('Listening...');
        startAudioMeter();
        armInactivityFallback();
        return;
      }

      if (stateRef.current === 'LISTENING') {
        await processUserQuery(transcript);
      }
    };

    recognition.onerror = (event) => {
      if (recognitionRef.current !== recognition) return;

      const code = event?.error || 'unknown';
      lastErrorCodeRef.current = code;
      cycleErrored = true;

      if (code === 'not-allowed' || code === 'service-not-allowed') {
        stopVoice('Tap microphone to allow voice access.');
        return;
      }
      if (code === 'no-speech') {
        if (isMobileOrAndroidClient() && stateRef.current === 'LISTENING') {
          stopVoice('Tap microphone to speak.');
          return;
        }
        if (stateRef.current === 'STANDBY' || stateRef.current === 'LISTENING') {
          scheduleRestart(500);
        }
        return;
      }
      if (code === 'audio-capture') {
        audioCaptureConflictRef.current = true;
        stopAudioMeter();
      }
      consecutiveLoopErrorsRef.current += 1;
      if (code === 'network') {
        setStatusMessage('Speech recognition network error. Check internet connection.');
      }
      if ((code === 'audio-capture' && consecutiveLoopErrorsRef.current >= 2) || consecutiveLoopErrorsRef.current >= 3) {
        stopVoice(
          code === 'network'
            ? 'Voice paused due to speech network error. Tap mic to retry.'
            : 'Tap microphone to start listening.',
        );
        return;
      }
      if (stateRef.current === 'STANDBY' || stateRef.current === 'LISTENING') {
        scheduleRestart(Math.min(2000, 650 * consecutiveLoopErrorsRef.current));
      }
    };

    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;

      const elapsedMs = Date.now() - recognitionStartedAtRef.current;
      const hadResult = cycleHadResultRef.current;
      const errCode = lastErrorCodeRef.current;

      if (!cycleErrored && !hadResult && errCode !== 'no-speech' && elapsedMs < 650) {
        consecutiveLoopErrorsRef.current += 1;
        cycleErrored = true;
        if (consecutiveLoopErrorsRef.current >= 3) {
          stopVoice('Tap microphone to start listening.');
          return;
        }
      }

      if (isMobileOrAndroidClient() && stateRef.current === 'LISTENING' && !hadResult) {
        stopVoice('Tap microphone to speak.');
        return;
      }

      if (stateRef.current === 'STANDBY' || stateRef.current === 'LISTENING') {
        const delayMs = cycleErrored
          ? Math.min(2000, 650 * Math.max(1, consecutiveLoopErrorsRef.current))
          : (hadResult ? 160 : 450);
        scheduleRestart(delayMs);
      }
    };

    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      consecutiveLoopErrorsRef.current += 1;
      if (consecutiveLoopErrorsRef.current >= 3) {
        stopVoice('Tap microphone to start listening.');
        return;
      }
      if (stateRef.current === 'STANDBY' || stateRef.current === 'LISTENING') {
        scheduleRestart(Math.min(2000, 650 * consecutiveLoopErrorsRef.current));
      }
    }
  }, [
    SpeechRecognitionCtor,
    armInactivityFallback,
    processUserQuery,
    setPhase,
    startAudioMeter,
    stopAudioMeter,
    stopRecognitionOnly,
    stopVoice,
  ]);

  useEffect(() => {
    beginRecognitionCycleRef.current = beginRecognitionCycle;
  }, [beginRecognitionCycle]);

  const startStandby = useCallback(() => {
    if (!SpeechRecognitionCtor) {
      setPhase('UNAVAILABLE');
      setStatusMessage('Voice input requires a browser supporting Web Speech API.');
      return;
    }

    clearTimers();
    stopAudioMeter();
    consecutiveLoopErrorsRef.current = 0;
    lastErrorCodeRef.current = '';
    cancelActiveSpeech();

    setPhase('STANDBY');
    setStatusMessage('How can I help you today?');
    beginRecognitionCycle();
  }, [SpeechRecognitionCtor, beginRecognitionCycle, cancelActiveSpeech, clearTimers, setPhase, stopAudioMeter]);

  // Direct manual mic click: immediately wake into LISTENING so user can speak without saying wake word
  const activateConversation = useCallback(() => {
    if (!SpeechRecognitionCtor) {
      setPhase('UNAVAILABLE');
      setStatusMessage('Voice input requires a browser supporting Web Speech API.');
      return;
    }

    clearTimers();
    consecutiveLoopErrorsRef.current = 0;
    lastErrorCodeRef.current = '';
    cancelActiveSpeech();

    setPhase('LISTENING');
    setStatusMessage('Listening...');
    startAudioMeter();
    armInactivityFallback();
    beginRecognitionCycle();
  }, [
    SpeechRecognitionCtor,
    armInactivityFallback,
    beginRecognitionCycle,
    cancelActiveSpeech,
    clearTimers,
    setPhase,
    startAudioMeter,
  ]);

  // Auto-arm standby on mount; coordinate single-mic ownership between main window and mini overlay.
  useEffect(() => {
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('tejas_voice_bus') : null;
    if (channel) {
      channel.onmessage = (event) => {
        const msgType = event?.data?.type;
        if (!isOverlay && msgType === 'OVERLAY_ACTIVE') {
          stopVoice('Active in mini overlay window.');
        } else if (!isOverlay && msgType === 'OVERLAY_CLOSED') {
          if (SpeechRecognitionCtor && stateRef.current === 'IDLE' && !isMobileOrAndroidClient()) {
            startStandby();
          }
        }
      };
      if (isOverlay) {
        channel.postMessage({ type: 'OVERLAY_ACTIVE' });
      }
    }

    const notifyOverlayClosed = () => {
      if (isOverlay && channel) {
        channel.postMessage({ type: 'OVERLAY_CLOSED' });
      }
    };
    if (isOverlay && typeof window !== 'undefined') {
      window.addEventListener('beforeunload', notifyOverlayClosed);
    }

    if (!SpeechRecognitionCtor) {
      return () => {
        if (isOverlay && typeof window !== 'undefined') {
          window.removeEventListener('beforeunload', notifyOverlayClosed);
        }
        notifyOverlayClosed();
        channel?.close();
      };
    }

    const bootTimer = setTimeout(() => {
      if (isOverlay) {
        activateConversation();
      } else if (isMobileOrAndroidClient()) {
        setPhase('IDLE');
        setStatusMessage('Tap microphone to start listening.');
      } else {
        startStandby();
      }
    }, 80);

    const resumeOnFirstInteraction = () => {
      if (isMobileOrAndroidClient()) return;
      if ((stateRef.current === 'STANDBY' || stateRef.current === 'IDLE') && !recognitionRef.current && !restartTimerRef.current) {
        if (isOverlay) {
          activateConversation();
        } else {
          startStandby();
        }
      }
    };
    const resumeIfDetached = () => {
      if (
        (stateRef.current === 'STANDBY' || stateRef.current === 'LISTENING')
        && !recognitionRef.current
        && !restartTimerRef.current
      ) {
        beginRecognitionCycleRef.current?.();
      }
    };
    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        resumeIfDetached();
      }
    };
    window.addEventListener('pointerdown', resumeOnFirstInteraction, { once: true });
    window.addEventListener('focus', resumeIfDetached);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    return () => {
      clearTimeout(bootTimer);
      window.removeEventListener('pointerdown', resumeOnFirstInteraction);
      window.removeEventListener('focus', resumeIfDetached);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (isOverlay && typeof window !== 'undefined') {
        window.removeEventListener('beforeunload', notifyOverlayClosed);
      }
      notifyOverlayClosed();
      channel?.close();
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    clearTimers();
    stopAudioMeter();
    stopRecognitionOnly();
  }, [clearTimers, stopAudioMeter, stopRecognitionOnly]);

  const decideApproval = useCallback(async (approvalId, approved) => {
    if (!approvalId || approvalBusyRef.current) return;
    approvalBusyRef.current = true;
    setApprovalBusy(true);
    clearTimers();
    stopAudioMeter();
    stopRecognitionOnly();
    try {
      const identity = getOrCreateInternalIdentity();
      const action = approved ? 'approve' : 'deny';
      const result = await apiRequest(`/approvals/${encodeURIComponent(approvalId)}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ deviceUid: identity.internalUid }),
      });
      pendingApprovalRef.current = null;
      setPendingApproval(null);
      setTaskStatus(approved ? 'COMPLETED' : 'FAILED');
      const summary = result?.executionOutcome
        || (approved ? 'Done.' : 'Okay, cancelled.');
      setStatusMessage(summary);
      speakResponse(summary, () => {
        if (stateRef.current !== 'IDLE' && modeRef.current === 'CONTINUOUS') {
          setPhase('LISTENING');
          startAudioMeter();
          armInactivityFallback();
          beginRecognitionCycleRef.current?.();
        } else if (stateRef.current !== 'IDLE') {
          setPhase('STANDBY');
          beginRecognitionCycleRef.current?.();
        }
      });
    } catch (err) {
      setStatusMessage(err?.message || 'Unable to process approval decision.');
    } finally {
      approvalBusyRef.current = false;
      setApprovalBusy(false);
    }
  }, [armInactivityFallback, clearTimers, setPhase, speakResponse, startAudioMeter, stopAudioMeter, stopRecognitionOnly]);

  useEffect(() => {
    decideApprovalRef.current = decideApproval;
  }, [decideApproval]);

  return {
    isSupported,
    voiceState,
    voiceMode,
    setVoiceMode: changeVoiceMode,
    autoSpeak,
    setAutoSpeak: toggleAutoSpeak,
    standbyTimeoutSec,
    setStandbyTimeoutSec: changeStandbyTimeout,
    settingsSyncError,
    statusMessage,
    audioLevels,
    taskStatus,
    screenInspecting,
    pendingApproval,
    approvalBusy,
    decideApproval,
    startStandby,
    activateConversation,
    stopVoice: () => stopVoice(),
  };
}
