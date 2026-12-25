import React from 'react';
import { BookOpen } from 'lucide-react';
import { ARTIFACTS } from '../engine/data/artifacts';
import { FACTIONS } from '../engine/data/factions';
import { UNITS } from '../engine/data/units';
import {
  getHeroEffectiveStats,
  getPlayerDailyIncome,
  RESOURCE_META,
  RESOURCE_TYPES,
} from '../engine/helpers';
import { getDisplayMovement } from '../engine/pathfinding';
import { isTownMaxedOut } from '../engine/town';
import { ArtifactSlot, GameState, Hero, Town } from '../engine/types';
import { DelayedTooltip, UnitTooltipContent } from './DelayedTooltip';
import { useMobileLayout } from './useMobile';

interface KingdomOverviewModalProps {
  state: GameState;
  onClose: () => void;
  onOpenCodex: () => void;
  onOpenTown: (townId: string) => void;
  onLocateHero: (heroId: string) => void;
  onInspectHero: (heroId: string) => void;
}

const ARTIFACT_SLOTS: ArtifactSlot[] = [
  'weapon',
  'shield',
  'helm',
  'armor',
  'boots',
  'cloak',
  'ring',
  'amulet',
  'misc',
];

function summarizeTownBuildings(town: Town): string {
  const b = new Set(town.buildings);
  const parts: string[] = [];
  if (b.has('castle')) parts.push('Castle');
  else if (b.has('citadel')) parts.push('Citadel');
  else if (b.has('fort')) parts.push('Fort');

  if (b.has('city_hall')) parts.push('City Hall');
  else if (b.has('town_hall')) parts.push('Town Hall');

  const mageLv = b.has('mage_guild_3') ? 3 : b.has('mage_guild_2') ? 2 : b.has('mage_guild_1') ? 1 : 0;
  if (mageLv > 0) parts.push(`Mage Lv.${mageLv}`);
  if (b.has('marketplace')) parts.push('Market');
  if (b.has('tavern')) parts.push('Tavern');

  const dwCount = [1, 2, 3, 4, 5, 6].filter((t) => b.has(`dwelling_${t}` as Town['buildings'][number])).length;
  parts.push(`${dwCount}/6 Dwellings`);
  return parts.join(' · ');
}

function countAvailableRecruits(town: Town): number {
  return Object.values(town.availableUnits).reduce((sum, n) => sum + Math.max(0, n ?? 0), 0);
}

function getEquippedArtifacts(hero: Hero) {
  const list: Array<{ slot: ArtifactSlot; id: string }> = [];
  for (const slot of ARTIFACT_SLOTS) {
    const id = hero.artifacts[slot];
    if (id && ARTIFACTS[id]) list.push({ slot, id });
  }
  return list;
}

export const KingdomOverviewModal: React.FC<KingdomOverviewModalProps> = ({
  state,
  onClose,
  onOpenCodex,
  onOpenTown,
  onLocateHero,
  onInspectHero,
}) => {
  const { isMobile } = useMobileLayout();
  const human = state.players.find((p) => !p.isAI) ?? state.players[0];
  const myTowns = state.towns.filter((t) => t.ownerId === human.id);
  const myHeroes = state.heroes.filter((h) => h.ownerId === human.id);
  const retreated = human.retreatedHeroes ?? [];
  const dailyIncome = getPlayerDailyIncome(state, human.id);
  const mineCount = state.objects.filter((o) => o.type === 'mine' && o.ownerId === human.id).length;
  const backdropFaction = FACTIONS[human.faction];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 47,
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
          backgroundImage: `url('${backdropFaction.townBackdrop}')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          filter: 'blur(7px) brightness(0.24) saturate(0.8)',
          transform: 'scale(1.04)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      {/* Top Bar */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: isMobile ? 8 : 16,
          padding: isMobile ? '0 10px' : '0 22px',
          background: 'linear-gradient(180deg, #322316 0%, #1d130b 100%)',
          borderBottom: '2px solid #b58932',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 8 : 18, minWidth: 0, overflow: 'hidden' }}>
          <h2 className="font-display" style={{ margin: 0, fontSize: isMobile ? 17 : 22, color: '#fde047', whiteSpace: 'nowrap' }}>
            {isMobile ? 'Realm' : 'Realm Overview'}
          </h2>
          <div style={{ fontSize: isMobile ? 12 : 15, color: '#d8c5a0', whiteSpace: 'nowrap' }}>
            {myTowns.length} {myTowns.length === 1 ? 'City' : 'Cities'} · {myHeroes.length}{' '}
            {myHeroes.length === 1 ? 'Hero' : 'Heroes'} · {mineCount} {mineCount === 1 ? 'Mine' : 'Mines'}
          </div>
          {!isMobile && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'nowrap', overflow: 'hidden' }}>
            {RESOURCE_TYPES.filter((rt) => dailyIncome[rt] > 0).map((rt) => {
              const rm = RESOURCE_META[rt];
              return (
                <DelayedTooltip key={rt} content={`Daily ${rm.label} income: +${dailyIncome[rt].toLocaleString()}/day`}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 14,
                      fontWeight: 700,
                      color: '#86efac',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <img src={rm.sprite} alt={rm.label} style={{ width: 18, height: 18, objectFit: 'contain' }} />
                    +{dailyIncome[rt].toLocaleString()}
                  </span>
                </DelayedTooltip>
              );
            })}
          </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: isMobile ? 5 : 8, flexShrink: 0 }}>
          <DelayedTooltip content="Royal Codex & Bestiary (?)">
            <button
              className="hmm-btn hmm-btn-sm"
              aria-label="Royal Codex"
              style={isMobile ? { padding: '5px 8px' } : { width: 118 }}
              onClick={onOpenCodex}
            >
              {isMobile ? <BookOpen size={15} /> : 'Codex'}
            </button>
          </DelayedTooltip>
          <button
            className="hmm-btn hmm-btn-gold hmm-btn-sm"
            style={isMobile ? { padding: '5px 10px', fontSize: 13 } : { width: 118 }}
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div
        className="custom-scroll"
        style={{
          position: 'relative',
          zIndex: 1,
          overflowY: 'auto',
          padding: isMobile ? '12px 10px 24px' : '22px 28px 36px',
        }}
      >
        <div
          style={{
            maxWidth: 1420,
            margin: '0 auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 28,
          }}
        >
          {/* ================= SECTION 1: CITIES ================= */}
          <section>
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                paddingBottom: 8,
                borderBottom: '1.5px solid rgba(202, 152, 56, 0.55)',
                marginBottom: 8,
              }}
            >
              <h3 className="font-heading" style={{ margin: 0, fontSize: 22, color: '#fde047', letterSpacing: '0.03em' }}>
                Cities ({myTowns.length})
              </h3>
              <span style={{ fontSize: 14, color: '#cbb793' }}>
                Garrison · Visiting Hero · Buildings
              </span>
            </div>

            {myTowns.length === 0 ? (
              <div style={{ padding: '14px 4px', color: '#fca5a5', fontSize: 16 }}>
                You currently control no cities.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {myTowns.map((town) => {
                  const fac = FACTIONS[town.faction];
                  const maxed = isTownMaxedOut(town);
                  const visitingHero =
                    (town.visitingHeroId ? state.heroes.find((h) => h.id === town.visitingHeroId) : null) ??
                    state.heroes.find((h) => h.ownerId === town.ownerId && h.x === town.x && h.y === town.y) ??
                    null;
                  const readyRecruits = countAvailableRecruits(town);

                  return (
                    <div
                      key={town.id}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: isMobile ? '1fr' : 'minmax(240px, 285px) minmax(0, 1fr) 210px 96px',
                        gap: isMobile ? 10 : 18,
                        alignItems: 'center',
                        padding: isMobile ? '12px 4px' : '14px 6px',
                        borderBottom: '1px solid rgba(181, 137, 50, 0.25)',
                      }}
                    >
                      {/* City Identity & Buildings */}
                      <div
                        onClick={() => onOpenTown(town.id)}
                        style={{ display: 'flex', gap: 12, alignItems: 'center', cursor: 'pointer', minWidth: 0 }}
                      >
                        <img
                          src={fac.castleSprite}
                          alt={town.name}
                          style={{ width: 58, height: 58, objectFit: 'contain', flexShrink: 0 }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className="font-heading" style={{ fontSize: 19, color: '#fde047', fontWeight: 700 }}>
                              {town.name}
                            </span>
                            <span
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                color: maxed ? '#86efac' : town.builtToday ? '#94a3b8' : '#fde047',
                              }}
                            >
                              {maxed ? 'Maxed' : town.builtToday ? 'Built today' : 'Can build'}
                            </span>
                          </div>
                          <div style={{ fontSize: 13, color: '#d8c5a0', marginTop: 2, lineHeight: 1.3 }}>
                            {summarizeTownBuildings(town)}
                          </div>
                          {readyRecruits > 0 && (
                            <div style={{ fontSize: 13, color: '#86efac', marginTop: 2, fontWeight: 600 }}>
                              {readyRecruits} recruits available
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Garrison Army Strip */}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12, color: '#cbb793', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          Garrison
                        </div>
                        <div className="army-strip" style={{ gap: 6 }}>
                          {town.garrison.map((s, idx) => (
                            <DelayedTooltip
                              key={idx}
                              content={s ? <UnitTooltipContent unitId={s.unitId} count={s.count} /> : null}
                            >
                              <div
                                className="army-slot"
                                style={{ height: 60, aspectRatio: 'auto', cursor: 'pointer' }}
                                onClick={() => onOpenTown(town.id)}
                              >
                                {s && (
                                  <>
                                    <img src={UNITS[s.unitId].sprite} alt={UNITS[s.unitId].name} />
                                    <span className="army-count-badge">{s.count}</span>
                                  </>
                                )}
                              </div>
                            </DelayedTooltip>
                          ))}
                        </div>
                      </div>

                      {/* Visiting Hero (if any) */}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12, color: '#cbb793', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          Visiting Hero
                        </div>
                        {visitingHero ? (
                          <div
                            onClick={() => onInspectHero(visitingHero.id)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 9,
                              cursor: 'pointer',
                              minWidth: 0,
                            }}
                          >
                            <img
                              src={visitingHero.portrait}
                              alt={visitingHero.name}
                              style={{
                                width: 42,
                                height: 42,
                                borderRadius: 6,
                                border: '1.5px solid #eab308',
                                objectFit: 'cover',
                                flexShrink: 0,
                              }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div
                                className="font-heading"
                                style={{
                                  fontSize: 15,
                                  color: '#fef08a',
                                  fontWeight: 700,
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {visitingHero.name}
                              </div>
                              <div style={{ fontSize: 13, color: '#c8b896' }}>
                                Lv.{visitingHero.level} · {getDisplayMovement(visitingHero.movement)}mp
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div style={{ fontSize: 14, color: '#7c6a4e', paddingTop: 6 }}>None</div>
                        )}
                      </div>

                      {/* Quick Enter Button */}
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          className="hmm-btn hmm-btn-sm hmm-btn-gold"
                          style={{ width: 92 }}
                          onClick={() => onOpenTown(town.id)}
                        >
                          Enter
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* ================= SECTION 2: HEROES ================= */}
          <section>
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                paddingBottom: 8,
                borderBottom: '1.5px solid rgba(202, 152, 56, 0.55)',
                marginBottom: 8,
              }}
            >
              <h3 className="font-heading" style={{ margin: 0, fontSize: 22, color: '#fde047', letterSpacing: '0.03em' }}>
                Heroes ({myHeroes.length})
              </h3>
              <span style={{ fontSize: 14, color: '#cbb793' }}>
                Stats · Army · Equipped Artifacts
              </span>
            </div>

            {myHeroes.length === 0 ? (
              <div style={{ padding: '14px 4px', color: '#fca5a5', fontSize: 16 }}>
                You currently have no active heroes on the map.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {myHeroes.map((hero) => {
                  const eff = getHeroEffectiveStats(hero);
                  const equipped = getEquippedArtifacts(hero);
                  const inTown = hero.inTownId ? state.towns.find((t) => t.id === hero.inTownId) : null;
                  const isSelected = hero.id === state.selectedHeroId;

                  return (
                    <div
                      key={hero.id}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: isMobile ? '1fr' : 'minmax(240px, 285px) minmax(0, 1fr) 210px 96px',
                        gap: isMobile ? 10 : 18,
                        alignItems: 'center',
                        padding: isMobile ? '12px 4px' : '14px 6px',
                        borderBottom: '1px solid rgba(181, 137, 50, 0.25)',
                      }}
                    >
                      {/* Hero Identity & Stats */}
                      <div
                        onClick={() => onInspectHero(hero.id)}
                        style={{ display: 'flex', gap: 12, alignItems: 'center', cursor: 'pointer', minWidth: 0 }}
                      >
                        <img
                          src={hero.portrait}
                          alt={hero.name}
                          style={{
                            width: 58,
                            height: 58,
                            borderRadius: 7,
                            border: isSelected ? '2px solid #fde047' : '1.5px solid #9a7420',
                            objectFit: 'cover',
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                            <span className="font-heading" style={{ fontSize: 18, color: '#fde047', fontWeight: 700 }}>
                              {hero.name}
                            </span>
                            <span style={{ fontSize: 13, color: '#d8c5a0' }}>Lv.{hero.level}</span>
                          </div>
                          <div style={{ fontSize: 13, color: '#f5ead6', marginTop: 2, whiteSpace: 'nowrap' }}>
                            Atk {eff.attack} · Def {eff.defense} · Pwr {eff.spellPower} · Knw {eff.knowledge}
                          </div>
                          <div style={{ fontSize: 13, marginTop: 2, display: 'flex', gap: 9, flexWrap: 'wrap' }}>
                            <span style={{ color: '#86efac', fontWeight: 600 }}>
                              {getDisplayMovement(hero.movement)}/{eff.maxMovement} mp
                            </span>
                            <span style={{ color: '#7dd3fc' }}>
                              {hero.mana}/{eff.maxMana} mana
                            </span>
                            <span
                              style={{
                                color: eff.morale > 0 ? '#86efac' : eff.morale < 0 ? '#fca5a5' : '#cbd5e1',
                              }}
                            >
                              Mor {eff.morale >= 0 ? `+${eff.morale}` : eff.morale}
                            </span>
                          </div>
                          {inTown && (
                            <div style={{ fontSize: 12, color: '#fde68a', marginTop: 2 }}>
                              In {inTown.name}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Hero Army Strip */}
                      <div style={{ minWidth: 0 }}>
                        <div className="army-strip" style={{ gap: 6 }}>
                          {hero.army.map((s, idx) => (
                            <DelayedTooltip
                              key={idx}
                              content={s ? <UnitTooltipContent unitId={s.unitId} count={s.count} /> : null}
                            >
                              <div
                                className="army-slot"
                                style={{ height: 60, aspectRatio: 'auto', cursor: 'pointer' }}
                                onClick={() => onInspectHero(hero.id)}
                              >
                                {s && (
                                  <>
                                    <img src={UNITS[s.unitId].sprite} alt={UNITS[s.unitId].name} />
                                    <span className="army-count-badge">{s.count}</span>
                                  </>
                                )}
                              </div>
                            </DelayedTooltip>
                          ))}
                        </div>
                      </div>

                      {/* Equipped Artifacts + Backpack count */}
                      <div style={{ minWidth: 0 }}>
                        {equipped.length === 0 && hero.backpack.length === 0 ? (
                          <div style={{ fontSize: 14, color: '#7c6a4e' }}>No artifacts</div>
                        ) : (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                            {equipped.map(({ slot, id }) => {
                              const art = ARTIFACTS[id];
                              return (
                                <DelayedTooltip
                                  key={slot}
                                  content={
                                    <div>
                                      <div className="font-heading" style={{ color: '#fde047', fontSize: 16, fontWeight: 700 }}>
                                        {art.name}
                                      </div>
                                      <div style={{ color: '#86efac', marginTop: 3 }}>{art.description}</div>
                                    </div>
                                  }
                                >
                                  <div
                                    onClick={() => onInspectHero(hero.id)}
                                    style={{
                                      width: 34,
                                      height: 34,
                                      borderRadius: 5,
                                      background: 'rgba(130, 88, 22, 0.34)',
                                      border: '1px solid #b58932',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <img
                                      src={art.sprite}
                                      alt={art.name}
                                      style={{ width: 28, height: 28, objectFit: 'contain' }}
                                    />
                                  </div>
                                </DelayedTooltip>
                              );
                            })}
                            {hero.backpack.length > 0 && (
                              <span style={{ fontSize: 12, color: '#c8b896', marginLeft: 2 }}>
                                +{hero.backpack.length} bag
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Quick Actions */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, alignItems: 'flex-end' }}>
                        <button
                          className="hmm-btn hmm-btn-sm"
                          style={{ width: 92, padding: '4px 8px', fontSize: 13 }}
                          onClick={() => onLocateHero(hero.id)}
                        >
                          Locate
                        </button>
                        <button
                          className="hmm-btn hmm-btn-sm hmm-btn-gold"
                          style={{ width: 92, padding: '4px 8px', fontSize: 13 }}
                          onClick={() => onInspectHero(hero.id)}
                        >
                          Hero
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* ================= OPTIONAL SECTION 3: RETREATED VETERANS IN TAVERN ================= */}
          {retreated.length > 0 && (
            <section>
              <div
                style={{
                  paddingBottom: 6,
                  borderBottom: '1px solid rgba(202, 152, 56, 0.4)',
                  marginBottom: 10,
                }}
              >
                <h3 className="font-heading" style={{ margin: 0, fontSize: 18, color: '#fde68a' }}>
                  Veterans Awaiting Re-Hire at Tavern ({retreated.length})
                </h3>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                {retreated.map((rh) => (
                  <div key={rh.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img
                      src={rh.portrait}
                      alt={rh.name}
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 6,
                        border: '1.5px solid #b58932',
                        objectFit: 'cover',
                      }}
                    />
                    <div>
                      <div className="font-heading" style={{ fontSize: 16, color: '#fde047', fontWeight: 700 }}>
                        {rh.name}
                      </div>
                      <div style={{ fontSize: 13, color: '#c8b896' }}>
                        Lv.{rh.level} · {getEquippedArtifacts(rh).length} artifacts
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
