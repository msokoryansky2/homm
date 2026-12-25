import React, { useEffect, useState } from 'react';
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
import { TitleAnimatedBackdrop } from './TitleAnimatedBackdrop';
import { useMobileLayout } from './useMobile';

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
  const { isMobile } = useMobileLayout();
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
  const [showRecentModal, setShowRecentModal] = useState(false);
  const [seedInput, setSeedInput] = useState<string>(() =>
    String(Math.floor(100000 + Math.random() * 899999))
  );

  const fDef = FACTIONS[faction];
  const selectedHero = fDef.heroTemplates[heroIdx] ?? fDef.heroTemplates[0];
  const autosave = saves.find((s) => s.id === 'autosave');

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
    fontSize: 15,
    color: '#fde047',
    textShadow: '0 2px 8px rgba(0, 0, 0, 0.95)',
    letterSpacing: '0.12em',
    textAlign: 'center',
    fontWeight: 700,
  };

  return (
    <div
      className="title-screen"
      style={{
        backgroundImage: `url('./assets/title_key_art.jpg')`,
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: isMobile ? '12px 12px 22px' : '18px 20px 26px',
        gap: isMobile ? 10 : 16,
      }}
    >
      <TitleAnimatedBackdrop />
      <div className="title-vignette" />

      {/* Discreet Top-Right Music Control */}
      <div style={{ position: 'absolute', top: isMobile ? 10 : 16, right: isMobile ? 12 : 20, zIndex: 5 }}>
        <MusicControl />
      </div>

      {/* Discreet Lower-Right Release Version Stamp */}
      <div
        className="font-heading"
        style={{
          position: 'fixed',
          bottom: 10,
          right: 16,
          zIndex: 5,
          pointerEvents: 'none',
          fontSize: 12,
          letterSpacing: '0.06em',
          color: 'rgba(235, 217, 178, 0.72)',
          textShadow: '0 1px 4px rgba(0, 0, 0, 0.95)',
        }}
      >
        {__APP_VERSION__}
      </div>

      {/* Top Block: Title + Centered Kingdoms + Sleek Wide Hero Bar (sits cleanly in upper sky!) */}
      <div
        style={{
          position: 'relative',
          zIndex: 3,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
          width: 'min(980px, 94vw)',
          margin: '0 auto',
          flexShrink: 0,
        }}
      >
        <div className="title-logo" style={{ marginTop: isMobile ? 36 : 2 }}>
          <h1 className="font-display">Hires Of Medium Might</h1>
        </div>

        {/* Centered Kingdoms Row */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 126px))',
            gap: 10,
            width: '100%',
            maxWidth: 534,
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
                    padding: '6px 8px',
                    flexDirection: 'column',
                    gap: 3,
                    width: '100%',
                    height: 82,
                  }}
                >
                  <img
                    src={f.castleSprite}
                    alt={f.name}
                    style={{ width: 46, height: 46, objectFit: 'contain' }}
                  />
                  <span style={{ fontSize: 15 }}>{f.name}</span>
                </button>
              </DelayedTooltip>
            );
          })}
        </div>

        {/* Wide, Short Hero Selector Bar right below Kingdoms (no extra header!) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: 534, maxWidth: '94vw' }}>
          <button
            className="hmm-btn"
            aria-label="Previous hero"
            style={{ width: 42, height: 54, padding: 0, fontSize: 18, flexShrink: 0 }}
            onClick={() =>
              setHeroIdx((i) => (i - 1 + fDef.heroTemplates.length) % fDef.heroTemplates.length)
            }
          >
            ◀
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
                height: 54,
                padding: '5px 12px',
                justifyContent: 'space-between',
                gap: 12,
                textAlign: 'left',
                cursor: 'default',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <img
                  src={selectedHero.portrait}
                  alt={selectedHero.name}
                  style={{
                    width: 42,
                    height: 42,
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
                      fontSize: 18,
                      fontWeight: 700,
                      lineHeight: 1.15,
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
                      fontSize: 14,
                      fontWeight: 600,
                      color: '#2b1808',
                      lineHeight: 1.15,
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
                  fontSize: 13,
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
            style={{ width: 42, height: 54, padding: 0, fontSize: 18, flexShrink: 0 }}
            onClick={() => setHeroIdx((i) => (i + 1) % fDef.heroTemplates.length)}
          >
            ▶
          </button>
        </div>
      </div>

      {/* Open Center Window — showcases the Knight, Sorceress, Castle & Dragon unobstructed! */}
      <div style={{ flex: isMobile ? '0 1 12px' : '1 1 auto', minHeight: isMobile ? 4 : 24, pointerEvents: 'none' }} />

      {/* Bottom Block: All Game Settings & Launch Actions anchored cleanly along the bottom */}
      <div
        style={{
          position: 'relative',
          zIndex: 3,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: isMobile ? 10 : 14,
          width: isMobile ? '100%' : 'min(1080px, 96vw)',
          margin: '0 auto 2px',
          flexShrink: 0,
        }}
      >

        {/* Row 2: Scenario Options (uniform equal-width button groups!) */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: isMobile ? 10 : 24,
            flexWrap: 'wrap',
            width: isMobile ? '100%' : undefined,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, width: isMobile ? '100%' : undefined }}>
            <div className="font-heading" style={groupLabelStyle}>
              MAP
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? 'repeat(4, minmax(0, 1fr))' : 'repeat(4, minmax(0, 92px))',
                gap: isMobile ? 5 : 7,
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
                    style={{
                      width: '100%',
                      padding: isMobile ? '7px 4px' : undefined,
                      fontSize: isMobile ? 14 : undefined,
                    }}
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

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, width: isMobile ? '100%' : undefined }}>
            <div className="font-heading" style={groupLabelStyle}>
              OPPONENTS
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? 'repeat(3, minmax(0, 1fr))' : 'repeat(3, minmax(0, 84px))',
                gap: isMobile ? 5 : 7,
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
                      style={{
                        width: '100%',
                        padding: isMobile ? '7px 4px' : undefined,
                        fontSize: isMobile ? 14 : undefined,
                      }}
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

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, width: isMobile ? '100%' : undefined }}>
            <div className="font-heading" style={groupLabelStyle}>
              DIFFICULTY
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? 'repeat(4, minmax(0, 1fr))' : 'repeat(4, minmax(0, 92px))',
                gap: isMobile ? 5 : 7,
                maxWidth: '100%',
              }}
            >
              {DIFFICULTY_LEVELS.map((d) => {
                const prof = DIFFICULTY_PROFILES[d];
                return (
                  <DelayedTooltip key={d} content={prof.campaignDesc}>
                    <button
                      className={`hmm-btn ${difficulty === d ? 'hmm-btn-gold' : ''}`}
                      style={{
                        width: '100%',
                        padding: isMobile ? '7px 4px' : undefined,
                        fontSize: isMobile ? 14 : undefined,
                      }}
                      onClick={() => setDifficulty(d)}
                    >
                      {prof.label}
                    </button>
                  </DelayedTooltip>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, width: isMobile ? '100%' : undefined }}>
            <div className="font-heading" style={groupLabelStyle}>
              RESOURCES
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? 'repeat(3, minmax(0, 1fr))' : 'repeat(3, minmax(0, 102px))',
                gap: isMobile ? 5 : 7,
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
                    style={{
                      width: '100%',
                      padding: isMobile ? '7px 4px' : undefined,
                      fontSize: isMobile ? 14 : undefined,
                    }}
                    onClick={() => setRichness(rKey)}
                  >
                    {label}
                  </button>
                </DelayedTooltip>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="font-heading" style={groupLabelStyle}>
              SEED
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <DelayedTooltip content="Type any map seed number to replay a specific world, or click Roll for a random seed.">
                <input
                  type="text"
                  inputMode="numeric"
                  value={seedInput}
                  onChange={(e) => setSeedInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 9))}
                  aria-label="Map seed"
                  style={{
                    width: 112,
                    height: 41,
                    textAlign: 'center',
                    background: 'linear-gradient(180deg, #1d130b 0%, #2a1b10 100%)',
                    color: '#fde68a',
                    border: '2px solid #b58932',
                    borderRadius: 6,
                    fontFamily: 'Cinzel, Georgia, serif',
                    fontSize: 16,
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                    boxShadow: 'inset 0 2px 6px rgba(0, 0, 0, 0.85), 0 3px 8px rgba(0, 0, 0, 0.5)',
                    outline: 'none',
                  }}
                />
              </DelayedTooltip>
              <DelayedTooltip content="Roll a fresh random map seed.">
                <button
                  className="hmm-btn"
                  style={{ width: 74, height: 41, padding: '0 8px' }}
                  onClick={() => setSeedInput(String(Math.floor(100000 + Math.random() * 899999)))}
                >
                  Roll
                </button>
              </DelayedTooltip>
              {recentQuests.length > 0 && (
                <DelayedTooltip content="Recall settings & exact seed from any of your last 10 quests.">
                  <button
                    className={`hmm-btn ${showRecentModal ? 'hmm-btn-gold' : ''}`}
                    style={{ width: 88, height: 41, padding: '0 8px' }}
                    onClick={() => setShowRecentModal(true)}
                  >
                    Recent
                  </button>
                </DelayedTooltip>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="font-heading" style={groupLabelStyle}>
              VISION
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 82px)', gap: 7 }}>
              <DelayedTooltip content="Classic Fog of War — explore to reveal the map.">
                <button
                  className={`hmm-btn ${!revealMap ? 'hmm-btn-gold' : ''}`}
                  style={{ width: '100%' }}
                  onClick={() => setRevealMap(false)}
                >
                  Fog
                </button>
              </DelayedTooltip>
              <DelayedTooltip content="Open Map Mode — start with the entire map permanently revealed.">
                <button
                  className={`hmm-btn ${revealMap ? 'hmm-btn-gold' : ''}`}
                  style={{ width: '100%' }}
                  onClick={() => setRevealMap(true)}
                >
                  Open
                </button>
              </DelayedTooltip>
            </div>
          </div>
        </div>

        {/* Ornate Separator + Adventure Quest Actions (Begin Quest / Continue / Load) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            width: 'min(480px, 86vw)',
            margin: '4px 0 -4px',
          }}
        >
          <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, transparent, rgba(212, 166, 58, 0.75))' }} />
          <span
            className="font-heading"
            style={{
              fontSize: 12,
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

        {/* Row 3: Adventure Campaign Actions — identical uniform size */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: isMobile ? 10 : 14,
            flexWrap: 'wrap',
          }}
        >
          <button
            className="hmm-btn hmm-btn-gold"
            style={{
              width: isMobile ? 'min(168px, 44vw)' : 196,
              height: isMobile ? 46 : 54,
              fontSize: isMobile ? 18 : 21,
            }}
            onClick={handleLaunch}
          >
            Begin Quest
          </button>

          {autosave && (
            <DelayedTooltip
              content={`Resume autosave: ${autosave.playerName} (${autosave.faction}) • Month ${autosave.month} Week ${autosave.week} Day ${autosave.day}`}
            >
              <button
                className="hmm-btn hmm-btn-green"
                style={{
                  width: isMobile ? 'min(168px, 44vw)' : 196,
                  height: isMobile ? 46 : 54,
                  fontSize: isMobile ? 18 : 21,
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
              width: isMobile ? 'min(168px, 44vw)' : 196,
              height: isMobile ? 46 : 54,
              fontSize: isMobile ? 18 : 21,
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
            gap: 14,
            width: 'min(480px, 86vw)',
            margin: '2px 0 -4px',
          }}
        >
          <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, transparent, rgba(212, 166, 58, 0.75))' }} />
          <span
            className="font-heading"
            style={{
              fontSize: 12,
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
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 14,
            flexWrap: 'wrap',
          }}
        >
          <DelayedTooltip content="Standalone tactical battle mode: pick or randomize heroes, gear, armies, pitch battle or castle siege vs AI.">
            <button
              className="hmm-btn hmm-btn-danger"
              style={{ width: 196, height: 50, fontSize: 20 }}
              onClick={onOpenMelee}
            >
              Melee Arena
            </button>
          </DelayedTooltip>

          <button
            className="hmm-btn"
            style={{ width: 196, height: 50, fontSize: 20 }}
            onClick={onOpenCodex}
          >
            Codex
          </button>
        </div>
      </div>

      {/* Recall Recent Quests Modal (last 10 begun quests including exact seeds) */}
      {showRecentModal && (
        <div className="modal-backdrop" style={{ zIndex: 80 }} onClick={() => setShowRecentModal(false)}>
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
                        color: '#86efac',
                        flexShrink: 0,
                      }}
                    >
                      Seed {q.seed}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
