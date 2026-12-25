import React, { useEffect, useRef, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { ARTIFACTS } from '../engine/data/artifacts';
import { FACTIONS, getHeroSpecialty } from '../engine/data/factions';
import { SECONDARY_SKILLS, SKILL_RANK_NAMES } from '../engine/data/skills';
import { ALL_SPELL_IDS, SPELLS } from '../engine/data/spells';
import { UNITS } from '../engine/data/units';
import { canOptimizeHeroArtifacts, getHeroEffectiveStats, xpForLevel } from '../engine/helpers';
import { getDisplayMovement } from '../engine/pathfinding';
import { ArtifactSlot, Hero, SecondarySkillId } from '../engine/types';
import { DelayedTooltip, UnitTooltipContent } from './DelayedTooltip';
import { useHorizontalSwipe, useMobileLayout } from './useMobile';

interface HeroModalProps {
  hero: Hero;
  heroes?: Hero[];
  ownedTowns?: Array<{ id: string; name: string }>;
  isAITurn?: boolean;
  onSelectHero?: (heroId: string) => void;
  onCastTownPortal?: (heroId: string, townId: string) => void;
  allowArrowNav?: boolean;
  onClose: () => void;
  onOpenCodex: () => void;
  onEquipArtifact: (heroId: string, artifactId: string) => void;
  onUnequipArtifact: (heroId: string, slot: ArtifactSlot) => void;
  onOptimizeArtifacts: (heroId: string) => void;
  onSwapArmy: (heroId: string, idxA: number, idxB: number) => void;
  onSplitStack: (heroId: string, idx: number, mode?: 'half' | 'one') => void;
  onDismissStack: (heroId: string, idx: number) => void;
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

export const HeroModal: React.FC<HeroModalProps> = ({
  hero,
  heroes = [],
  ownedTowns = [],
  isAITurn = false,
  onSelectHero,
  onCastTownPortal,
  allowArrowNav = true,
  onClose,
  onOpenCodex,
  onEquipArtifact,
  onUnequipArtifact,
  onOptimizeArtifacts,
  onSwapArmy,
  onSplitStack,
  onDismissStack,
}) => {
  const { isMobile } = useMobileLayout();
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [confirmDismissIdx, setConfirmDismissIdx] = useState<number | null>(null);
  const [pickingTownPortal, setPickingTownPortal] = useState(false);
  const dragSourceRef = useRef<number | null>(null);

  const heroIdx = heroes.findIndex((h) => h.id === hero.id);
  const canCycleHeroes = heroes.length > 1 && heroIdx >= 0 && Boolean(onSelectHero);

  useEffect(() => {
    setSelectedSlot(null);
    setConfirmDismissIdx(null);
    setPickingTownPortal(false);
  }, [hero.id]);

  const cycleHero = (delta: number) => {
    if (!canCycleHeroes || !onSelectHero) return;
    const nextIdx = (heroIdx + delta + heroes.length) % heroes.length;
    onSelectHero(heroes[nextIdx].id);
  };

  const heroSwipe = useHorizontalSwipe({
    enabled: isMobile && canCycleHeroes,
    onSwipeLeft: () => cycleHero(1),
    onSwipeRight: () => cycleHero(-1),
  });

  useEffect(() => {
    if (!allowArrowNav || !canCycleHeroes) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        cycleHero(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        cycleHero(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const eff = getHeroEffectiveStats(hero);
  const nextXp = xpForLevel(hero.level + 1);
  const prevXp = xpForLevel(hero.level);
  const xpPct = Math.min(100, Math.max(0, ((hero.xp - prevXp) / Math.max(1, nextXp - prevXp)) * 100));

  const heroFaction = FACTIONS[hero.faction];
  const heroSpecialty = getHeroSpecialty(hero.templateId);
  const adventureSpells = ALL_SPELL_IDS.map((id) => SPELLS[id]).filter((sp) => Boolean(sp.adventureOnly));

  const renderAdventureSpellButtons = () =>
    adventureSpells.map((sp) => {
      const learned = hero.spells.includes(sp.id);
      const hasMana = hero.mana >= sp.manaCost;
      const canCast =
        learned &&
        hasMana &&
        !isAITurn &&
        (sp.id === 'town_portal' ? ownedTowns.length > 0 && Boolean(onCastTownPortal) : false);
      const tip = !learned
        ? `${sp.name} (${sp.manaCost} Mana) — Learn at Mage Guild Lv. ${sp.level}`
        : !hasMana
          ? `${sp.name} requires ${sp.manaCost} Mana (Hero has ${hero.mana})`
          : sp.description;

      return (
        <DelayedTooltip key={sp.id} content={tip}>
          <button
            className={`hmm-btn hmm-btn-sm ${canCast ? 'hmm-btn-gold' : ''}`}
            disabled={!canCast}
            style={{
              height: 36,
              padding: '0 12px',
              fontSize: isMobile ? 14 : 15,
              whiteSpace: 'nowrap',
            }}
            onClick={() => {
              if (sp.id === 'town_portal') {
                setPickingTownPortal(true);
              }
            }}
          >
            <span>{sp.icon}</span>
            <span>{sp.name}</span>
            <span style={{ fontSize: 12, opacity: 0.85 }}>({sp.manaCost} mana)</span>
          </button>
        </DelayedTooltip>
      );
    });

  return (
    <div
      {...heroSwipe.handlers}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 48,
        display: 'grid',
        gridTemplateRows: '58px 1fr',
        background: '#0d0906',
        overflow: 'hidden',
      }}
    >
      {/* Subtle atmospheric faction backdrop */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `url('${heroFaction.townBackdrop}')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          filter: 'blur(6px) brightness(0.28) saturate(0.85)',
          transform: 'scale(1.04)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(180deg, rgba(16, 11, 7, 0.72) 0%, rgba(14, 9, 6, 0.84) 100%)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      {/* Full-width Top Bar (matches Town Screen) */}
      <div
        className="resource-topbar"
        style={{
          position: 'relative',
          zIndex: 2,
          padding: isMobile ? '0 10px' : '0 22px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 6 : 12, minWidth: 0 }}>
          {canCycleHeroes && (
            <DelayedTooltip content="Previous Hero (←)">
              <button
                className="hmm-btn hmm-btn-sm"
                style={{ width: isMobile ? 30 : 34, height: isMobile ? 30 : 34, padding: 0, flexShrink: 0 }}
                onClick={() => {
                  if (heroSwipe.consumeSwiped()) return;
                  cycleHero(-1);
                }}
                aria-label="Previous Hero"
              >
                <svg
                  width={isMobile ? 12 : 14}
                  height={isMobile ? 12 : 14}
                  viewBox="0 0 16 16"
                  fill="currentColor"
                  aria-hidden="true"
                  style={{ display: 'block', filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.9))' }}
                >
                  <polygon points="12.5,2 2.1,8 12.5,14" />
                </svg>
              </button>
            </DelayedTooltip>
          )}
          <h2
            className="font-display"
            style={{
              margin: 0,
              fontSize: isMobile ? 18 : 26,
              color: '#fde047',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {hero.name}
          </h2>
          {canCycleHeroes && (
            <DelayedTooltip content="Next Hero (→)">
              <button
                className="hmm-btn hmm-btn-sm"
                style={{ width: isMobile ? 30 : 34, height: isMobile ? 30 : 34, padding: 0, flexShrink: 0 }}
                onClick={() => {
                  if (heroSwipe.consumeSwiped()) return;
                  cycleHero(1);
                }}
                aria-label="Next Hero"
              >
                <svg
                  width={isMobile ? 12 : 14}
                  height={isMobile ? 12 : 14}
                  viewBox="0 0 16 16"
                  fill="currentColor"
                  aria-hidden="true"
                  style={{ display: 'block', filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.9))' }}
                >
                  <polygon points="3.5,2 13.9,8 3.5,14" />
                </svg>
              </button>
            </DelayedTooltip>
          )}
          {!isMobile && (
            <span style={{ fontSize: 18, color: '#e5d5b3', marginLeft: 4 }}>
              Level {hero.level} {hero.title || heroFaction.name}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 5 : 7, flexShrink: 0 }}>
          <DelayedTooltip content="Royal Codex & Bestiary (?)">
            <button
              className="hmm-btn hmm-btn-sm"
              aria-label="Royal Codex"
              style={isMobile ? { padding: '5px 8px' } : { width: 96 }}
              onClick={onOpenCodex}
            >
              {isMobile ? <BookOpen size={15} /> : 'Codex'}
            </button>
          </DelayedTooltip>
          <DelayedTooltip content="Return to map (Esc)">
            <button
              className="hmm-btn hmm-btn-gold hmm-btn-sm"
              style={isMobile ? { padding: '5px 10px', fontSize: 13 } : { width: 96 }}
              onClick={onClose}
            >
              Exit
            </button>
          </DelayedTooltip>
        </div>
      </div>

      {/* Main Full-Page Content */}
      <div
        className="custom-scroll"
        style={{
          position: 'relative',
          zIndex: 2,
          overflowY: 'auto',
          touchAction: isMobile ? 'pan-y' : undefined,
          padding: isMobile ? '12px 12px 24px' : '22px 32px 30px',
        }}
      >
        <div
          style={{
            maxWidth: 1420,
            margin: '0 auto',
            display: 'flex',
            flexDirection: 'column',
            gap: isMobile ? 16 : 24,
          }}
        >
          {/* Row 1: Portrait, XP/Move/Mana & Primary Stats (+ Adventure Spells) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr' : 'auto 280px 1fr',
              gap: isMobile ? 14 : 28,
              alignItems: isMobile ? 'center' : 'stretch',
              paddingBottom: isMobile ? 14 : 20,
              borderBottom: '1px solid rgba(181, 137, 50, 0.45)',
            }}
          >
            {isMobile ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <img
                  src={hero.portrait}
                  alt={hero.name}
                  style={{
                    width: 84,
                    height: 84,
                    borderRadius: 10,
                    border: '3px solid #eab308',
                    objectFit: 'cover',
                    boxShadow: '0 6px 20px rgba(0, 0, 0, 0.65)',
                    flexShrink: 0,
                  }}
                />
                {adventureSpells.length > 0 && (
                  <div
                    style={{
                      flex: 1,
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'flex-end',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    {renderAdventureSpellButtons()}
                  </div>
                )}
              </div>
            ) : (
              <img
                src={hero.portrait}
                alt={hero.name}
                style={{
                  width: 124,
                  height: 124,
                  borderRadius: 10,
                  border: '3px solid #eab308',
                  objectFit: 'cover',
                  boxShadow: '0 6px 20px rgba(0, 0, 0, 0.65)',
                  alignSelf: 'center',
                }}
              />
            )}

            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 10 }}>
              {heroSpecialty && (
                <div
                  style={{
                    fontSize: 15,
                    color: '#fde68a',
                    background: 'rgba(120, 53, 15, 0.25)',
                    border: '1px solid rgba(212, 166, 58, 0.45)',
                    borderRadius: 6,
                    padding: '5px 10px',
                  }}
                >
                  <strong className="font-heading" style={{ color: '#fde047' }}>
                    {heroSpecialty.name}:
                  </strong>{' '}
                  <span style={{ color: '#f5ead6' }}>{heroSpecialty.description}</span>
                </div>
              )}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16, color: '#f5ead6', marginBottom: 4 }}>
                  <span>XP {hero.xp.toLocaleString()}</span>
                  <span style={{ color: '#cbb793' }}>Next {nextXp.toLocaleString()}</span>
                </div>
                <div style={{ height: 10, background: '#0e0a07', borderRadius: 5, overflow: 'hidden', border: '1px solid #7d5c24' }}>
                  <div style={{ width: `${xpPct}%`, height: '100%', background: 'linear-gradient(90deg, #eab308, #fde047)' }} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 16 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                    <span style={{ color: '#cbb793' }}>Move</span>
                    <strong style={{ color: '#86efac' }}>
                      {getDisplayMovement(hero.movement)}/{eff.maxMovement}
                    </strong>
                  </div>
                  <div style={{ height: 8, background: '#0e0a07', borderRadius: 4, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${getDisplayMovement(hero.movement) === 0 ? 0 : Math.min(100, (hero.movement / eff.maxMovement) * 100)}%`,
                        height: '100%',
                        background: '#4ade80',
                      }}
                    />
                  </div>
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                    <span style={{ color: '#cbb793' }}>Mana</span>
                    <strong style={{ color: '#7dd3fc' }}>
                      {hero.mana}/{eff.maxMana}
                    </strong>
                  </div>
                  <div style={{ height: 8, background: '#0e0a07', borderRadius: 4, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.min(100, (hero.mana / eff.maxMana) * 100)}%`,
                        height: '100%',
                        background: '#38bdf8',
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 7 Core Hero Stats (bottom-aligned on desktop with Adventure Spells above right!) */}
            <div
              style={
                isMobile
                  ? undefined
                  : {
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 10,
                    }
              }
            >
              {!isMobile && adventureSpells.length > 0 && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {renderAdventureSpellButtons()}
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(4, 1fr)' : 'repeat(7, 1fr)', gap: isMobile ? 8 : 10 }}>
              {[
                ['Attack', eff.attack, hero.attack],
                ['Defense', eff.defense, hero.defense],
                ['Power', eff.spellPower, hero.spellPower],
                ['Knowledge', eff.knowledge, hero.knowledge],
              ].map(([label, val, base]) => (
                <div key={label as string} style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 17, color: '#cbb793' }}>{label}</div>
                  <div className="font-heading" style={{ fontSize: 32, color: '#fde047', fontWeight: 700, lineHeight: 1.15 }}>
                    {val}
                    {base !== null && Number(val) !== Number(base) && (
                      <span style={{ fontSize: 16, color: '#86efac', marginLeft: 4 }}>
                        ({Number(val) > Number(base) ? '+' : ''}
                        {Number(val) - Number(base)})
                      </span>
                    )}
                  </div>
                </div>
              ))}
              <DelayedTooltip
                content={
                  <div>
                    <div className="font-heading" style={{ color: '#fde047', fontSize: 17, fontWeight: 700 }}>
                      Morale: {eff.morale > 0 ? `+${eff.morale}` : eff.morale}
                    </div>
                    <div style={{ marginTop: 4 }}>
                      {eff.morale > 0
                        ? `${Math.min(25, eff.morale * 8)}% chance for living troops to take an immediate extra turn.`
                        : eff.morale < 0
                          ? `${Math.min(25, Math.abs(eff.morale) * 8)}% chance for living troops to freeze and lose their turn.`
                          : 'Neutral morale (no extra turns or turn freezes).'}
                    </div>
                    {eff.moraleBreakdown.length > 0 && (
                      <div style={{ marginTop: 5, display: 'flex', flexDirection: 'column', gap: 2 }}>
                        {eff.moraleBreakdown.map((line) => (
                          <div
                            key={line}
                            style={{ color: line.includes('-') ? '#fca5a5' : '#86efac' }}
                          >
                            {line}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                }
              >
                <div style={{ textAlign: 'center', cursor: 'help' }}>
                  <div style={{ fontSize: 17, color: '#cbb793' }}>Morale</div>
                  <div
                    className="font-heading"
                    style={{
                      fontSize: 32,
                      color: eff.morale > 0 ? '#86efac' : eff.morale < 0 ? '#f87171' : '#fde047',
                      fontWeight: 700,
                      lineHeight: 1.15,
                    }}
                  >
                    {eff.morale >= 0 ? `+${eff.morale}` : `${eff.morale}`}
                  </div>
                </div>
              </DelayedTooltip>
              <DelayedTooltip
                content={
                  <div>
                    <div className="font-heading" style={{ color: '#fde047', fontSize: 17, fontWeight: 700 }}>
                      Luck: {eff.luck > 0 ? `+${eff.luck}` : eff.luck}
                    </div>
                    <div style={{ marginTop: 4 }}>
                      {eff.luck > 0
                        ? `${Math.min(25, eff.luck * 8)}% chance for troops to deal double damage on attack.`
                        : 'Neutral luck (standard attack damage).'}
                    </div>
                  </div>
                }
              >
                <div style={{ textAlign: 'center', cursor: 'help' }}>
                  <div style={{ fontSize: 17, color: '#cbb793' }}>Luck</div>
                  <div className="font-heading" style={{ fontSize: 32, color: '#fde047', fontWeight: 700, lineHeight: 1.15 }}>
                    {eff.luck >= 0 ? `+${eff.luck}` : `${eff.luck}`}
                  </div>
                </div>
              </DelayedTooltip>
              <DelayedTooltip
                content={
                  <div>
                    <div className="font-heading" style={{ color: '#fde047', fontSize: 17, fontWeight: 700 }}>
                      Effective Speed: {eff.maxMovement} steps/day
                    </div>
                    <div style={{ marginTop: 4 }}>
                      {eff.maxMovement} tiles on grass · {eff.maxMovement * 2} tiles on roads
                    </div>
                    {eff.slowestUnitName && (
                      <div style={{ marginTop: 4, color: '#93c5fd' }}>
                        Limited by slowest unit: <strong>{eff.slowestUnitName}</strong> (Speed {eff.slowestUnitSpeed})
                      </div>
                    )}
                    {eff.bonusMove > 0 && (
                      <div style={{ marginTop: 3, color: '#86efac' }}>Artifacts: +{eff.bonusMove} steps/day</div>
                    )}
                    {eff.logisticsPct > 0 && (
                      <div style={{ marginTop: 3, color: '#86efac' }}>Logistics: +{eff.logisticsPct}%</div>
                    )}
                  </div>
                }
              >
                <div style={{ textAlign: 'center', cursor: 'help' }}>
                  <div style={{ fontSize: 17, color: '#cbb793' }}>Speed</div>
                  <div className="font-heading" style={{ fontSize: 32, color: '#86efac', fontWeight: 700, lineHeight: 1.15 }}>
                    {eff.maxMovement}
                  </div>
                </div>
              </DelayedTooltip>
              </div>
            </div>
          </div>

          {/* Row 2: Skills & Large Artifacts Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1fr) minmax(0, 1.55fr)', gap: isMobile ? 18 : 32, alignItems: 'start' }}>
            {/* Secondary Skills */}
            <div style={{ minWidth: 0 }}>
              <div className="font-heading" style={{ fontSize: 21, color: '#fde047', marginBottom: 12 }}>
                Skills ({Object.keys(hero.skills).length}/8)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {(Object.keys(hero.skills) as SecondarySkillId[]).map((sid) => {
                  const lv = hero.skills[sid]!;
                  const def = SECONDARY_SKILLS[sid];
                  return (
                    <DelayedTooltip
                      key={sid}
                      content={
                        <div>
                          <div className="font-heading" style={{ color: '#fde047', fontSize: 17, fontWeight: 700 }}>
                            {SKILL_RANK_NAMES[lv]} {def.name}
                          </div>
                          <div style={{ marginTop: 4 }}>{def.descriptions[lv - 1]}</div>
                        </div>
                      }
                    >
                      <div
                        style={{
                          padding: '12px 14px',
                          borderRadius: 7,
                          background: 'rgba(14, 10, 7, 0.62)',
                          borderBottom: '2px solid #9a7128',
                        }}
                      >
                        <div style={{ fontSize: 15, color: '#93c5fd', fontWeight: 700 }}>
                          {SKILL_RANK_NAMES[lv]}
                        </div>
                        <div className="font-heading" style={{ fontSize: 21, color: '#fef08a', fontWeight: 700, marginTop: 2 }}>
                          {def.name}
                        </div>
                      </div>
                    </DelayedTooltip>
                  );
                })}
              </div>
            </div>

            {/* Equipped Artifacts & Backpack — fixed-width taller wrapping cards */}
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, minHeight: 38, marginBottom: 12 }}>
                <div className="font-heading" style={{ fontSize: 21, color: '#fde047' }}>
                  Artifacts
                </div>
                {hero.backpack.length > 0 && (() => {
                  const canOpt = canOptimizeHeroArtifacts(hero);
                  return (
                    <DelayedTooltip
                      content={
                        canOpt
                          ? 'Equip the strongest artifact in each slot (swapping replaced items to backpack)'
                          : 'Best available artifacts are already equipped'
                      }
                    >
                      <button
                        className={`hmm-btn hmm-btn-sm ${canOpt ? 'hmm-btn-gold' : ''}`}
                        disabled={!canOpt}
                        onClick={() => onOptimizeArtifacts(hero.id)}
                      >
                        Auto-Optimize
                      </button>
                    </DelayedTooltip>
                  );
                })()}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
                {SLOTS.map(({ slot, label }) => {
                  const artId = hero.artifacts[slot];
                  const art = artId ? ARTIFACTS[artId] : null;
                  return (
                    <DelayedTooltip
                      key={slot}
                      content={
                        art ? (
                          <div>
                            <div className="font-heading" style={{ color: '#fde047', fontSize: 17, fontWeight: 700 }}>
                              {art.name}
                            </div>
                            <div style={{ color: '#86efac', marginTop: 4 }}>{art.description}</div>
                            <div style={{ fontSize: 14, color: '#c2b08e', marginTop: 4 }}>Click to unequip</div>
                          </div>
                        ) : null
                      }
                    >
                      <button
                        onClick={() => art && onUnequipArtifact(hero.id, slot)}
                        style={{
                          width: '100%',
                          minWidth: 0,
                          minHeight: 126,
                          height: '100%',
                          padding: '10px 10px',
                          borderRadius: 8,
                          textAlign: 'center',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: art ? 'flex-start' : 'center',
                          gap: 6,
                          cursor: art ? 'pointer' : 'default',
                          border: art ? '2px solid #d49622' : '1.5px dashed #5e4726',
                          background: art ? 'rgba(130, 88, 22, 0.34)' : 'rgba(14, 10, 7, 0.55)',
                          color: '#fef3c7',
                          boxSizing: 'border-box',
                        }}
                      >
                        <div style={{ fontSize: 12, color: '#cbb793', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                          {label}
                        </div>
                        {art ? (
                          <>
                            <div
                              style={{
                                width: 52,
                                height: 52,
                                flexShrink: 0,
                                borderRadius: 7,
                                background: 'radial-gradient(circle, rgba(78, 52, 24, 0.72) 0%, rgba(16, 11, 7, 0.92) 100%)',
                                border: '1.5px solid #b58932',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <img
                                src={art.sprite}
                                alt={art.name}
                                style={{ width: 44, height: 44, objectFit: 'contain' }}
                              />
                            </div>
                            <div
                              className="font-heading"
                              style={{
                                width: '100%',
                                fontSize: 16,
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
                          <div style={{ fontSize: 18, fontWeight: 700, color: '#7c6a4e', marginTop: 2 }}>—</div>
                        )}
                      </button>
                    </DelayedTooltip>
                  );
                })}
              </div>

              {hero.backpack.length > 0 && (
                <div style={{ marginTop: 16 }}>
                  <div className="font-heading" style={{ fontSize: 17, color: '#d8c5a0', marginBottom: 8 }}>
                    Backpack
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
                    {hero.backpack.map((artId, i) => {
                      const art = ARTIFACTS[artId];
                      if (!art) return null;
                      return (
                        <DelayedTooltip
                          key={`${artId}_${i}`}
                          content={
                            <div>
                              <div className="font-heading" style={{ color: '#fde047', fontSize: 17, fontWeight: 700 }}>
                                {art.name}
                              </div>
                              <div style={{ color: '#86efac', marginTop: 4 }}>{art.description}</div>
                              <div style={{ fontSize: 14, color: '#c2b08e', marginTop: 4 }}>Click to equip</div>
                            </div>
                          }
                        >
                          <button
                            className="hmm-btn"
                            style={{
                              width: '100%',
                              minWidth: 0,
                              minHeight: 84,
                              height: '100%',
                              fontSize: 15,
                              padding: '8px 10px',
                              flexDirection: 'column',
                              justifyContent: 'center',
                              gap: 6,
                              textAlign: 'center',
                              whiteSpace: 'normal',
                              lineHeight: 1.2,
                            }}
                            onClick={() => onEquipArtifact(hero.id, artId)}
                          >
                            <img
                              src={art.sprite}
                              alt={art.name}
                              style={{ width: 32, height: 32, objectFit: 'contain', flexShrink: 0 }}
                            />
                            <span style={{ width: '100%', overflowWrap: 'break-word', wordBreak: 'break-word' }}>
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
          </div>

          {/* Row 3: Army Strip + Codex-Style Selected Unit Card */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              paddingTop: 18,
              borderTop: '1px solid rgba(181, 137, 50, 0.45)',
            }}
          >
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  minHeight: 38,
                  marginBottom: 10,
                }}
              >
                <span className="font-heading" style={{ fontSize: 21, color: '#fde047' }}>
                  Army
                </span>
                {selectedSlot !== null && hero.army[selectedSlot] && (() => {
                  const stack = hero.army[selectedSlot]!;
                  const nonEmptyStacks = hero.army.filter((s) => s && s.count > 0).length;
                  const canDismiss = nonEmptyStacks > 1;
                  const hasEmptySlot = hero.army.some((s) => !s);
                  const canSplit = stack.count >= 2 && hasEmptySlot;
                  const splitDisabledTip =
                    stack.count < 2
                      ? 'Need at least 2 units to split this stack'
                      : !hasEmptySlot
                        ? 'No empty army slot available'
                        : null;
                  return (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <DelayedTooltip content={splitDisabledTip ?? 'Split this stack in half into an empty slot'}>
                        <button
                          className="hmm-btn hmm-btn-sm"
                          disabled={!canSplit}
                          onClick={() => {
                            onSplitStack(hero.id, selectedSlot, 'half');
                            setSelectedSlot(null);
                          }}
                        >
                          Split Half
                        </button>
                      </DelayedTooltip>
                      <DelayedTooltip content={splitDisabledTip ?? 'Split 1 unit off into an empty slot'}>
                        <button
                          className="hmm-btn hmm-btn-sm"
                          disabled={!canSplit}
                          onClick={() => {
                            onSplitStack(hero.id, selectedSlot, 'one');
                            setSelectedSlot(null);
                          }}
                        >
                          Split 1
                        </button>
                      </DelayedTooltip>
                      <DelayedTooltip
                        content={
                          canDismiss
                            ? 'Permanently dismiss this creature stack from your army'
                            : 'A hero must keep at least 1 creature stack'
                        }
                      >
                        <button
                          className="hmm-btn hmm-btn-danger hmm-btn-sm"
                          disabled={!canDismiss}
                          onClick={() => setConfirmDismissIdx(selectedSlot)}
                        >
                          Dismiss
                        </button>
                      </DelayedTooltip>
                    </div>
                  );
                })()}
              </div>
              <div className="army-strip" style={{ gap: 10 }}>
                {hero.army.map((s, idx) => (
                  <DelayedTooltip
                    key={idx}
                    content={s ? <UnitTooltipContent unitId={s.unitId} count={s.count} /> : null}
                  >
                    <div
                      draggable={!isMobile && Boolean(s)}
                      className={`army-slot ${selectedSlot === idx || dragOverSlot === idx ? 'selected' : ''}`}
                      style={{ width: '100%', height: 84 }}
                      onDragStart={(e) => {
                        if (!s) {
                          e.preventDefault();
                          return;
                        }
                        dragSourceRef.current = idx;
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(idx));
                        e.dataTransfer.setData('application/hmm-hero-slot', String(idx));
                        window.requestAnimationFrame(() => setSelectedSlot(idx));
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverSlot !== idx) setDragOverSlot(idx);
                      }}
                      onDragLeave={() => {
                        if (dragOverSlot === idx) setDragOverSlot(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverSlot(null);
                        const raw =
                          e.dataTransfer.getData('application/hmm-hero-slot') ||
                          e.dataTransfer.getData('text/plain');
                        const srcIdx =
                          dragSourceRef.current !== null
                            ? dragSourceRef.current
                            : raw !== ''
                              ? Number(raw)
                              : NaN;
                        dragSourceRef.current = null;
                        if (!Number.isNaN(srcIdx) && srcIdx !== idx) {
                          onSwapArmy(hero.id, srcIdx, idx);
                        }
                        setSelectedSlot(null);
                      }}
                      onDragEnd={() => {
                        dragSourceRef.current = null;
                        setDragOverSlot(null);
                        setSelectedSlot(null);
                      }}
                      onClick={() => {
                        if (selectedSlot === null) {
                          if (s) setSelectedSlot(idx);
                        } else if (selectedSlot === idx) {
                          setSelectedSlot(null);
                        } else {
                          onSwapArmy(hero.id, selectedSlot, idx);
                          setSelectedSlot(null);
                        }
                      }}
                    >
                      {s && (
                        <>
                          <img src={UNITS[s.unitId].sprite} alt={UNITS[s.unitId].name} />
                          <span className="army-count-badge" style={{ fontSize: 14 }}>
                            {s.count}
                          </span>
                        </>
                      )}
                    </div>
                  </DelayedTooltip>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {pickingTownPortal && (
        <div className="modal-backdrop" style={{ zIndex: 90 }} onClick={() => setPickingTownPortal(false)}>
          <div
            className="hmm-panel"
            style={{
              width: 'min(420px, 92vw)',
              maxHeight: '80vh',
              overflowY: 'auto',
              padding: '18px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <h3 className="font-display" style={{ margin: 0, fontSize: 20, color: '#fde047' }}>
                🏰 Town Portal
              </h3>
              <button
                className="hmm-btn hmm-btn-sm"
                style={{ padding: '4px 12px' }}
                onClick={() => setPickingTownPortal(false)}
              >
                Cancel
              </button>
            </div>
            <div style={{ fontSize: 14, color: '#cbb793' }}>
              Select destination town for {hero.name} (16 mana · {hero.mana}/{eff.maxMana} mana):
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {ownedTowns.map((t) => (
                <button
                  key={t.id}
                  className="hmm-btn hmm-btn-gold"
                  style={{ width: '100%', height: 42, fontSize: 16 }}
                  onClick={() => {
                    onCastTownPortal?.(hero.id, t.id);
                    setPickingTownPortal(false);
                    onClose();
                  }}
                >
                  Warp to {t.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {confirmDismissIdx !== null && hero.army[confirmDismissIdx] && (() => {
        const st = hero.army[confirmDismissIdx]!;
        const u = UNITS[st.unitId];
        return (
          <div className="modal-backdrop" onClick={() => setConfirmDismissIdx(null)}>
            <div
              className="hmm-panel"
              style={{ width: 'min(420px, 92vw)', padding: 20, textAlign: 'center' }}
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="font-heading" style={{ margin: '0 0 10px', fontSize: 22, color: '#fde047' }}>
                Dismiss {st.count} {st.count === 1 ? u.name : u.plural}?
              </h3>
              <p style={{ margin: '0 0 18px', fontSize: 16, color: '#e5d4b3', lineHeight: 1.4 }}>
                These creatures will permanently leave {hero.name}&apos;s army.
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
                <button
                  className="hmm-btn hmm-btn-sm"
                  style={{ width: 116 }}
                  onClick={() => setConfirmDismissIdx(null)}
                >
                  Cancel
                </button>
                <button
                  className="hmm-btn hmm-btn-danger hmm-btn-sm"
                  style={{ width: 116 }}
                  onClick={() => {
                    onDismissStack(hero.id, confirmDismissIdx);
                    setConfirmDismissIdx(null);
                    setSelectedSlot(null);
                  }}
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
