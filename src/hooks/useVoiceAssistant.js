import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../services/apiClient.js';
import { getOrCreateInternalIdentity } from '../services/deviceService.js';

const VOICE_MODE_KEY = 'jarvis_voice_mode';
const AUTO_SPEAK_KEY = 'jarvis_auto_speak';
const INACTIVITY_TO_STANDBY_MS = 25000;
const BAR_COUNT = 22;

const ENVELOPE = Array.from({ length: BAR_COUNT }, (_, i) => {
  const norm = i / (BAR_COUNT - 1);
  return 0.25 + 0.75 * Math.sin(Math.PI * norm);
});

const IDLE_LEVELS = ENVELOPE.map((w) => Number((0.06 + w * 0.08).toFixed(3)));

const WAKE_WORDS = ['jarvis', 'jarvish', 'जार्विस', 'जरविस', 'जार्व्हिस'];
const END_COMMAND_REGEX = /^(?:(?:jarvis|jarvish)\s+)?(?:end|end conversation|end session|बंद कर|समाप्त)(?:\s+now)?[.!?]*$/i;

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

export function useVoiceAssistant(getLocationContext) {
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
  const [statusMessage, setStatusMessage] = useState('How can I help you today?');
  const [audioLevels, setAudioLevels] = useState(IDLE_LEVELS);

  const recognitionRef = useRef(null);
  const restartTimerRef = useRef(null);
  const standbyTimerRef = useRef(null);
  const modeRef = useRef(voiceMode);
  const stateRef = useRef(voiceState);
  const audioCtxRef = useRef(null);
  const micStreamRef = useRef(null);
  const rafRef = useRef(null);
  const smoothedRef = useRef(IDLE_LEVELS);
  const conversationIdRef = useRef(null);

  useEffect(() => {
    modeRef.current = voiceMode;
    localStorage.setItem(VOICE_MODE_KEY, voiceMode);
  }, [voiceMode]);

  useEffect(() => {
    localStorage.setItem(AUTO_SPEAK_KEY, String(autoSpeak));
  }, [autoSpeak]);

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
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = () => onDone?.();
    utterance.onerror = () => onDone?.();
    window.speechSynthesis.speak(utterance);
  }, [autoSpeak, setPhase]);

  const beginRecognitionCycleRef = useRef(null);

  const armInactivityFallback = useCallback(() => {
    if (standbyTimerRef.current) {
      clearTimeout(standbyTimerRef.current);
    }
    standbyTimerRef.current = setTimeout(() => {
      if (stateRef.current === 'LISTENING') {
        stopAudioMeter();
        setPhase('STANDBY');
        setStatusMessage('How can I help you today?');
      }
    }, INACTIVITY_TO_STANDBY_MS);
  }, [setPhase, stopAudioMeter]);

  const processUserQuery = useCallback(async (queryText) => {
    clearTimers();
    stopAudioMeter();
    stopRecognitionOnly();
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
      }

      if (stateRef.current === 'IDLE') {
        return;
      }

      setPhase('EXECUTING');
      const responseText = reply?.reply || 'Done.';
      setStatusMessage(responseText);

      speakResponse(responseText, () => {
        if (stateRef.current === 'IDLE') return;

        if (modeRef.current === 'CONTINUOUS') {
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
      } else if (event.error === 'network') {
        setStatusMessage('Speech recognition network error. Check internet connection.');
      }
    };

    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      if (stateRef.current === 'STANDBY' || stateRef.current === 'LISTENING') {
        restartTimerRef.current = setTimeout(() => {
          beginRecognitionCycleRef.current?.();
        }, 160);
      }
    };

    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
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

  // Auto-arm "Jarvis" wake-word standby on mount; delayed slightly so React StrictMode cleanup avoids double-start.
  useEffect(() => {
    if (!SpeechRecognitionCtor) return undefined;

    const bootTimer = setTimeout(() => {
      startStandby();
    }, 80);

    const resumeOnFirstInteraction = () => {
      if ((stateRef.current === 'STANDBY' || stateRef.current === 'IDLE') && !recognitionRef.current) {
        startStandby();
      }
    };
    window.addEventListener('pointerdown', resumeOnFirstInteraction, { once: true });
    return () => {
      clearTimeout(bootTimer);
      window.removeEventListener('pointerdown', resumeOnFirstInteraction);
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    clearTimers();
    stopAudioMeter();
    stopRecognitionOnly();
  }, [clearTimers, stopAudioMeter, stopRecognitionOnly]);

  return {
    isSupported,
    voiceState,
    voiceMode,
    setVoiceMode: setVoiceModeState,
    autoSpeak,
    setAutoSpeak: setAutoSpeakState,
    statusMessage,
    audioLevels,
    startStandby,
    activateConversation,
    stopVoice: () => stopVoice(),
  };
}
