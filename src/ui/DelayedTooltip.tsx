import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TRAIT_LABELS, UNITS } from '../engine/data/units';
import { RESOURCE_META } from '../engine/helpers';
import { ResourceType } from '../engine/types';

interface DelayedTooltipProps {
  content: React.ReactNode;
  delayMs?: number;
  children: React.ReactElement;
}

/**
 * Clean delayed hover tooltip (default 1400ms / 1.4s) on desktop,
 * plus 450ms long-press popover on touch screens that cleanly suppresses
 * underlying click/selection actions and stays visible until the next tap.
 */
export const DEFAULT_TOOLTIP_DELAY_MS = 1400;
const TOUCH_LONG_PRESS_MS = 450;

export const DelayedTooltip: React.FC<DelayedTooltipProps> = ({
  content,
  delayMs = DEFAULT_TOOLTIP_DELAY_MS,
  children,
}) => {
  const [visible, setVisible] = useState(false);
  const [touchPinned, setTouchPinned] = useState(false);
  const [touchReleased, setTouchReleased] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const timerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const touchActiveRef = useRef(false);
  const openedByLongPressRef = useRef(false);
  const suppressClickUntilRef = useRef(0);
  const lastTouchTimeRef = useRef(0);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimer();
  }, []);

  // Once pinned via long-press AND the user lifts their finger, any subsequent tap anywhere dismisses it
  useEffect(() => {
    if (!touchPinned || !touchReleased) return;
    const dismissTouch = () => {
      setVisible(false);
      setTouchPinned(false);
      setTouchReleased(false);
    };
    const dismissMouse = () => {
      // Ignore browser-synthesized compatibility mousedown fired right after touchend
      if (Date.now() - lastTouchTimeRef.current < 750) return;
      dismissTouch();
    };
    const id = window.setTimeout(() => {
      window.addEventListener('touchstart', dismissTouch, { passive: true, capture: true });
      window.addEventListener('mousedown', dismissMouse, { capture: true });
    }, 80);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('touchstart', dismissTouch, { capture: true });
      window.removeEventListener('mousedown', dismissMouse, { capture: true });
    };
  }, [touchPinned, touchReleased]);

  if (!content) return children;

  const isRecentTouch = () => touchActiveRef.current || Date.now() - lastTouchTimeRef.current < 750;

  const handleEnter = (e: React.MouseEvent) => {
    if (isRecentTouch()) return;
    setPos({ x: e.clientX, y: e.clientY });
    clearTimer();
    timerRef.current = window.setTimeout(() => setVisible(true), delayMs);
  };

  const handleMove = (e: React.MouseEvent) => {
    if (isRecentTouch()) return;
    setPos({ x: e.clientX, y: e.clientY });
  };

  const handleLeave = () => {
    if (isRecentTouch()) return;
    clearTimer();
    if (!touchPinned) setVisible(false);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    lastTouchTimeRef.current = Date.now();
    if (e.touches.length !== 1) {
      clearTimer();
      touchStartRef.current = null;
      touchActiveRef.current = false;
      return;
    }
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
    touchActiveRef.current = true;
    openedByLongPressRef.current = false;
    setTouchReleased(false);
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      setPos({ x: t.clientX, y: t.clientY });
      setVisible(true);
      setTouchPinned(true);
      openedByLongPressRef.current = true;
      suppressClickUntilRef.current = Date.now() + 900;
    }, TOUCH_LONG_PRESS_MS);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current || e.touches.length !== 1) {
      clearTimer();
      return;
    }
    const t = e.touches[0];
    if (Math.hypot(t.clientX - touchStartRef.current.x, t.clientY - touchStartRef.current.y) > 10) {
      clearTimer();
      touchStartRef.current = null;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    clearTimer();
    touchStartRef.current = null;
    touchActiveRef.current = false;
    lastTouchTimeRef.current = Date.now();
    if (openedByLongPressRef.current) {
      // Block any synthetic click/mouse events after a long-press so underlying unit/artifact actions don't fire
      suppressClickUntilRef.current = Date.now() + 700;
      openedByLongPressRef.current = false;
      setTouchReleased(true);
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    if (openedByLongPressRef.current || Date.now() < suppressClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleMouseDownCapture = (e: React.MouseEvent) => {
    if (openedByLongPressRef.current || Date.now() < suppressClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleContextMenuCapture = (e: React.MouseEvent) => {
    if (touchActiveRef.current || openedByLongPressRef.current || Date.now() < suppressClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const maxW = Math.min(330, vw - 24);
  const left = Math.min(Math.max(12, vw - maxW - 12), Math.max(12, touchPinned ? pos.x - maxW / 2 : pos.x + 16));
  const top =
    pos.y > vh - 170
      ? Math.max(12, pos.y - (touchPinned ? 148 : 120))
      : Math.min(vh - 96, pos.y + (touchPinned ? 24 : 18));

  return (
    <span
      style={{ display: 'contents' }}
      onMouseEnter={handleEnter}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      onMouseDown={handleLeave}
      onMouseDownCapture={handleMouseDownCapture}
      onClickCapture={handleClickCapture}
      onContextMenuCapture={handleContextMenuCapture}
      onDragStart={handleLeave}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {children}
      {visible &&
        createPortal(
          <div
            className="hmm-panel"
            style={{
              position: 'fixed',
              left,
              top,
              maxWidth: maxW,
              padding: '10px 14px',
              zIndex: 9999,
              pointerEvents: 'none',
              fontSize: 15,
              lineHeight: 1.4,
              color: '#f8edd6',
              background: 'rgba(20, 13, 8, 0.96)',
            }}
          >
            {content}
          </div>,
          document.body
        )}
    </span>
  );
};

export const UnitTooltipContent: React.FC<{
  unitId: string;
  count?: number;
  growthMult?: number;
}> = ({ unitId, count, growthMult = 1 }) => {
  const u = UNITS[unitId];
  if (!u) return null;
  const heading =
    count !== undefined ? `${count} ${count === 1 ? u.name : u.plural}` : u.name;
  const costEntries = Object.entries(u.cost).filter(([, v]) => (v ?? 0) > 0);
  return (
    <div>
      <div className="font-heading" style={{ color: '#fde047', fontSize: 17, fontWeight: 700 }}>
        {heading} (Tier {u.tier})
      </div>
      <div style={{ marginTop: 4 }}>
        Atk {u.attack} · Def {u.defense} · Dmg {u.minDmg}–{u.maxDmg} · HP {u.hp} · Spd {u.speed}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
        <span style={{ color: '#86efac' }}>
          Growth: +{Math.round(u.growth * growthMult)}/wk
          {u.shots > 0 ? ` · ${u.shots} shots` : ''}
        </span>
        {costEntries.length > 0 && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {costEntries.map(([k, v]) => {
              const rm = RESOURCE_META[k as ResourceType];
              return (
                <span
                  key={k}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    color: '#facc15',
                    fontWeight: 700,
                  }}
                >
                  <img
                    src={rm.sprite}
                    alt={rm.label}
                    style={{ width: 16, height: 16, objectFit: 'contain' }}
                  />
                  {v}
                </span>
              );
            })}
          </span>
        )}
      </div>
      {u.traits.length > 0 && (
        <div style={{ color: '#93c5fd', marginTop: 4 }}>
          {u.traits.map((t) => `${TRAIT_LABELS[t].name}: ${TRAIT_LABELS[t].desc}`).join(' · ')}
        </div>
      )}
    </div>
  );
};
