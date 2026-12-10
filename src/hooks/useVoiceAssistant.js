import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../services/apiClient.js';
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

const WAKE_WORDS = ['ojas', 'ojus', 'ojaas', 'o jas', 'oh jas', 'ओजस'];
const END_COMMAND_REGEX = /^(?:(?:(?:hey\s+)?(?:ojas|ojus|tejas|jarvis)\s+)?(?:end(?:\s+(?:conversation|session|now|ojas|ojus|tejas|jarvis|please))?|stop\s+(?:listening|conversation)|bye(?:\s+(?:ojas|ojus|tejas|jarvis))?|बंद कर|समाप्त)(?:\s+(?:now|ojas|ojus|please))?|(?:(?:hey\s+)?(?:ojas|ojus)\s+and|and\s+(?:ojas|ojus)))[.!?]*$/i;
const SCREEN_INSPECTION_INTENT_REGEX = /\b(read|explain|summarize|what(?:'s| is)\s+(?:on|displayed|shown)|describe|check)\b.*\b(screen|display|page|tab|error|window|document)\b/i;
const NEGATION_WORD_REGEX = /\b(?:no|nope|nah|not|never|don'?t|do not|cancel|stop|deny|reject|abort|nahi|mat|nako)\b/i;
const APPROVAL_YES_REGEX = /^(?:(?:yes|yeah|yep|yup|sure|ok|okay|alright|fine|of course|definitely|haan|ha|ho|ji)(?:\s+(?:please|confirm|approve(?:d| it)?|go ahead|do it|send(?: it| that| now)?|connect(?: it)?|kar do|bhej do|thik hai|theek hai))?|confirm|approved?|go ahead|do it|please do|please send(?: it)?|send(?: it| that| now)?|connect(?: it)?|kar do|bhej do|thik hai|theek hai)(?:\s+(?:please|now))?[.!?]*$/i;
const APPROVAL_NO_REGEX = /^(?:(?:no|nope|nah|nahi|nako)(?:\s+(?:please|cancel(?: it)?|stop|deny|reject|don'?t|do not|mat kar|mat bhej|rehne do))?|cancel(?: it)?|stop|deny|reject|abort|don'?t(?:\s+(?:send|do it|connect))?|do not(?:\s+(?:send|do it|connect))?|mat kar|mat bhej|rehne do)(?:\s+please)?[.!?]*$/i;

export function parseApprovalVoiceDecision(transcript) {
  const cleaned = String(transcript || '')
    .trim()
    .replace(/^(?:hey\s+)?(?:ojas|ojus|ojaas|o\s+just|o\s+jas|oh\s+jas|tejas|jarvis|ओजस)[\s,.:;!?-]*/i, '')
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
  if (/^o\s+just\b/i.test(lower)) {
    const after = cleaned
      .replace(/^o\s+just\b[\s,.:;!?-]*/i, '')
      .trim();
    return { isWake: true, query: after };
  }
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

export function useVoiceAssistant(getLocationContext, options = {}) {
  const { isOverlay = false } = options;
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
    assistantName: 'Tejas',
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
          assistantName: remote.assistantName || 'Tejas',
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
  }, []);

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
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || micStreamRef.current) {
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

  const stopVoice = useCallback((customMessage) => {
    clearTimers();
    stopAudioMeter();
    setPhase('IDLE');
    stopRecognitionOnly();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setStatusMessage(customMessage || 'Voice standby paused.');
  }, [clearTimers, setPhase, stopAudioMeter, stopRecognitionOnly]);

  const speakResponse = useCallback((text, onDone) => {
    if (!autoSpeak || typeof window === 'undefined' || !window.speechSynthesis) {
      onDone?.();
      return;
    }
    setPhase('SPEAKING');
    window.speechSynthesis.cancel();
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
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = finishSpeech;
    utterance.onerror = finishSpeech;
    // Safety fallback: Chrome can stall utterance.onend when media plays or a tab loses focus.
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
  }, [autoSpeak, setPhase]);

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
  ]);

  const beginRecognitionCycle = useCallback(() => {
    if (!SpeechRecognitionCtor || (stateRef.current !== 'STANDBY' && stateRef.current !== 'LISTENING')) {
      return;
    }

    stopRecognitionOnly();
    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = (typeof navigator !== 'undefined' && navigator.language) ? navigator.language : 'en-IN';
    recognitionRef.current = recognition;

    recognition.onresult = async (event) => {
      if (recognitionRef.current !== recognition) return;

      const result = event.results?.[event.results.length - 1];
      const transcript = result?.[0]?.transcript?.trim() || '';
      if (!transcript) return;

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

      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        stopVoice('Tap microphone to allow voice access.');
        return;
      }
      if (event.error === 'network') {
        setStatusMessage('Speech recognition network error. Check internet connection.');
      }
      if (!restartTimerRef.current && (stateRef.current === 'STANDBY' || stateRef.current === 'LISTENING')) {
        restartTimerRef.current = setTimeout(() => {
          restartTimerRef.current = null;
          if (!recognitionRef.current && (stateRef.current === 'STANDBY' || stateRef.current === 'LISTENING')) {
            beginRecognitionCycleRef.current?.();
          }
        }, 450);
      }
    };

    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      if (stateRef.current === 'STANDBY' || stateRef.current === 'LISTENING') {
        if (restartTimerRef.current) {
          clearTimeout(restartTimerRef.current);
        }
        restartTimerRef.current = setTimeout(() => {
          restartTimerRef.current = null;
          if (!recognitionRef.current && (stateRef.current === 'STANDBY' || stateRef.current === 'LISTENING')) {
            beginRecognitionCycleRef.current?.();
          }
        }, 160);
      }
    };

    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      if (stateRef.current === 'STANDBY' || stateRef.current === 'LISTENING') {
        restartTimerRef.current = setTimeout(() => {
          beginRecognitionCycleRef.current?.();
        }, 450);
      }
    }
  }, [
    SpeechRecognitionCtor,
    armInactivityFallback,
    processUserQuery,
    setPhase,
    startAudioMeter,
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
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }

    setPhase('STANDBY');
    setStatusMessage('How can I help you today?');
    beginRecognitionCycle();
  }, [SpeechRecognitionCtor, beginRecognitionCycle, clearTimers, setPhase, stopAudioMeter]);

  // Direct manual mic click: immediately wake into LISTENING so user can speak without saying wake word
  const activateConversation = useCallback(() => {
    if (!SpeechRecognitionCtor) {
      setPhase('UNAVAILABLE');
      setStatusMessage('Voice input requires a browser supporting Web Speech API.');
      return;
    }

    clearTimers();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }

    setPhase('LISTENING');
    setStatusMessage('Listening...');
    startAudioMeter();
    armInactivityFallback();
    beginRecognitionCycle();
  }, [
    SpeechRecognitionCtor,
    armInactivityFallback,
    beginRecognitionCycle,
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
          if (SpeechRecognitionCtor && stateRef.current === 'IDLE') {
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
      } else {
        startStandby();
      }
    }, 80);

    const resumeOnFirstInteraction = () => {
      if ((stateRef.current === 'STANDBY' || stateRef.current === 'IDLE') && !recognitionRef.current) {
        if (isOverlay) {
          activateConversation();
        } else {
          startStandby();
        }
      }
    };
    const resumeIfDetached = () => {
      if ((stateRef.current === 'STANDBY' || stateRef.current === 'LISTENING') && !recognitionRef.current) {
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
  }, [armInactivityFallback, setPhase, speakResponse, startAudioMeter]);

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
