"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  VOICE_LANG_CANDIDATES,
  extractSpeechTranscript,
  getVoicePrecheckError,
  mapVoiceError,
  mapVoiceStartError,
  nextVoiceLang,
  type SpeechRecognitionEventLike,
  type VoiceErrorContext,
} from "./voice-error";

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechCtor = new () => SpeechRecognitionInstance;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function getVoiceRuntimeContext(): VoiceErrorContext {
  if (typeof window === "undefined") return {};
  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }
  return {
    inIframe,
    isSecureContext: window.isSecureContext,
    isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
  };
}

export interface UseVoiceDictationOptions {
  onFinalResult: (transcript: string) => void;
  onInterimResult?: (transcript: string) => void;
  onNotify?: (kind: "warn" | "info", title: string, detail?: string) => void;
}

/**
 * Unified Web Speech API dictation hook with Arabic locale fallback (ar-SA -> ar-EG -> ar),
 * live interim previews, and actionable Arabic error feedback.
 */
export function useVoiceDictation({
  onFinalResult,
  onInterimResult,
  onNotify,
}: UseVoiceDictationOptions) {
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const recRef = useRef<SpeechRecognitionInstance | null>(null);
  const retryingRef = useRef(false);
  const finalCallbackRef = useRef(onFinalResult);
  const interimCallbackRef = useRef(onInterimResult);
  const notifyRef = useRef(onNotify);

  useEffect(() => {
    finalCallbackRef.current = onFinalResult;
    interimCallbackRef.current = onInterimResult;
    notifyRef.current = onNotify;
  }, [onFinalResult, onInterimResult, onNotify]);

  const stop = useCallback(() => {
    retryingRef.current = false;
    try {
      recRef.current?.stop();
    } catch {
      try {
        recRef.current?.abort();
      } catch {
        // ignore stop errors
      }
    }
    recRef.current = null;
    setListening(false);
    setInterimText("");
  }, []);

  const start = useCallback(() => {
    if (recRef.current) stop();
    const run = (lang: string) => {
      const Ctor = getSpeechCtor();
      const ctx = getVoiceRuntimeContext();
      const preErr = getVoicePrecheckError(Boolean(Ctor), ctx);
      if (preErr || !Ctor) {
        if (preErr) notifyRef.current?.(preErr.kind, preErr.title, preErr.detail);
        setListening(false);
        setInterimText("");
        return;
      }

      try {
        const rec = new Ctor();
        rec.lang = lang;
        rec.interimResults = true;
        rec.continuous = false;
        rec.maxAlternatives = 3;
        recRef.current = rec;
        retryingRef.current = false;
        setListening(true);
        setInterimText("");

        rec.onresult = (event) => {
          const transcript = extractSpeechTranscript(event);
          if (!transcript) return;
          const results = event.results;
          let isFinal = true;
          if (results && results.length > 0) {
            const lastIdx = results.length - 1;
            isFinal = results[lastIdx]?.isFinal !== false;
          }
          if (isFinal) {
            setInterimText("");
            finalCallbackRef.current(transcript);
          } else {
            setInterimText(transcript);
            interimCallbackRef.current?.(transcript);
          }
        };

        rec.onerror = (event) => {
          const code = event?.error;
          if (code === "language-not-supported") {
            const fallback = nextVoiceLang(lang);
            if (fallback) {
              retryingRef.current = true;
              try {
                rec.abort();
              } catch {
                // ignore
              }
              run(fallback);
              return;
            }
          }
          const fb = mapVoiceError(code, ctx);
          setListening(false);
          setInterimText("");
          recRef.current = null;
          if (!fb.shouldIgnore) {
            notifyRef.current?.(fb.kind, fb.title, fb.detail);
          }
        };

        rec.onend = () => {
          if (retryingRef.current) {
            retryingRef.current = false;
            return;
          }
          recRef.current = null;
          setListening(false);
          setInterimText("");
        };

        rec.start();
      } catch (err) {
        recRef.current = null;
        setListening(false);
        setInterimText("");
        const fb = mapVoiceStartError(err, ctx);
        notifyRef.current?.(fb.kind, fb.title, fb.detail);
      }
    };
    run(VOICE_LANG_CANDIDATES[0]);
  }, [stop]);

  const toggle = useCallback(() => {
    if (listening || recRef.current) stop();
    else start();
  }, [listening, start, stop]);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.abort();
      } catch {
        // ignore cleanup error
      }
      recRef.current = null;
    };
  }, []);

  return { listening, interimText, start, stop, toggle };
}
