"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Square } from "lucide-react";
import { useApp } from "../AppProvider";
import { useVoiceDictation } from "@/lib/use-voice-dictation";
import {
  computeFloatingMicPlacement,
  detectVoiceFieldMode,
  formatVoiceTranscriptForMode,
  isVoiceTargetEligible,
  voiceModeLabelAr,
  type VoiceFieldMode,
  type VoiceTargetDescriptor,
} from "@/lib/voice-input";

const MIC_SIZE = 28;

type EditableElement = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

function describeElement(el: Element): VoiceTargetDescriptor {
  const htmlEl = el as HTMLElement;
  const inputEl = el as HTMLInputElement;
  return {
    tagName: el.tagName,
    type: inputEl.type,
    inputMode: htmlEl.inputMode,
    placeholder: inputEl.placeholder,
    ariaLabel: el.getAttribute("aria-label") ?? undefined,
    role: el.getAttribute("role") ?? undefined,
    name: inputEl.name,
    disabled: Boolean(inputEl.disabled),
    readOnly: Boolean(inputEl.readOnly),
    isContentEditable: htmlEl.isContentEditable,
    dataNoVoice: el.getAttribute("data-no-voice") ?? undefined,
    dataVoiceMode: el.getAttribute("data-voice-mode") ?? undefined,
  };
}

/** Returns true when this field already has a dedicated inline VoiceInputButton beside it. */
function hasSiblingVoiceButton(el: HTMLElement): boolean {
  const direct = el.parentElement;
  if (!direct) return false;
  if (direct.querySelector('[data-voice-btn="true"]')) {
    const editableCount = direct.querySelectorAll("input, textarea").length;
    if (editableCount <= 1) return true;
  }
  // Check one container higher only when that wrapper contains a single input/textarea (e.g. search pill / form row).
  const grand = direct.parentElement;
  if (grand && grand.tagName !== "BODY" && grand.tagName !== "FORM") {
    const editableCount = grand.querySelectorAll("input, textarea").length;
    if (editableCount <= 1 && grand.querySelector('[data-voice-btn="true"]')) {
      return true;
    }
  }
  return false;
}

/** Updates controlled React <input>/<textarea> values so onChange handlers fire reliably. */
function applyValueToElement(el: EditableElement, nextValue: string): void {
  if (el instanceof HTMLInputElement) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (setter) setter.call(el, nextValue);
    else el.value = nextValue;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  if (el instanceof HTMLTextAreaElement) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    if (setter) setter.call(el, nextValue);
    else el.value = nextValue;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  if (el.isContentEditable) {
    el.textContent = nextValue;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

function readElementValue(el: EditableElement): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    return el.value;
  }
  return el.textContent ?? "";
}

/**
 * Universal voice dictation overlay that automatically attaches a sleek inline microphone
 * to every focused search box, text input, numeric input, phone input, textarea, or editable field
 * across the entire application (pages, modals, drawers, wizards, tables).
 */
export function GlobalVoiceAssistant() {
  const { toast, setPalette } = useApp();
  const targetRef = useRef<EditableElement | null>(null);
  const listeningTargetRef = useRef<EditableElement | null>(null);
  const [micPos, setMicPos] = useState<{ visible: boolean; top: number; left: number }>({
    visible: false,
    top: 0,
    left: 0,
  });
  const [mode, setMode] = useState<VoiceFieldMode>("text");

  const { listening, interimText, toggle, stop } = useVoiceDictation({
    onFinalResult: (raw) => {
      const el = listeningTargetRef.current ?? targetRef.current;
      if (!el || !document.contains(el)) return;
      const currentMode = detectVoiceFieldMode(describeElement(el));
      const currentValue = readElementValue(el);
      const isTextControl = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
      const selStart =
        isTextControl && el.type !== "number" ? el.selectionStart : null;
      const selEnd =
        isTextControl && el.type !== "number" ? el.selectionEnd : null;

      const formatted = formatVoiceTranscriptForMode({
        transcript: raw,
        currentValue,
        mode: currentMode,
        selectionStart: selStart,
        selectionEnd: selEnd,
      });

      if (!formatted.ok) {
        toast(
          "warn",
          currentMode === "numeric" || currentMode === "phone"
            ? "لم يتم التقاط رقم واضح"
            : "لم يُلتقط نص واضح",
          raw,
        );
        return;
      }

      applyValueToElement(el, formatted.value);
      try {
        el.focus({ preventScroll: true });
      } catch {
        // ignore focus errors
      }
    },
    onNotify: (kind, title, detail) => toast(kind, title, detail),
  });

  const syncPosition = useCallback(() => {
    const el = targetRef.current;
    if (!el || !document.contains(el) || hasSiblingVoiceButton(el)) {
      setMicPos((prev) => (prev.visible ? { visible: false, top: 0, left: 0 } : prev));
      return;
    }
    const desc = describeElement(el);
    if (!isVoiceTargetEligible(desc)) {
      setMicPos((prev) => (prev.visible ? { visible: false, top: 0, left: 0 } : prev));
      return;
    }
    const rect = el.getBoundingClientRect();
    const isRtl = window.getComputedStyle(el).direction === "rtl";
    const nextPos = computeFloatingMicPlacement({
      rect,
      isRtl,
      isTextarea: el.tagName === "TEXTAREA",
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      buttonSize: MIC_SIZE,
    });
    setMode(detectVoiceFieldMode(desc));
    setMicPos((prev) =>
      prev.visible === nextPos.visible && prev.top === nextPos.top && prev.left === nextPos.left
        ? prev
        : nextPos,
    );
  }, []);

  useEffect(() => {
    let ro: ResizeObserver | null = null;
    let rafId = 0;

    const scheduleSync = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncPosition);
    };

    const onFocusIn = (e: FocusEvent) => {
      const candidate = e.target as HTMLElement | null;
      if (!candidate || candidate.closest("[data-global-voice-mic='true']")) return;
      if (isVoiceTargetEligible(describeElement(candidate)) && !hasSiblingVoiceButton(candidate)) {
        targetRef.current = candidate;
        ro?.disconnect();
        if (typeof ResizeObserver !== "undefined") {
          ro = new ResizeObserver(scheduleSync);
          ro.observe(candidate);
        }
        syncPosition();
      } else {
        targetRef.current = null;
        ro?.disconnect();
        setMicPos({ visible: false, top: 0, left: 0 });
      }
    };

    const onFocusOut = () => {
      window.setTimeout(() => {
        const active = document.activeElement as HTMLElement | null;
        if (active?.closest("[data-global-voice-mic='true']")) return;
        if (active && isVoiceTargetEligible(describeElement(active)) && !hasSiblingVoiceButton(active)) {
          targetRef.current = active;
          syncPosition();
        } else {
          if (!listeningTargetRef.current) {
            targetRef.current = null;
            ro?.disconnect();
            setMicPos({ visible: false, top: 0, left: 0 });
          }
        }
      }, 120);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key.toLowerCase() === "m" || e.code === "KeyM")) {
        e.preventDefault();
        const active = document.activeElement as HTMLElement | null;
        if (active && isVoiceTargetEligible(describeElement(active))) {
          targetRef.current = active;
          listeningTargetRef.current = active;
          syncPosition();
          toggle();
        } else {
          setPalette(true);
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent("mizan-voice-search"));
          }, 80);
        }
      }
    };

    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    window.addEventListener("scroll", scheduleSync, true);
    window.addEventListener("resize", scheduleSync);
    window.addEventListener("keydown", onKeyDown);

    // Attach immediately if an input is already focused (e.g. autoFocus inside a modal).
    const initial = document.activeElement as HTMLElement | null;
    if (initial && isVoiceTargetEligible(describeElement(initial)) && !hasSiblingVoiceButton(initial)) {
      targetRef.current = initial;
      syncPosition();
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
      window.removeEventListener("scroll", scheduleSync, true);
      window.removeEventListener("resize", scheduleSync);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [syncPosition, toggle, setPalette]);

  useEffect(() => {
    if (!listening) listeningTargetRef.current = null;
  }, [listening]);

  const handleMicClick = () => {
    if (targetRef.current) {
      listeningTargetRef.current = targetRef.current;
    }
    toggle();
  };

  const label = voiceModeLabelAr(mode);

  return (
    <>
      {micPos.visible && (
        <button
          type="button"
          data-global-voice-mic="true"
          data-voice-mode={mode}
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={(e) => e.preventDefault()}
          onClick={handleMicClick}
          title={listening ? "إيقاف الاستماع (Alt+M)" : `${label} (Alt+M)`}
          aria-label={listening ? "إيقاف الإملاء الصوتي" : label}
          aria-pressed={listening}
          style={{ top: micPos.top, left: micPos.left, width: MIC_SIZE, height: MIC_SIZE }}
          className={`no-print fixed z-[95] grid place-items-center rounded-full border shadow-sm backdrop-blur-sm transition-all ${
            listening
              ? "animate-pulse border-bad-border bg-bad-btn text-white shadow-[0_0_0_4px_rgba(239,68,68,0.22)]"
              : "border-accent/30 bg-surface/95 text-accent hover:scale-105 hover:border-accent hover:bg-accent hover:text-accent-ink"
          }`}
        >
          {listening ? <MicOff size={14} /> : <Mic size={14} />}
        </button>
      )}

      {listening && (
        <div
          role="status"
          aria-live="polite"
          data-global-voice-mic="true"
          className="no-print anim-pop fixed inset-x-3 bottom-24 z-[96] mx-auto flex w-fit max-w-md items-center gap-2.5 rounded-full border border-bad-border bg-surface/95 px-4 py-2 text-xs font-bold text-ink shadow-2xl backdrop-blur-md lg:bottom-6"
        >
          <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-bad-btn" aria-hidden="true" />
          <span className="shrink-0 text-bad">جارٍ الاستماع ({label})…</span>
          {interimText && (
            <span className="max-w-[180px] truncate text-muted">{interimText}</span>
          )}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={stop}
            aria-label="إيقاف الاستماع"
            className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-bad-soft text-bad hover:bg-bad-btn hover:text-white"
          >
            <Square size={10} fill="currentColor" />
          </button>
        </div>
      )}
    </>
  );
}
