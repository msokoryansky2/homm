import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Zap } from 'lucide-react';
import { DelayedTooltip } from './DelayedTooltip';
import {
  getPerfMode,
  isAutoDetectedLowEnd,
  PERF_MODE_LABELS,
  PerfMode,
  setPerfMode,
  subscribePerfMode,
} from './perfSettings';

const MODES: PerfMode[] = ['fast', 'balanced', 'high'];

export const PerfControl: React.FC = () => {
  const [mode, setMode] = useState<PerfMode>(() => getPerfMode());
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => subscribePerfMode(() => setMode(getPerfMode())), []);

  const menuW = 300;
  const updateMenuPosition = () => {
    const btn = btnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const left = Math.max(10, Math.min(window.innerWidth - menuW - 10, rect.right - menuW));
    const top = Math.min(window.innerHeight - 230, rect.bottom + 6);
    setMenuPos({ top, left });
  };

  useEffect(() => {
    if (!open) return;
    updateMenuPosition();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onResize = () => updateMenuPosition();
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const info = PERF_MODE_LABELS[mode];
  const iconColor = mode === 'fast' ? '#4ade80' : mode === 'balanced' ? '#fde047' : '#93c5fd';

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
      <DelayedTooltip content={`Graphics Performance: ${info.label}`}>
        <button
          ref={btnRef}
          className="hmm-btn hmm-btn-sm"
          style={{
            width: 36,
            height: 36,
            padding: 0,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          aria-label={`Graphics Performance: ${info.label}`}
          aria-expanded={open}
          onClick={() => {
            if (!open) updateMenuPosition();
            setOpen((v) => !v);
          }}
        >
          <Zap size={18} color={iconColor} />
        </button>
      </DelayedTooltip>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="hmm-panel"
            style={{
              position: 'fixed',
              top: menuPos.top,
              left: menuPos.left,
              width: menuW,
              padding: '12px 14px',
              zIndex: 1200,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div>
              <div className="font-heading" style={{ fontSize: 15, color: '#fde047', fontWeight: 700 }}>
                Performance Mode
              </div>
              <div style={{ fontSize: 12.5, color: '#c8b896', marginTop: 2 }}>
                {isAutoDetectedLowEnd()
                  ? 'Tablet / software renderer detected — Fast recommended'
                  : 'Adjust resolution & animation frame rate'}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {MODES.map((m) => (
                <button
                  key={m}
                  className={`hmm-btn hmm-btn-sm ${mode === m ? 'hmm-btn-gold' : ''}`}
                  style={{ padding: '6px 6px', fontSize: 13 }}
                  onClick={() => setPerfMode(m)}
                >
                  {PERF_MODE_LABELS[m].short}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 13, color: '#e7d8b9', lineHeight: 1.35 }}>{info.desc}</div>
          </div>,
          document.body
        )}
    </div>
  );
};
