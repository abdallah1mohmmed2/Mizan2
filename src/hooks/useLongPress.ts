"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MouseEvent, PointerEvent } from "react";
import {
  LONG_PRESS_CLICK_SUPPRESS_MS,
  LONG_PRESS_DELAY_MS,
  LONG_PRESS_MOVE_THRESHOLD_PX,
  shouldCancelLongPress,
  shouldConsumeClickAfterLongPress,
} from "@/lib/long-press";

export interface UseLongPressOptions {
  delay?: number;
  moveThreshold?: number;
  /** Skip starting a long-press when pointerDown begins on an interactive descendant element. */
  ignoreInteractiveChildren?: boolean;
  disabled?: boolean;
}

function isInteractiveDescendant(target: EventTarget | null, currentTarget: EventTarget | null): boolean {
  if (!(target instanceof Element) || !(currentTarget instanceof Element)) return false;
  if (target === currentTarget) return false;
  const match = target.closest("button, a, input, select, textarea, [role='button']");
  return Boolean(match && match !== currentTarget && currentTarget.contains(match));
}

export interface LongPressHandlers {
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: PointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onPointerLeave: () => void;
  onContextMenu: (e: MouseEvent<HTMLElement>) => void;
  onClickCapture: (e: MouseEvent<HTMLElement>) => void;
}

/**
 * Unified mouse/touch/pen long-press hook with scroll-cancellation,
 * trailing-click suppression, and context-menu suppression on touch devices.
 */
export function useLongPress(
  onLongPress: () => void,
  options: UseLongPressOptions = {},
): { handlers: LongPressHandlers; isPressing: boolean } {
  const {
    delay = LONG_PRESS_DELAY_MS,
    moveThreshold = LONG_PRESS_MOVE_THRESHOLD_PX,
    ignoreInteractiveChildren = false,
    disabled = false,
  } = options;

  const [isPressing, setIsPressing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const triggeredAtRef = useRef<number | null>(null);
  const activeTouchRef = useRef(false);
  const callbackRef = useRef(onLongPress);

  useEffect(() => {
    callbackRef.current = onLongPress;
  }, [onLongPress]);

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPosRef.current = null;
    pointerIdRef.current = null;
    setIsPressing(false);
  }, []);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
  }, []);

  const onPointerDown = useCallback((e: PointerEvent<HTMLElement>) => {
    if (disabled) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (ignoreInteractiveChildren && isInteractiveDescendant(e.target, e.currentTarget)) return;

    clear();
    triggeredAtRef.current = null;
    activeTouchRef.current = e.pointerType === "touch";
    pointerIdRef.current = e.pointerId;
    startPosRef.current = { x: e.clientX, y: e.clientY };
    setIsPressing(true);

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      startPosRef.current = null;
      pointerIdRef.current = null;
      triggeredAtRef.current = Date.now();
      setIsPressing(false);
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        try {
          navigator.vibrate(25);
        } catch {
          // Ignore devices that block vibration.
        }
      }
      callbackRef.current();
    }, delay);
  }, [clear, delay, disabled, ignoreInteractiveChildren]);

  const onPointerMove = useCallback((e: PointerEvent<HTMLElement>) => {
    if (!startPosRef.current || pointerIdRef.current !== e.pointerId) return;
    if (shouldCancelLongPress(startPosRef.current.x, startPosRef.current.y, e.clientX, e.clientY, moveThreshold)) {
      clear();
    }
  }, [clear, moveThreshold]);

  const onPointerUp = useCallback(() => {
    clear();
  }, [clear]);

  const onPointerCancel = useCallback(() => {
    activeTouchRef.current = false;
    clear();
  }, [clear]);

  const onPointerLeave = useCallback(() => {
    clear();
  }, [clear]);

  const onContextMenu = useCallback((e: MouseEvent<HTMLElement>) => {
    if (
      activeTouchRef.current ||
      timerRef.current !== null ||
      shouldConsumeClickAfterLongPress(triggeredAtRef.current, Date.now(), LONG_PRESS_CLICK_SUPPRESS_MS)
    ) {
      e.preventDefault();
    }
  }, []);

  const onClickCapture = useCallback((e: MouseEvent<HTMLElement>) => {
    if (shouldConsumeClickAfterLongPress(triggeredAtRef.current, Date.now(), LONG_PRESS_CLICK_SUPPRESS_MS)) {
      e.preventDefault();
      e.stopPropagation();
      triggeredAtRef.current = null;
    }
  }, []);

  return {
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onPointerLeave,
      onContextMenu,
      onClickCapture,
    },
    isPressing,
  };
}
