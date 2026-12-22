import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FACTIONS } from '../engine/data/factions';
import { getScoreTitle, musicEngine, MusicMode, MusicSettings } from '../engine/music';
import { DelayedTooltip } from './DelayedTooltip';

const SpeakerIcon: React.FC<{ muted: boolean; volume: number; size?: number }> = ({
  muted,
  volume,
  size = 22,
}) => {
  const stroke = muted ? '#b5a890' : '#fde047';
  const showOuter = !muted && volume >= 0.4;
  const showInner = !muted && volume > 0.01;
  // Optically center the icon horizontally depending on whether sound waves extend to the right
  const offsetX = muted ? 4.5 : showOuter ? 0 : showInner ? 1.5 : 4.5;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={stroke}
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ display: 'block', flexShrink: 0 }}
      aria-hidden="true"
    >
      <g transform={`translate(${offsetX}, 0)`}>
        <polygon
          points="12 5 7 9 3 9 3 15 7 15 12 19 12 5"
          fill={muted ? 'rgba(181,168,144,0.2)' : 'rgba(253,224,71,0.24)'}
        />
        {showInner && <path d="M15.8 8.8a4.8 4.8 0 0 1 0 6.4" />}
        {showOuter && <path d="M19 5.8a8.8 8.8 0 0 1 0 12.4" />}
      </g>
      {muted && (
        /* Centered bold diagonal strike-through when off */
        <line x1="4" y1="4" x2="20" y2="20" stroke="#f87171" strokeWidth="2.4" />
      )}
    </svg>
  );
};

export const MusicControl: React.FC = () => {
  const [settings, setSettings] = useState<MusicSettings>(() => musicEngine.getSettings());
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => musicEngine.subscribe(() => setSettings(musicEngine.getSettings())), []);

  const menuW = 340;
  const updateMenuPosition = () => {
    const btn = btnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const left = Math.max(10, Math.min(window.innerWidth - menuW - 10, rect.right - menuW));
    const top = Math.min(window.innerHeight - 205, rect.bottom + 6);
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

  const themeTitle = getScoreTitle(settings.faction, settings.mode);
  const factionName = FACTIONS[settings.faction].name;
  const modeLabel = settings.mode === 'modern' ? 'Modern' : 'Classic';
  const volPct = Math.round(settings.volume * 100);
  const isMuted = !settings.enabled || volPct === 0;

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
      <DelayedTooltip
        content={
          isMuted
            ? `Music Off — "${themeTitle}" (${factionName})`
            : `Music On (${volPct}%) — "${themeTitle}" (${factionName})`
        }
      >
        <button
          ref={btnRef}
          className={`hmm-btn hmm-btn-sm ${!isMuted ? 'hmm-btn-gold' : ''}`}
          style={{
            width: 40,
            height: 36,
            padding: 0,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          aria-label={isMuted ? 'Music off — open audio controls' : `Music on (${volPct}%) — open audio controls`}
          aria-expanded={open}
          onClick={() => {
            if (!open) updateMenuPosition();
            setOpen((v) => !v);
          }}
        >
          <SpeakerIcon muted={isMuted} volume={settings.volume} size={22} />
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
              padding: '14px 16px',
              zIndex: 1200,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              boxShadow: '0 14px 32px rgba(0, 0, 0, 0.78)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ minWidth: 0 }}>
                <div
                  className="font-heading"
                  style={{
                    fontSize: 15,
                    color: '#fde047',
                    fontWeight: 700,
                    lineHeight: 1.25,
                  }}
                >
                  {themeTitle}
                </div>
                <div style={{ fontSize: 13, color: '#c8b896', lineHeight: 1.25, marginTop: 2 }}>
                  {factionName} · {modeLabel}
                </div>
              </div>
              <button
                className={`hmm-btn hmm-btn-sm ${settings.enabled ? 'hmm-btn-gold' : ''}`}
                style={{ width: 64, padding: '5px 8px', fontSize: 14, flexShrink: 0 }}
                onClick={() => musicEngine.setEnabled(!settings.enabled)}
              >
                {settings.enabled ? 'On' : 'Off'}
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {(['classic', 'modern'] as MusicMode[]).map((m) => (
                <button
                  key={m}
                  className={`hmm-btn hmm-btn-sm ${settings.mode === m ? 'hmm-btn-gold' : ''}`}
                  style={{ padding: '6px 10px', fontSize: 13 }}
                  onClick={() => {
                    if (!settings.enabled) musicEngine.setEnabled(true);
                    musicEngine.setMode(m);
                  }}
                >
                  {m === 'classic' ? 'Classic' : 'Modern'}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <SpeakerIcon muted={isMuted} volume={settings.volume} size={20} />
              <input
                type="range"
                min={0}
                max={100}
                value={settings.enabled ? volPct : 0}
                onChange={(e) => {
                  const v = Number(e.target.value) / 100;
                  if (v > 0 && !settings.enabled) musicEngine.setEnabled(true);
                  musicEngine.setVolume(v);
                }}
                aria-label="Music volume"
                style={{
                  flex: 1,
                  accentColor: '#eab308',
                  cursor: 'pointer',
                }}
              />
              <span
                className="font-heading"
                style={{
                  fontSize: 13,
                  color: '#f5e4bc',
                  width: 38,
                  textAlign: 'right',
                  flexShrink: 0,
                }}
              >
                {settings.enabled ? `${volPct}%` : '0%'}
              </span>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
