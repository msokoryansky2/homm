import React, { useState } from 'react';
import { BookOpen, Shuffle } from 'lucide-react';
import { ALL_ARTIFACT_IDS, ARTIFACTS } from '../engine/data/artifacts';
import { FACTIONS, FACTION_LIST } from '../engine/data/factions';
import { SECONDARY_SKILLS, SKILL_RANK_NAMES } from '../engine/data/skills';
import { SPELLS } from '../engine/data/spells';
import { getFactionAllUnits, UNITS } from '../engine/data/units';
import { DIFFICULTY_LEVELS, DIFFICULTY_PROFILES } from '../engine/difficulty';
import { getHeroEffectiveStats } from '../engine/helpers';
import {
  ALL_HERO_TEMPLATES,
  ARTIFACT_SLOT_META,
  buildHeroFromSideConfig,
  calcSideCombatPower,
  COMBAT_SKILL_IDS,
  COMBAT_SPELL_IDS,
  computeBaseStatsForLevel,
  createMatchedEnemyConfig,
  createRandomSideConfig,
  DIFFICULTY_POWER_MULT,
  generateArmyByBudget,
  getDefaultSpellsForHero,
  getHeroTemplateById,
  MeleeBattleType,
  MeleeConfig,
  MeleeFortLevel,
  MeleePowerPreset,
  MeleeSideConfig,
  MeleeTerrain,
  POWER_PRESET_TARGETS,
  randomizeArtifacts,
  randomizeSkills,
} from '../engine/melee';
import { ArtifactSlot, DifficultyOption, FactionId, SecondarySkillId, SkillLevel, SpellId } from '../engine/types';
import { DelayedTooltip, UnitTooltipContent } from './DelayedTooltip';
import { MusicControl } from './MusicControl';
import { useMobileLayout } from './useMobile';

interface MeleeSetupScreenProps {
  config: MeleeConfig;
  onChangeConfig: (next: MeleeConfig) => void;
  onStartBattle: () => void;
  onOpenCodex: () => void;
  onBack: () => void;
}

type SideKey = 'player' | 'enemy';

type ActivePicker =
  | null
  | { kind: 'hero'; side: SideKey }
  | { kind: 'unit'; side: SideKey; slotIdx: number }
  | { kind: 'artifact'; side: SideKey; slot: ArtifactSlot }
  | { kind: 'magic'; side: SideKey };

const BATTLE_TYPE_OPTIONS: Array<{ id: MeleeBattleType; label: string; desc: string }> = [
  { id: 'pitch', label: 'Pitch Battle', desc: 'Open battlefield clash with tactical obstacles.' },
  { id: 'siege_attack', label: 'Siege (Attack)', desc: 'Storm enemy castle walls with your catapult.' },
  { id: 'siege_defend', label: 'Siege (Defend)', desc: 'Hold your castle walls and towers against an AI siege.' },
];

const TERRAIN_OPTIONS: Array<{ id: MeleeTerrain; label: string }> = [
  { id: 'grass', label: 'Grass' },
  { id: 'forest', label: 'Forest' },
  { id: 'volcanic', label: 'Volcanic' },
  { id: 'cursed', label: 'Cursed' },
];

const FORT_OPTIONS: Array<{ id: MeleeFortLevel; label: string; desc: string }> = [
  { id: 1, label: 'Fort', desc: '110 HP walls · 1 Arrow Tower · No Moat' },
  { id: 2, label: 'Citadel', desc: '160 HP walls · 1 Arrow Tower · Defensive Moat' },
  { id: 3, label: 'Castle', desc: '220 HP walls · 3 Arrow Towers · Defensive Moat' },
];

const PRESET_OPTIONS: Array<{ id: MeleePowerPreset; label: string; desc: string }> = [
  { id: 'skirmish', label: 'Skirmish', desc: 'Early-game armies (~5k power, Lv. 3 heroes)' },
  { id: 'midgame', label: 'Mid-Game', desc: 'Balanced mid-game clash (~15k power, Lv. 7 heroes)' },
  { id: 'epic', label: 'Epic Clash', desc: 'Endgame armies with Dragons & Phoenixes (~38k power, Lv. 13 heroes)' },
];

const DIFFICULTY_OPTIONS: Array<{ id: DifficultyOption; label: string; desc: string }> =
  DIFFICULTY_LEVELS.map((id) => ({
    id,
    label: DIFFICULTY_PROFILES[id].label,
    desc: DIFFICULTY_PROFILES[id].meleeDesc,
  }));

export const MeleeSetupScreen: React.FC<MeleeSetupScreenProps> = ({
  config,
  onChangeConfig,
  onStartBattle,
  onOpenCodex,
  onBack,
}) => {
  const { isMobile, isCompactPhone } = useMobileLayout();
  const [preset, setPreset] = useState<MeleePowerPreset>('midgame');
  const [picker, setPicker] = useState<ActivePicker>(null);

  const playerPower = calcSideCombatPower(config.player);
  const enemyPower = calcSideCombatPower(config.enemy);
  const playerHasUnits = config.player.army.some((s) => s && s.count > 0);
  const enemyHasUnits = config.enemy.army.some((s) => s && s.count > 0);
  const canFight = playerHasUnits && enemyHasUnits;

  const updateSide = (side: SideKey, updater: (prev: MeleeSideConfig) => MeleeSideConfig) => {
    onChangeConfig({
      ...config,
      [side]: updater(config[side]),
    });
  };

  const handleRollForcesForScale = (usePreset: MeleePowerPreset) => {
    const newPlayer = createRandomSideConfig({ preset: usePreset, hasHero: true });
    const newEnemy = createMatchedEnemyConfig(newPlayer, config.difficulty);
    onChangeConfig({
      ...config,
      player: newPlayer,
      enemy: newEnemy,
    });
  };

  const handleRandomizeEverything = () => {
    const randPreset = PRESET_OPTIONS[Math.floor(Math.random() * PRESET_OPTIONS.length)].id;
    const randBattleType = BATTLE_TYPE_OPTIONS[Math.floor(Math.random() * BATTLE_TYPE_OPTIONS.length)].id;
    const randTerrain = TERRAIN_OPTIONS[Math.floor(Math.random() * TERRAIN_OPTIONS.length)].id;
    const randFort = FORT_OPTIONS[Math.floor(Math.random() * FORT_OPTIONS.length)].id;
    const mixedPlayer = Math.random() < 0.25;
    const mixedEnemy = Math.random() < 0.25;
    const enemyHasHero = Math.random() < 0.85;

    setPreset(randPreset);
    const newPlayer = createRandomSideConfig({
      preset: randPreset,
      hasHero: true,
      mixedArmy: mixedPlayer,
    });
    const newEnemy = createMatchedEnemyConfig(newPlayer, config.difficulty, {
      mixedArmy: mixedEnemy,
      hasHero: enemyHasHero,
    });

    onChangeConfig({
      ...config,
      battleType: randBattleType,
      terrain: randTerrain,
      fortLevel: randFort,
      player: newPlayer,
      enemy: newEnemy,
    });
  };

  const handlePresetClick = (p: MeleePowerPreset) => {
    setPreset(p);
    handleRollForcesForScale(p);
  };

  const handleHeroChange = (side: SideKey, templateId: string) => {
    const tpl = getHeroTemplateById(templateId);
    updateSide(side, (prev) => {
      const stats = computeBaseStatsForLevel(tpl.faction, prev.level);
      return {
        ...prev,
        hasHero: true,
        faction: tpl.faction,
        heroTemplateId: tpl.id,
        ...stats,
        skills: randomizeSkills(tpl.id, prev.level),
        spells: getDefaultSpellsForHero(tpl.id, prev.level),
      };
    });
    setPicker(null);
  };

  const handleLevelChange = (side: SideKey, delta: number) => {
    updateSide(side, (prev) => {
      const nextLv = Math.max(1, Math.min(20, prev.level + delta));
      const stats = computeBaseStatsForLevel(prev.faction, nextLv);
      return {
        ...prev,
        level: nextLv,
        ...stats,
        spells: getDefaultSpellsForHero(prev.heroTemplateId, nextLv),
      };
    });
  };

  const handleStatStep = (
    side: SideKey,
    key: 'attack' | 'defense' | 'spellPower' | 'knowledge',
    delta: number
  ) => {
    updateSide(side, (prev) => ({
      ...prev,
      [key]: Math.max(1, Math.min(30, prev[key] + delta)),
    }));
  };

  const handleSetUnit = (side: SideKey, slotIdx: number, unitId: string) => {
    const u = UNITS[unitId];
    const targetPerSlot = Math.max(800, Math.round(POWER_PRESET_TARGETS[preset] / 5));
    const defaultCount = Math.max(1, Math.round(targetPerSlot / Math.max(1, u.aiValue)));
    updateSide(side, (prev) => {
      const nextArmy = [...prev.army];
      const existing = nextArmy[slotIdx];
      nextArmy[slotIdx] = {
        unitId,
        count: existing && existing.unitId === unitId ? existing.count : defaultCount,
      };
      return { ...prev, army: nextArmy };
    });
    setPicker(null);
  };

  const handleUnitCountChange = (side: SideKey, slotIdx: number, nextCount: number) => {
    updateSide(side, (prev) => {
      const nextArmy = [...prev.army];
      const cur = nextArmy[slotIdx];
      if (!cur) return prev;
      nextArmy[slotIdx] = { ...cur, count: Math.max(1, Math.min(999, Math.round(nextCount) || 1)) };
      return { ...prev, army: nextArmy };
    });
  };

  const handleRemoveUnit = (side: SideKey, slotIdx: number) => {
    updateSide(side, (prev) => {
      const nextArmy = [...prev.army];
      nextArmy[slotIdx] = null;
      return { ...prev, army: nextArmy };
    });
  };

  const handleEquipArtifact = (side: SideKey, slot: ArtifactSlot, artifactId: string | null) => {
    updateSide(side, (prev) => {
      const nextArts = { ...prev.artifacts };
      if (!artifactId) delete nextArts[slot];
      else nextArts[slot] = artifactId;
      return { ...prev, artifacts: nextArts };
    });
    setPicker(null);
  };

  const handleToggleSpell = (side: SideKey, spellId: SpellId) => {
    updateSide(side, (prev) => {
      const has = prev.spells.includes(spellId);
      return {
        ...prev,
        spells: has ? prev.spells.filter((s) => s !== spellId) : [...prev.spells, spellId],
      };
    });
  };

  const handleCycleSkill = (side: SideKey, skillId: SecondarySkillId) => {
    updateSide(side, (prev) => {
      const nextSkills = { ...prev.skills };
      const cur = nextSkills[skillId] ?? 0;
      if (cur >= 3) delete nextSkills[skillId];
      else nextSkills[skillId] = (cur + 1) as SkillLevel;
      return { ...prev, skills: nextSkills };
    });
  };

  const bgBackdrop =
    config.battleType !== 'pitch'
      ? FACTIONS[config.battleType === 'siege_attack' ? config.enemy.faction : config.player.faction].townBackdrop
      : config.terrain === 'forest'
        ? './assets/battle_forest.jpg'
        : config.terrain === 'volcanic'
          ? './assets/battle_volcanic.jpg'
          : config.terrain === 'cursed'
            ? './assets/battle_cursed.jpg'
            : './assets/battle_grass.jpg';

  const powerTotal = Math.max(1, playerPower + enemyPower);
  const playerPct = Math.round((playerPower / powerTotal) * 100);

  const labelStyle: React.CSSProperties = {
    fontSize: 12,
    color: '#d4b46a',
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    fontWeight: 700,
    marginBottom: 4,
    textAlign: 'center',
  };

  const renderSideColumn = (side: SideKey) => {
    const cfg = config[side];
    const isPlayer = side === 'player';
    const roleLabel =
      config.battleType === 'siege_defend'
        ? isPlayer
          ? 'Castle Defender'
          : 'Siege Attacker'
        : config.battleType === 'siege_attack'
          ? isPlayer
            ? 'Siege Attacker'
            : 'Castle Defender'
          : isPlayer
            ? 'Attacker'
            : 'Defender';

    const tpl = getHeroTemplateById(cfg.heroTemplateId);
    const tempHero = buildHeroFromSideConfig('preview_' + side, side, cfg);
    const eff = getHeroEffectiveStats(tempHero);
    const sidePower = isPlayer ? playerPower : enemyPower;
    const equippedCount = Object.values(cfg.artifacts).filter(Boolean).length;
    const skillCount = Object.keys(cfg.skills).length;

    return (
      <div
        style={{
          background: 'rgba(18, 12, 8, 0.84)',
          border: `1.5px solid ${isPlayer ? 'rgba(96, 165, 250, 0.48)' : 'rgba(248, 113, 113, 0.48)'}`,
          borderRadius: 12,
          padding: '14px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          minWidth: 0,
        }}
      >
        {/* Column Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <h2
              className="font-heading"
              style={{
                margin: 0,
                fontSize: 22,
                color: isPlayer ? '#93c5fd' : '#fca5a5',
              }}
            >
              {isPlayer ? 'Your Forces' : 'Enemy Forces'}
            </h2>
            <span style={{ fontSize: 14, color: '#c2b08e' }}>
              {roleLabel} · Power <strong style={{ color: '#fde047' }}>{sidePower.toLocaleString()}</strong>
            </span>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            {!isPlayer && (
              <DelayedTooltip
                content={`Roll a random enemy army scaled to ${Math.round(DIFFICULTY_POWER_MULT[config.difficulty] * 100)}% of your army's power (${config.difficulty}).`}
              >
                <button
                  className="hmm-btn hmm-btn-sm"
                  style={{ width: 92 }}
                  onClick={() =>
                    onChangeConfig({
                      ...config,
                      enemy: createMatchedEnemyConfig(config.player, config.difficulty, {
                        hasHero: config.enemy.hasHero,
                      }),
                    })
                  }
                >
                  Match
                </button>
              </DelayedTooltip>
            )}
            <DelayedTooltip content="Randomize hero, artifacts, spells, and army for this side.">
              <button
                className="hmm-btn hmm-btn-sm"
                style={{ width: 92 }}
                onClick={() =>
                  updateSide(side, (prev) =>
                    createRandomSideConfig({
                      preset,
                      hasHero: prev.hasHero,
                    })
                  )
                }
              >
                Random
              </button>
            </DelayedTooltip>
          </div>
        </div>

        {/* Hero Card */}
        <div
          style={{
            background: 'rgba(32, 22, 13, 0.78)',
            border: '1px solid rgba(154, 116, 32, 0.45)',
            borderRadius: 9,
            padding: '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            {cfg.hasHero ? (
              <>
                <DelayedTooltip content="Click to pick any Hero across all 4 Kingdoms.">
                  <button
                    onClick={() => setPicker({ kind: 'hero', side })}
                    style={{
                      padding: 0,
                      border: '2px solid #b5892b',
                      borderRadius: 8,
                      overflow: 'hidden',
                      width: 68,
                      height: 68,
                      cursor: 'pointer',
                      background: '#120b06',
                      flexShrink: 0,
                    }}
                  >
                    <img
                      src={tpl.portrait}
                      alt={tpl.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </button>
                </DelayedTooltip>

                <div style={{ flex: 1, minWidth: 150 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="font-heading" style={{ fontSize: 19, color: '#fde047' }}>
                      {tpl.name}
                    </span>
                    <span style={{ fontSize: 13, color: '#c2b08e' }}>
                      {tpl.title} ({FACTIONS[tpl.faction].name})
                    </span>
                  </div>

                  {/* Level + Effective Primary Stats */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        className="hmm-btn hmm-btn-sm"
                        style={{ width: 26, height: 26, padding: 0, fontSize: 15 }}
                        onClick={() => handleLevelChange(side, -1)}
                      >
                        -
                      </button>
                      <span style={{ fontSize: 14, color: '#f8fafc', minWidth: 46, textAlign: 'center', fontWeight: 700 }}>
                        Lv. {cfg.level}
                      </span>
                      <button
                        className="hmm-btn hmm-btn-sm"
                        style={{ width: 26, height: 26, padding: 0, fontSize: 15 }}
                        onClick={() => handleLevelChange(side, 1)}
                      >
                        +
                      </button>
                    </div>

                    {(
                      [
                        ['attack', 'ATK', eff.attack, '#fca5a5'],
                        ['defense', 'DEF', eff.defense, '#93c5fd'],
                        ['spellPower', 'PWR', eff.spellPower, '#d8b4fe'],
                        ['knowledge', 'KNW', eff.knowledge, '#67e8f9'],
                      ] as const
                    ).map(([k, lbl, val, col]) => (
                      <DelayedTooltip
                        key={k}
                        content={`Base ${lbl}: ${cfg[k]} · Effective with gear: ${val}. Click +/- to fine-tune.`}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 3,
                            background: 'rgba(12, 8, 5, 0.65)',
                            border: '1px solid rgba(154, 116, 32, 0.35)',
                            borderRadius: 6,
                            padding: '2px 5px',
                            fontSize: 13,
                          }}
                        >
                          <span style={{ color: '#c2b08e', fontSize: 11 }}>{lbl}</span>
                          <button
                            onClick={() => handleStatStep(side, k, -1)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#c2b08e',
                              cursor: 'pointer',
                              padding: '0 2px',
                              fontSize: 13,
                            }}
                          >
                            -
                          </button>
                          <strong style={{ color: col, minWidth: 16, textAlign: 'center' }}>{val}</strong>
                          <button
                            onClick={() => handleStatStep(side, k, 1)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#c2b08e',
                              cursor: 'pointer',
                              padding: '0 2px',
                              fontSize: 13,
                            }}
                          >
                            +
                          </button>
                        </div>
                      </DelayedTooltip>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 12 }}>
                <img
                  src={FACTIONS[cfg.faction].castleSprite}
                  alt="Warband"
                  style={{ width: 56, height: 56, objectFit: 'contain' }}
                />
                <div>
                  <div className="font-heading" style={{ fontSize: 18, color: '#fde047' }}>
                    Heroless Warband
                  </div>
                  <div style={{ fontSize: 13, color: '#c2b08e' }}>
                    Pure monster army (no hero bonuses or spells)
                  </div>
                </div>
              </div>
            )}

            {/* Hero Action Buttons */}
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              {cfg.hasHero && (
                <button
                  className="hmm-btn hmm-btn-sm"
                  style={{ width: 88 }}
                  onClick={() => setPicker({ kind: 'hero', side })}
                >
                  Change
                </button>
              )}
              {cfg.hasHero && (
                <DelayedTooltip content={`Edit combat spells (${cfg.spells.length}) & skills (${skillCount}). Mana: ${eff.maxMana}`}>
                  <button
                    className="hmm-btn hmm-btn-sm"
                    style={{ width: 88 }}
                    onClick={() => setPicker({ kind: 'magic', side })}
                  >
                    Magic ({cfg.spells.length})
                  </button>
                </DelayedTooltip>
              )}
              {!isPlayer && (
                <DelayedTooltip content="Toggle whether the AI brings a Hero or fights as a neutral warband.">
                  <button
                    className={`hmm-btn hmm-btn-sm ${!cfg.hasHero ? 'hmm-btn-gold' : ''}`}
                    style={{ width: 84 }}
                    onClick={() => updateSide(side, (prev) => ({ ...prev, hasHero: !prev.hasHero }))}
                  >
                    {cfg.hasHero ? 'No Hero' : 'Add Hero'}
                  </button>
                </DelayedTooltip>
              )}
            </div>
          </div>

          {/* 9-Slot Artifacts Strip (when Hero enabled) */}
          {cfg.hasHero && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {ARTIFACT_SLOT_META.map(({ slot, label }) => {
                  const artId = cfg.artifacts[slot];
                  const art = artId ? ARTIFACTS[artId] : null;
                  return (
                    <DelayedTooltip
                      key={slot}
                      content={
                        art ? (
                          <div>
                            <div className="font-heading" style={{ color: '#fde047', fontSize: 16 }}>
                              {art.name}
                            </div>
                            <div style={{ color: '#86efac', marginTop: 2 }}>{art.description}</div>
                            <div style={{ color: '#c2b08e', fontSize: 12, marginTop: 3 }}>
                              Slot: {label} · Click to change or remove
                            </div>
                          </div>
                        ) : (
                          `Empty ${label} slot — click to equip an artifact`
                        )
                      }
                    >
                      <button
                        onClick={() => setPicker({ kind: 'artifact', side, slot })}
                        style={{
                          width: 44,
                          height: 44,
                          padding: 2,
                          borderRadius: 7,
                          border: art
                            ? '1.5px solid #d4a63a'
                            : '1px dashed rgba(154, 116, 32, 0.45)',
                          background: art ? 'rgba(56, 39, 18, 0.85)' : 'rgba(12, 8, 5, 0.55)',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          position: 'relative',
                        }}
                      >
                        {art ? (
                          <img
                            src={art.sprite}
                            alt={art.name}
                            style={{ width: 36, height: 36, objectFit: 'contain' }}
                          />
                        ) : (
                          <span style={{ fontSize: 10, color: '#8b7759', fontWeight: 600 }}>{label}</span>
                        )}
                      </button>
                    </DelayedTooltip>
                  );
                })}
              </div>

              <div style={{ display: 'flex', gap: 5 }}>
                <button
                  className="hmm-btn hmm-btn-sm"
                  style={{ width: 74, fontSize: 12, padding: '4px 6px' }}
                  onClick={() =>
                    updateSide(side, (prev) => ({
                      ...prev,
                      artifacts: randomizeArtifacts(prev.level),
                    }))
                  }
                >
                  Roll Gear
                </button>
                {equippedCount > 0 && (
                  <button
                    className="hmm-btn hmm-btn-sm"
                    style={{ width: 58, fontSize: 12, padding: '4px 6px' }}
                    onClick={() => updateSide(side, (prev) => ({ ...prev, artifacts: {} }))}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Army 7-Slot Editor */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="font-heading" style={{ fontSize: 16, color: '#e5d4b3' }}>
              Army (7 Slots)
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <DelayedTooltip content={`Fill army with ${FACTIONS[cfg.faction].name} troops at ${preset} power.`}>
                <button
                  className="hmm-btn hmm-btn-sm"
                  style={{ width: 92, fontSize: 12 }}
                  onClick={() =>
                    updateSide(side, (prev) => ({
                      ...prev,
                      army: generateArmyByBudget(
                        POWER_PRESET_TARGETS[preset] * (isPlayer ? 1 : DIFFICULTY_POWER_MULT[config.difficulty]),
                        prev.faction,
                        preset === 'skirmish' ? 4 : preset === 'midgame' ? 5 : 6
                      ),
                    }))
                  }
                >
                  Faction
                </button>
              </DelayedTooltip>
              <DelayedTooltip content="Fill army with a wild mix of creatures from all 4 kingdoms.">
                <button
                  className="hmm-btn hmm-btn-sm"
                  style={{ width: 92, fontSize: 12 }}
                  onClick={() =>
                    updateSide(side, (prev) => ({
                      ...prev,
                      army: generateArmyByBudget(
                        POWER_PRESET_TARGETS[preset] * (isPlayer ? 1 : DIFFICULTY_POWER_MULT[config.difficulty]),
                        'mixed',
                        preset === 'skirmish' ? 4 : preset === 'midgame' ? 5 : 6
                      ),
                    }))
                  }
                >
                  Mixed
                </button>
              </DelayedTooltip>
              <button
                className="hmm-btn hmm-btn-sm"
                style={{ width: 68, fontSize: 12 }}
                onClick={() => updateSide(side, (prev) => ({ ...prev, army: Array(7).fill(null) }))}
              >
                Clear
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 7 }}>
            {cfg.army.map((stack, idx) => {
              const u = stack ? UNITS[stack.unitId] : null;
              if (!stack || !u) {
                return (
                  <button
                    key={idx}
                    onClick={() => setPicker({ kind: 'unit', side, slotIdx: idx })}
                    style={{
                      height: 62,
                      borderRadius: 8,
                      border: '1px dashed rgba(154, 116, 32, 0.45)',
                      background: 'rgba(14, 9, 6, 0.45)',
                      color: '#9c8663',
                      cursor: 'pointer',
                      fontSize: 14,
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    + Add Unit (Slot {idx + 1})
                  </button>
                );
              }

              const stepBig = u.tier >= 5 ? 5 : 10;

              return (
                <div
                  key={idx}
                  style={{
                    height: 62,
                    borderRadius: 8,
                    border: '1px solid rgba(176, 134, 48, 0.52)',
                    background: 'rgba(34, 23, 13, 0.85)',
                    padding: '4px 8px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    minWidth: 0,
                  }}
                >
                  <DelayedTooltip content={<UnitTooltipContent unitId={u.id} count={stack.count} />}>
                    <button
                      onClick={() => setPicker({ kind: 'unit', side, slotIdx: idx })}
                      style={{
                        width: 48,
                        height: 48,
                        padding: 0,
                        background: 'rgba(14, 9, 5, 0.7)',
                        border: '1px solid rgba(176, 134, 48, 0.4)',
                        borderRadius: 6,
                        cursor: 'pointer',
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <img src={u.sprite} alt={u.name} style={{ width: 44, height: 44, objectFit: 'contain' }} />
                    </button>
                  </DelayedTooltip>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      onClick={() => setPicker({ kind: 'unit', side, slotIdx: idx })}
                      style={{
                        fontSize: 14,
                        fontWeight: 700,
                        color: '#fef3c7',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        cursor: 'pointer',
                      }}
                    >
                      {u.plural}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3, marginTop: 2 }}>
                      <button
                        className="hmm-btn hmm-btn-sm"
                        style={{ width: 22, height: 22, padding: 0, fontSize: 12 }}
                        onClick={() => handleUnitCountChange(side, idx, stack.count - stepBig)}
                        title={`-${stepBig}`}
                      >
                        «
                      </button>
                      <button
                        className="hmm-btn hmm-btn-sm"
                        style={{ width: 22, height: 22, padding: 0, fontSize: 13 }}
                        onClick={() => handleUnitCountChange(side, idx, stack.count - 1)}
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={stack.count}
                        onChange={(e) => handleUnitCountChange(side, idx, Number(e.target.value))}
                        style={{
                          width: 44,
                          height: 22,
                          textAlign: 'center',
                          background: '#120b06',
                          color: '#fde047',
                          border: '1px solid rgba(154, 116, 32, 0.6)',
                          borderRadius: 4,
                          fontSize: 13,
                          fontWeight: 700,
                        }}
                      />
                      <button
                        className="hmm-btn hmm-btn-sm"
                        style={{ width: 22, height: 22, padding: 0, fontSize: 13 }}
                        onClick={() => handleUnitCountChange(side, idx, stack.count + 1)}
                      >
                        +
                      </button>
                      <button
                        className="hmm-btn hmm-btn-sm"
                        style={{ width: 22, height: 22, padding: 0, fontSize: 12 }}
                        onClick={() => handleUnitCountChange(side, idx, stack.count + stepBig)}
                        title={`+${stepBig}`}
                      >
                        »
                      </button>
                    </div>
                  </div>

                  <button
                    onClick={() => handleRemoveUnit(side, idx)}
                    title="Remove stack"
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#fca5a5',
                      fontSize: 16,
                      cursor: 'pointer',
                      padding: '2px 4px',
                      lineHeight: 1,
                    }}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 45,
        display: 'grid',
        gridTemplateRows: isMobile ? '50px 1fr 58px' : '58px auto 1fr 72px',
        background: '#0d0906',
        overflow: 'hidden',
      }}
    >
      {/* Atmospheric Backdrop */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `url('${bgBackdrop}')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          filter: 'blur(6px) brightness(0.28) saturate(0.9)',
          transform: 'scale(1.04)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      {/* Top Header */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: isMobile ? '0 10px' : '0 20px',
          background: 'rgba(18, 12, 7, 0.9)',
          borderBottom: '1.5px solid rgba(154, 116, 32, 0.55)',
          gap: isMobile ? 8 : 14,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: isCompactPhone ? 'column' : 'row',
            alignItems: isCompactPhone ? 'flex-start' : 'center',
            justifyContent: 'center',
            gap: isCompactPhone ? 1 : isMobile ? 10 : 18,
            minWidth: 0,
          }}
        >
          <h1
            className="font-display"
            style={{
              margin: 0,
              fontSize: isCompactPhone ? 17 : isMobile ? 18 : 25,
              lineHeight: isCompactPhone ? 1.1 : undefined,
              color: '#fde047',
              whiteSpace: 'nowrap',
            }}
          >
            Melee Arena
          </h1>

          {/* Live Power Balance Bar (full bar on desktop, compact percentage readout on mobile) */}
          {isMobile ? (
            <div
              aria-label={`Estimated battle odds: Your forces ${playerPct}%, Enemy forces ${100 - playerPct}%`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                fontSize: isCompactPhone ? 12 : 13,
                fontWeight: 700,
                lineHeight: 1.15,
                whiteSpace: 'nowrap',
                ...(isCompactPhone
                  ? {}
                  : {
                      padding: '2px 8px',
                      borderRadius: 5,
                      background: 'rgba(12, 8, 5, 0.72)',
                      border: '1px solid rgba(181, 137, 50, 0.45)',
                    }),
              }}
            >
              <span style={{ color: '#93c5fd' }}>{playerPct}%</span>
              <span style={{ color: '#9c8663', fontWeight: 400 }}>/</span>
              <span style={{ color: '#fca5a5' }}>{100 - playerPct}%</span>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 210 }}>
              <span style={{ fontSize: 13, color: '#93c5fd', fontWeight: 700 }}>{playerPct}%</span>
              <div
                style={{
                  width: 140,
                  height: 10,
                  borderRadius: 5,
                  overflow: 'hidden',
                  background: '#991b1b',
                  border: '1px solid rgba(212, 166, 58, 0.6)',
                }}
              >
                <div
                  style={{
                    width: `${playerPct}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #2563eb, #60a5fa)',
                    transition: 'width 180ms ease',
                  }}
                />
              </div>
              <span style={{ fontSize: 13, color: '#fca5a5', fontWeight: 700 }}>{100 - playerPct}%</span>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 5 : 8, flexShrink: 0 }}>
          <MusicControl />
          <DelayedTooltip content="Randomize literally everything: battle type, terrain/walls, scale, factions, heroes, gear, spells & armies.">
            <button
              className="hmm-btn hmm-btn-sm"
              aria-label="Randomize All"
              style={isMobile ? { width: 38, height: 36, padding: 0 } : { width: 162, height: 36, padding: '0 14px', whiteSpace: 'nowrap' }}
              onClick={handleRandomizeEverything}
            >
              {isMobile ? <Shuffle size={17} /> : 'Randomize All'}
            </button>
          </DelayedTooltip>
          <button
            className="hmm-btn hmm-btn-sm"
            aria-label="Royal Codex"
            style={isMobile ? { width: 38, height: 36, padding: 0 } : { width: 96, height: 36, padding: '0 14px', whiteSpace: 'nowrap' }}
            onClick={onOpenCodex}
          >
            {isMobile ? <BookOpen size={17} /> : 'Codex'}
          </button>
          <button
            className="hmm-btn hmm-btn-sm"
            style={isMobile ? { height: 36, padding: '0 11px', fontSize: 14 } : { width: 96, height: 36, padding: '0 14px', whiteSpace: 'nowrap' }}
            onClick={onBack}
          >
            Back
          </button>
        </div>
      </div>

      {/* Battle Configuration Strip + Loadout Grid (single scrollable middle on mobile) */}
      <div
        style={
          isMobile
            ? {
                position: 'relative',
                zIndex: 2,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
              }
            : { display: 'contents' }
        }
      >
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-end',
          gap: isMobile ? 10 : 22,
          padding: isMobile ? '8px 10px' : '10px 18px',
          background: 'rgba(14, 9, 6, 0.72)',
          borderBottom: '1px solid rgba(154, 116, 32, 0.3)',
          flexWrap: 'wrap',
        }}
      >
        {/* Battle Type */}
        <div style={{ width: isMobile ? '100%' : undefined }}>
          <div className="font-heading" style={labelStyle}>
            Battle Type
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(3, minmax(0, 1fr))' : 'repeat(3, 134px)', gap: 6 }}>
            {BATTLE_TYPE_OPTIONS.map((opt) => (
              <DelayedTooltip key={opt.id} content={opt.desc}>
                <button
                  className={`hmm-btn hmm-btn-sm ${config.battleType === opt.id ? 'hmm-btn-gold' : ''}`}
                  style={{ width: '100%' }}
                  onClick={() => onChangeConfig({ ...config, battleType: opt.id })}
                >
                  {opt.label}
                </button>
              </DelayedTooltip>
            ))}
          </div>
        </div>

        {/* Terrain OR Fortification — fixed width on desktop so toggling Pitch vs Siege never shifts controls */}
        {config.battleType === 'pitch' ? (
          <div style={{ width: isMobile ? '100%' : 378 }}>
            <div className="font-heading" style={labelStyle}>
              Battlefield
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
              {TERRAIN_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  className={`hmm-btn hmm-btn-sm ${config.terrain === t.id ? 'hmm-btn-gold' : ''}`}
                  style={{ width: '100%' }}
                  onClick={() => onChangeConfig({ ...config, terrain: t.id })}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ width: isMobile ? '100%' : 378 }}>
            <div className="font-heading" style={labelStyle}>
              Fortification
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
              {FORT_OPTIONS.map((f) => (
                <DelayedTooltip key={f.id} content={f.desc}>
                  <button
                    className={`hmm-btn hmm-btn-sm ${config.fortLevel === f.id ? 'hmm-btn-gold' : ''}`}
                    style={{ width: '100%' }}
                    onClick={() => onChangeConfig({ ...config, fortLevel: f.id })}
                  >
                    {f.label}
                  </button>
                </DelayedTooltip>
              ))}
            </div>
          </div>
        )}

        {/* AI Difficulty */}
        <div style={{ width: isMobile ? '100%' : undefined }}>
          <div className="font-heading" style={labelStyle}>
            AI Difficulty
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(4, minmax(0, 1fr))' : 'repeat(4, 82px)', gap: 6 }}>
            {DIFFICULTY_OPTIONS.map((d) => (
              <DelayedTooltip key={d.id} content={d.desc}>
                <button
                  className={`hmm-btn hmm-btn-sm ${config.difficulty === d.id ? 'hmm-btn-gold' : ''}`}
                  style={{ width: '100%' }}
                  onClick={() => onChangeConfig({ ...config, difficulty: d.id })}
                >
                  {d.label}
                </button>
              </DelayedTooltip>
            ))}
          </div>
        </div>

        {/* Quick Army Scale */}
        <div style={{ width: isMobile ? '100%' : undefined }}>
          <div className="font-heading" style={labelStyle}>
            Army Scale
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(3, minmax(0, 1fr))' : 'repeat(3, 102px)', gap: 6 }}>
            {PRESET_OPTIONS.map((p) => (
              <DelayedTooltip key={p.id} content={p.desc}>
                <button
                  className={`hmm-btn hmm-btn-sm ${preset === p.id ? 'hmm-btn-gold' : ''}`}
                  style={{ width: '100%' }}
                  onClick={() => handlePresetClick(p.id)}
                >
                  {p.label}
                </button>
              </DelayedTooltip>
            ))}
          </div>
        </div>
      </div>

      {/* Main Side-by-Side Loadout Grid */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          overflowY: isMobile ? 'visible' : 'auto',
          padding: isMobile ? '10px 10px' : '14px 18px',
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(490px, 1fr))',
          gap: isMobile ? 12 : 16,
          alignItems: 'start',
        }}
      >
        {renderSideColumn('player')}
        {renderSideColumn('enemy')}
      </div>
      </div>

      {/* Bottom Launch Bar */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 16,
          background: 'rgba(18, 12, 7, 0.92)',
          borderTop: '1.5px solid rgba(154, 116, 32, 0.55)',
          padding: '0 20px',
        }}
      >
        {!canFight && (
          <span style={{ color: '#fca5a5', fontSize: 15 }}>
            Both sides need at least 1 unit stack to fight!
          </span>
        )}
        <button
          className="hmm-btn hmm-btn-gold"
          disabled={!canFight}
          style={{ width: 260, height: 50, fontSize: 22 }}
          onClick={onStartBattle}
        >
          Fight Battle
        </button>
      </div>

      {/* ================= SUB-PICKER MODALS ================= */}

      {/* Hero Picker Modal (all 32 heroes grouped cleanly by Kingdom!) */}
      {picker?.kind === 'hero' && (
        <div className="modal-backdrop" onClick={() => setPicker(null)}>
          <div
            className="hmm-panel"
            style={{ width: 'min(1080px, 96vw)', maxHeight: '88vh', overflowY: 'auto', padding: 20 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 className="font-heading" style={{ margin: 0, fontSize: 22, color: '#fde047' }}>
                Select Hero ({picker.side === 'player' ? 'Your Forces' : 'Enemy Forces'})
              </h3>
              <button className="hmm-btn hmm-btn-sm" style={{ width: 86 }} onClick={() => setPicker(null)}>
                Close
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 14 }}>
              {FACTION_LIST.map((fid: FactionId) => (
                <div key={fid} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div
                    className="font-heading"
                    style={{
                      fontSize: 16,
                      color: '#fde047',
                      borderBottom: '1px solid rgba(154, 116, 32, 0.45)',
                      paddingBottom: 4,
                    }}
                  >
                    {FACTIONS[fid].name}
                  </div>
                  {FACTIONS[fid].heroTemplates.map((h) => {
                    const active = config[picker.side].heroTemplateId === h.id;
                    return (
                      <DelayedTooltip
                        key={h.id}
                        content={
                          <div>
                            <div className="font-heading" style={{ color: '#fde047', fontSize: 16 }}>
                              {h.name} — {h.title}
                            </div>
                            <div style={{ color: '#fde68a', marginTop: 4 }}>
                              <strong>{h.specialty.name}:</strong> {h.specialty.description}
                            </div>
                          </div>
                        }
                      >
                        <button
                          className={`hmm-btn hmm-btn-sm ${active ? 'hmm-btn-gold' : ''}`}
                          style={{
                            width: '100%',
                            justifyContent: 'flex-start',
                            gap: 10,
                            padding: '5px 8px',
                            height: 56,
                          }}
                          onClick={() => handleHeroChange(picker.side, h.id)}
                        >
                          <img
                            src={h.portrait}
                            alt={h.name}
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 6,
                              border: '1.5px solid #9a7420',
                              objectFit: 'cover',
                              flexShrink: 0,
                            }}
                          />
                          <div style={{ textAlign: 'left', lineHeight: 1.2, minWidth: 0 }}>
                            <div style={{ fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {h.name}
                            </div>
                            <div
                              style={{
                                fontSize: 12,
                                color: '#d8c5a0',
                                fontFamily: 'Crimson Pro, serif',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {h.specialty.name}
                            </div>
                          </div>
                        </button>
                      </DelayedTooltip>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Unit Picker Modal */}
      {picker?.kind === 'unit' && (
        <div className="modal-backdrop" onClick={() => setPicker(null)}>
          <div
            className="hmm-panel"
            style={{ width: 'min(980px, 96vw)', maxHeight: '88vh', overflowY: 'auto', padding: 20 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 className="font-heading" style={{ margin: 0, fontSize: 22, color: '#fde047' }}>
                Choose Creature (Slot {picker.slotIdx + 1})
              </h3>
              <button className="hmm-btn hmm-btn-sm" style={{ width: 86 }} onClick={() => setPicker(null)}>
                Close
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
              {FACTION_LIST.map((fid: FactionId) => (
                <div key={fid} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div
                    className="font-heading"
                    style={{
                      fontSize: 16,
                      color: '#fde047',
                      borderBottom: '1px solid rgba(154, 116, 32, 0.45)',
                      paddingBottom: 4,
                    }}
                  >
                    {FACTIONS[fid].name}
                  </div>
                  {getFactionAllUnits(fid).map((u) => {
                    const upgLv = u.upgradeLevel ?? 0;
                    return (
                      <DelayedTooltip key={u.id} content={<UnitTooltipContent unitId={u.id} />}>
                        <button
                          className="hmm-btn hmm-btn-sm"
                          style={{
                            width: '100%',
                            justifyContent: 'flex-start',
                            gap: 10,
                            padding: '5px 10px',
                            height: 54,
                            borderColor: upgLv > 0 ? '#d4a63a' : undefined,
                          }}
                          onClick={() => handleSetUnit(picker.side, picker.slotIdx, u.id)}
                        >
                          <img src={u.sprite} alt={u.name} style={{ width: 42, height: 42, objectFit: 'contain' }} />
                          <div style={{ textAlign: 'left', lineHeight: 1.2 }}>
                            <div style={{ fontSize: 15, color: upgLv > 0 ? '#fde047' : undefined }}>
                              {u.name}
                            </div>
                            <div style={{ fontSize: 12, color: '#c2b08e', fontFamily: 'Crimson Pro, serif' }}>
                              T{u.tier}{upgLv === 1 ? '+' : upgLv === 2 ? '++' : ''} · HP {u.hp} · {u.minDmg}–{u.maxDmg} · Spd {u.speed}
                            </div>
                          </div>
                        </button>
                      </DelayedTooltip>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Artifact Picker Modal */}
      {picker?.kind === 'artifact' && (
        <div className="modal-backdrop" onClick={() => setPicker(null)}>
          <div
            className="hmm-panel"
            style={{ width: 'min(540px, 94vw)', maxHeight: '82vh', overflowY: 'auto', padding: 20 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 className="font-heading" style={{ margin: 0, fontSize: 21, color: '#fde047' }}>
                Equip {ARTIFACT_SLOT_META.find((s) => s.slot === picker.slot)?.label}
              </h3>
              <button className="hmm-btn hmm-btn-sm" style={{ width: 86 }} onClick={() => setPicker(null)}>
                Close
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                className={`hmm-btn hmm-btn-sm ${!config[picker.side].artifacts[picker.slot] ? 'hmm-btn-gold' : ''}`}
                style={{ width: '100%', height: 44 }}
                onClick={() => handleEquipArtifact(picker.side, picker.slot, null)}
              >
                None (Unequip Slot)
              </button>

              {ALL_ARTIFACT_IDS.filter((id) => ARTIFACTS[id].slot === picker.slot).map((id) => {
                const art = ARTIFACTS[id];
                const equipped = config[picker.side].artifacts[picker.slot] === id;
                return (
                  <button
                    key={id}
                    className={`hmm-btn ${equipped ? 'hmm-btn-gold' : ''}`}
                    style={{
                      width: '100%',
                      justifyContent: 'flex-start',
                      gap: 12,
                      padding: '8px 12px',
                      height: 'auto',
                    }}
                    onClick={() => handleEquipArtifact(picker.side, picker.slot, id)}
                  >
                    <img src={art.sprite} alt={art.name} style={{ width: 44, height: 44, objectFit: 'contain' }} />
                    <div style={{ textAlign: 'left' }}>
                      <div style={{ fontSize: 16 }}>{art.name}</div>
                      <div style={{ fontSize: 13, color: '#86efac', fontFamily: 'Crimson Pro, serif' }}>
                        {art.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Spells & Combat Skills Modal */}
      {picker?.kind === 'magic' && (
        <div className="modal-backdrop" onClick={() => setPicker(null)}>
          <div
            className="hmm-panel"
            style={{ width: 'min(740px, 95vw)', maxHeight: '88vh', overflowY: 'auto', padding: 20 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 className="font-heading" style={{ margin: 0, fontSize: 22, color: '#fde047' }}>
                Spells &amp; Combat Skills ({picker.side === 'player' ? 'Your Hero' : 'Enemy Hero'})
              </h3>
              <button className="hmm-btn hmm-btn-sm" style={{ width: 86 }} onClick={() => setPicker(null)}>
                Done
              </button>
            </div>

            {/* Spells */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span className="font-heading" style={{ fontSize: 16, color: '#93c5fd' }}>
                  Spellbook ({config[picker.side].spells.length}/{COMBAT_SPELL_IDS.length})
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="hmm-btn hmm-btn-sm"
                    style={{ width: 92, fontSize: 12 }}
                    onClick={() => updateSide(picker.side, (p) => ({ ...p, spells: [...COMBAT_SPELL_IDS] }))}
                  >
                    All Spells
                  </button>
                  <button
                    className="hmm-btn hmm-btn-sm"
                    style={{ width: 92, fontSize: 12 }}
                    onClick={() => updateSide(picker.side, (p) => ({ ...p, spells: [] }))}
                  >
                    No Spells
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(156px, 1fr))', gap: 7 }}>
                {COMBAT_SPELL_IDS.map((sid) => {
                  const sp = SPELLS[sid];
                  const active = config[picker.side].spells.includes(sid);
                  return (
                    <DelayedTooltip
                      key={sid}
                      content={`${sp.name} (Lv.${sp.level} · ${sp.manaCost} Mana): ${sp.description}`}
                    >
                      <button
                        className={`hmm-btn hmm-btn-sm ${active ? 'hmm-btn-gold' : ''}`}
                        style={{ width: '100%', height: 42, fontSize: 14 }}
                        onClick={() => handleToggleSpell(picker.side, sid)}
                      >
                        {sp.name} ({sp.manaCost})
                      </button>
                    </DelayedTooltip>
                  );
                })}
              </div>
            </div>

            {/* Combat Secondary Skills */}
            <div>
              <div className="font-heading" style={{ fontSize: 16, color: '#86efac', marginBottom: 8 }}>
                Combat Skills (Click to cycle: None → Basic → Advanced → Expert)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))', gap: 7 }}>
                {COMBAT_SKILL_IDS.map((skId) => {
                  const sk = SECONDARY_SKILLS[skId];
                  const lv = config[picker.side].skills[skId] ?? 0;
                  return (
                    <DelayedTooltip
                      key={skId}
                      content={
                        <div>
                          <div className="font-heading" style={{ color: '#fde047', fontSize: 15 }}>
                            {sk.name}
                          </div>
                          <div>Basic: {sk.descriptions[0]}</div>
                          <div>Advanced: {sk.descriptions[1]}</div>
                          <div>Expert: {sk.descriptions[2]}</div>
                        </div>
                      }
                    >
                      <button
                        className={`hmm-btn hmm-btn-sm ${lv > 0 ? 'hmm-btn-gold' : ''}`}
                        style={{ width: '100%', height: 44, fontSize: 14 }}
                        onClick={() => handleCycleSkill(picker.side, skId)}
                      >
                        {sk.name}: {lv > 0 ? SKILL_RANK_NAMES[lv as SkillLevel] : 'None'}
                      </button>
                    </DelayedTooltip>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
