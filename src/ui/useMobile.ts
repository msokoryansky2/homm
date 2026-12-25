import React, { useEffect, useRef, useState } from 'react';

export interface MobileLayoutInfo {
  isMobile: boolean;
  isPortrait: boolean;
  isLandscapeMobile: boolean;
  isCompactPhone: boolean;
  isCoarsePointer: boolean;
  viewportW: number;
  viewportH: number;
}

function readLayout(): MobileLayoutInfo {
  if (typeof window === 'undefined') {
    return {
      isMobile: false,
      isPortrait: false,
      isLandscapeMobile: false,
      isCompactPhone: false,
      isCoarsePointer: false,
      viewportW: 1280,
      viewportH: 800,
    };
  }
  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;
  const isCoarsePointer =
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
    'ontouchstart' in window ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  const isMobile = viewportW <= 900 || viewportH <= 540;
  const isPortrait = viewportH > viewportW;
  const isLandscapeMobile = isMobile && !isPortrait;
  const isCompactPhone = viewportW <= 540;
  return {
    isMobile,
    isPortrait,
    isLandscapeMobile,
    isCompactPhone,
    isCoarsePointer,
    viewportW,
    viewportH,
  };
}

export function useMobileLayout(): MobileLayoutInfo {
  const [info, setInfo] = useState<MobileLayoutInfo>(readLayout);

  useEffect(() => {
    const update = () => {
      const next = readLayout();
      setInfo((prev) =>
        prev.isMobile === next.isMobile &&
        prev.isPortrait === next.isPortrait &&
        prev.isLandscapeMobile === next.isLandscapeMobile &&
        prev.isCompactPhone === next.isCompactPhone &&
        prev.isCoarsePointer === next.isCoarsePointer &&
        prev.viewportW === next.viewportW &&
        prev.viewportH === next.viewportH
          ? prev
          : next
      );
    };
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return info;
}

export function useHorizontalSwipe(options: {
  enabled: boolean;
  onSwipeLeft: () => void;
  onSwipeRight: () => void;
  threshold?: number;
  stopPropagation?: boolean;
}) {
  const { enabled, onSwipeLeft, onSwipeRight, threshold = 36, stopPropagation = false } = options;
  const startRef = useRef<{ x: number; y: number; pointerId: number; active: boolean } | null>(null);
  const swipedRef = useRef(false);

  const onPointerDown = (e: React.PointerEvent) => {
    if (stopPropagation) e.stopPropagation();
    if (!enabled || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) {
      startRef.current = null;
      return;
    }
    swipedRef.current = false;
    startRef.current = {
      x: e.clientX,
      y: e.clientY,
      pointerId: e.pointerId,
      active: true,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (stopPropagation) e.stopPropagation();
    const st = startRef.current;
    if (!enabled || !st?.active || e.pointerId !== st.pointerId) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    if (Math.abs(dy) > 22 && Math.abs(dy) > Math.abs(dx)) {
      st.active = false;
      return;
    }
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
      try {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (stopPropagation) e.stopPropagation();
    const st = startRef.current;
    if (!st || e.pointerId !== st.pointerId) return;
    startRef.current = null;
    if (!enabled || !st.active) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    if (Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy) * 1.25) {
      swipedRef.current = true;
      if (dx < 0) onSwipeLeft();
      else onSwipeRight();
    }
  };

  const onPointerCancel = (e: React.PointerEvent) => {
    if (stopPropagation) e.stopPropagation();
    if (startRef.current && e.pointerId === startRef.current.pointerId) {
      startRef.current = null;
    }
  };

  const onTouchStart = (e: React.TouchEvent) => {
    if (stopPropagation) e.stopPropagation();
  };

  const consumeSwiped = () => {
    if (swipedRef.current) {
      swipedRef.current = false;
      return true;
    }
    return false;
  };

  return {
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onTouchStart },
    consumeSwiped,
  };
}
