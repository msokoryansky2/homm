import React, { useEffect, useRef, useState } from 'react';
import { FACTIONS, FACTION_LIST } from '../engine/data/factions';
import { DIFFICULTY_LEVELS, DIFFICULTY_PROFILES } from '../engine/difficulty';
import { musicEngine } from '../engine/music';
import { SECONDARY_SKILLS } from '../engine/data/skills';
import { SPELLS } from '../engine/data/spells';
import { FACTION_UNITS, UNITS } from '../engine/data/units';
import { listRecentQuestConfigs, RecentQuestEntry, recordQuestConfig, SaveSlotMeta } from '../engine/storage';
import { DifficultyOption, FactionId, MapSizeOption, NewGameConfig, RichnessOption } from '../engine/types';
import { DelayedTooltip } from './DelayedTooltip';
import { MusicControl } from './MusicControl';
import { PerfControl } from './PerfControl';
import { TitleAnimatedBackdrop } from './TitleAnimatedBackdrop';
import { useMobileLayout } from './useMobile';

const TITLE_ART_W = 1280;
const TITLE_ART_H = 720;

interface TitleScreenProps {
  saves: SaveSlotMeta[];
  onStartNewGame: (config: NewGameConfig) => void;
  onOpenMelee: () => void;
  onLoadSave: (slotId: string) => void;
  onOpenLoadModal: () => void;
  onOpenCodex: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  saves,
  onStartNewGame,
  onOpenMelee,
  onLoadSave,
  onOpenLoadModal,
  onOpenCodex,
}) => {
  const { isMobile, isLandscapeMobile, viewportW, viewportH } = useMobileLayout();
  const bgScrollRef = useRef<HTMLDivElement | null>(null);
  const [recentQuests, setRecentQuests] = useState<RecentQuestEntry[]>(() => listRecentQuestConfigs());
  const initialLast = recentQuests[0] ?? null;

  const [faction, setFaction] = useState<FactionId>(() =>
    initialLast && FACTIONS[initialLast.playerFaction] ? initialLast.playerFaction : 'knight'
  );
  const [heroIdx, setHeroIdx] = useState<number>(() => {
    if (!initialLast) return 0;
    const f = FACTIONS[initialLast.playerFaction];
    if (!f) return 0;
    const idx = f.heroTemplates.findIndex((h) => h.id === initialLast.startingHeroTemplateId);
    return idx >= 0 ? idx : 0;
  });
  const [mapSize, setMapSize] = useState<MapSizeOption>(() => initialLast?.mapSize ?? 'medium');
  const [aiCount, setAiCount] = useState<1 | 2 | 3>(() => initialLast?.aiCount ?? 3);
  const [difficulty, setDifficulty] = useState<DifficultyOption>(() => initialLast?.difficulty ?? 'normal');
  const [richness, setRichness] = useState<RichnessOption>(() => initialLast?.richness ?? 'normal');
  const [revealMap, setRevealMap] = useState<boolean>(() => Boolean(initialLast?.revealMap));
  const [showMoreModal, setShowMoreModal] = useState(false);
  const [showRecentModal, setShowRecentModal] = useState(false);
  const [seedInput, setSeedInput] = useState<string>(() =>
    String(Math.floor(100000 + Math.random() * 899999))
  );

  const fDef = FACTIONS[faction];
  const selectedHero = fDef.heroTemplates[heroIdx] ?? fDef.heroTemplates[0];
  const autosave = saves.find((s) => s.id === 'autosave');

  // Exact cover-scaled dimensions of the 1280x720 animated title artwork for mobile background panning
  const bgScale = Math.max(viewportW / TITLE_ART_W, viewportH / TITLE_ART_H);
  const bgDrawW = Math.max(viewportW, Math.ceil(TITLE_ART_W * bgScale));
  const bgDrawH = Math.max(viewportH, Math.ceil(TITLE_ART_H * bgScale));

  // Center the mobile background scroll pan on mount & orientation/resize changes
  useEffect(() => {
    if (!isMobile) return;
    const el = bgScrollRef.current;
    if (!el) return;
    const centerX = Math.max(0, (bgDrawW - el.clientWidth) / 2);
    const centerY = Math.max(0, (bgDrawH - el.clientHeight) / 2);
    el.scrollLeft = centerX;
    el.scrollTop = centerY;
  }, [isMobile, bgDrawW, bgDrawH, viewportW, viewportH]);

  // Dismiss More / Recent modals with Escape key
  useEffect(() => {
    if (!showMoreModal && !showRecentModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showRecentModal) setShowRecentModal(false);
        else setShowMoreModal(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showMoreModal, showRecentModal]);

  const handleFactionPick = (f: FactionId) => {
    setFaction(f);
    setHeroIdx(0);
    musicEngine.setFaction(f);
  };

  useEffect(() => {
    musicEngine.setFaction(faction);
  }, [faction]);

  const handleRecallQuest = (q: RecentQuestEntry) => {
    const f = FACTIONS[q.playerFaction] ? q.playerFaction : 'knight';
    setFaction(f);
    const idx = FACTIONS[f].heroTemplates.findIndex((h) => h.id === q.startingHeroTemplateId);
    setHeroIdx(idx >= 0 ? idx : 0);
    setMapSize(q.mapSize);
    setAiCount(q.mapSize === 'small' ? 1 : q.aiCount);
    setDifficulty(q.difficulty);
    setRichness(q.richness ?? 'normal');
    setRevealMap(Boolean(q.revealMap));
    setSeedInput(String(q.seed));
    musicEngine.setFaction(f);
    setShowRecentModal(false);
    setShowMoreModal(false);
  };

  const handleLaunch = () => {
    const parsedSeed = Number(seedInput.replace(/[^0-9]/g, ''));
    const cfg: NewGameConfig = {
      playerName: 'Commander',
      playerFaction: faction,
      startingHeroTemplateId: selectedHero.id,
      mapSize,
      aiCount: mapSize === 'small' ? 1 : aiCount,
      difficulty,
      richness,
      seed: parsedSeed > 0 ? parsedSeed : 1337,
      revealMap,
    };
    setRecentQuests(recordQuestConfig(cfg));
    onStartNewGame(cfg);
  };

  const groupLabelStyle: React.CSSProperties = {
    fontSize: isLandscapeMobile ? 10 : isMobile ? 11 : 14,
    color: '#fde047',
    textShadow: '0 2px 8px rgba(0, 0, 0, 0.95)',
    letterSpacing: '0.12em',
    textAlign: 'center',
    fontWeight: 700,
    lineHeight: 1.1,
  };

  const mobileOptBtnStyle: React.CSSProperties | undefined = isLandscapeMobile
    ? { width: '100%', height: 28, padding: '0 3px', fontSize: 11 }
    : isMobile
      ? { width: '100%', height: 32, padding: '0 4px', fontSize: 13 }
      : { width: '100%', height: 38, padding: '0 6px', fontSize: 15 };

  const autosaveFactionName = autosave
    ? FACTIONS[autosave.faction as FactionId]?.name ?? autosave.faction
    : '';

  const uiContent = (
    <>
      {/* Discreet Top-Right Music & Performance Controls */}
      <div
        style={{
          position: 'absolute',
          top: isMobile ? 'max(6px, env(safe-area-inset-top))' : 16,
          right: isMobile ? 10 : 20,
          zIndex: 5,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <PerfControl />
        <MusicControl />
      </div>

      {/* Discreet Lower-Right Release Version Stamp */}
      <div
        className="font-heading"
        style={{
          position: isMobile ? 'absolute' : 'fixed',
          bottom: isMobile ? 3 : 10,
          right: isMobile ? 8 : 16,
          zIndex: 5,
          pointerEvents: 'none',
          fontSize: isMobile ? 10 : 12,
          letterSpacing: '0.06em',
          color: 'rgba(235, 217, 178, 0.72)',
          textShadow: '0 1px 4px rgba(0, 0, 0, 0.95)',
        }}
      >
        {__APP_VERSION__}
      </div>

      {/* Top Block: Title + Centered Kingdoms + Sleek Wide Hero Bar */}
      <div
        style={{
          position: 'relative',
          zIndex: 3,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: isLandscapeMobile ? 4 : isMobile ? 5 : 10,
          width: isMobile ? '100%' : 'min(980px, 94vw)',
          maxWidth: isLandscapeMobile ? 760 : isMobile ? 460 : undefined,
          margin: '0 auto',
          flexShrink: 0,
        }}
      >
        <div
          className="title-logo"
          style={{
            marginTop: isLandscapeMobile ? 0 : isMobile ? 38 : 2,
            minHeight: isLandscapeMobile ? 36 : undefined,
            display: isLandscapeMobile ? 'flex' : undefined,
            alignItems: isLandscapeMobile ? 'center' : undefined,
            justifyContent: isLandscapeMobile ? 'center' : undefined,
          }}
        >
          <h1
            className="font-display"
            style={
              isLandscapeMobile
                ? { fontSize: 'clamp(18px, 3vw, 24px)' }
                : isMobile
                  ? { fontSize: 'clamp(21px, 5.7vw, 28px)' }
                  : undefined
            }
          >
            Hires Of Medium Might
          </h1>
        </div>

        {/* Kingdoms + Hero Selector (side-by-side in landscape mobile to preserve vertical space!) */}
        <div
          style={
            isLandscapeMobile
              ? {
                  display: 'grid',
                  gridTemplateColumns: '1.15fr 1fr',
                  gap: 8,
                  width: '100%',
                  alignItems: 'center',
                }
              : {
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: isMobile ? 5 : 10,
                  width: '100%',
                }
          }
        >
          {/* Centered Kingdoms Row */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? 'repeat(4, minmax(0, 1fr))' : 'repeat(4, minmax(0, 126px))',
              gap: isLandscapeMobile ? 4 : isMobile ? 5 : 10,
              width: '100%',
              maxWidth: isLandscapeMobile ? undefined : isMobile ? 460 : 534,
              justifyContent: 'center',
            }}
          >
            {FACTION_LIST.map((fid) => {
              const f = FACTIONS[fid];
              const active = fid === faction;
              return (
                <DelayedTooltip
                  key={fid}
                  content={
                    <div>
                      <div className="font-heading" style={{ color: '#fde047', fontSize: 17, fontWeight: 700 }}>
                        {f.name} — {f.title}
                      </div>
                      <div style={{ marginTop: 4 }}>{f.description}</div>
                      <div style={{ marginTop: 6, color: '#93c5fd', fontSize: 14 }}>
                        Units: {FACTION_UNITS[fid].map((id) => UNITS[id].name).join(' · ')}
                      </div>
                    </div>
                  }
                >
                  <button
                    className={`hmm-btn ${active ? 'hmm-btn-gold' : ''}`}
                    onClick={() => handleFactionPick(fid)}
                    style={{
                      padding: isLandscapeMobile ? '3px 4px' : isMobile ? '3px 4px' : '6px 8px',
                      flexDirection: 'column',
                      gap: isMobile ? 2 : 3,
                      width: '100%',
                      height: isLandscapeMobile ? 46 : isMobile ? 62 : 82,
                    }}
                  >
                    <img
                      src={f.castleSprite}
                      alt={f.name}
                      style={{
                        width: isLandscapeMobile ? 24 : isMobile ? 34 : 46,
                        height: isLandscapeMobile ? 24 : isMobile ? 34 : 46,
                        objectFit: 'contain',
                      }}
                    />
                    <span style={{ fontSize: isLandscapeMobile ? 11 : isMobile ? 13 : 15, lineHeight: 1.05 }}>
                      {f.name}
                    </span>
                  </button>
                </DelayedTooltip>
              );
            })}
          </div>

          {/* Wide, Short Hero Selector Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: isMobile ? 5 : 8,
              width: isLandscapeMobile ? '100%' : isMobile ? '100%' : 534,
              maxWidth: isLandscapeMobile ? undefined : isMobile ? 460 : '94vw',
            }}
          >
            <button
              className="hmm-btn"
              aria-label="Previous hero"
              style={{
                width: isLandscapeMobile ? 32 : isMobile ? 36 : 42,
                height: isLandscapeMobile ? 46 : isMobile ? 46 : 54,
                padding: 0,
                flexShrink: 0,
              }}
              onClick={() =>
                setHeroIdx((i) => (i - 1 + fDef.heroTemplates.length) % fDef.heroTemplates.length)
              }
            >
              <svg
                width={isMobile ? 14 : 16}
                height={isMobile ? 14 : 16}
                viewBox="0 0 16 16"
                fill="currentColor"
                aria-hidden="true"
                style={{ display: 'block', filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.9))' }}
              >
                <polygon points="12.5,2 2.1,8 12.5,14" />
              </svg>
            </button>
            <DelayedTooltip
              content={
                <div>
                  <div className="font-heading" style={{ color: '#fde047', fontSize: 17, fontWeight: 700 }}>
                    {selectedHero.name}
                  </div>
                  <div style={{ color: '#d8c5a0' }}>{selectedHero.title}</div>
                  <div style={{ marginTop: 5, color: '#86efac' }}>
                    Skill: Basic {SECONDARY_SKILLS[selectedHero.startingSkill].name}
                  </div>
                  <div style={{ color: '#93c5fd' }}>Spell: {SPELLS[selectedHero.startingSpell].name}</div>
                  <div style={{ marginTop: 5, color: '#fde68a', fontSize: 13 }}>
                    <strong>{selectedHero.specialty.name}:</strong> {selectedHero.specialty.description}
                  </div>
                </div>
              }
            >
              <div
                className="hmm-btn hmm-btn-gold"
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: isLandscapeMobile ? 46 : isMobile ? 46 : 54,
                  padding: isMobile ? '4px 8px' : '5px 12px',
                  justifyContent: 'space-between',
                  gap: isMobile ? 6 : 12,
                  textAlign: 'left',
                  cursor: 'default',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 7 : 10, minWidth: 0 }}>
                  <img
                    src={selectedHero.portrait}
                    alt={selectedHero.name}
                    style={{
                      width: isMobile ? 34 : 42,
                      height: isMobile ? 34 : 42,
                      borderRadius: 5,
                      border: '1.5px solid #9a7420',
                      objectFit: 'cover',
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div
                      className="font-heading"
                      style={{
                        fontSize: isLandscapeMobile ? 14 : isMobile ? 15 : 18,
                        fontWeight: 700,
                        lineHeight: 1.12,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {selectedHero.name}
                    </div>
                    <div
                      style={{
                        fontFamily: 'Crimson Pro, Georgia, serif',
                        fontSize: isLandscapeMobile ? 11.5 : isMobile ? 12 : 14,
                        fontWeight: 600,
                        color: '#2b1808',
                        lineHeight: 1.12,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {selectedHero.specialty.name} · {SECONDARY_SKILLS[selectedHero.startingSkill].name} ·{' '}
                      {SPELLS[selectedHero.startingSpell].name}
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    fontFamily: 'Cinzel, Georgia, serif',
                    fontSize: isMobile ? 11.5 : 13,
                    fontWeight: 700,
                    color: '#3f240d',
                    flexShrink: 0,
                  }}
                >
                  {heroIdx + 1}/{fDef.heroTemplates.length}
                </span>
              </div>
            </DelayedTooltip>
            <button
              className="hmm-btn"
              aria-label="Next hero"
              style={{
                width: isLandscapeMobile ? 32 : isMobile ? 36 : 42,
                height: isLandscapeMobile ? 46 : isMobile ? 46 : 54,
                padding: 0,
                flexShrink: 0,
              }}
              onClick={() => setHeroIdx((i) => (i + 1) % fDef.heroTemplates.length)}
            >
              <svg
                width={isMobile ? 14 : 16}
                height={isMobile ? 14 : 16}
                viewBox="0 0 16 16"
                fill="currentColor"
                aria-hidden="true"
                style={{ display: 'block', filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.9))' }}
              >
                <polygon points="3.5,2 13.9,8 3.5,14" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Open Center Window — showcases the Knight, Sorceress, Castle & Dragon unobstructed! */}
      <div style={{ flex: '1 1 auto', minHeight: isLandscapeMobile ? 4 : isMobile ? 8 : 24, pointerEvents: 'none' }} />

      {/* Bottom Block: Compact Game Settings & Launch Actions (zero scroll on every viewport!) */}
      <div
        style={{
          position: 'relative',
          zIndex: 3,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: isLandscapeMobile ? 5 : isMobile ? 6 : 10,
          width: isLandscapeMobile ? '100%' : isMobile ? '100%' : 'min(820px, 96vw)',
          maxWidth: isLandscapeMobile ? 760 : isMobile ? 460 : undefined,
          margin: '0 auto 2px',
          flexShrink: 0,
        }}
      >
        {/* Scenario Options:
            - Desktop: 2 centered stacks: (Map + Opponents) and (Difficulty + Resources + Extra)
            - Mobile Portrait: 4 centered stacks with snug button widths
            - Mobile Landscape: 1 ultra-compact row */}
        {(() => {
          const mapGroup = (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: isMobile && !isLandscapeMobile ? 'center' : undefined,
                gap: isMobile ? 3 : 5,
                width: isLandscapeMobile ? '100%' : isMobile ? '100%' : undefined,
              }}
            >
              <div className="font-heading" style={groupLabelStyle}>
                MAP
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isLandscapeMobile
                    ? 'repeat(4, minmax(0, 1fr))'
                    : isMobile
                      ? 'repeat(4, minmax(0, 74px))'
                      : 'repeat(4, minmax(0, 80px))',
                  justifyContent: 'center',
                  gap: isLandscapeMobile ? 3 : isMobile ? 5 : 6,
                  width: isLandscapeMobile ? '100%' : isMobile ? '100%' : undefined,
                  maxWidth: '100%',
                }}
              >
                {(
                  [
                    ['small', 'Small'],
                    ['medium', 'Medium'],
                    ['large', 'Large'],
                    ['huge', 'Huge'],
                  ] as const
                ).map(([sz, label]) => (
                  <DelayedTooltip
                    key={sz}
                    content={
                      sz === 'small'
                        ? '36×36 quick duel (1 AI opponent)'
                        : sz === 'medium'
                          ? '72×72 classic skirmish map (up to 3 AI opponents)'
                          : sz === 'large'
                            ? '108×108 grand realm (up to 3 AI opponents)'
                            : '144×144 epic continent with frontier towns, extra mines & dual Dragon Vaults (up to 3 AI opponents)'
                    }
                  >
                    <button
                      className={`hmm-btn ${mapSize === sz ? 'hmm-btn-gold' : ''}`}
                      style={mobileOptBtnStyle}
                      onClick={() => {
                        setMapSize(sz);
                        if (sz === 'small') setAiCount(1);
                        else if (aiCount === 1) setAiCount(3);
                      }}
                    >
                      {label}
                    </button>
                  </DelayedTooltip>
                ))}
              </div>
            </div>
          );

          const opponentsGroup = (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: isMobile && !isLandscapeMobile ? 'center' : undefined,
                gap: isMobile ? 3 : 5,
                width: isLandscapeMobile ? '100%' : isMobile ? '100%' : undefined,
              }}
            >
              <div className="font-heading" style={groupLabelStyle}>
                OPPONENTS
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isLandscapeMobile
                    ? 'repeat(3, minmax(0, 1fr))'
                    : isMobile
                      ? 'repeat(3, minmax(0, 62px))'
                      : 'repeat(3, minmax(0, 70px))',
                  justifyContent: 'center',
                  gap: isLandscapeMobile ? 3 : isMobile ? 5 : 6,
                  width: isLandscapeMobile ? '100%' : isMobile ? '100%' : undefined,
                  maxWidth: '100%',
                }}
              >
                {([1, 2, 3] as const).map((cnt) => {
                  const locked = mapSize === 'small' && cnt > 1;
                  return (
                    <DelayedTooltip
                      key={cnt}
                      content={locked ? 'Small maps support 1 AI opponent' : null}
                    >
                      <button
                        className={`hmm-btn ${aiCount === cnt ? 'hmm-btn-gold' : ''}`}
                        style={mobileOptBtnStyle}
                        disabled={locked}
                        onClick={() => setAiCount(cnt)}
                      >
                        {cnt} AI
                      </button>
                    </DelayedTooltip>
                  );
                })}
              </div>
            </div>
          );

          const difficultyGroup = (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: isMobile && !isLandscapeMobile ? 'center' : undefined,
                gap: isMobile ? 3 : 5,
                width: isLandscapeMobile ? '100%' : isMobile ? '100%' : undefined,
              }}
            >
              <div className="font-heading" style={groupLabelStyle}>
                DIFFICULTY
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isLandscapeMobile
                    ? 'repeat(4, minmax(0, 1fr))'
                    : isMobile
                      ? 'repeat(4, minmax(0, 74px))'
                      : 'repeat(4, minmax(0, 80px))',
                  justifyContent: 'center',
                  gap: isLandscapeMobile ? 3 : isMobile ? 5 : 6,
                  width: isLandscapeMobile ? '100%' : isMobile ? '100%' : undefined,
                  maxWidth: '100%',
                }}
              >
                {DIFFICULTY_LEVELS.map((d) => {
                  const prof = DIFFICULTY_PROFILES[d];
                  return (
                    <DelayedTooltip key={d} content={prof.campaignDesc}>
                      <button
                        className={`hmm-btn ${difficulty === d ? 'hmm-btn-gold' : ''}`}
                        style={mobileOptBtnStyle}
                        onClick={() => setDifficulty(d)}
                      >
                        {prof.label}
                      </button>
                    </DelayedTooltip>
                  );
                })}
              </div>
            </div>
          );

          const resourcesGroup = (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: isMobile ? 3 : 5,
                width: isLandscapeMobile ? '100%' : undefined,
              }}
            >
              <div className="font-heading" style={groupLabelStyle}>
                RESOURCES
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isLandscapeMobile
                    ? 'repeat(3, minmax(0, 1fr))'
                    : isMobile
                      ? 'repeat(3, minmax(0, 68px))'
                      : 'repeat(3, minmax(0, 76px))',
                  justifyContent: 'center',
                  gap: isLandscapeMobile ? 3 : isMobile ? 5 : 6,
                  maxWidth: '100%',
                }}
              >
                {(
                  [
                    ['poor', 'Poor', 'Scarce mines, smaller piles & fewer artifacts — tense survival economy.'],
                    ['normal', 'Normal', 'Balanced distribution of mines, treasures & relics across the realm.'],
                    ['rich', 'Rich', 'Abundant mines, bigger resource caches & extra artifacts across the realm.'],
                  ] as const
                ).map(([rKey, label, tip]) => (
                  <DelayedTooltip key={rKey} content={tip}>
                    <button
                      className={`hmm-btn ${richness === rKey ? 'hmm-btn-gold' : ''}`}
                      style={mobileOptBtnStyle}
                      onClick={() => setRichness(rKey)}
                    >
                      {label}
                    </button>
                  </DelayedTooltip>
                ))}
              </div>
            </div>
          );

          const extraGroup = (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: isMobile ? 3 : 5,
                width: isLandscapeMobile ? '100%' : undefined,
              }}
            >
              <div className="font-heading" style={groupLabelStyle}>
                EXTRA
              </div>
              <DelayedTooltip
                content={`Seed #${seedInput || '1337'} · Vision: ${revealMap ? 'Open Map' : 'Fog of War'}. Click to configure Seed, Recent Quests & Vision.`}
              >
                <button
                  className={`hmm-btn ${showMoreModal ? 'hmm-btn-gold' : ''}`}
                  style={
                    isLandscapeMobile
                      ? { ...mobileOptBtnStyle, position: 'relative' }
                      : isMobile
                        ? { ...mobileOptBtnStyle, width: 64, position: 'relative' }
                        : { width: 82, height: 38, padding: '0 8px', fontSize: 15, position: 'relative' }
                  }
                  aria-label="More options (Seed and Vision)"
                  onClick={() => setShowMoreModal(true)}
                >
                  More
                  {revealMap && <span className="mobile-badge-dot" aria-hidden="true" />}
                </button>
              </DelayedTooltip>
            </div>
          );

          if (isLandscapeMobile) {
            return (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1.5fr 0.85fr 1.45fr 1.05fr 0.44fr',
                  gap: 5,
                  width: '100%',
                  alignItems: 'end',
                }}
              >
                {mapGroup}
                {opponentsGroup}
                {difficultyGroup}
                {resourcesGroup}
                {extraGroup}
              </div>
            );
          }

          if (isMobile) {
            return (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 5,
                  width: '100%',
                }}
              >
                {mapGroup}
                {opponentsGroup}
                {difficultyGroup}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'flex-end',
                    gap: 8,
                    maxWidth: '100%',
                  }}
                >
                  {resourcesGroup}
                  {extraGroup}
                </div>
              </div>
            );
          }

          return (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 10,
                width: '100%',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'flex-end',
                  gap: 18,
                  flexWrap: 'wrap',
                }}
              >
                {mapGroup}
                {opponentsGroup}
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'flex-end',
                  gap: 16,
                  flexWrap: 'wrap',
                }}
              >
                {difficultyGroup}
                {resourcesGroup}
                {extraGroup}
              </div>
            </div>
          );
        })()}

        {/* Landscape Mobile: Single Compact Action Row (Begin Quest, Continue, Load, Melee Arena, Codex) */}
        {isLandscapeMobile ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: autosave ? '1.15fr 1fr 0.8fr 1.15fr 0.8fr' : '1.2fr 0.85fr 1.2fr 0.85fr',
              gap: 6,
              width: '100%',
            }}
          >
            <button
              className="hmm-btn hmm-btn-gold"
              style={{ height: 34, padding: '0 6px', fontSize: 14, whiteSpace: 'nowrap' }}
              onClick={handleLaunch}
            >
              Begin Quest
            </button>
            {autosave && (
              <button
                className="hmm-btn hmm-btn-green"
                style={{ height: 34, padding: '0 6px', fontSize: 14, whiteSpace: 'nowrap' }}
                onClick={() => onLoadSave('autosave')}
              >
                Continue
              </button>
            )}
            <button
              className="hmm-btn"
              style={{ height: 34, padding: '0 6px', fontSize: 14, whiteSpace: 'nowrap' }}
              onClick={onOpenLoadModal}
            >
              Load
            </button>
            <button
              className="hmm-btn hmm-btn-danger"
              style={{ height: 34, padding: '0 6px', fontSize: 14, whiteSpace: 'nowrap' }}
              onClick={onOpenMelee}
            >
              Melee Arena
            </button>
            <button
              className="hmm-btn"
              style={{ height: 34, padding: '0 6px', fontSize: 14, whiteSpace: 'nowrap' }}
              onClick={onOpenCodex}
            >
              Codex
            </button>
          </div>
        ) : (
          <>
            {/* Ornate Separator + Adventure Quest Actions (Begin Quest / Continue / Load) */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: isMobile ? 10 : 14,
                width: isMobile ? '100%' : 'min(480px, 86vw)',
                margin: isMobile ? '1px 0 -2px' : '2px 0 -4px',
              }}
            >
              <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, transparent, rgba(212, 166, 58, 0.75))' }} />
              <span
                className="font-heading"
                style={{
                  fontSize: isMobile ? 10.5 : 12,
                  letterSpacing: '0.16em',
                  color: '#e5cfa0',
                  textShadow: '0 2px 6px rgba(0, 0, 0, 0.95)',
                  whiteSpace: 'nowrap',
                }}
              >
                ADVENTURE QUEST
              </span>
              <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, rgba(212, 166, 58, 0.75), transparent)' }} />
            </div>

            {/* Row 3: Adventure Campaign Actions — single clean row even with Continue! */}
            <div
              style={
                isMobile
                  ? {
                      display: 'grid',
                      gridTemplateColumns: autosave ? '1.25fr 1fr 0.82fr' : '1.3fr 1fr',
                      gap: 6,
                      width: '100%',
                    }
                  : {
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                      gap: 14,
                      flexWrap: 'wrap',
                    }
              }
            >
              <button
                className="hmm-btn hmm-btn-gold"
                style={{
                  width: isMobile ? '100%' : 196,
                  height: isMobile ? 40 : 52,
                  padding: isMobile ? '0 6px' : undefined,
                  fontSize: isMobile ? 15.5 : 21,
                  whiteSpace: 'nowrap',
                }}
                onClick={handleLaunch}
              >
                Begin Quest
              </button>

              {autosave && (
                <DelayedTooltip
                  content={`Resume autosave: ${autosave.playerName} (${autosaveFactionName}) • Month ${autosave.month} Week ${autosave.week} Day ${autosave.day}`}
                >
                  <button
                    className="hmm-btn hmm-btn-green"
                    style={{
                      width: isMobile ? '100%' : 196,
                      height: isMobile ? 40 : 52,
                      padding: isMobile ? '0 6px' : undefined,
                      fontSize: isMobile ? 15.5 : 21,
                      whiteSpace: 'nowrap',
                    }}
                    onClick={() => onLoadSave('autosave')}
                  >
                    Continue
                  </button>
                </DelayedTooltip>
              )}

              <button
                className="hmm-btn"
                style={{
                  width: isMobile ? '100%' : 196,
                  height: isMobile ? 40 : 52,
                  padding: isMobile ? '0 6px' : undefined,
                  fontSize: isMobile ? 15.5 : 21,
                  whiteSpace: 'nowrap',
                }}
                onClick={onOpenLoadModal}
              >
                Load
              </button>
            </div>

            {/* Ornate Separator + Separate Standalone Mode Row (Melee Arena & Codex) */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: isMobile ? 10 : 14,
                width: isMobile ? '100%' : 'min(480px, 86vw)',
                margin: isMobile ? '1px 0 -2px' : '2px 0 -4px',
              }}
            >
              <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, transparent, rgba(212, 166, 58, 0.75))' }} />
              <span
                className="font-heading"
                style={{
                  fontSize: isMobile ? 10.5 : 12,
                  letterSpacing: '0.16em',
                  color: '#e5cfa0',
                  textShadow: '0 2px 6px rgba(0, 0, 0, 0.95)',
                  whiteSpace: 'nowrap',
                }}
              >
                ARENA &amp; ARCHIVES
              </span>
              <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, rgba(212, 166, 58, 0.75), transparent)' }} />
            </div>

            <div
              style={
                isMobile
                  ? {
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 6,
                      width: '100%',
                    }
                  : {
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                      gap: 14,
                      flexWrap: 'wrap',
                    }
              }
            >
              <DelayedTooltip content="Standalone tactical battle mode: pick or randomize heroes, gear, armies, pitch battle or castle siege vs AI.">
                <button
                  className="hmm-btn hmm-btn-danger"
                  style={{
                    width: isMobile ? '100%' : 196,
                    height: isMobile ? 38 : 48,
                    padding: isMobile ? '0 6px' : undefined,
                    fontSize: isMobile ? 15.5 : 20,
                    whiteSpace: 'nowrap',
                  }}
                  onClick={onOpenMelee}
                >
                  Melee Arena
                </button>
              </DelayedTooltip>

              <button
                className="hmm-btn"
                style={{
                  width: isMobile ? '100%' : 196,
                  height: isMobile ? 38 : 48,
                  padding: isMobile ? '0 6px' : undefined,
                  fontSize: isMobile ? 15.5 : 20,
                  whiteSpace: 'nowrap',
                }}
                onClick={onOpenCodex}
              >
                Codex
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );

  const modals = (
    <>
      {/* More Quest Options Modal (Seed, Roll, Recent Quests & Vision: Fog / Open) */}
      {showMoreModal && (
        <div className="modal-backdrop" style={{ zIndex: 80 }} onClick={() => setShowMoreModal(false)}>
          <div
            className="hmm-panel"
            style={{
              width: 'min(440px, 92vw)',
              padding: '18px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <h2 className="font-display" style={{ margin: 0, fontSize: 22, color: '#fde047' }}>
                More Options
              </h2>
              <button
                className="hmm-btn hmm-btn-gold hmm-btn-sm"
                style={{ padding: '5px 14px' }}
                onClick={() => setShowMoreModal(false)}
              >
                Done
              </button>
            </div>

            {/* Map Seed */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="font-heading" style={{ fontSize: 13, color: '#fde047', letterSpacing: '0.1em', fontWeight: 700 }}>
                MAP SEED
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="text"
                  inputMode="numeric"
                  value={seedInput}
                  onChange={(e) => setSeedInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 9))}
                  aria-label="Map seed"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 40,
                    textAlign: 'center',
                    background: 'linear-gradient(180deg, #1d130b 0%, #2a1b10 100%)',
                    color: '#fde68a',
                    border: '2px solid #b58932',
                    borderRadius: 6,
                    fontFamily: 'Cinzel, Georgia, serif',
                    fontSize: 16,
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                    boxShadow: 'inset 0 2px 6px rgba(0, 0, 0, 0.85)',
                    outline: 'none',
                  }}
                />
                <button
                  className="hmm-btn hmm-btn-sm"
                  style={{ width: 76, height: 40, padding: '0 8px', flexShrink: 0 }}
                  onClick={() => setSeedInput(String(Math.floor(100000 + Math.random() * 899999)))}
                >
                  Roll
                </button>
                {recentQuests.length > 0 && (
                  <button
                    className="hmm-btn hmm-btn-sm"
                    style={{ width: 84, height: 40, padding: '0 8px', flexShrink: 0 }}
                    onClick={() => setShowRecentModal(true)}
                  >
                    Recent
                  </button>
                )}
              </div>
              <div style={{ fontSize: 13.5, color: '#cbb793', lineHeight: 1.3 }}>
                Enter any seed number to replay a specific world, or roll a fresh random seed.
              </div>
            </div>

            {/* Vision */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="font-heading" style={{ fontSize: 13, color: '#fde047', letterSpacing: '0.1em', fontWeight: 700 }}>
                VISION
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  className={`hmm-btn ${!revealMap ? 'hmm-btn-gold' : ''}`}
                  style={{ width: '100%', height: 40, padding: '0 10px', fontSize: 16 }}
                  onClick={() => setRevealMap(false)}
                >
                  Fog of War
                </button>
                <button
                  className={`hmm-btn ${revealMap ? 'hmm-btn-gold' : ''}`}
                  style={{ width: '100%', height: 40, padding: '0 10px', fontSize: 16 }}
                  onClick={() => setRevealMap(true)}
                >
                  Open Map
                </button>
              </div>
              <div style={{ fontSize: 13.5, color: '#cbb793', lineHeight: 1.3 }}>
                {revealMap
                  ? 'Open Map Mode — start with the entire realm permanently revealed.'
                  : 'Classic Fog of War — scout the realm with your heroes to reveal the map.'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Recall Recent Quests Modal (last 10 begun quests including exact seeds) */}
      {showRecentModal && (
        <div className="modal-backdrop" style={{ zIndex: 85 }} onClick={() => setShowRecentModal(false)}>
          <div
            className="hmm-panel"
            style={{
              width: 'min(700px, 94vw)',
              maxHeight: '92vh',
              padding: '16px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <h2 className="font-display" style={{ margin: 0, fontSize: 24, color: '#fde047' }}>
                Recent Quests
              </h2>
              <button
                className="hmm-btn hmm-btn-gold hmm-btn-sm"
                style={{ padding: '5px 14px' }}
                onClick={() => setShowRecentModal(false)}
              >
                Close
              </button>
            </div>
            <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, paddingRight: 2 }}>
              {recentQuests.map((q, idx) => {
                const f = FACTIONS[q.playerFaction];
                const h = f?.heroTemplates.find((t) => t.id === q.startingHeroTemplateId) ?? f?.heroTemplates[0];
                return (
                  <button
                    key={`${q.seed}_${q.startedAt}_${idx}`}
                    className="hmm-btn"
                    style={{
                      width: '100%',
                      padding: '6px 12px',
                      justifyContent: 'space-between',
                      gap: 10,
                      textAlign: 'left',
                    }}
                    onClick={() => handleRecallQuest(q)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      {h && (
                        <img
                          src={h.portrait}
                          alt={h.name}
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 4,
                            objectFit: 'cover',
                            border: '1.5px solid #b58932',
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div className="font-heading" style={{ fontSize: 16, lineHeight: 1.15, color: '#fde047', fontWeight: 700 }}>
                          {f?.name ?? q.playerFaction} · {h?.name ?? 'Hero'}
                        </div>
                        <div
                          style={{
                            fontFamily: 'Crimson Pro, Georgia, serif',
                            fontSize: 14,
                            lineHeight: 1.15,
                            color: '#e5d4b3',
                            marginTop: 2,
                          }}
                        >
                          {q.mapSize[0].toUpperCase() + q.mapSize.slice(1)} · {q.aiCount} AI ·{' '}
                          {q.difficulty[0].toUpperCase() + q.difficulty.slice(1)} ·{' '}
                          {((q.richness ?? 'normal')[0].toUpperCase() + (q.richness ?? 'normal').slice(1))} Res ·{' '}
                          {q.revealMap ? 'Open Map' : 'Fog'}
                        </div>
                      </div>
                    </div>
                    <div
                      style={{
                        fontFamily: 'Cinzel, Georgia, serif',
                        fontSize: 15,
                        fontWeight: 700,
                        color: '#fde68a',
                        flexShrink: 0,
                        textAlign: 'right',
                      }}
                    >
                      #{q.seed}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );

  // Mobile: Sticky zero-scroll UI layered inside a native full-artwork scroll container
  // so swiping/scrolling pans ONLY the animated background painting across its full detail!
  if (isMobile) {
    return (
      <div style={{ position: 'fixed', inset: 0, background: '#120c08', overflow: 'hidden' }}>
        <TitleAnimatedBackdrop scrollContainerRef={bgScrollRef} />
        <div className="title-vignette" style={{ zIndex: 1 }} />

        <div ref={bgScrollRef} className="title-screen-pan" aria-label="Intro screen">
          <div style={{ position: 'relative', width: bgDrawW, height: bgDrawH }}>
            <div
              className="title-sticky-ui"
              style={{
                padding: isLandscapeMobile
                  ? 'max(6px, env(safe-area-inset-top)) max(10px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(10px, env(safe-area-inset-left))'
                  : 'max(8px, env(safe-area-inset-top)) max(10px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(10px, env(safe-area-inset-left))',
                gap: isLandscapeMobile ? 4 : 6,
              }}
            >
              {uiContent}
            </div>
          </div>
        </div>

        {modals}
      </div>
    );
  }

  return (
    <div
      className="title-screen"
      style={{
        backgroundImage: `url('./assets/title_key_art.jpg')`,
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '18px 20px 24px',
        gap: 14,
      }}
    >
      <TitleAnimatedBackdrop />
      <div className="title-vignette" />
      {uiContent}
      {modals}
    </div>
  );
};
