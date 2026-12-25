import React, { useMemo, useState } from 'react';
import { ALL_ARTIFACT_IDS, ARTIFACTS } from '../engine/data/artifacts';
import { FACTIONS, FACTION_LIST, getTownBuildings } from '../engine/data/factions';
import { ALL_SKILL_IDS, SECONDARY_SKILLS } from '../engine/data/skills';
import { ALL_SPELL_IDS, SPELLS } from '../engine/data/spells';
import { ALL_UNIT_IDS, FACTION_UNITS, getUnitUpgradeChain, TRAIT_LABELS, UNITS } from '../engine/data/units';
import { RESOURCE_META } from '../engine/helpers';
import { BuildingId, FactionId, ResourceType } from '../engine/types';
import { DelayedTooltip } from './DelayedTooltip';
import { getTownBuildingSprite, getVisibleTownBuildings, TOWN_EMPTY_BACKDROPS } from './townLayouts';
import { useMobileLayout } from './useMobile';

type CodexTab = 'creatures' | 'compare' | 'factions' | 'spells' | 'skills' | 'artifacts' | 'guide';
type SortKey = 'tier' | 'attack' | 'defense' | 'hp' | 'speed' | 'gold' | 'growth';

interface EncyclopediaModalProps {
  onClose: () => void;
}

export const EncyclopediaModal: React.FC<EncyclopediaModalProps> = ({ onClose }) => {
  const { isMobile } = useMobileLayout();
  const [tab, setTab] = useState<CodexTab>('creatures');
  const [factionFilter, setFactionFilter] = useState<FactionId | 'all'>('all');
  const [sortBy, setSortBy] = useState<SortKey>('tier');
  const [rarityFilter, setRarityFilter] = useState<'all' | 'minor' | 'major' | 'relic'>('all');
  const [selectedFactionInfo, setSelectedFactionInfo] = useState<FactionId>('knight');
  const [compareFactions, setCompareFactions] = useState<FactionId[]>([...FACTION_LIST]);
  const [compareMaxUpgraded, setCompareMaxUpgraded] = useState(false);
  const [compareTierVariant, setCompareTierVariant] = useState<Record<string, number>>({});

  const toggleCompareFaction = (fid: FactionId) => {
    setCompareFactions((prev) => {
      if (prev.includes(fid)) {
        if (prev.length <= 1) return prev; // Keep at least 1 faction selected
        return prev.filter((f) => f !== fid);
      }
      // Preserve canonical FACTION_LIST column order
      return FACTION_LIST.filter((f) => f === fid || prev.includes(f));
    });
  };

  const filteredUnits = useMemo(() => {
    const list = ALL_UNIT_IDS.map((id) => UNITS[id]).filter(
      (u) => factionFilter === 'all' || u.faction === factionFilter
    );
    return list.sort((a, b) => {
      if (sortBy === 'tier') {
        if (a.faction !== b.faction && factionFilter === 'all') {
          return FACTION_LIST.indexOf(a.faction) - FACTION_LIST.indexOf(b.faction);
        }
        if (a.tier !== b.tier) return a.tier - b.tier;
        return (a.upgradeLevel ?? 0) - (b.upgradeLevel ?? 0);
      }
      if (sortBy === 'gold') return b.cost.gold - a.cost.gold;
      return b[sortBy] - a[sortBy];
    });
  }, [factionFilter, sortBy]);

  const filteredArtifacts = useMemo(() => {
    const order = { relic: 0, major: 1, minor: 2 };
    return ALL_ARTIFACT_IDS.map((id) => ARTIFACTS[id])
      .filter((a) => rarityFilter === 'all' || a.rarity === rarityFilter)
      .sort((a, b) => order[a.rarity] - order[b.rarity] || a.name.localeCompare(b.name));
  }, [rarityFilter]);

  return (
    <div className="modal-backdrop" style={{ zIndex: 90 }} onClick={onClose}>
      <div
        className="hmm-panel"
        style={{
          width: isMobile ? '98vw' : 'min(1320px, 97vw)',
          height: isMobile ? '94dvh' : 'min(93vh, 920px)',
          padding: isMobile ? 12 : 24,
          display: 'grid',
          gridTemplateRows: 'auto auto 1fr',
          gap: isMobile ? 10 : 16,
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <h2 className="font-display" style={{ margin: 0, fontSize: isMobile ? 20 : 32, color: '#fde047' }}>
              Royal Codex &amp; Bestiary
            </h2>
            {!isMobile && (
              <div style={{ fontSize: 19, color: '#d8c5a0', marginTop: 2 }}>
                Creatures, kingdoms, spells, hero skills, artifacts, and rules of the realm
              </div>
            )}
          </div>
          <button
            className="hmm-btn hmm-btn-gold"
            style={{ fontSize: isMobile ? 14 : 18, padding: isMobile ? '6px 14px' : '10px 22px', flexShrink: 0 }}
            onClick={onClose}
          >
            Close
          </button>
        </div>

        {/* Section Tabs — equal width on desktop, horizontally scrollable on mobile */}
        <div
          className={isMobile ? 'codex-tabs-mobile' : undefined}
          style={
            isMobile
              ? {
                  display: 'flex',
                  gap: 6,
                  overflowX: 'auto',
                  borderBottom: '2px solid #7d5d24',
                  paddingBottom: 8,
                  WebkitOverflowScrolling: 'touch',
                }
              : {
                  display: 'grid',
                  gridTemplateColumns: 'repeat(7, 1fr)',
                  gap: 8,
                  borderBottom: '2px solid #7d5d24',
                  paddingBottom: 12,
                }
          }
        >
          {(
            [
              ['creatures', 'Creatures'],
              ['compare', 'Compare'],
              ['factions', 'Kingdoms'],
              ['spells', 'Spells'],
              ['skills', 'Skills'],
              ['artifacts', `Artifacts (${ALL_ARTIFACT_IDS.length})`],
              ['guide', 'Guide'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              className={`hmm-btn ${tab === id ? 'hmm-btn-gold' : ''}`}
              style={
                isMobile
                  ? { fontSize: 13, padding: '6px 11px', flexShrink: 0, whiteSpace: 'nowrap' }
                  : { fontSize: 17, padding: '9px 8px', width: '100%', whiteSpace: 'nowrap' }
              }
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="custom-scroll" style={{ overflowY: 'auto', overflowX: 'hidden', paddingRight: isMobile ? 2 : 8 }}>
          {/* ================= CREATURES BESTIARY ================= */}
          {tab === 'creatures' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 12 : 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: isMobile ? 8 : 10 }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? 'repeat(5, minmax(0, 1fr))' : 'repeat(5, 134px)',
                    gap: isMobile ? 4 : 8,
                    width: isMobile ? '100%' : undefined,
                  }}
                >
                  <button
                    className={`hmm-btn ${factionFilter === 'all' ? 'hmm-btn-gold' : ''}`}
                    style={{
                      fontSize: isMobile ? 12 : 17,
                      padding: isMobile ? '6px 2px' : '7px 8px',
                      width: '100%',
                    }}
                    onClick={() => setFactionFilter('all')}
                  >
                    All
                  </button>
                  {FACTION_LIST.map((fid) => (
                    <button
                      key={fid}
                      className={`hmm-btn ${factionFilter === fid ? 'hmm-btn-gold' : ''}`}
                      style={{
                        fontSize: isMobile ? 12 : 17,
                        padding: isMobile ? '6px 2px' : '7px 8px',
                        width: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                      onClick={() => setFactionFilter(fid)}
                    >
                      {FACTIONS[fid].name}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: isMobile ? 14 : 19, color: '#e5d6b8' }}>
                  <span>Sort by:</span>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortKey)}
                    style={{
                      padding: isMobile ? '5px 10px' : '7px 14px',
                      borderRadius: 5,
                      border: '1.5px solid #8a6626',
                      background: '#160f0a',
                      color: '#fef3c7',
                      fontFamily: 'inherit',
                      fontSize: isMobile ? 14 : 19,
                    }}
                  >
                    <option value="tier">Faction &amp; Tier</option>
                    <option value="attack">Attack (High-Low)</option>
                    <option value="defense">Defense (High-Low)</option>
                    <option value="hp">Hit Points (High-Low)</option>
                    <option value="speed">Speed (Fast-Slow)</option>
                    <option value="gold">Gold Cost (High-Low)</option>
                    <option value="growth">Weekly Growth (High-Low)</option>
                  </select>
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))',
                  gap: isMobile ? 14 : '30px 48px',
                  padding: isMobile ? '2px 0' : '6px 4px',
                }}
              >
                {filteredUnits.map((u) => {
                  const fac = FACTIONS[u.faction];
                  return (
                    <div
                      key={u.id}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: isMobile ? '64px 1fr' : '112px 1fr',
                        gap: isMobile ? 10 : 18,
                        alignItems: 'start',
                        paddingBottom: isMobile ? 14 : 24,
                        borderBottom: '1px solid rgba(138, 102, 38, 0.35)',
                      }}
                    >
                      <div
                        style={{
                          width: isMobile ? 64 : 112,
                          height: isMobile ? 64 : 112,
                          borderRadius: 8,
                          background: 'radial-gradient(circle, rgba(64,45,25,0.68) 0%, rgba(15,10,7,0.92) 100%)',
                          border: `2px solid ${fac.color}cc`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <img
                          src={u.sprite}
                          alt={u.name}
                          style={{ width: isMobile ? 56 : 100, height: isMobile ? 56 : 100, objectFit: 'contain' }}
                        />
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 4 : 6, minWidth: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                          <div>
                            <span className="font-heading" style={{ fontSize: isMobile ? 16 : 24, color: '#fde047', fontWeight: 700 }}>
                              {u.name}
                            </span>
                            <span style={{ fontSize: isMobile ? 12.5 : 18, color: fac.accentColor, marginLeft: 7, fontWeight: 600 }}>
                              {fac.name} · T{u.tier}
                              {(u.upgradeLevel ?? 0) > 0
                                ? ` · ${u.upgradeLevel === 2 ? 'Elite' : 'Upg'}`
                                : ''}
                            </span>
                          </div>
                          <span style={{ fontSize: isMobile ? 13 : 18, color: '#facc15', fontWeight: 700 }}>
                            {Object.entries(u.cost)
                              .map(([k, v]) => `${v} ${RESOURCE_META[k as ResourceType].label}`)
                              .join(', ')}
                          </span>
                        </div>

                        {/* Open Stat Grid */}
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(3, 1fr)',
                            gap: isMobile ? '2px 8px' : '4px 14px',
                            fontSize: isMobile ? 13 : 19,
                            padding: '2px 0',
                          }}
                        >
                          <div>
                            <span style={{ color: '#c2b08e' }}>{isMobile ? 'Atk ' : 'Attack: '}</span>
                            <strong>{u.attack}</strong>
                          </div>
                          <div>
                            <span style={{ color: '#c2b08e' }}>{isMobile ? 'Def ' : 'Defense: '}</span>
                            <strong>{u.defense}</strong>
                          </div>
                          <div>
                            <span style={{ color: '#c2b08e' }}>{isMobile ? 'Dmg ' : 'Damage: '}</span>
                            <strong>
                              {u.minDmg}–{u.maxDmg}
                            </strong>
                          </div>
                          <div>
                            <span style={{ color: '#c2b08e' }}>{isMobile ? 'HP ' : 'Health: '}</span>
                            <strong>{u.hp}</strong>
                          </div>
                          <div>
                            <span style={{ color: '#c2b08e' }}>{isMobile ? 'Spd ' : 'Speed: '}</span>
                            <strong>{u.speed}</strong>
                          </div>
                          <div>
                            <span style={{ color: '#c2b08e' }}>{isMobile ? 'Grw ' : 'Growth: '}</span>
                            <strong>+{u.growth}/wk</strong>
                          </div>
                        </div>

                        {u.shots > 0 && (
                          <div style={{ fontSize: isMobile ? 12.5 : 18, color: '#93c5fd', fontWeight: 600 }}>
                            Ranged Ammo: {u.shots} shots
                          </div>
                        )}

                        {u.traits.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 2 }}>
                            {u.traits.map((tr) => (
                              <div key={tr} style={{ fontSize: isMobile ? 13 : 18, lineHeight: 1.35 }}>
                                <strong style={{ color: '#86efac' }}>{TRAIT_LABELS[tr].name}:</strong>{' '}
                                <span style={{ color: '#f5ead6' }}>{TRAIT_LABELS[tr].desc}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= SIDE-BY-SIDE FACTION COMPARISON ================= */}
          {tab === 'compare' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 10 : 14 }}>
              {/* Faction Toggle Controls */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: isMobile ? 6 : 10 }}>
                <div
                  style={
                    isMobile
                      ? {
                          display: 'grid',
                          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                          gap: 5,
                          width: '100%',
                        }
                      : { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }
                  }
                >
                  {!isMobile && (
                    <span style={{ fontSize: 18, color: '#d8c5a0', marginRight: 4 }}>Compare Kingdoms:</span>
                  )}
                  {FACTION_LIST.map((fid) => {
                    const active = compareFactions.includes(fid);
                    const f = FACTIONS[fid];
                    return (
                      <button
                        key={fid}
                        className={`hmm-btn ${active ? 'hmm-btn-gold' : ''}`}
                        style={
                          isMobile
                            ? {
                                width: '100%',
                                height: 34,
                                fontSize: 11.5,
                                gap: 4,
                                padding: '3px 4px',
                                opacity: active ? 1 : 0.6,
                              }
                            : {
                                width: 146,
                                height: 44,
                                fontSize: 16,
                                gap: 8,
                                padding: '4px 10px',
                                opacity: active ? 1 : 0.65,
                              }
                        }
                        onClick={() => toggleCompareFaction(fid)}
                      >
                        <img
                          src={f.castleSprite}
                          alt={f.name}
                          style={{
                            width: isMobile ? 18 : 26,
                            height: isMobile ? 18 : 26,
                            objectFit: 'contain',
                            flexShrink: 0,
                          }}
                        />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {f.name}
                        </span>
                      </button>
                    );
                  })}
                  {!isMobile && compareFactions.length < FACTION_LIST.length && (
                    <button
                      className="hmm-btn hmm-btn-sm"
                      style={{ width: 92, height: 44, fontSize: 15 }}
                      onClick={() => setCompareFactions([...FACTION_LIST])}
                    >
                      All 4
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 6, width: isMobile ? '100%' : undefined }}>
                  {isMobile && compareFactions.length < FACTION_LIST.length && (
                    <button
                      className="hmm-btn hmm-btn-sm"
                      style={{ flex: 1, height: 34, fontSize: 12.5, padding: '4px 8px' }}
                      onClick={() => setCompareFactions([...FACTION_LIST])}
                    >
                      Show All 4
                    </button>
                  )}
                  <button
                    className={`hmm-btn hmm-btn-sm ${compareMaxUpgraded ? 'hmm-btn-gold' : ''}`}
                    style={
                      isMobile
                        ? { flex: 1, height: 34, fontSize: 12.5, padding: '4px 8px', whiteSpace: 'nowrap' }
                        : { width: 160, height: 44, fontSize: 16, whiteSpace: 'nowrap' }
                    }
                    onClick={() => {
                      setCompareMaxUpgraded((prev) => !prev);
                      setCompareTierVariant({});
                    }}
                  >
                    {compareMaxUpgraded ? 'Downgrade All' : 'Upgrade All'}
                  </button>
                </div>
              </div>

              {/* Sticky Column Header + Tier 1–6 Rows (Desktop 4-col table; Mobile zero-scroll 2-col cards per tier!) */}
              {isMobile ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {([1, 2, 3, 4, 5, 6] as const).map((tier) => {
                    const rowEntries = compareFactions.map((fid) => {
                      const baseId = FACTION_UNITS[fid][tier - 1];
                      const chain = getUnitUpgradeChain(baseId);
                      const cellKey = `${fid}_${tier}`;
                      const defaultIdx = compareMaxUpgraded ? chain.length - 1 : 0;
                      const chosenIdx = Math.min(chain.length - 1, compareTierVariant[cellKey] ?? defaultIdx);
                      return { cellKey, chain, chosenIdx, unit: chain[chosenIdx] };
                    });
                    const rowUnits = rowEntries.map((e) => e.unit);
                    const multi = rowUnits.length > 1;
                    const maxAtk = Math.max(...rowUnits.map((u) => u.attack));
                    const maxDef = Math.max(...rowUnits.map((u) => u.defense));
                    const maxAvgDmg = Math.max(...rowUnits.map((u) => (u.minDmg + u.maxDmg) / 2));
                    const maxHp = Math.max(...rowUnits.map((u) => u.hp));
                    const maxSpd = Math.max(...rowUnits.map((u) => u.speed));
                    const maxGrw = Math.max(...rowUnits.map((u) => u.growth));
                    const minGold = Math.min(...rowUnits.map((u) => u.cost.gold));

                    return (
                      <div key={tier} style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                        <div
                          className="font-heading"
                          style={{
                            padding: '4px 10px',
                            borderRadius: 5,
                            background: 'linear-gradient(90deg, rgba(138, 102, 38, 0.35), rgba(32, 22, 13, 0.85))',
                            borderLeft: '3px solid #eab308',
                            color: '#fde047',
                            fontSize: 13.5,
                            fontWeight: 700,
                            letterSpacing: '0.06em',
                          }}
                        >
                          TIER {tier}
                        </div>

                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: compareFactions.length === 1 ? '1fr' : 'repeat(2, minmax(0, 1fr))',
                            gap: 7,
                          }}
                        >
                          {rowEntries.map(({ cellKey, chain, chosenIdx, unit: u }) => {
                            const fac = FACTIONS[u.faction];
                            const avgDmg = (u.minDmg + u.maxDmg) / 2;
                            const hi = (cond: boolean) => (multi && cond ? '#86efac' : '#f8fafc');
                            return (
                              <div
                                key={u.id}
                                style={{
                                  padding: '7px 8px',
                                  borderRadius: 6,
                                  background: 'rgba(18, 12, 8, 0.88)',
                                  border: `1px solid ${fac.color}99`,
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 6,
                                  minWidth: 0,
                                }}
                              >
                                {/* Faction Crest Row + Upgrade Toggle */}
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                                    <img
                                      src={fac.castleSprite}
                                      alt={fac.name}
                                      style={{ width: 15, height: 15, objectFit: 'contain', flexShrink: 0 }}
                                    />
                                    <span style={{ fontSize: 11, color: fac.accentColor, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {fac.name}
                                    </span>
                                  </div>
                                  {chain.length > 1 && (() => {
                                    const nextIdx = (chosenIdx + 1) % chain.length;
                                    const isDowngrade = nextIdx === 0;
                                    return (
                                      <button
                                        className="hmm-btn hmm-btn-sm"
                                        aria-label={`Switch to ${chain[nextIdx].name}`}
                                        style={{
                                          width: 22,
                                          height: 20,
                                          padding: 0,
                                          fontSize: 10,
                                          flexShrink: 0,
                                          lineHeight: 1,
                                        }}
                                        onClick={() =>
                                          setCompareTierVariant((prev) => ({
                                            ...prev,
                                            [cellKey]: nextIdx,
                                          }))
                                        }
                                      >
                                        {isDowngrade ? '▼' : '▲'}
                                      </button>
                                    );
                                  })()}
                                </div>

                                {/* Sprite + Name + Cost */}
                                <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                                  <div
                                    style={{
                                      width: 40,
                                      height: 40,
                                      flexShrink: 0,
                                      borderRadius: 5,
                                      background: 'radial-gradient(circle, rgba(64,45,25,0.68) 0%, rgba(15,10,7,0.92) 100%)',
                                      border: `1px solid ${fac.color}99`,
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                    }}
                                  >
                                    <img src={u.sprite} alt={u.name} style={{ width: 35, height: 35, objectFit: 'contain' }} />
                                  </div>
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div
                                      className="font-heading"
                                      style={{
                                        fontSize: 13,
                                        color: '#fde047',
                                        fontWeight: 700,
                                        lineHeight: 1.15,
                                        wordBreak: 'break-word',
                                      }}
                                    >
                                      {u.name}
                                    </div>
                                    <div
                                      style={{
                                        fontSize: 11.5,
                                        color: multi && u.cost.gold === minGold ? '#86efac' : '#facc15',
                                        fontWeight: 700,
                                        marginTop: 1,
                                      }}
                                    >
                                      {Object.entries(u.cost)
                                        .map(([k, v]) => `${v}${k === 'gold' ? 'g' : ` ${RESOURCE_META[k as ResourceType].label}`}`)
                                        .join(' + ')}
                                    </div>
                                  </div>
                                </div>

                                {/* Compact 3×2 Stat Grid */}
                                <div
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                                    gap: '2px 4px',
                                    fontSize: 11.5,
                                    borderTop: '1px solid rgba(138, 102, 38, 0.3)',
                                    paddingTop: 4,
                                  }}
                                >
                                  <div>
                                    <span style={{ color: '#c2b08e' }}>Atk </span>
                                    <strong style={{ color: hi(u.attack === maxAtk) }}>{u.attack}</strong>
                                  </div>
                                  <div>
                                    <span style={{ color: '#c2b08e' }}>Def </span>
                                    <strong style={{ color: hi(u.defense === maxDef) }}>{u.defense}</strong>
                                  </div>
                                  <div>
                                    <span style={{ color: '#c2b08e' }}>HP </span>
                                    <strong style={{ color: hi(u.hp === maxHp) }}>{u.hp}</strong>
                                  </div>
                                  <div style={{ gridColumn: 'span 2' }}>
                                    <span style={{ color: '#c2b08e' }}>Dmg </span>
                                    <strong style={{ color: hi(avgDmg === maxAvgDmg) }}>
                                      {u.minDmg}–{u.maxDmg}
                                    </strong>
                                  </div>
                                  <div>
                                    <span style={{ color: '#c2b08e' }}>Spd </span>
                                    <strong style={{ color: hi(u.speed === maxSpd) }}>{u.speed}</strong>
                                  </div>
                                  <div style={{ gridColumn: 'span 3' }}>
                                    <span style={{ color: '#c2b08e' }}>Growth </span>
                                    <strong style={{ color: hi(u.growth === maxGrw) }}>+{u.growth}/wk</strong>
                                  </div>
                                </div>

                                {/* Compact Trait & Ammo Pills */}
                                {(u.shots > 0 || u.traits.length > 0) && (
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                                    {u.shots > 0 && (
                                      <span
                                        style={{
                                          fontSize: 10.5,
                                          padding: '1px 5px',
                                          borderRadius: 3,
                                          background: 'rgba(30, 58, 138, 0.5)',
                                          border: '1px solid rgba(96, 165, 250, 0.5)',
                                          color: '#bfdbfe',
                                          fontWeight: 600,
                                        }}
                                      >
                                        {u.shots} Shots
                                      </span>
                                    )}
                                    {u.traits.map((tr) => (
                                      <DelayedTooltip key={tr} content={TRAIT_LABELS[tr].desc}>
                                        <span
                                          style={{
                                            fontSize: 10.5,
                                            padding: '1px 5px',
                                            borderRadius: 3,
                                            background: 'rgba(20, 83, 45, 0.45)',
                                            border: '1px solid rgba(74, 222, 128, 0.4)',
                                            color: '#bbf7d0',
                                            fontWeight: 600,
                                          }}
                                        >
                                          {TRAIT_LABELS[tr].name}
                                        </span>
                                      </DelayedTooltip>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
                {/* Column Header Row */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `64px repeat(${compareFactions.length}, minmax(0, 1fr))`,
                    gap: 24,
                    position: 'sticky',
                    top: 0,
                    zIndex: 5,
                    background: '#1a120b',
                    padding: '6px 0',
                    borderBottom: '2px solid #8a6626',
                  }}
                >
                  <div
                    className="font-heading"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 15,
                      color: '#c2b08e',
                    }}
                  >
                    TIER
                  </div>
                  {compareFactions.map((fid) => {
                    const f = FACTIONS[fid];
                    return (
                      <div
                        key={fid}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 10,
                          padding: '6px 10px',
                          borderRadius: 7,
                          background: 'rgba(30, 20, 12, 0.92)',
                          border: `2px solid ${f.color}bb`,
                        }}
                      >
                        <img src={f.castleSprite} alt={f.name} style={{ width: 34, height: 34, objectFit: 'contain' }} />
                        <span className="font-heading" style={{ fontSize: 20, color: '#fde047' }}>
                          {f.name}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Tier 1 to 6 Comparison Rows */}
                {([1, 2, 3, 4, 5, 6] as const).map((tier) => {
                  const rowEntries = compareFactions.map((fid) => {
                    const baseId = FACTION_UNITS[fid][tier - 1];
                    const chain = getUnitUpgradeChain(baseId);
                    const cellKey = `${fid}_${tier}`;
                    const defaultIdx = compareMaxUpgraded ? chain.length - 1 : 0;
                    const chosenIdx = Math.min(chain.length - 1, compareTierVariant[cellKey] ?? defaultIdx);
                    return { cellKey, chain, chosenIdx, unit: chain[chosenIdx] };
                  });
                  const rowUnits = rowEntries.map((e) => e.unit);
                  const multi = rowUnits.length > 1;
                  const maxAtk = Math.max(...rowUnits.map((u) => u.attack));
                  const maxDef = Math.max(...rowUnits.map((u) => u.defense));
                  const maxAvgDmg = Math.max(...rowUnits.map((u) => (u.minDmg + u.maxDmg) / 2));
                  const maxHp = Math.max(...rowUnits.map((u) => u.hp));
                  const maxSpd = Math.max(...rowUnits.map((u) => u.speed));
                  const maxGrw = Math.max(...rowUnits.map((u) => u.growth));
                  const minGold = Math.min(...rowUnits.map((u) => u.cost.gold));

                  return (
                    <div
                      key={tier}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: `64px repeat(${compareFactions.length}, minmax(0, 1fr))`,
                        gap: 24,
                        alignItems: 'stretch',
                      }}
                    >
                      {/* Row Tier Badge */}
                      <div
                        className="font-heading"
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: 8,
                          background: 'rgba(32, 22, 13, 0.85)',
                          border: '1.5px solid #8a6626',
                          color: '#fde047',
                          fontSize: 20,
                          fontWeight: 700,
                        }}
                      >
                        T{tier}
                      </div>

                      {/* Faction Unit Cells */}
                      {rowEntries.map(({ cellKey, chain, chosenIdx, unit: u }) => {
                        const fac = FACTIONS[u.faction];
                        const avgDmg = (u.minDmg + u.maxDmg) / 2;
                        const hi = (cond: boolean) => (multi && cond ? '#86efac' : '#f8fafc');
                        const compact = compareFactions.length >= 4;

                        return (
                          <div
                            key={u.id}
                            style={{
                              padding: compact ? '12px 6px 20px' : '12px 10px 22px',
                              borderBottom: '1px solid rgba(138, 102, 38, 0.42)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 10,
                              minWidth: 0,
                            }}
                          >
                            {/* Unit Identity + Sprite */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                              <div
                                style={{
                                  width: compact ? 60 : 74,
                                  height: compact ? 60 : 74,
                                  flexShrink: 0,
                                  borderRadius: 7,
                                  background: 'radial-gradient(circle, rgba(64,45,25,0.68) 0%, rgba(15,10,7,0.92) 100%)',
                                  border: `1.5px solid ${fac.color}bb`,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <img
                                  src={u.sprite}
                                  alt={u.name}
                                  style={{
                                    width: compact ? 54 : 66,
                                    height: compact ? 54 : 66,
                                    objectFit: 'contain',
                                  }}
                                />
                              </div>

                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                                  <div
                                    className="font-heading"
                                    style={{
                                      fontSize: compact ? 18 : 21,
                                      color: '#fde047',
                                      fontWeight: 700,
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                    }}
                                  >
                                    {u.name}
                                  </div>
                                  {chain.length > 1 && (() => {
                                    const nextIdx = (chosenIdx + 1) % chain.length;
                                    const isDowngrade = nextIdx === 0;
                                    return (
                                      <DelayedTooltip
                                        content={`Switch to ${chain[nextIdx].name}`}
                                      >
                                        <button
                                          className="hmm-btn hmm-btn-sm"
                                          style={{
                                            width: 26,
                                            height: 24,
                                            padding: 0,
                                            fontSize: 11,
                                            flexShrink: 0,
                                            lineHeight: 1,
                                          }}
                                          onClick={() =>
                                            setCompareTierVariant((prev) => ({
                                              ...prev,
                                              [cellKey]: nextIdx,
                                            }))
                                          }
                                        >
                                          {isDowngrade ? '▼' : '▲'}
                                        </button>
                                      </DelayedTooltip>
                                    );
                                  })()}
                                </div>
                                <div
                                  style={{
                                    fontSize: compact ? 15 : 17,
                                    color: multi && u.cost.gold === minGold ? '#86efac' : '#facc15',
                                    fontWeight: 700,
                                    marginTop: 2,
                                  }}
                                >
                                  {Object.entries(u.cost)
                                    .map(([k, v]) => `${v} ${RESOURCE_META[k as ResourceType].label}`)
                                    .join(' + ')}
                                </div>
                              </div>
                            </div>

                            {/* Open Aligned Stat Grid */}
                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(3, 1fr)',
                                gap: '4px 8px',
                                fontSize: compact ? 16 : 18,
                                padding: '2px 0',
                              }}
                            >
                              <div>
                                <span style={{ color: '#c2b08e' }}>Atk </span>
                                <strong style={{ color: hi(u.attack === maxAtk) }}>{u.attack}</strong>
                              </div>
                              <div>
                                <span style={{ color: '#c2b08e' }}>Def </span>
                                <strong style={{ color: hi(u.defense === maxDef) }}>{u.defense}</strong>
                              </div>
                              <div>
                                <span style={{ color: '#c2b08e' }}>Dmg </span>
                                <strong style={{ color: hi(avgDmg === maxAvgDmg) }}>
                                  {u.minDmg}–{u.maxDmg}
                                </strong>
                              </div>
                              <div>
                                <span style={{ color: '#c2b08e' }}>HP </span>
                                <strong style={{ color: hi(u.hp === maxHp) }}>{u.hp}</strong>
                              </div>
                              <div>
                                <span style={{ color: '#c2b08e' }}>Spd </span>
                                <strong style={{ color: hi(u.speed === maxSpd) }}>{u.speed}</strong>
                              </div>
                              <div>
                                <span style={{ color: '#c2b08e' }}>Grw </span>
                                <strong style={{ color: hi(u.growth === maxGrw) }}>+{u.growth}</strong>
                              </div>
                            </div>

                            {/* Trait & Ammo Badges */}
                            {(u.shots > 0 || u.traits.length > 0) && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                {u.shots > 0 && (
                                  <span
                                    style={{
                                      fontSize: compact ? 13 : 14,
                                      padding: '2px 7px',
                                      borderRadius: 4,
                                      background: 'rgba(30, 58, 138, 0.5)',
                                      border: '1px solid rgba(96, 165, 250, 0.5)',
                                      color: '#bfdbfe',
                                      fontWeight: 600,
                                    }}
                                  >
                                    {u.shots} Shots
                                  </span>
                                )}
                                {u.traits.map((tr) => (
                                  <DelayedTooltip key={tr} content={TRAIT_LABELS[tr].desc}>
                                    <span
                                      style={{
                                        fontSize: compact ? 13 : 14,
                                        padding: '2px 7px',
                                        borderRadius: 4,
                                        background: 'rgba(20, 83, 45, 0.45)',
                                        border: '1px solid rgba(74, 222, 128, 0.4)',
                                        color: '#bbf7d0',
                                        fontWeight: 600,
                                      }}
                                    >
                                      {TRAIT_LABELS[tr].name}
                                    </span>
                                  </DelayedTooltip>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
              )}
            </div>
          )}

          {/* ================= FACTIONS & TOWN BUILDINGS ================= */}
          {tab === 'factions' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 12 : 16 }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isMobile ? 'repeat(4, minmax(0, 1fr))' : 'repeat(4, 150px)',
                  gap: isMobile ? 5 : 9,
                }}
              >
                {FACTION_LIST.map((fid) => (
                  <button
                    key={fid}
                    className={`hmm-btn ${selectedFactionInfo === fid ? 'hmm-btn-gold' : ''}`}
                    style={{
                      fontSize: isMobile ? 12 : 18,
                      padding: isMobile ? '6px 3px' : '8px 10px',
                      width: '100%',
                    }}
                    onClick={() => setSelectedFactionInfo(fid)}
                  >
                    {isMobile && fid === 'necromancer' ? 'Necro' : FACTIONS[fid].name}
                  </button>
                ))}
              </div>

              {(() => {
                const f = FACTIONS[selectedFactionInfo];
                const bDefs = getTownBuildings(selectedFactionInfo);
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 14 : 20 }}>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: isMobile ? '1fr' : '380px 1fr',
                        gap: isMobile ? 12 : 24,
                        paddingBottom: isMobile ? 12 : 18,
                        borderBottom: '1.5px solid rgba(138, 102, 38, 0.5)',
                      }}
                    >
                      <div
                        style={{
                          position: 'relative',
                          width: '100%',
                          aspectRatio: '16 / 9',
                          alignSelf: 'start',
                          borderRadius: 6,
                          border: '1.5px solid #8a6626',
                          overflow: 'hidden',
                          background: '#0d0906',
                        }}
                      >
                        <img
                          src={TOWN_EMPTY_BACKDROPS[selectedFactionInfo]}
                          alt={f.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                        {getVisibleTownBuildings(selectedFactionInfo, Object.keys(bDefs) as BuildingId[]).map(
                          ({ id, placement, sprite }) => (
                            <img
                              key={id}
                              src={sprite}
                              alt={bDefs[id].name}
                              draggable={false}
                              style={{
                                position: 'absolute',
                                left: `${(placement.x / 1280) * 100}%`,
                                top: `${(placement.y / 720) * 100}%`,
                                width: `${(placement.width / 1280) * 100}%`,
                                transform: 'translate(-50%, -100%)',
                                zIndex: Math.round(placement.y) + (placement.zOffset ?? 0),
                                pointerEvents: 'none',
                                filter: 'drop-shadow(0 2px 3px rgba(0, 0, 0, 0.55))',
                              }}
                            />
                          )
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 6 : 8 }}>
                        <h3 className="font-heading" style={{ margin: 0, color: '#fde047', fontSize: isMobile ? 19 : 27 }}>
                          {f.name} — {f.title}
                        </h3>
                        <p style={{ margin: 0, fontSize: isMobile ? 14 : 20, color: '#f5ead6', lineHeight: 1.4 }}>{f.description}</p>
                        <div style={{ fontSize: isMobile ? 13.5 : 19, color: '#e2e8f0', display: 'flex', gap: isMobile ? 10 : 20, flexWrap: 'wrap' }}>
                          <span>
                            <strong>Native Terrain:</strong> {f.nativeTerrain}
                          </span>
                          <span>
                            <strong>Starting Stats:</strong> Atk {f.startingStats.attack} / Def {f.startingStats.defense} /
                            Pwr {f.startingStats.spellPower} / Know {f.startingStats.knowledge}
                          </span>
                        </div>
                        <div style={{ fontSize: isMobile ? 13.5 : 19, color: '#93c5fd' }}>
                          <strong>Level-Up Odds:</strong> Attack {f.statWeights.attack}% · Defense{' '}
                          {f.statWeights.defense}% · Power {f.statWeights.spellPower}% · Knowledge{' '}
                          {f.statWeights.knowledge}%
                        </div>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))',
                            gap: isMobile ? 10 : '18px 36px',
                            marginTop: isMobile ? 8 : 14,
                          }}
                        >
                          {f.heroTemplates.map((h) => (
                            <DelayedTooltip
                              key={h.id}
                              content={
                                <div>
                                  <div className="font-heading" style={{ color: '#fde047', fontSize: 16, fontWeight: 700 }}>
                                    {h.name} — {h.specialty.name}
                                  </div>
                                  <div style={{ color: '#86efac', marginTop: 3 }}>{h.specialty.description}</div>
                                </div>
                              }
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: isMobile ? 10 : 12,
                                  minWidth: 0,
                                }}
                              >
                                <img
                                  src={h.portrait}
                                  alt={h.name}
                                  style={{
                                    width: isMobile ? 44 : 58,
                                    height: isMobile ? 44 : 58,
                                    borderRadius: 5,
                                    objectFit: 'cover',
                                    border: '1.5px solid #b58932',
                                    flexShrink: 0,
                                  }}
                                />
                                <div style={{ fontSize: isMobile ? 13 : 17, minWidth: 0 }}>
                                  <strong style={{ color: '#fde047', fontSize: isMobile ? 15 : 19 }}>{h.name}</strong>
                                  <div style={{ color: '#d8c5a0' }}>
                                    Skill: {h.startingSkill} · Spell: {SPELLS[h.startingSpell].name}
                                  </div>
                                </div>
                              </div>
                            </DelayedTooltip>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="font-heading" style={{ fontSize: isMobile ? 17 : 22, color: '#fde047' }}>
                      Town Construction Tree ({f.name})
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))',
                        gap: isMobile ? 12 : '28px 46px',
                        padding: isMobile ? '2px 0' : '4px 4px',
                      }}
                    >
                      {Object.values(bDefs).map((b) => (
                        <div
                          key={b.id}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: isMobile ? '58px 1fr' : '84px 1fr',
                            gap: isMobile ? 10 : 16,
                            alignItems: 'center',
                            paddingBottom: isMobile ? 12 : 22,
                            borderBottom: '1px solid rgba(138, 102, 38, 0.35)',
                          }}
                        >
                          <div
                            style={{
                              width: isMobile ? 58 : 84,
                              height: isMobile ? 58 : 84,
                              borderRadius: 7,
                              background: 'radial-gradient(circle, rgba(68,46,24,0.72) 0%, rgba(15,10,7,0.92) 100%)',
                              border: '1.5px solid #8c6724',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: 4,
                            }}
                          >
                            <img
                              src={getTownBuildingSprite(selectedFactionInfo, b.id)}
                              alt={b.name}
                              draggable={false}
                              style={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'contain',
                                filter: 'drop-shadow(0 3px 4px rgba(0,0,0,0.6))',
                              }}
                            />
                          </div>
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                              <strong className="font-heading" style={{ fontSize: isMobile ? 15 : 21, color: '#fde047' }}>
                                {b.name}
                              </strong>
                              <span style={{ fontSize: isMobile ? 12.5 : 17, color: '#facc15', fontWeight: 700 }}>
                                {Object.entries(b.cost)
                                  .map(([k, v]) => `${v} ${RESOURCE_META[k as ResourceType].label}`)
                                  .join(', ')}
                              </span>
                            </div>
                            <div style={{ fontSize: isMobile ? 13 : 18, color: '#f5ead6', marginTop: 3, lineHeight: 1.35 }}>{b.description}</div>
                            {b.requires.length > 0 && (
                              <div style={{ fontSize: isMobile ? 12.5 : 17, color: '#93c5fd', marginTop: 3 }}>
                                Requires: {b.requires.map((r) => bDefs[r].name).join(', ')}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* ================= SPELLS ================= */}
          {tab === 'spells' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 14 : 20 }}>
              {([1, 2, 3] as const).map((lv) => (
                <div key={lv}>
                  <div className="font-heading" style={{ fontSize: isMobile ? 16 : 23, color: '#fde047', marginBottom: 8 }}>
                    Mage Guild Level {lv}{' '}
                    <span style={{ fontSize: isMobile ? 13 : 18, color: '#d8c5a0', fontFamily: 'Crimson Pro, serif', fontWeight: 400 }}>
                      {lv === 1
                        ? '(Learnable by any Hero)'
                        : lv === 2
                          ? '(Requires Basic Wisdom)'
                          : '(Requires Advanced Wisdom)'}
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(380px, 1fr))',
                      gap: isMobile ? 8 : 12,
                    }}
                  >
                    {ALL_SPELL_IDS.map((id) => SPELLS[id])
                      .filter((s) => s.level === lv)
                      .map((sp) => (
                        <div
                          key={sp.id}
                          style={{
                            padding: isMobile ? 10 : 16,
                            borderRadius: 7,
                            background: 'rgba(14, 10, 7, 0.8)',
                            border: `1.5px solid ${sp.color}99`,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <strong className="font-heading" style={{ fontSize: isMobile ? 16 : 22, color: sp.color }}>
                              {sp.name}
                            </strong>
                            <span style={{ fontSize: isMobile ? 13 : 18, color: '#7dd3fc', fontWeight: 700 }}>
                              {sp.manaCost} Mana
                            </span>
                          </div>
                          <div style={{ fontSize: isMobile ? 13.5 : 19, color: '#f5ead6', marginTop: 5, lineHeight: 1.4 }}>
                            {sp.description}
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ================= HERO SKILLS ================= */}
          {tab === 'skills' && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(400px, 1fr))',
                gap: isMobile ? 9 : 14,
              }}
            >
              {ALL_SKILL_IDS.map((id) => {
                const sk = SECONDARY_SKILLS[id];
                return (
                  <div
                    key={id}
                    style={{
                      padding: isMobile ? 10 : 16,
                      borderRadius: 7,
                      background: 'rgba(14, 10, 7, 0.8)',
                      border: '1.5px solid #8a6626',
                    }}
                  >
                    <div className="font-heading" style={{ fontSize: isMobile ? 17 : 23, color: '#fde047', fontWeight: 700, marginBottom: 6 }}>
                      {sk.name}
                    </div>
                    <div style={{ fontSize: isMobile ? 13.5 : 19, color: '#f5ead6', display: 'flex', flexDirection: 'column', gap: 4, lineHeight: 1.38 }}>
                      <div>
                        <strong style={{ color: '#93c5fd' }}>Basic:</strong> {sk.descriptions[0]}
                      </div>
                      <div>
                        <strong style={{ color: '#86efac' }}>Advanced:</strong> {sk.descriptions[1]}
                      </div>
                      <div>
                        <strong style={{ color: '#fde047' }}>Expert:</strong> {sk.descriptions[2]}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ================= ARTIFACTS ================= */}
          {tab === 'artifacts' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 12 : 16 }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isMobile ? 'repeat(4, minmax(0, 1fr))' : 'repeat(4, 144px)',
                  gap: isMobile ? 5 : 9,
                }}
              >
                {(['all', 'relic', 'major', 'minor'] as const).map((r) => (
                  <button
                    key={r}
                    className={`hmm-btn ${rarityFilter === r ? 'hmm-btn-gold' : ''}`}
                    style={{
                      fontSize: isMobile ? 12 : 17,
                      padding: isMobile ? '6px 3px' : '7px 10px',
                      width: '100%',
                    }}
                    onClick={() => setRarityFilter(r)}
                  >
                    {r === 'all' ? (isMobile ? 'All' : 'All Rarities') : r[0].toUpperCase() + r.slice(1)}
                  </button>
                ))}
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))',
                  gap: isMobile ? 12 : '28px 46px',
                  padding: isMobile ? '2px 0' : '4px 4px',
                }}
              >
                {filteredArtifacts.map((art) => (
                  <div
                    key={art.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: isMobile ? '56px 1fr' : '80px 1fr',
                      gap: isMobile ? 10 : 16,
                      alignItems: 'center',
                      paddingBottom: isMobile ? 12 : 22,
                      borderBottom: '1px solid rgba(138, 102, 38, 0.35)',
                    }}
                  >
                    <div
                      style={{
                        width: isMobile ? 56 : 80,
                        height: isMobile ? 56 : 80,
                        borderRadius: 8,
                        background: 'radial-gradient(circle, rgba(68,46,24,0.72) 0%, rgba(15,10,7,0.92) 100%)',
                        border:
                          art.rarity === 'relic'
                            ? '2px solid #c084fc'
                            : art.rarity === 'major'
                              ? '2px solid #60a5fa'
                              : '1.5px solid #8c6724',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <img
                        src={art.sprite}
                        alt={art.name}
                        style={{ width: isMobile ? 48 : 68, height: isMobile ? 48 : 68, objectFit: 'contain' }}
                      />
                    </div>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong className="font-heading" style={{ fontSize: isMobile ? 15 : 21, color: '#fde047' }}>
                          {art.name}
                        </strong>
                        <span
                          style={{
                            fontSize: isMobile ? 11 : 14,
                            textTransform: 'uppercase',
                            fontWeight: 700,
                            padding: isMobile ? '1px 6px' : '2px 9px',
                            borderRadius: 4,
                            background:
                              art.rarity === 'relic' ? '#7e22ce' : art.rarity === 'major' ? '#1d4ed8' : '#475569',
                            color: '#fff',
                          }}
                        >
                          {art.rarity} · {art.slot}
                        </span>
                      </div>
                      <div style={{ fontSize: isMobile ? 13.5 : 19, color: '#86efac', marginTop: 4, lineHeight: 1.38 }}>{art.description}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ================= FIELD GUIDE ================= */}
          {tab === 'guide' && (() => {
            const difficultyRows = [
              {
                label: 'Your Starting Treasury',
                easy: '15,000g · 25 Wood/Ore · 8 Rare',
                normal: '10,000g · 18 Wood/Ore · 6 Rare',
                hard: '7,500g · 12 Wood/Ore · 3 Rare',
                brutal: '5,000g · 8 Wood/Ore · 1 Rare',
              },
              {
                label: 'AI Starting Treasury',
                easy: '7,000g · 12 Wood/Ore · 3 Rare',
                normal: '10,000g · 18 Wood/Ore · 6 Rare',
                hard: '16,000g · 28 Wood/Ore · 10 Rare',
                brutal: '24,000g · 40 Wood/Ore · 16 Rare',
              },
              {
                label: 'Starting Buildings',
                easy: 'Your town starts with a Fort',
                normal: 'Standard starting towns for all',
                hard: 'AI starts with Fort & Mage Guild Lv.1',
                brutal: 'AI starts with Citadel, Mage Guild & Tier 3 dwelling',
              },
              {
                label: 'AI Economy & Town Growth',
                easy: '85% income · 85% weekly growth',
                normal: '100% income · 100% weekly growth',
                hard: '+25% income · +20% weekly growth',
                brutal: '+60% income · +45% weekly growth',
              },
              {
                label: 'AI Heroes & Bonus Stats',
                easy: 'Up to 1 hero · +0 stats',
                normal: 'Up to 2 heroes · +0 stats',
                hard: 'Up to 3 heroes · +1 all stats',
                brutal: 'Up to 4 heroes · +3 all stats',
              },
              {
                label: 'Map AI Aggression',
                easy: 'Cautious (1.35× threshold; hunt range 16)',
                normal: 'Balanced (1.08× threshold; hunt range 22)',
                hard: 'Aggressive (0.85×; hunts range 38)',
                brutal: 'Relentless (0.72×; hunts map-wide)',
              },
              {
                label: 'Combat Damage Scaling',
                easy: 'AI deals −15%, takes +10% dmg',
                normal: 'Fair 100% damage for both sides',
                hard: 'AI deals +15%, takes −10% dmg',
                brutal: 'AI deals +35%, takes −22% dmg',
              },
              {
                label: 'Combat AI Spells & Tactics',
                easy: 'Skips ~40% casts; basic targeting',
                normal: 'Casts each round; smart targeting',
                hard: 'Full AoE/Cure/Buff spellbook; ruthless focus',
                brutal: 'Elite tactical AI; optimal AoE, focus & finishers',
              },
              {
                label: 'Melee Arena Scaling',
                easy: '78% matched power (−2 Hero Lv)',
                normal: '100% matched power',
                hard: '130% matched power (+2 Hero Lv)',
                brutal: '160% matched power (+4 Hero Lv)',
              },
            ] as const;

            const cardPad = isMobile ? 12 : 18;
            const h3Size = isMobile ? 17 : 23;
            const bodySize = isMobile ? 13.5 : 19;

            return (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(560px, 1fr))',
                gap: isMobile ? 12 : 16,
              }}
            >
              {/* Full-width Difficulty Comparison */}
              <div
                style={{
                  gridColumn: '1 / -1',
                  padding: cardPad,
                  borderRadius: 8,
                  background: 'rgba(14,10,7,0.84)',
                  border: '1.5px solid #8a6626',
                }}
              >
                <h3 className="font-heading" style={{ margin: '0 0 10px', color: '#fde047', fontSize: h3Size }}>
                  Difficulty Levels — Easy · Normal · Hard · Brutal
                </h3>
                {isMobile ? (
                  /* Mobile Zero-Scroll 2×2 Comparison Cards per Category */
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                    {difficultyRows.map((row) => (
                      <div
                        key={row.label}
                        style={{
                          borderRadius: 6,
                          border: '1px solid rgba(138, 102, 38, 0.45)',
                          background: 'rgba(24, 16, 10, 0.72)',
                          padding: '7px 8px',
                        }}
                      >
                        <div className="font-heading" style={{ fontSize: 12.5, color: '#fde047', fontWeight: 700, marginBottom: 5 }}>
                          {row.label}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 5 }}>
                          {(
                            [
                              ['Easy', '#86efac', 'rgba(22, 101, 52, 0.22)', row.easy],
                              ['Normal', '#fde047', 'rgba(133, 77, 14, 0.22)', row.normal],
                              ['Hard', '#fca5a5', 'rgba(153, 27, 27, 0.22)', row.hard],
                              ['Brutal', '#f43f5e', 'rgba(136, 19, 55, 0.32)', row.brutal],
                            ] as const
                          ).map(([tierName, color, bg, val]) => (
                            <div
                              key={tierName}
                              style={{
                                padding: '4px 6px',
                                borderRadius: 4,
                                background: bg,
                                borderLeft: `2px solid ${color}`,
                                fontSize: 11.5,
                                lineHeight: 1.3,
                                color: '#f5ead6',
                              }}
                            >
                              <div style={{ fontWeight: 700, color, fontSize: 11 }}>{tierName}</div>
                              <div>{val}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        fontSize: 16.5,
                        lineHeight: 1.4,
                        color: '#f5ead6',
                      }}
                    >
                      <thead>
                        <tr style={{ borderBottom: '1.5px solid #8a6626' }}>
                          <th style={{ textAlign: 'left', padding: '8px 10px', color: '#d8c5a0', width: '18%' }}>Category</th>
                          <th style={{ textAlign: 'left', padding: '8px 10px', color: '#86efac', width: '20%' }}>Easy</th>
                          <th style={{ textAlign: 'left', padding: '8px 10px', color: '#fde047', width: '20%' }}>Normal</th>
                          <th style={{ textAlign: 'left', padding: '8px 10px', color: '#fca5a5', width: '21%' }}>Hard</th>
                          <th style={{ textAlign: 'left', padding: '8px 10px', color: '#fb7185', width: '21%' }}>Brutal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {difficultyRows.map((row, rowIdx) => (
                          <tr
                            key={row.label}
                            style={{
                              borderBottom: '1px solid rgba(138, 102, 38, 0.35)',
                              background: rowIdx % 2 === 1 ? 'rgba(255, 255, 255, 0.03)' : 'transparent',
                            }}
                          >
                            <td style={{ padding: '8px 10px', fontWeight: 700, color: '#e5d4b3' }}>{row.label}</td>
                            <td style={{ padding: '8px 10px' }}>{row.easy}</td>
                            <td style={{ padding: '8px 10px' }}>{row.normal}</td>
                            <td style={{ padding: '8px 10px' }}>{row.hard}</td>
                            <td style={{ padding: '8px 10px', color: '#ffe4e6' }}>{row.brutal}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* New Magic, Mana & Spellcasting Guide Card */}
              <div style={{ padding: cardPad, borderRadius: 8, background: 'rgba(14,10,7,0.8)', border: '1.5px solid #8a6626' }}>
                <h3 className="font-heading" style={{ margin: '0 0 8px', color: '#fde047', fontSize: h3Size }}>
                  Magic, Mana &amp; Spellcasting
                </h3>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: bodySize, lineHeight: 1.55, color: '#f5ead6' }}>
                  <li><strong>Mana Pool:</strong> Equals <strong>Knowledge × 10</strong> (minimum 10).</li>
                  <li><strong>Mana Recovery:</strong> Regenerates <strong>+2/day</strong> on the map (<strong>+3/day</strong> resting in a town without a Mage Guild). Visiting or starting a day in any town with a <strong>Mage Guild</strong>, or drinking from a <strong>Magic Well</strong>, fully restores Mana.</li>
                  <li><strong>Learning Spells &amp; Wisdom:</strong> Visiting a friendly town with a Mage Guild teaches its spells up to your Wisdom rank — <strong>Lv. 1</strong> needs no Wisdom, <strong>Lv. 2</strong> requires Basic Wisdom, <strong>Lv. 3</strong> requires Advanced Wisdom. Advanced / Expert Wisdom also boost spell damage by <strong>+10% / +20%</strong>.</li>
                  <li><strong>Combat Casting:</strong> Each Hero may cast <strong>1 spell per combat round</strong>. <strong>Spell Power</strong> scales spell damage and sets buff/debuff duration to <strong>Power + 2 rounds</strong> (+ specialty bonuses).</li>
                  <li><strong>Resistances &amp; Immunities:</strong> <strong>Magic Resistance</strong> cuts spell damage by 25%; <strong>Fire Immune</strong> blocks Fireball; <strong>Spell Immune</strong> (e.g., Black Dragons) blocks all spells; <strong>Undead</strong> are immune to Cure, Resurrection, and mind/morale effects.</li>
                  <li><strong>Adventure Magic:</strong> <strong>Town Portal</strong> (Lv. 3, 16 Mana) warps your Hero directly to any owned town.</li>
                </ul>
              </div>

              <div style={{ padding: cardPad, borderRadius: 8, background: 'rgba(14,10,7,0.8)', border: '1.5px solid #8a6626' }}>
                <h3 className="font-heading" style={{ margin: '0 0 8px', color: '#fde047', fontSize: h3Size }}>
                  Movement &amp; Terrain Costs
                </h3>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: bodySize, lineHeight: 1.55, color: '#f5ead6' }}>
                  <li><strong>Cobblestone Road:</strong> 0.50 mp/tile (2× grass travel distance!)</li>
                  <li><strong>Grass &amp; Dirt:</strong> 1.00 mp/tile</li>
                  <li><strong>Forest, Volcanic &amp; Cursed:</strong> 1.35 mp/tile (reduced/eliminated by Pathfinding)</li>
                  <li><strong>Diagonal Move:</strong> ×1.41 multiplier</li>
                  <li><strong>Base Hero Movement:</strong> Scales with your slowest unit&apos;s Speed + Logistics + Boots.</li>
                </ul>
              </div>

              <div style={{ padding: cardPad, borderRadius: 8, background: 'rgba(14,10,7,0.8)', border: '1.5px solid #8a6626' }}>
                <h3 className="font-heading" style={{ margin: '0 0 8px', color: '#fde047', fontSize: h3Size }}>
                  Roaming Army Sizes &amp; Joining
                </h3>
                <div style={{ fontSize: bodySize, lineHeight: 1.55, color: '#f5ead6' }}>
                  <div>
                    <strong>Handful:</strong> 1–4 · <strong>Squad:</strong> 5–9 · <strong>Band:</strong> 10–19 ·{' '}
                    <strong>Company:</strong> 20–49 · <strong>Warband:</strong> 50–99 · <strong>Battalion:</strong> 100–249 ·{' '}
                    <strong>Host:</strong> 250–499 · <strong>Multitude:</strong> 500–999 · <strong>Armada:</strong> 1,000+
                  </div>
                  <p style={{ margin: '8px 0 0' }}>
                    <strong>Weekly Growth:</strong> Across all difficulties, roaming armies and unflagged dwelling guards grow every week by <strong>+35% + 75% of native dwelling growth</strong> (min +1, up to 999).
                  </p>
                  <p style={{ margin: '8px 0 0' }}>
                    Significantly weaker roaming stacks may offer to join your army instead of fighting.{' '}
                    <strong>Same-faction creatures</strong> have much higher join odds (38%+ base), boosted further by
                    already commanding that creature type and by the <strong>Diplomacy</strong> skill.
                  </p>
                </div>
              </div>

              <div style={{ padding: cardPad, borderRadius: 8, background: 'rgba(14,10,7,0.8)', border: '1.5px solid #8a6626' }}>
                <h3 className="font-heading" style={{ margin: '0 0 8px', color: '#fde047', fontSize: h3Size }}>
                  Combat &amp; Castle Sieges
                </h3>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: bodySize, lineHeight: 1.55, color: '#f5ead6' }}>
                  <li><strong>Attack vs Defense:</strong> Each point of Attack above Defense adds +5% damage; each Defense above Attack reduces damage by ~4%.</li>
                  <li><strong>Ranged Penalty:</strong> Shooters deal 50% damage at long range (&gt;6 hexes) or when forced into melee; blocked from shooting if an enemy is adjacent.</li>
                  <li><strong>Morale &amp; Faction Alignment:</strong> Pure single-faction living army grants <strong>+1</strong>; 2 living factions is <strong>0</strong>; 3+ factions incurs <strong>−1</strong>; mixing Undead with living troops incurs an extra <strong>−1</strong> (Undead are unaffected). Positive Morale gives <strong>+8%/pt</strong> (max 25%) chance for an immediate extra turn; negative Morale gives <strong>8%/pt</strong> (max 25%) chance to freeze and lose a turn.</li>
                  <li><strong>Luck:</strong> Positive Luck gives <strong>+8%/pt</strong> (max 25%) chance for double attack damage.</li>
                  <li><strong>Castle Sieges:</strong> Fort adds stone walls, drawbridge, and 1 Arrow Tower. Citadel adds a damaging Moat (+50% weekly growth). Castle strengthens walls and adds 3 Arrow Towers (+100% weekly growth).</li>
                </ul>
              </div>

              <div style={{ padding: cardPad, borderRadius: 8, background: 'rgba(14,10,7,0.8)', border: '1.5px solid #8a6626' }}>
                <h3 className="font-heading" style={{ margin: '0 0 8px', color: '#fde047', fontSize: h3Size }}>
                  Map Landmarks, Economy &amp; Controls
                </h3>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: bodySize, lineHeight: 1.55, color: '#f5ead6' }}>
                  <li><strong>Mines:</strong> Gold Mine (+1,000/day), Sawmill (+2 Wood/day), Ore Pit (+2 Ore/day), Rare Mines (+1/day).</li>
                  <li><strong>Windmill:</strong> Gifts +5 Wood/Ore or +3 rare resources once per week (shimmers when ready).</li>
                  <li><strong>Hero Trading:</strong> Walk two friendly heroes next to each other and click/tap the adjacent hero (or the Trade button) to exchange troops and artifacts.</li>
                  <li><strong>Shortcuts:</strong> <code>E</code> End Turn · <code>M</code>/<code>Space</code> Move · <code>W</code> Wait · <code>D</code> Defend · <code>S</code> Spells · <code>+</code>/<code>-</code>/<code>0</code> Zoom · <code>?</code> Codex · <code>Esc</code> Close/Halt.</li>
                </ul>
              </div>
            </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
