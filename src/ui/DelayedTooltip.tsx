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
 * Clean delayed hover tooltip (default 1400ms / 1.4s) so screens stay uncluttered
 * while rich details appear smoothly only when the player pauses over an element.
 */
export const DEFAULT_TOOLTIP_DELAY_MS = 1400;

export const DelayedTooltip: React.FC<DelayedTooltipProps> = ({
  content,
  delayMs = DEFAULT_TOOLTIP_DELAY_MS,
  children,
}) => {
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  if (!content) return children;

  const handleEnter = (e: React.MouseEvent) => {
    setPos({ x: e.clientX, y: e.clientY });
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setVisible(true), delayMs);
  };

  const handleMove = (e: React.MouseEvent) => {
    setPos({ x: e.clientX, y: e.clientY });
  };

  const handleLeave = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setVisible(false);
  };

  // Keep tooltip safely inside viewport
  const left = Math.min(window.innerWidth - 320, Math.max(12, pos.x + 16));
  const top = pos.y > window.innerHeight - 160 ? Math.max(12, pos.y - 120) : pos.y + 18;

  return (
    <span
      style={{ display: 'contents' }}
      onMouseEnter={handleEnter}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      onMouseDown={handleLeave}
      onDragStart={handleLeave}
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
              maxWidth: 330,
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
