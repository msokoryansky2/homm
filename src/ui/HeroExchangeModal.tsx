import React, { useRef, useState } from 'react';
import { ARTIFACTS } from '../engine/data/artifacts';
import { FACTIONS } from '../engine/data/factions';
import { UNITS } from '../engine/data/units';
import { getHeroEffectiveStats } from '../engine/helpers';
import { ArtifactSlot, Hero } from '../engine/types';
import { DelayedTooltip, UnitTooltipContent } from './DelayedTooltip';
import { useMobileLayout } from './useMobile';

interface HeroExchangeModalProps {
  heroA: Hero;
  heroB: Hero;
  onSwapArmy: (
    srcSide: 'a' | 'b',
    srcIdx: number,
    dstSide: 'a' | 'b',
    dstIdx: number
  ) => void;
  onQuickTransferStack: (srcSide: 'a' | 'b', srcIdx: number) => void;
  onSplitStack: (side: 'a' | 'b', idx: number, mode?: 'half' | 'one') => void;
  onTransferArtifact: (
    fromSide: 'a' | 'b',
    artifactId: string,
    fromEquippedSlot?: ArtifactSlot
  ) => void;
  onOpenCodex: () => void;
  onClose: () => void;
}

const SLOTS: Array<{ slot: ArtifactSlot; label: string }> = [
  { slot: 'weapon', label: 'Weapon' },
  { slot: 'shield', label: 'Shield' },
  { slot: 'helm', label: 'Helm' },
  { slot: 'armor', label: 'Armor' },
  { slot: 'boots', label: 'Boots' },
  { slot: 'cloak', label: 'Cloak' },
  { slot: 'ring', label: 'Ring' },
  { slot: 'amulet', label: 'Amulet' },
  { slot: 'misc', label: 'Relic' },
];

export const HeroExchangeModal: React.FC<HeroExchangeModalProps> = ({
  heroA,
  heroB,
  onSwapArmy,
  onQuickTransferStack,
  onSplitStack,
  onTransferArtifact,
  onOpenCodex,
  onClose,
}) => {
  const { isMobile } = useMobileLayout();
  const [selectedSlot, setSelectedSlot] = useState<{ side: 'a' | 'b'; idx: number } | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<{ side: 'a' | 'b'; idx: number } | null>(null);
  const dragSourceRef = useRef<{ side: 'a' | 'b'; idx: number } | null>(null);

  const effA = getHeroEffectiveStats(heroA);
  const effB = getHeroEffectiveStats(heroB);

  const handleSlotClick = (side: 'a' | 'b', idx: number) => {
    const hero = side === 'a' ? heroA : heroB;
    if (!selectedSlot) {
      if (hero.army[idx]) setSelectedSlot({ side, idx });
      return;
    }
    if (selectedSlot.side === side && selectedSlot.idx === idx) {
      setSelectedSlot(null);
      return;
    }
    onSwapArmy(selectedSlot.side, selectedSlot.idx, side, idx);
    setSelectedSlot(null);
  };

  const renderHeroColumn = (side: 'a' | 'b', hero: Hero, eff: ReturnType<typeof getHeroEffectiveStats>) => {
    const otherName = side === 'a' ? heroB.name : heroA.name;
    return (
      <div
        style={{
          minWidth: 0,
          padding: 12,
          borderRadius: 6,
          background: 'rgba(14, 10, 7, 0.72)',
          border: '1px solid #8a6626',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        {/* Hero Header */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <img
            src={hero.portrait}
            alt={hero.name}
            style={{ width: 64, height: 64, borderRadius: 6, border: '2px solid #eab308', objectFit: 'cover' }}
          />
          <div>
            <div className="font-heading" style={{ fontSize: 16, color: '#fde047', fontWeight: 700 }}>
              {hero.name}
            </div>
            <div style={{ fontSize: 13, color: '#d8c5a0' }}>
              Lv.{hero.level} {hero.title || FACTIONS[hero.faction].name}
            </div>
            <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 2 }}>
              Atk {eff.attack} · Def {eff.defense} · Pwr {eff.spellPower} · Know {eff.knowledge}
            </div>
          </div>
        </div>

        {/* Army Strip */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 28, marginBottom: 4, gap: 6 }}>
            <span className="font-heading" style={{ fontSize: 12, color: '#fde047' }}>
              Army (drag, click, or double-click)
            </span>
            {selectedSlot?.side === side && hero.army[selectedSlot.idx] && (() => {
              const stack = hero.army[selectedSlot.idx]!;
              const canSplit = stack.count >= 2 && hero.army.some((x) => !x);
              const splitTip =
                stack.count < 2
                  ? 'Need at least 2 units to split'
                  : !hero.army.some((x) => !x)
                    ? 'No empty slot available'
                    : null;
              return (
                <div style={{ display: 'flex', gap: 5, flexShrink: 0, flexWrap: 'wrap' }}>
                  {isMobile && (
                    <button
                      className="hmm-btn hmm-btn-green hmm-btn-sm"
                      style={{ padding: '2px 8px', fontSize: 11 }}
                      onClick={() => {
                        onQuickTransferStack(side, selectedSlot.idx);
                        setSelectedSlot(null);
                      }}
                    >
                      Transfer
                    </button>
                  )}
                  <DelayedTooltip content={splitTip ?? 'Split selected stack in half'}>
                    <button
                      className="hmm-btn hmm-btn-sm"
                      style={{ padding: '2px 8px', fontSize: 11 }}
                      disabled={!canSplit}
                      onClick={() => {
                        onSplitStack(side, selectedSlot.idx, 'half');
                        setSelectedSlot(null);
                      }}
                    >
                      Split Half
                    </button>
                  </DelayedTooltip>
                  <DelayedTooltip content={splitTip ?? 'Split 1 unit off selected stack'}>
                    <button
                      className="hmm-btn hmm-btn-sm"
                      style={{ padding: '2px 8px', fontSize: 11 }}
                      disabled={!canSplit}
                      onClick={() => {
                        onSplitStack(side, selectedSlot.idx, 'one');
                        setSelectedSlot(null);
                      }}
                    >
                      Split 1
                    </button>
                  </DelayedTooltip>
                </div>
              );
            })()}
          </div>
          <div className="army-strip">
            {hero.army.map((s, idx) => {
              const isSel = selectedSlot?.side === side && selectedSlot.idx === idx;
              const isOver = dragOverSlot?.side === side && dragOverSlot.idx === idx;
              return (
                <DelayedTooltip
                  key={idx}
                  content={s ? <UnitTooltipContent unitId={s.unitId} count={s.count} /> : null}
                >
                  <div
                    draggable={!isMobile && Boolean(s)}
                    className={`army-slot ${isSel || isOver ? 'selected' : ''}`}
                    onDragStart={(e) => {
                      if (!s) {
                        e.preventDefault();
                        return;
                      }
                      const payload = JSON.stringify({ side, idx });
                      dragSourceRef.current = { side, idx };
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', payload);
                      e.dataTransfer.setData('application/hmm-exchange', payload);
                      window.requestAnimationFrame(() => setSelectedSlot({ side, idx }));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverSlot?.side !== side || dragOverSlot?.idx !== idx) {
                        setDragOverSlot({ side, idx });
                      }
                    }}
                    onDragLeave={() => setDragOverSlot(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverSlot(null);
                      const refSrc = dragSourceRef.current;
                      dragSourceRef.current = null;
                      let src = refSrc;
                      if (!src) {
                        const raw =
                          e.dataTransfer.getData('application/hmm-exchange') ||
                          e.dataTransfer.getData('text/plain');
                        if (!raw) return;
                        try {
                          src = JSON.parse(raw) as { side: 'a' | 'b'; idx: number };
                        } catch {
                          return;
                        }
                      }
                      if (src.side !== side || src.idx !== idx) {
                        onSwapArmy(src.side, src.idx, side, idx);
                      }
                      setSelectedSlot(null);
                    }}
                    onDragEnd={() => {
                      dragSourceRef.current = null;
                      setDragOverSlot(null);
                      setSelectedSlot(null);
                    }}
                    onClick={() => handleSlotClick(side, idx)}
                    onDoubleClick={() => s && onQuickTransferStack(side, idx)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (s) onSplitStack(side, idx);
                    }}
                  >
                    {s && (
                      <>
                        <img src={UNITS[s.unitId].sprite} alt={UNITS[s.unitId].name} />
                        <span className="army-count-badge">{s.count}</span>
                      </>
                    )}
                  </div>
                </DelayedTooltip>
              );
            })}
          </div>
        </div>

        {/* Equipped Artifacts (click to give to other hero) */}
        <div style={{ minWidth: 0 }}>
          <div className="font-heading" style={{ fontSize: 12, color: '#fde047', marginBottom: 6 }}>
            Equipped Artifacts (click to give to {otherName})
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 7 }}>
            {SLOTS.map(({ slot, label }) => {
              const artId = hero.artifacts[slot];
              const art = artId ? ARTIFACTS[artId] : null;
              return (
                <DelayedTooltip
                  key={slot}
                  content={
                    art ? (
                      <div>
                        <div className="font-heading" style={{ color: '#fde047', fontSize: 16, fontWeight: 700 }}>
                          {art.name}
                        </div>
                        <div style={{ color: '#86efac', marginTop: 4 }}>{art.description}</div>
                        <div style={{ fontSize: 13, color: '#c2b08e', marginTop: 4 }}>
                          Click to give to {otherName}
                        </div>
                      </div>
                    ) : null
                  }
                >
                  <button
                    disabled={!art}
                    onClick={() => art && onTransferArtifact(side, art.id, slot)}
                    style={{
                      width: '100%',
                      minWidth: 0,
                      minHeight: 108,
                      height: '100%',
                      padding: '8px 7px',
                      borderRadius: 6,
                      textAlign: 'center',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: art ? 'flex-start' : 'center',
                      gap: 5,
                      cursor: art ? 'pointer' : 'default',
                      border: art ? '1.5px solid #facc15' : '1px dashed #4a371c',
                      background: art ? 'rgba(130, 88, 22, 0.34)' : 'rgba(15, 10, 7, 0.45)',
                      color: '#fef3c7',
                      opacity: art ? 1 : 0.65,
                      boxSizing: 'border-box',
                    }}
                  >
                    <div style={{ fontSize: 10, color: '#c2b08e', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      {label}
                    </div>
                    {art ? (
                      <>
                        <div
                          style={{
                            width: 40,
                            height: 40,
                            flexShrink: 0,
                            borderRadius: 6,
                            background: 'radial-gradient(circle, rgba(78, 52, 24, 0.72) 0%, rgba(16, 11, 7, 0.92) 100%)',
                            border: '1px solid #b58932',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <img
                            src={art.sprite}
                            alt={art.name}
                            style={{ width: 34, height: 34, objectFit: 'contain' }}
                          />
                        </div>
                        <div
                          style={{
                            width: '100%',
                            fontSize: 12,
                            fontWeight: 700,
                            lineHeight: 1.2,
                            color: '#fef08a',
                            whiteSpace: 'normal',
                            overflowWrap: 'break-word',
                            wordBreak: 'break-word',
                          }}
                        >
                          {art.name}
                        </div>
                      </>
                    ) : (
                      <div style={{ fontSize: 12, color: '#7c6a4e', marginTop: 2 }}>—</div>
                    )}
                  </button>
                </DelayedTooltip>
              );
            })}
          </div>
        </div>

        {/* Backpack Artifacts */}
        {hero.backpack.length > 0 && (
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, color: '#c2b08e', marginBottom: 5 }}>
              Backpack (click to give to {otherName}):
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
              {hero.backpack.map((artId, i) => {
                const art = ARTIFACTS[artId];
                if (!art) return null;
                return (
                  <DelayedTooltip
                    key={`${artId}_${i}`}
                    content={
                      <div>
                        <div className="font-heading" style={{ color: '#fde047', fontSize: 16, fontWeight: 700 }}>
                          {art.name}
                        </div>
                        <div style={{ color: '#86efac', marginTop: 4 }}>{art.description}</div>
                        <div style={{ fontSize: 13, color: '#c2b08e', marginTop: 4 }}>
                          Click to give to {otherName}
                        </div>
                      </div>
                    }
                  >
                    <button
                      className="hmm-btn hmm-btn-sm"
                      style={{
                        width: '100%',
                        minWidth: 0,
                        minHeight: 72,
                        height: '100%',
                        padding: '6px 6px',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        gap: 4,
                        textAlign: 'center',
                        whiteSpace: 'normal',
                        lineHeight: 1.18,
                      }}
                      onClick={() => onTransferArtifact(side, art.id)}
                    >
                      <img src={art.sprite} alt={art.name} style={{ width: 28, height: 28, objectFit: 'contain', flexShrink: 0 }} />
                      <span style={{ fontSize: 12, overflowWrap: 'break-word', wordBreak: 'break-word', width: '100%' }}>
                        {art.name}
                      </span>
                    </button>
                  </DelayedTooltip>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="hmm-panel"
        style={{
          width: 'min(1060px, 96vw)',
          maxHeight: '92vh',
          overflowY: 'auto',
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0 }}>
            <h2 className="font-display" style={{ margin: 0, fontSize: isMobile ? 17 : 21, color: '#fde047' }}>
              Hero Exchange — {heroA.name} &amp; {heroB.name}
            </h2>
            {!isMobile && (
              <div style={{ fontSize: 13, color: '#c2b08e' }}>
                Transfer troops and artifacts between your heroes (each hero must keep at least 1 unit stack)
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
            <DelayedTooltip content="Royal Codex & Bestiary (?)">
              <button className="hmm-btn hmm-btn-sm" style={{ width: isMobile ? 'auto' : 128 }} onClick={onOpenCodex}>
                Codex
              </button>
            </DelayedTooltip>
            <button className="hmm-btn hmm-btn-gold hmm-btn-sm" style={{ width: isMobile ? 'auto' : 128 }} onClick={onClose}>
              Done
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: 14, alignItems: 'start' }}>
          {renderHeroColumn('a', heroA, effA)}
          {renderHeroColumn('b', heroB, effB)}
        </div>
      </div>
    </div>
  );
};
