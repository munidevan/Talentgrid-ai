export interface FemaleVoiceOption {
  name: string;
  lang: string;
  voiceURI: string;
  voice: SpeechSynthesisVoice;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string; confidence: number };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const FEMALE_VOICE_PATTERNS = [
  'aria',
  'jenny',
  'zira',
  'sara',
  'sonia',
  'libby',
  'hazel',
  'susan',
  'samantha',
  'victoria',
  'karen',
  'moira',
  'tessa',
  'fiona',
  'female',
  'google uk english female',
  'google us english',
  'natural',
];

export function isTtsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function isSttSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function getFemaleEnglishVoices(): FemaleVoiceOption[] {
  if (!isTtsSupported()) return [];
  const all = window.speechSynthesis.getVoices() || [];
  const enVoices = all.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = enVoices.length ? enVoices : all;

  const scored = pool.map((v) => {
    const lname = v.name.toLowerCase();
    let priority = 0;
    if (lname.includes('natural')) priority += 5;
    if (lname.includes('online')) priority += 3;
    if (FEMALE_VOICE_PATTERNS.some((p) => lname.includes(p))) priority += 10;
    if (lname.includes('male') || lname.includes('david') || lname.includes('mark') || lname.includes('george') || lname.includes('ryan')) {
      priority -= 15;
    }
    if (v.lang.toLowerCase().includes('en-us') || v.lang.toLowerCase().includes('en-gb')) {
      priority += 2;
    }
    return { v, priority };
  });

  scored.sort((a, b) => b.priority - a.priority);
  return scored.map(({ v }) => ({
    name: v.name,
    lang: v.lang,
    voiceURI: v.voiceURI,
    voice: v,
  }));
}

export function stopSpeaking(): void {
  if (isTtsSupported()) {
    window.speechSynthesis.cancel();
  }
}

export function speakFemaleEnglish(
  text: string,
  preferredVoiceName?: string | null,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (msg: string) => void;
  }
): void {
  if (!isTtsSupported() || !text.trim()) {
    callbacks?.onEnd?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = getFemaleEnglishVoices();
    const chosen =
      (preferredVoiceName &&
        voices.find((v) => v.name === preferredVoiceName || v.voiceURI === preferredVoiceName)) ||
      voices[0];

    if (chosen) {
      utterance.voice = chosen.voice;
      utterance.lang = chosen.lang || 'en-US';
    } else {
      utterance.lang = 'en-US';
    }
    utterance.rate = 0.98;
    utterance.pitch = 1.06;

    utterance.onstart = () => callbacks?.onStart?.();
    utterance.onend = () => callbacks?.onEnd?.();
    utterance.onerror = (evt) => {
      // 'interrupted' / 'canceled' happen normally on repeat or stop
      if (evt.error === 'interrupted' || evt.error === 'canceled') {
        callbacks?.onEnd?.();
        return;
      }
      callbacks?.onError?.(`Audio playback error: ${evt.error || 'unknown'}`);
      callbacks?.onEnd?.();
    };

    window.speechSynthesis.speak(utterance);
  } catch (err: any) {
    callbacks?.onError?.(err?.message || 'Unable to initialize female text-to-speech');
    callbacks?.onEnd?.();
  }
}

export async function testMicrophonePermission(): Promise<{
  ok: boolean;
  error?: string;
  stream?: MediaStream;
}> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      ok: false,
      error: 'Microphone API is unavailable in this browser context (requires HTTPS or localhost).',
    };
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    return { ok: true, stream };
  } catch (err: any) {
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return {
        ok: false,
        error: 'Microphone permission was denied. Please allow microphone access in your browser bar.',
      };
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return { ok: false, error: 'No microphone hardware was detected on this device.' };
    }
    return { ok: false, error: err?.message || 'Could not access microphone.' };
  }
}

export interface MicSessionController {
  stop: () => void;
}

export function startSpeechCapture(options: {
  onTranscriptUpdate: (finalText: string, interimText: string) => void;
  onVolumeLevel?: (level: number) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): MicSessionController {
  let stopped = false;
  let recognition: SpeechRecognitionInstance | null = null;
  let mediaStream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let rafId: number | null = null;
  let accumulatedFinal = '';

  const cleanup = () => {
    stopped = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    options.onVolumeLevel?.(0);
  };

  const w = window as unknown as Record<string, any>;
  const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;

  if (!SpeechRec) {
    options.onError(
      'Live browser speech-to-text requires Chrome, Edge, or Safari. You can still type or edit your answer below.'
    );
    options.onEnd();
    return { stop: cleanup };
  }

  // Start optional WebAudio meter alongside SpeechRecognition
  if (navigator.mediaDevices?.getUserMedia && options.onVolumeLevel) {
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStream = stream;
        const AudioContextCls = window.AudioContext || (window as unknown as Record<string, any>).webkitAudioContext;
        if (!AudioContextCls) return;
        audioCtx = new AudioContextCls();
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        const src = audioCtx.createMediaStreamSource(stream);
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (stopped) return;
          analyser.getByteFrequencyData(buf);
          const avg = buf.reduce((s, v) => s + v, 0) / Math.max(1, buf.length);
          options.onVolumeLevel?.(Math.min(100, Math.round((avg / 128) * 100)));
          rafId = requestAnimationFrame(tick);
        };
        tick();
      })
      .catch(() => {
        // Ignore meter error; SpeechRecognition itself will report permission failure cleanly
      });
  }

  try {
    recognition = new SpeechRec() as SpeechRecognitionInstance;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const piece = res[0]?.transcript || '';
        if (res.isFinal) {
          accumulatedFinal = `${accumulatedFinal} ${piece}`.trim();
        } else {
          interim = `${interim} ${piece}`.trim();
        }
      }
      options.onTranscriptUpdate(accumulatedFinal, interim);
    };

    recognition.onerror = (evt: SpeechRecognitionErrorEventLike) => {
      const code = evt.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        options.onError('Microphone permission denied. Enable microphone access and try again.');
      } else if (code === 'audio-capture') {
        options.onError('Audio capture failed — check that your microphone is connected and unmuted.');
      } else if (code === 'network') {
        options.onError('Speech recognition network error. Check connectivity or finish editing below.');
      } else if (code === 'no-speech') {
        options.onError('No speech detected. Speak clearly near the microphone or click Listen again.');
      } else if (code !== 'aborted') {
        options.onError(`Speech recognition error (${code}).`);
      }
    };

    recognition.onend = () => {
      if (!stopped) {
        cleanup();
        options.onEnd();
      }
    };

    recognition.start();
  } catch (err: any) {
    options.onError(err?.message || 'Unable to start speech recognition.');
    cleanup();
    options.onEnd();
  }

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        recognition?.stop();
      } catch {
        // ignore stop errors
      }
      cleanup();
      options.onEnd();
    },
  };
}
