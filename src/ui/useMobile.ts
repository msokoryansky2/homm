import { useEffect, useState } from 'react';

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
