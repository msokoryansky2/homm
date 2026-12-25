import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, Maximize2, Minimize2 } from 'lucide-react';
import { FACTIONS, getTownBuildings } from '../engine/data/factions';
import { SPELLS } from '../engine/data/spells';
import {
  getDwellingUpgradeInfo,
  getUnitUpgradeCost,
  UNITS,
} from '../engine/data/units';
import { canAfford, RESOURCE_META, RESOURCE_TYPES } from '../engine/helpers';
import {
  canBuildInTown,
  canUpgradeTownDwelling,
  getMarketTradeCost,
  getMarketUnitRate,
  getPlayerMarketplaceCount,
  getStackUpgradeTargetInTown,
  getTownActiveUnitId,
  getTownBuildDotStatus,
  getTownDwellingLevel,
  getTownGrowthMultiplier,
  isTownMaxedOut,
  MAX_HEROES_PER_PLAYER,
} from '../engine/town';
import { BuildingId, GameState, ResourceType, Town } from '../engine/types';
import { DelayedTooltip, UnitTooltipContent } from './DelayedTooltip';
import { getCachedImage } from './imageCache';
import { useHorizontalSwipe, useMobileLayout } from './useMobile';
import {
  getFactionBuildingSprites,
  getTownBuildingSprite,
  getVisibleTownBuildings,
  TOWN_EMPTY_BACKDROPS,
} from './townLayouts';

interface TownScreenProps {
  state: GameState;
  townId: string;
  onClose: () => void;
  onBuild: (townId: string, buildingId: BuildingId) => void;
  onUpgradeDwelling: (townId: string, tier: 1 | 2 | 3 | 4 | 5 | 6) => void;
  onUpgradeStack: (townId: string, kind: 'garrison' | 'visiting', idx: number) => void;
  onRecruit: (townId: string, unitId: string, count: number, target: 'visiting' | 'garrison') => void;
  onHireHero: (townId: string, templateId: string) => void;
  onTrade: (sell: ResourceType, buy: ResourceType, buyAmt: number) => void;
  onSwapArmy: (
    srcKind: 'garrison' | 'visiting',
    srcIdx: number,
    dstKind: 'garrison' | 'visiting',
    dstIdx: number
  ) => void;
  onQuickTransfer: (srcKind: 'garrison' | 'visiting', srcIdx: number) => void;
  onTakeAllGarrison: () => void;
  onOpenVisitingHero?: (heroId: string) => void;
  onSelectTown?: (townId: string) => void;
  allowArrowNav?: boolean;
  onOpenCodex: () => void;
  onSplitStack: (kind: 'garrison' | 'visiting', idx: number, mode?: 'half' | 'one') => void;
}

type TownTab = 'recruit' | 'build' | 'army' | 'tavern' | 'market' | 'mage';

export const TownScreen: React.FC<TownScreenProps> = ({
  state,
  townId,
  onClose,
  onBuild,
  onUpgradeDwelling,
  onUpgradeStack,
  onRecruit,
  onHireHero,
  onTrade,
  onSwapArmy,
  onQuickTransfer,
  onTakeAllGarrison,
  onOpenVisitingHero,
  onSelectTown,
  allowArrowNav = true,
  onOpenCodex,
  onSplitStack,
}) => {
  const town: Town | undefined = state.towns.find((t) => t.id === townId);
  const myTowns = town ? state.towns.filter((t) => t.ownerId === town.ownerId) : [];
  const townIdx = town ? myTowns.findIndex((t) => t.id === town.id) : -1;
  const canCycleTowns = myTowns.length > 1 && Boolean(onSelectTown);

  const { isMobile, viewportW } = useMobileLayout();
  const [tab, setTab] = useState<TownTab>('recruit');
  const [panoramaExpanded, setPanoramaExpanded] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<{ kind: 'garrison' | 'visiting'; idx: number } | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<{ kind: 'garrison' | 'visiting'; idx: number } | null>(null);
  const dragSourceRef = useRef<{ kind: 'garrison' | 'visiting'; idx: number } | null>(null);
  const [sellRes, setSellRes] = useState<ResourceType>('gold');
  const [buyRes, setBuyRes] = useState<ResourceType>('wood');
  const [justBuiltId, setJustBuiltId] = useState<BuildingId | null>(null);
  const [loadedSprites, setLoadedSprites] = useState<Record<string, true>>({});
  const panoramaRef = useRef<HTMLDivElement | null>(null);
  const [stageScale, setStageScale] = useState(1);

  // Preload all building sprites for the current town faction so newly built structures appear immediately
  useEffect(() => {
    if (!town) return;
    for (const src of getFactionBuildingSprites(town.faction)) {
      getCachedImage(src);
    }
  }, [town?.faction]);

  // If switching to a town that lacks the currently open building tab, fall back to Recruit
  useEffect(() => {
    if (!town) return;
    if (!isMobile && tab === 'army') setTab('recruit');
    else if (tab === 'tavern' && !town.buildings.includes('tavern')) setTab('recruit');
    else if (tab === 'market' && !town.buildings.includes('marketplace')) setTab('recruit');
    else if (tab === 'mage' && !town.buildings.some((b) => b.startsWith('mage_guild_'))) setTab('recruit');
  }, [townId, town, tab, isMobile]);

  const cycleTown = (delta: number) => {
    if (!canCycleTowns || !onSelectTown || townIdx < 0) return;
    const nextIdx = (townIdx + delta + myTowns.length) % myTowns.length;
    setSelectedSlot(null);
    setJustBuiltId(null);
    onSelectTown(myTowns[nextIdx].id);
  };

  const townTitleSwipe = useHorizontalSwipe({
    enabled: isMobile && canCycleTowns,
    onSwipeLeft: () => cycleTown(1),
    onSwipeRight: () => cycleTown(-1),
  });

  useEffect(() => {
    if (!allowArrowNav || !canCycleTowns) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        cycleTown(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        cycleTown(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useLayoutEffect(() => {
    const el = panoramaRef.current;
    if (!el) return;
    const updateScale = () => {
      const w = el.clientWidth || 1280;
      const h = el.clientHeight || 520;
      if (isMobile && panoramaExpanded) {
        setStageScale(Math.min(w / 1280, h / 720));
      } else {
        setStageScale(Math.max(w / 1280, h / 720));
      }
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isMobile, panoramaExpanded]);

  const handleConstruct = (bid: BuildingId) => {
    onBuild(townId, bid);
    setJustBuiltId(bid);
    window.setTimeout(() => {
      setJustBuiltId((cur) => (cur === bid ? null : cur));
    }, 1800);
  };

  const handleUpgradeDwelling = (tier: 1 | 2 | 3 | 4 | 5 | 6) => {
    onUpgradeDwelling(townId, tier);
    const dwId = `dwelling_${tier}` as BuildingId;
    setJustBuiltId(dwId);
    window.setTimeout(() => {
      setJustBuiltId((cur) => (cur === dwId ? null : cur));
    }, 1800);
  };

  if (!town) return null;
  const player = state.players.find((p) => p.id === town.ownerId)!;
  const buildingDefs = getTownBuildings(town.faction);
  const visibleBuildings = getVisibleTownBuildings(town.faction, town.buildings);
  const emptyBackdrop = TOWN_EMPTY_BACKDROPS[town.faction];
  const visitingHero =
    (town.visitingHeroId ? state.heroes.find((h) => h.id === town.visitingHeroId) : null) ??
    state.heroes.find((h) => h.ownerId === town.ownerId && h.x === town.x && h.y === town.y) ??
    null;
  const hasGarrisonTroops = town.garrison.some((s) => s && s.count > 0);
  const tierList: Array<1 | 2 | 3 | 4 | 5 | 6> = [1, 2, 3, 4, 5, 6];
  const unitIds = tierList.map((tier) => getTownActiveUnitId(town, tier));
  const growthMult = getTownGrowthMultiplier(town);

  const selectedStackObj = selectedSlot
    ? (selectedSlot.kind === 'garrison' ? town.garrison[selectedSlot.idx] : visitingHero?.army[selectedSlot.idx]) ?? null
    : null;
  const selectedUpgradeTargetId = selectedStackObj
    ? getStackUpgradeTargetInTown(town, selectedStackObj.unitId)
    : null;
  const selectedUpgradeCost =
    selectedStackObj && selectedUpgradeTargetId
      ? getUnitUpgradeCost(selectedStackObj.unitId, selectedUpgradeTargetId, selectedStackObj.count)
      : null;
  const canAffordSelectedUpgrade = Boolean(
    selectedUpgradeCost && canAfford(player.resources, selectedUpgradeCost)
  );

  const handleSlotClick = (kind: 'garrison' | 'visiting', idx: number) => {
    if (kind === 'visiting' && !visitingHero) return;
    if (!selectedSlot) {
      const arr = kind === 'garrison' ? town.garrison : visitingHero?.army;
      if (arr && arr[idx]) setSelectedSlot({ kind, idx });
      return;
    }
    if (selectedSlot.kind === kind && selectedSlot.idx === idx) {
      setSelectedSlot(null);
      return;
    }
    onSwapArmy(selectedSlot.kind, selectedSlot.idx, kind, idx);
    setSelectedSlot(null);
  };

  const handleDragStart = (e: React.DragEvent, kind: 'garrison' | 'visiting', idx: number) => {
    const arr = kind === 'garrison' ? town.garrison : visitingHero?.army;
    if (!arr || !arr[idx]) {
      e.preventDefault();
      return;
    }
    const payload = JSON.stringify({ kind, idx });
    dragSourceRef.current = { kind, idx };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', payload);
    e.dataTransfer.setData('application/hmm-slot', payload);
    window.requestAnimationFrame(() => setSelectedSlot({ kind, idx }));
  };

  const handleDragOver = (e: React.DragEvent, kind: 'garrison' | 'visiting', idx: number) => {
    if (kind === 'visiting' && !visitingHero) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverSlot?.kind !== kind || dragOverSlot?.idx !== idx) {
      setDragOverSlot({ kind, idx });
    }
  };

  const handleDrop = (e: React.DragEvent, dstKind: 'garrison' | 'visiting', dstIdx: number) => {
    e.preventDefault();
    setDragOverSlot(null);
    const refSrc = dragSourceRef.current;
    dragSourceRef.current = null;
    if (dstKind === 'visiting' && !visitingHero) return;
    let src = refSrc;
    if (!src) {
      const raw = e.dataTransfer.getData('application/hmm-slot') || e.dataTransfer.getData('text/plain');
      if (!raw) return;
      try {
        src = JSON.parse(raw) as { kind: 'garrison' | 'visiting'; idx: number };
      } catch {
        return;
      }
    }
    if (src.kind === dstKind && src.idx === dstIdx) {
      setSelectedSlot(null);
      return;
    }
    onSwapArmy(src.kind, src.idx, dstKind, dstIdx);
    setSelectedSlot(null);
  };

  const maxAffordableCount = (unitId: string): number => {
    const avail = town.availableUnits[unitId] ?? 0;
    const u = UNITS[unitId];
    let maxBuy = avail;
    for (const [k, v] of Object.entries(u.cost)) {
      if (!v) continue;
      maxBuy = Math.min(maxBuy, Math.floor(player.resources[k as ResourceType] / v));
    }
    return Math.max(0, maxBuy);
  };

  const allHeroTemplates = Object.values(FACTIONS).flatMap((f) =>
    f.heroTemplates.map((t) => ({ ...t, faction: f.id }))
  );
  const ownedTemplateIds = new Set(state.heroes.map((h) => h.templateId));
  const tavernCandidates = allHeroTemplates
    .filter((t) => !ownedTemplateIds.has(t.id))
    .sort((a, b) => (a.faction === town.faction ? -1 : b.faction === town.faction ? 1 : 0))
    .slice(0, 3);

  const maxGuildLv = town.buildings.includes('mage_guild_3')
    ? 3
    : town.buildings.includes('mage_guild_2')
      ? 2
      : town.buildings.includes('mage_guild_1')
        ? 1
        : 0;

  return (
    <div className={`town-overlay ${isMobile && panoramaExpanded ? 'town-mobile-expanded' : ''}`}>
      {/* Top Bar */}
      <div className="resource-topbar town-topbar">
        <div
          className="town-topbar-title"
          {...townTitleSwipe.handlers}
          style={
            isMobile
              ? {
                  flex: viewportW <= 680 ? '1 1 auto' : undefined,
                  minHeight: 34,
                  touchAction: 'pan-y',
                }
              : undefined
          }
        >
          {canCycleTowns && (
            <DelayedTooltip content="Previous Town (←)">
              <button
                className="hmm-btn hmm-btn-sm"
                style={{ width: isMobile ? 28 : 34, height: isMobile ? 28 : 34, padding: 0, flexShrink: 0 }}
                onClick={() => {
                  if (townTitleSwipe.consumeSwiped()) return;
                  cycleTown(-1);
                }}
                aria-label="Previous Town"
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
          <span
            className="font-display"
            style={{
              fontSize: isMobile ? 16 : 20,
              color: '#fde047',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {town.name}
          </span>
          {canCycleTowns && (
            <DelayedTooltip content="Next Town (→)">
              <button
                className="hmm-btn hmm-btn-sm"
                style={{ width: isMobile ? 28 : 34, height: isMobile ? 28 : 34, padding: 0, flexShrink: 0 }}
                onClick={() => {
                  if (townTitleSwipe.consumeSwiped()) return;
                  cycleTown(1);
                }}
                aria-label="Next Town"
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
        </div>

        <div className="topbar-resources town-topbar-resources">
          {RESOURCE_TYPES.map((rt) => (
            <DelayedTooltip key={rt} content={`${RESOURCE_META[rt].label}: ${player.resources[rt].toLocaleString()}`}>
              <div className="resource-pill">
                <img
                  src={RESOURCE_META[rt].sprite}
                  alt={RESOURCE_META[rt].label}
                  className="resource-pill-icon"
                />
                <span>{player.resources[rt].toLocaleString()}</span>
              </div>
            </DelayedTooltip>
          ))}
        </div>

        <div className="town-topbar-actions">
          <DelayedTooltip content="Royal Codex & Bestiary (?)">
            <button
              className="hmm-btn hmm-btn-sm"
              aria-label="Royal Codex"
              style={isMobile ? { padding: '4px 8px' } : { width: 96 }}
              onClick={onOpenCodex}
            >
              {isMobile ? <BookOpen size={15} /> : 'Codex'}
            </button>
          </DelayedTooltip>
          <DelayedTooltip content="Return to map (Esc)">
            <button
              className="hmm-btn hmm-btn-gold hmm-btn-sm"
              style={isMobile ? { padding: '4px 10px', fontSize: 13 } : { width: 96 }}
              onClick={onClose}
            >
              Exit
            </button>
          </DelayedTooltip>
        </div>
      </div>

      {/* Center Dynamic Growing Town Panorama — empty landscape + ONLY constructed buildings! */}
      <div className="town-panorama" ref={panoramaRef}>
        <div
          className="town-scene-stage"
          style={{
            transform: `translate(-50%, ${isMobile && panoramaExpanded ? '-50%' : '-53%'}) scale(${stageScale})`,
          }}
        >
          <img className="backdrop" src={emptyBackdrop} alt={town.name} draggable={false} decoding="sync" />

          {/* Constructed Buildings (2.5D depth-sorted by bottom Y, auto-upgraded, clickable!) */}
          {visibleBuildings.map(({ id, placement, sprite }) => {
            const b = buildingDefs[id];
            const dwLv = b.dwellingTier ? getTownDwellingLevel(town, b.dwellingTier) : 0;
            const upgInfo =
              b.dwellingTier && dwLv > 0 ? getDwellingUpgradeInfo(town.faction, b.dwellingTier, dwLv) : null;
            const displayName = upgInfo ? upgInfo.name : b.name;
            const dwUnit = b.dwellingTier ? UNITS[unitIds[b.dwellingTier - 1]] : null;
            const avail = dwUnit ? town.availableUnits[dwUnit.id] ?? 0 : 0;
            const isJustBuilt = justBuiltId === id;
            const isSpriteReady = Boolean(loadedSprites[sprite] || getCachedImage(sprite));

            return (
              <DelayedTooltip
                key={id}
                content={
                  <div>
                    <div className="font-heading" style={{ color: '#fde047', fontSize: 17, fontWeight: 700 }}>
                      {displayName}
                    </div>
                    <div style={{ marginTop: 4 }}>{b.description}</div>
                    {dwUnit && (
                      <div style={{ color: '#86efac', marginTop: 4, fontWeight: 700 }}>
                        {avail > 0 ? `${avail} ${dwUnit.plural} ready to recruit` : `Recruits ${dwUnit.plural}`}
                      </div>
                    )}
                  </div>
                }
              >
                <button
                  className={`town-building-sprite ${isJustBuilt && isSpriteReady ? 'just-built' : ''}`}
                  style={{
                    left: placement.x,
                    bottom: 720 - placement.y,
                    width: placement.width,
                    zIndex: Math.round(placement.y) + (placement.zOffset ?? 0),
                    opacity: isSpriteReady ? undefined : 0,
                  }}
                  onAnimationEnd={() => {
                    if (isJustBuilt) {
                      setJustBuiltId((cur) => (cur === id ? null : cur));
                    }
                  }}
                  onClick={() => {
                    if (isMobile && panoramaExpanded) setPanoramaExpanded(false);
                    if (b.dwellingTier) setTab('recruit');
                    else if (b.id === 'tavern') setTab('tavern');
                    else if (b.id === 'marketplace') setTab('market');
                    else if (b.id.startsWith('mage_guild')) setTab('mage');
                    else setTab('build');
                  }}
                >
                  <img
                    src={sprite}
                    alt={displayName}
                    draggable={false}
                    decoding="sync"
                    onLoad={() => {
                      if (!loadedSprites[sprite]) {
                        setLoadedSprites((prev) => (prev[sprite] ? prev : { ...prev, [sprite]: true }));
                      }
                    }}
                    style={
                      dwLv > 0
                        ? {
                            filter:
                              dwLv >= 2
                                ? 'drop-shadow(0 0 8px rgba(250, 204, 21, 0.72)) drop-shadow(0 6px 8px rgba(0, 0, 0, 0.52))'
                                : 'drop-shadow(0 0 5px rgba(253, 224, 71, 0.45)) drop-shadow(0 6px 8px rgba(0, 0, 0, 0.52))',
                          }
                        : undefined
                    }
                  />
                </button>
              </DelayedTooltip>
            );
          })}
        </div>

        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(180deg, rgba(0,0,0,0.18) 0%, transparent 22%, rgba(0,0,0,0.42) 100%)',
            pointerEvents: 'none',
            zIndex: 800,
          }}
        />

        {/* Mobile Expand / Collapse Town Panorama Toggle */}
        {isMobile && (
          <button
            className="hmm-btn hmm-btn-sm"
            onClick={() => setPanoramaExpanded((v) => !v)}
            style={{
              position: 'absolute',
              top: 8,
              right: 8,
              zIndex: 830,
              padding: '4px 9px',
              fontSize: 12,
              gap: 5,
            }}
          >
            {panoramaExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{panoramaExpanded ? 'Manage' : 'View Town'}</span>
          </button>
        )}

        {/* Floating Tab Switcher at Bottom of Panorama */}
        <div className="town-tab-bar">
          {(() => {
            const townMaxed = isTownMaxedOut(town);
            const buildDot = getTownBuildDotStatus(state, town);
            const hasTavern = town.buildings.includes('tavern');
            const hasMarket = town.buildings.includes('marketplace');
            const hasMage = maxGuildLv > 0;
            const tabs: ReadonlyArray<{ id: TownTab; label: string; disabled: boolean; tip: string | null }> = [
              { id: 'recruit', label: 'Recruit', disabled: false, tip: null },
              {
                id: 'build',
                label: townMaxed ? 'Maxed' : 'Build',
                disabled: false,
                tip:
                  buildDot === 'green'
                    ? 'A building or upgrade is ready to construct today'
                    : buildDot === 'red'
                      ? 'Cannot build right now (insufficient resources or missing prerequisites)'
                      : null,
              },
              ...(isMobile ? [{ id: 'army' as TownTab, label: 'Army', disabled: false, tip: null }] : []),
              {
                id: 'tavern',
                label: 'Tavern',
                disabled: !hasTavern,
                tip: hasTavern ? null : 'Build a Tavern first to recruit Heroes',
              },
              {
                id: 'market',
                label: 'Market',
                disabled: !hasMarket,
                tip: hasMarket ? null : 'Build a Marketplace first to trade resources',
              },
              {
                id: 'mage',
                label: isMobile ? 'Mage' : 'Mage Guild',
                disabled: !hasMage,
                tip: hasMage ? null : 'Build a Mage Guild first to view spells',
              },
            ];
            return tabs.map(({ id, label, disabled, tip }) => (
              <DelayedTooltip key={id} content={tip}>
                <button
                  disabled={disabled}
                  className={`hmm-btn hmm-btn-sm ${
                    tab === id ? 'hmm-btn-gold' : id === 'build' && townMaxed ? 'hmm-btn-green' : ''
                  }`}
                  style={{ width: '100%', whiteSpace: 'nowrap', position: 'relative' }}
                  onClick={() => {
                    if (isMobile && panoramaExpanded) setPanoramaExpanded(false);
                    setTab(id);
                  }}
                >
                  {label}
                  {id === 'build' && buildDot && (
                    <span
                      className={`mobile-badge-dot ${
                        buildDot === 'green' ? 'mobile-badge-dot-green' : 'mobile-badge-dot-red'
                      }`}
                      style={isMobile ? { top: 3, right: 3, width: 7, height: 7 } : undefined}
                      aria-hidden="true"
                    />
                  )}
                </button>
              </DelayedTooltip>
            ));
          })()}
        </div>
      </div>

      {/* Bottom Command Deck: Clean Split Layout (no nested box-in-box borders) */}
      {!(isMobile && panoramaExpanded) && (
      <div className="town-command-deck">
        {/* Left: Active Tab Content */}
        {(!isMobile || tab !== 'army') && (
        <div className="custom-scroll" style={{ overflowY: 'auto', minHeight: 0, paddingRight: isMobile ? 2 : 6 }}>
          {tab === 'recruit' && (
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(auto-fill, minmax(210px, 1fr))' : 'repeat(auto-fill, minmax(235px, 1fr))', gap: isMobile ? 8 : 10 }}>
              {unitIds.map((uId, idx) => {
                const u = UNITS[uId];
                const dwId = `dwelling_${idx + 1}` as BuildingId;
                const built = town.buildings.includes(dwId);
                const avail = town.availableUnits[uId] ?? 0;
                const maxBuy = maxAffordableCount(uId);

                return (
                  <DelayedTooltip
                    key={uId}
                    content={<UnitTooltipContent unitId={uId} growthMult={growthMult} />}
                  >
                    <div
                      style={{
                        display: 'flex',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 6,
                        background: built ? 'rgba(0,0,0,0.34)' : 'rgba(0,0,0,0.16)',
                        borderBottom: built ? '2px solid #8a6626' : '1px dashed #4a3a25',
                        opacity: built ? 1 : 0.48,
                        alignItems: 'center',
                      }}
                    >
                      <img
                        src={u.sprite}
                        alt={u.name}
                        style={{ width: 64, height: 64, objectFit: 'contain', flexShrink: 0 }}
                      />
                      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
                          <span
                            className="font-heading"
                            style={{
                              fontSize: 16,
                              color: '#fde047',
                              fontWeight: 700,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {u.name}
                          </span>
                          <span style={{ fontSize: 14, color: '#86efac', fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>
                            {built ? `${avail} avail` : 'Locked'}
                          </span>
                        </div>

                        <div
                          style={{
                            fontSize: 14,
                            color: '#facc15',
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            flexWrap: 'wrap',
                          }}
                        >
                          {Object.entries(u.cost).map(([k, v]) => {
                            const rm = RESOURCE_META[k as ResourceType];
                            return (
                              <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap' }}>
                                <img src={rm.sprite} alt={rm.label} style={{ width: 16, height: 16, objectFit: 'contain' }} />
                                {v}
                              </span>
                            );
                          })}
                        </div>

                        {built && (
                          <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                            <button
                              className="hmm-btn hmm-btn-sm"
                              style={{ padding: '4px 10px', fontSize: 14, whiteSpace: 'nowrap', flexShrink: 0 }}
                              disabled={maxBuy < 1}
                              onClick={() => onRecruit(town.id, uId, 1, visitingHero ? 'visiting' : 'garrison')}
                            >
                              +1
                            </button>
                            <button
                              className="hmm-btn hmm-btn-gold hmm-btn-sm"
                              style={{ padding: '4px 10px', fontSize: 14, whiteSpace: 'nowrap', flex: 1 }}
                              disabled={maxBuy < 1}
                              onClick={() => onRecruit(town.id, uId, maxBuy, visitingHero ? 'visiting' : 'garrison')}
                            >
                              Max ({maxBuy})
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </DelayedTooltip>
                );
              })}
            </div>
          )}

          {tab === 'build' && (
            <div>
              {isTownMaxedOut(town) ? (
                <div
                  style={{
                    marginBottom: 8,
                    padding: '6px 12px',
                    borderRadius: 5,
                    background: 'rgba(22, 101, 52, 0.32)',
                    border: '1px solid rgba(74, 222, 128, 0.45)',
                    color: '#86efac',
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                >
                  Fully Built — All structures and upgrades complete.
                </div>
              ) : (
                town.builtToday && (
                  <div
                    style={{
                      marginBottom: 8,
                      padding: '6px 12px',
                      borderRadius: 5,
                      background: 'rgba(180, 83, 9, 0.25)',
                      color: '#fde68a',
                      fontSize: 16,
                    }}
                  >
                    Built today — end turn to construct again tomorrow.
                  </div>
                )
              )}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isMobile
                    ? 'repeat(auto-fill, minmax(260px, 1fr))'
                    : 'repeat(auto-fill, minmax(275px, 1fr))',
                  gridAutoRows: '1fr',
                  gap: 9,
                }}
              >
                {Object.values(buildingDefs).map((b) => {
                  const built = town.buildings.includes(b.id);
                  const dwTier = b.dwellingTier;
                  const dwLv = dwTier ? getTownDwellingLevel(town, dwTier) : 0;
                  const nextUpgInfo =
                    built && dwTier ? getDwellingUpgradeInfo(town.faction, dwTier, dwLv + 1) : null;
                  const upgCheck =
                    built && dwTier && nextUpgInfo ? canUpgradeTownDwelling(state, town, dwTier) : null;

                  const check = canBuildInTown(state, town, b.id);
                  const isUpgradeCard = Boolean(built && nextUpgInfo && dwTier);
                  const cardName = isUpgradeCard ? nextUpgInfo!.name : b.name;
                  const cardCost = isUpgradeCard ? nextUpgInfo!.cost : b.cost;
                  const cardOk = isUpgradeCard ? Boolean(upgCheck?.ok) : check.ok;
                  const cardReason = isUpgradeCard ? upgCheck?.reason : check.reason;
                  const affordable = canAfford(player.resources, cardCost);
                  const fullyDone = built && !isUpgradeCard;
                  const missingPrereq = !isUpgradeCard && !built && b.requires.some((r) => !town.buildings.includes(r));
                  const buildingSprite = getTownBuildingSprite(town.faction, b.id);
                  const thumbSize = isMobile ? 56 : 62;

                  const thumbBorder = fullyDone
                    ? dwLv > 0
                      ? '1.5px solid #eab308'
                      : '1.5px solid rgba(74, 222, 128, 0.72)'
                    : cardOk
                      ? '1.5px solid #facc15'
                      : missingPrereq
                        ? '1px solid rgba(90, 74, 56, 0.45)'
                        : '1px solid rgba(145, 112, 62, 0.5)';

                  const thumbBg = fullyDone
                    ? dwLv > 0
                      ? 'radial-gradient(circle at 50% 60%, rgba(161, 98, 7, 0.42) 0%, rgba(20, 13, 7, 0.92) 100%)'
                      : 'radial-gradient(circle at 50% 60%, rgba(22, 101, 52, 0.4) 0%, rgba(14, 12, 8, 0.92) 100%)'
                    : cardOk
                      ? 'radial-gradient(circle at 50% 60%, rgba(180, 125, 24, 0.36) 0%, rgba(19, 13, 8, 0.92) 100%)'
                      : 'radial-gradient(circle at 50% 60%, rgba(42, 34, 26, 0.42) 0%, rgba(14, 10, 7, 0.94) 100%)';

                  const imgFilter = fullyDone
                    ? dwLv > 0
                      ? 'drop-shadow(0 0 5px rgba(250, 204, 21, 0.6)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7))'
                      : 'drop-shadow(0 2px 4px rgba(0, 0, 0, 0.7))'
                    : cardOk
                      ? 'brightness(1.08) saturate(1.08) drop-shadow(0 0 6px rgba(250, 204, 21, 0.55))'
                      : missingPrereq
                        ? 'grayscale(1) brightness(0.45) contrast(0.95)'
                        : 'grayscale(0.68) brightness(0.72)';

                  return (
                    <DelayedTooltip
                      key={b.id}
                      content={
                        <div>
                          <div className="font-heading" style={{ color: '#fde047', fontSize: 17, fontWeight: 700 }}>
                            {cardName}
                          </div>
                          <div style={{ marginTop: 4 }}>
                            {isUpgradeCard
                              ? `Upgrades dwelling to recruit ${UNITS[nextUpgInfo!.unitId].plural} (and promotes waiting recruits).`
                              : b.description}
                          </div>
                          {!isUpgradeCard && b.requires.length > 0 && (
                            <div style={{ color: '#93c5fd', marginTop: 5 }}>
                              Requires: {b.requires.map((r) => buildingDefs[r].name).join(', ')}
                            </div>
                          )}
                          {!fullyDone && !cardOk && cardReason && (
                            <div style={{ color: '#fca5a5', marginTop: 4 }}>{cardReason}</div>
                          )}
                        </div>
                      }
                    >
                      <div
                        style={{
                          padding: '8px 10px',
                          minHeight: 82,
                          borderRadius: 6,
                          background: fullyDone
                            ? 'rgba(22, 101, 52, 0.26)'
                            : isUpgradeCard
                              ? 'rgba(120, 53, 15, 0.28)'
                              : 'rgba(0,0,0,0.34)',
                          borderBottom: fullyDone
                            ? '2px solid #22c55e'
                            : cardOk
                              ? '2px solid #facc15'
                              : '1px solid #4e3b24',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                        }}
                      >
                        {/* Building Artwork Thumbnail with State Highlighting / Grayout */}
                        <div
                          style={{
                            position: 'relative',
                            width: thumbSize,
                            height: thumbSize,
                            flexShrink: 0,
                            borderRadius: 6,
                            border: thumbBorder,
                            background: thumbBg,
                            boxShadow: cardOk
                              ? 'inset 0 0 10px rgba(250, 204, 21, 0.22), 0 2px 6px rgba(0, 0, 0, 0.5)'
                              : 'inset 0 2px 5px rgba(0, 0, 0, 0.65)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            overflow: 'hidden',
                            padding: 3,
                          }}
                        >
                          <img
                            src={buildingSprite}
                            alt={cardName}
                            draggable={false}
                            style={{
                              width: '100%',
                              height: '100%',
                              objectFit: 'contain',
                              filter: imgFilter,
                              opacity: fullyDone || cardOk ? 1 : missingPrereq ? 0.62 : 0.84,
                              transition: 'filter 0.16s ease, opacity 0.16s ease',
                            }}
                          />
                        </div>

                        {/* Building Name, Costs & Action Button */}
                        <div
                          style={{
                            flex: 1,
                            minWidth: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            gap: 6,
                            height: '100%',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <span
                              className="font-heading"
                              style={{
                                fontSize: 15,
                                color: fullyDone
                                  ? '#86efac'
                                  : cardOk
                                    ? '#fde047'
                                    : missingPrereq
                                      ? '#a89a82'
                                      : '#e5d4b3',
                                fontWeight: 700,
                                lineHeight: 1.18,
                              }}
                            >
                              {cardName}
                            </span>
                            {isUpgradeCard && (
                              <img
                                src={UNITS[nextUpgInfo!.unitId].sprite}
                                alt={UNITS[nextUpgInfo!.unitId].name}
                                style={{
                                  width: 26,
                                  height: 26,
                                  objectFit: 'contain',
                                  flexShrink: 0,
                                  filter: cardOk ? undefined : 'grayscale(0.65) brightness(0.75)',
                                }}
                              />
                            )}
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, minHeight: 30 }}>
                            {fullyDone ? (
                              <span style={{ fontSize: 14, color: dwLv > 0 ? '#fde047' : '#86efac', fontWeight: 700 }}>
                                {dwLv > 0 ? 'Upgraded' : 'Built'}
                              </span>
                            ) : (
                              <>
                                <span
                                  style={{
                                    fontSize: 13,
                                    color: affordable ? '#facc15' : '#fca5a5',
                                    fontWeight: 700,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    flexWrap: 'wrap',
                                  }}
                                >
                                  {Object.entries(cardCost).map(([k, v]) => {
                                    const rm = RESOURCE_META[k as ResourceType];
                                    return (
                                      <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                                        <img src={rm.sprite} alt={rm.label} style={{ width: 16, height: 16, objectFit: 'contain' }} />
                                        {v}
                                      </span>
                                    );
                                  })}
                                </span>
                                <button
                                  className={`hmm-btn hmm-btn-sm ${cardOk ? 'hmm-btn-gold' : ''}`}
                                  style={{ padding: '4px 10px', fontSize: 13, flexShrink: 0 }}
                                  disabled={!cardOk}
                                  onClick={() =>
                                    isUpgradeCard && dwTier
                                      ? handleUpgradeDwelling(dwTier)
                                      : handleConstruct(b.id)
                                  }
                                >
                                  {isUpgradeCard ? 'Upgrade' : 'Build'}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </DelayedTooltip>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'tavern' && (
            <div>
              {!town.buildings.includes('tavern') ? (
                <div style={{ color: '#fca5a5', padding: 12 }}>Build a Tavern first to recruit new Heroes!</div>
              ) : state.heroes.filter((h) => h.ownerId === player.id).length >= MAX_HEROES_PER_PLAYER ? (
                <div style={{ color: '#fde68a', padding: 12 }}>
                  Hero limit reached ({MAX_HEROES_PER_PLAYER}/{MAX_HEROES_PER_PLAYER}).
                </div>
              ) : visitingHero ? (
                <div style={{ color: '#fde68a', padding: 12 }}>
                  Move {visitingHero.name} outside the town gate before hiring a new Hero.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(auto-fill, minmax(200px, 1fr))' : 'repeat(3, 1fr)', gap: 10 }}>
                  {(player.retreatedHeroes ?? []).map((rh) => (
                    <div
                      key={rh.id}
                      style={{
                        padding: 8,
                        borderRadius: 6,
                        background: 'rgba(120, 53, 15, 0.35)',
                        border: '1.5px solid #eab308',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <img
                          src={rh.portrait}
                          alt={rh.name}
                          style={{ width: 48, height: 48, borderRadius: 4, objectFit: 'cover', border: '1.5px solid #fde047' }}
                        />
                        <div>
                          <div className="font-heading" style={{ fontSize: 14, color: '#fde047', fontWeight: 700 }}>
                            {rh.name} (Lv.{rh.level})
                          </div>
                          <div style={{ fontSize: 12, color: '#86efac' }}>Retreated Veteran</div>
                          <div style={{ fontSize: 11, color: '#e5d4b3' }}>
                            ATK {rh.attack} / DEF {rh.defense} / PWR {rh.spellPower} / KNW {rh.knowledge}
                          </div>
                        </div>
                      </div>
                      <button
                        className="hmm-btn hmm-btn-gold hmm-btn-sm"
                        disabled={player.resources.gold < 2500}
                        onClick={() => onHireHero(town.id, rh.id)}
                      >
                        Re-Hire (2,500 Gold)
                      </button>
                    </div>
                  ))}
                  {tavernCandidates.map((h) => (
                    <div
                      key={h.id}
                      style={{
                        padding: 8,
                        borderRadius: 6,
                        background: 'rgba(0,0,0,0.35)',
                        border: '1px solid #8a6626',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <img
                          src={h.portrait}
                          alt={h.name}
                          style={{ width: 48, height: 48, borderRadius: 4, objectFit: 'cover', border: '1px solid #b58932' }}
                        />
                        <div>
                          <div className="font-heading" style={{ fontSize: 13, color: '#fde047', fontWeight: 700 }}>
                            {h.name}
                          </div>
                          <div style={{ fontSize: 12, color: '#d8c5a0' }}>{h.title}</div>
                          <div style={{ fontSize: 11, color: '#93c5fd' }}>Skill: {h.startingSkill}</div>
                        </div>
                      </div>
                      <button
                        className="hmm-btn hmm-btn-gold hmm-btn-sm"
                        disabled={player.resources.gold < 2500}
                        onClick={() => onHireHero(town.id, h.id)}
                      >
                        Hire (2,500 Gold)
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'market' && (
            <div>
              {!town.buildings.includes('marketplace') ? (
                <div style={{ color: '#fca5a5', padding: 12 }}>Build a Marketplace to trade resources!</div>
              ) : (() => {
                const effectiveBuy: ResourceType = buyRes === sellRes ? (sellRes === 'gold' ? 'wood' : 'gold') : buyRes;
                const activeRate = getMarketUnitRate(state, player, sellRes, effectiveBuy);
                const mktCount = getPlayerMarketplaceCount(state, player.id);
                const stepCounts = [1, 5, 10];
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '4px 6px' }}>
                    <div style={{ display: 'flex', alignItems: isMobile ? 'stretch' : 'center', flexDirection: isMobile ? 'column' : 'row', gap: isMobile ? 10 : 14, flexWrap: 'wrap' }}>
                      {/* Pay With */}
                      <div style={{ width: isMobile ? '100%' : undefined }}>
                        <div style={{ fontSize: 13, color: '#e5d4b3', fontWeight: 700, marginBottom: 5 }}>
                          Pay With
                        </div>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: isMobile ? 'repeat(auto-fill, minmax(58px, 1fr))' : 'repeat(7, 68px)',
                            gap: 5,
                            width: isMobile ? '100%' : undefined,
                          }}
                        >
                          {RESOURCE_TYPES.map((r) => (
                            <DelayedTooltip key={r} content={`Pay with ${RESOURCE_META[r].label} (Owned: ${player.resources[r].toLocaleString()})`}>
                              <button
                                className={`hmm-btn hmm-btn-sm ${sellRes === r ? 'hmm-btn-gold' : ''}`}
                                style={{
                                  width: '100%',
                                  padding: '5px 4px',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  gap: 2,
                                }}
                                onClick={() => {
                                  setSellRes(r);
                                  if (buyRes === r) setBuyRes(r === 'gold' ? 'wood' : 'gold');
                                }}
                              >
                                <img
                                  src={RESOURCE_META[r].sprite}
                                  alt={RESOURCE_META[r].label}
                                  style={{ width: 24, height: 24, objectFit: 'contain' }}
                                />
                                <span style={{ fontSize: 12, color: '#fde68a', fontFamily: 'Crimson Pro, serif', fontWeight: 700 }}>
                                  {player.resources[r].toLocaleString()}
                                </span>
                              </button>
                            </DelayedTooltip>
                          ))}
                        </div>
                      </div>

                      {!isMobile && <div style={{ fontSize: 22, color: '#d4af37', alignSelf: 'center', paddingTop: 18 }}>➔</div>}

                      {/* Receive (each tile displays its live exchange rate!) */}
                      <div style={{ width: isMobile ? '100%' : undefined }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
                          <span style={{ fontSize: 13, color: '#e5d4b3', fontWeight: 700 }}>
                            Receive
                          </span>
                          {mktCount > 1 && (
                            <DelayedTooltip content={`Owning ${mktCount} Marketplaces improves all trade exchange rates.`}>
                              <span style={{ fontSize: 12, color: '#86efac', fontWeight: 700 }}>
                                {mktCount} Markets Bonus
                              </span>
                            </DelayedTooltip>
                          )}
                        </div>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: isMobile ? 'repeat(auto-fill, minmax(68px, 1fr))' : 'repeat(6, 82px)',
                            gap: 5,
                            width: isMobile ? '100%' : undefined,
                          }}
                        >
                          {RESOURCE_TYPES.filter((r) => r !== sellRes).map((r) => {
                            const rate = getMarketUnitRate(state, player, sellRes, r);
                            const isSelected = effectiveBuy === r;
                            return (
                              <DelayedTooltip
                                key={r}
                                content={`${RESOURCE_META[r].label} — Trade ${rate.sellPerStep.toLocaleString()} ${RESOURCE_META[sellRes].label} for ${rate.buyPerStep.toLocaleString()} ${RESOURCE_META[r].label}`}
                              >
                                <button
                                  className={`hmm-btn hmm-btn-sm ${isSelected ? 'hmm-btn-green' : ''}`}
                                  style={{
                                    width: '100%',
                                    padding: '5px 4px',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    gap: 2,
                                  }}
                                  onClick={() => setBuyRes(r)}
                                >
                                  <img
                                    src={RESOURCE_META[r].sprite}
                                    alt={RESOURCE_META[r].label}
                                    style={{ width: 24, height: 24, objectFit: 'contain' }}
                                  />
                                  <span
                                    style={{
                                      fontSize: 12,
                                      color: isSelected ? '#dcfce7' : '#fde68a',
                                      fontFamily: 'Crimson Pro, serif',
                                      fontWeight: 700,
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {rate.rateLabel}
                                  </span>
                                </button>
                              </DelayedTooltip>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Exact Trade Action Row */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      {stepCounts.map((steps) => {
                        const buyAmt = steps * activeRate.buyPerStep;
                        const sellCost = getMarketTradeCost(state, player, sellRes, effectiveBuy, buyAmt);
                        const affordable = player.resources[sellRes] >= sellCost;
                        return (
                          <button
                            key={steps}
                            className="hmm-btn hmm-btn-gold hmm-btn-sm"
                            style={{
                              minWidth: isMobile ? 128 : 168,
                              flex: isMobile ? '1 1 128px' : undefined,
                              fontSize: isMobile ? 13 : 14,
                              padding: '6px 10px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 5,
                            }}
                            disabled={!affordable}
                            onClick={() => onTrade(sellRes, effectiveBuy, buyAmt)}
                          >
                            <span>-{sellCost.toLocaleString()}</span>
                            <img
                              src={RESOURCE_META[sellRes].sprite}
                              alt={RESOURCE_META[sellRes].label}
                              style={{ width: 18, height: 18, objectFit: 'contain' }}
                            />
                            <span>➔ +{buyAmt.toLocaleString()}</span>
                            <img
                              src={RESOURCE_META[effectiveBuy].sprite}
                              alt={RESOURCE_META[effectiveBuy].label}
                              style={{ width: 18, height: 18, objectFit: 'contain' }}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {tab === 'mage' && (
            <div>
              {maxGuildLv === 0 ? (
                <div style={{ color: '#fca5a5', padding: 12 }}>
                  Build Mage Guild Level 1 to unlock spells and automatic Mana refills!
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(auto-fill, minmax(170px, 1fr))' : 'repeat(3, 1fr)', gap: 8 }}>
                  {town.mageGuildSpells
                    .filter((sid) => SPELLS[sid].level <= maxGuildLv)
                    .map((sid) => {
                      const sp = SPELLS[sid];
                      return (
                        <div
                          key={sid}
                          style={{
                            padding: 7,
                            borderRadius: 5,
                            background: 'rgba(0,0,0,0.35)',
                            border: '1px solid #6b4e22',
                          }}
                        >
                          <div className="font-heading" style={{ fontSize: 12, color: sp.color, fontWeight: 700 }}>
                            {sp.icon} {sp.name} (Lv.{sp.level})
                          </div>
                          <div style={{ fontSize: 11, color: '#93c5fd' }}>Mana: {sp.manaCost}</div>
                          <div style={{ fontSize: 11, color: '#d8c5a0', lineHeight: 1.25 }}>{sp.description}</div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}
        </div>
        )}

        {/* Right (or full Army tab on mobile): Garrison & Visiting Hero Army Exchange */}
        {(!isMobile || tab === 'army') && (
        <div className="town-army-panel custom-scroll">
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 24, marginBottom: 5 }}>
              <span className="font-heading" style={{ fontSize: 15, color: '#fde047', fontWeight: 700 }}>
                Town Garrison
              </span>
            </div>
            <div className="army-strip">
              {town.garrison.map((s, idx) => {
                const isSel = selectedSlot?.kind === 'garrison' && selectedSlot.idx === idx;
                const isOver = dragOverSlot?.kind === 'garrison' && dragOverSlot.idx === idx;
                return (
                  <DelayedTooltip
                    key={idx}
                    content={s ? <UnitTooltipContent unitId={s.unitId} count={s.count} /> : null}
                  >
                    <div
                      draggable={!isMobile && Boolean(s)}
                      className={`army-slot ${isSel || isOver ? 'selected' : ''}`}
                      onDragStart={(e) => handleDragStart(e, 'garrison', idx)}
                      onDragOver={(e) => handleDragOver(e, 'garrison', idx)}
                      onDragLeave={() => setDragOverSlot(null)}
                      onDrop={(e) => handleDrop(e, 'garrison', idx)}
                      onDragEnd={() => {
                        dragSourceRef.current = null;
                        setDragOverSlot(null);
                        setSelectedSlot(null);
                      }}
                      onClick={() => handleSlotClick('garrison', idx)}
                      onDoubleClick={() => visitingHero && s && onQuickTransfer('garrison', idx)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onSplitStack('garrison', idx);
                      }}
                    >
                      {s && (
                        <>
                          <img src={UNITS[s.unitId].sprite} alt={UNITS[s.unitId].name} />
                          {getStackUpgradeTargetInTown(town, s.unitId) && (
                            <span
                              style={{
                                position: 'absolute',
                                top: 1,
                                left: 3,
                                fontSize: 11,
                                color: '#fde047',
                                textShadow: '0 1px 3px #000',
                                pointerEvents: 'none',
                              }}
                            >
                              ▲
                            </span>
                          )}
                          <span className="army-count-badge">{s.count}</span>
                        </>
                      )}
                    </div>
                  </DelayedTooltip>
                );
              })}
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 32, marginBottom: 4, gap: 6 }}>
              <DelayedTooltip content={visitingHero ? 'Click to open Hero Sheet' : null}>
                <span
                  className="font-heading"
                  onClick={() => visitingHero && onOpenVisitingHero?.(visitingHero.id)}
                  style={{
                    fontSize: 15,
                    fontWeight: 700,
                    color: visitingHero ? '#86efac' : '#c2b08e',
                    cursor: visitingHero ? 'pointer' : 'default',
                    textDecoration: visitingHero ? 'underline' : 'none',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    minWidth: 0,
                  }}
                >
                  {visitingHero ? visitingHero.name : 'No Hero in Town'}
                </span>
              </DelayedTooltip>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'nowrap', justifyContent: 'flex-end', flexShrink: 0 }}>
                {selectedSlot && selectedUpgradeTargetId && selectedUpgradeCost && (
                  <DelayedTooltip
                    content={`Promote ${selectedStackObj!.count} ${UNITS[selectedStackObj!.unitId].plural} to ${UNITS[selectedUpgradeTargetId].plural} (${Object.entries(selectedUpgradeCost)
                      .map(([k, v]) => `${v} ${RESOURCE_META[k as ResourceType].label}`)
                      .join(', ')})`}
                  >
                    <button
                      className="hmm-btn hmm-btn-gold hmm-btn-sm"
                      style={{ padding: '3px 8px', fontSize: 12, whiteSpace: 'nowrap' }}
                      disabled={!canAffordSelectedUpgrade}
                      onClick={() => {
                        onUpgradeStack(town.id, selectedSlot.kind, selectedSlot.idx);
                        setSelectedSlot(null);
                      }}
                    >
                      Upgrade ({selectedUpgradeCost.gold}g)
                    </button>
                  </DelayedTooltip>
                )}
                {visitingHero && hasGarrisonTroops && (
                  <button
                    className="hmm-btn hmm-btn-green hmm-btn-sm"
                    style={{ padding: '3px 8px', fontSize: 12, whiteSpace: 'nowrap' }}
                    onClick={onTakeAllGarrison}
                  >
                    Take All
                  </button>
                )}
                {selectedSlot && selectedStackObj && (() => {
                  const arr = selectedSlot.kind === 'garrison' ? town.garrison : visitingHero?.army;
                  const canSplit = Boolean(arr && selectedStackObj.count >= 2 && arr.some((x) => !x));
                  const splitTip =
                    selectedStackObj.count < 2
                      ? 'Need at least 2 units to split'
                      : !arr?.some((x) => !x)
                        ? 'No empty slot available'
                        : null;
                  return (
                    <>
                      {isMobile && visitingHero && (
                        <button
                          className="hmm-btn hmm-btn-green hmm-btn-sm"
                          style={{ padding: '3px 8px', fontSize: 12, whiteSpace: 'nowrap' }}
                          onClick={() => {
                            onQuickTransfer(selectedSlot.kind, selectedSlot.idx);
                            setSelectedSlot(null);
                          }}
                        >
                          {selectedSlot.kind === 'garrison' ? 'To Hero' : 'To Town'}
                        </button>
                      )}
                      <DelayedTooltip content={splitTip ?? 'Split selected stack in half'}>
                        <button
                          className="hmm-btn hmm-btn-sm"
                          style={{ padding: '3px 8px', fontSize: 12, whiteSpace: 'nowrap' }}
                          disabled={!canSplit}
                          onClick={() => {
                            onSplitStack(selectedSlot.kind, selectedSlot.idx, 'half');
                            setSelectedSlot(null);
                          }}
                        >
                          Split ½
                        </button>
                      </DelayedTooltip>
                      <DelayedTooltip content={splitTip ?? 'Split 1 unit off selected stack'}>
                        <button
                          className="hmm-btn hmm-btn-sm"
                          style={{ padding: '3px 8px', fontSize: 12, whiteSpace: 'nowrap' }}
                          disabled={!canSplit}
                          onClick={() => {
                            onSplitStack(selectedSlot.kind, selectedSlot.idx, 'one');
                            setSelectedSlot(null);
                          }}
                        >
                          Split 1
                        </button>
                      </DelayedTooltip>
                    </>
                  );
                })()}
              </div>
            </div>
            <div className="army-strip">
              {(visitingHero ? visitingHero.army : [null, null, null, null, null, null, null]).map((s, idx) => {
                const isSel = selectedSlot?.kind === 'visiting' && selectedSlot.idx === idx;
                const isOver = dragOverSlot?.kind === 'visiting' && dragOverSlot.idx === idx;
                return (
                  <DelayedTooltip
                    key={idx}
                    content={
                      !visitingHero ? (
                        'Move a Hero into this town to transfer troops'
                      ) : s ? (
                        <UnitTooltipContent unitId={s.unitId} count={s.count} />
                      ) : null
                    }
                  >
                    <div
                      draggable={!isMobile && Boolean(visitingHero && s)}
                      className={`army-slot ${isSel || isOver ? 'selected' : ''}`}
                      style={{ opacity: visitingHero ? 1 : 0.35, cursor: visitingHero ? 'pointer' : 'not-allowed' }}
                      onDragStart={(e) => visitingHero && handleDragStart(e, 'visiting', idx)}
                      onDragOver={(e) => handleDragOver(e, 'visiting', idx)}
                      onDragLeave={() => setDragOverSlot(null)}
                      onDrop={(e) => handleDrop(e, 'visiting', idx)}
                      onDragEnd={() => {
                        dragSourceRef.current = null;
                        setDragOverSlot(null);
                        setSelectedSlot(null);
                      }}
                      onClick={() => visitingHero && handleSlotClick('visiting', idx)}
                      onDoubleClick={() => visitingHero && s && onQuickTransfer('visiting', idx)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        if (visitingHero) onSplitStack('visiting', idx);
                      }}
                    >
                      {s && (
                        <>
                          <img src={UNITS[s.unitId].sprite} alt={UNITS[s.unitId].name} />
                          {getStackUpgradeTargetInTown(town, s.unitId) && (
                            <span
                              style={{
                                position: 'absolute',
                                top: 1,
                                left: 3,
                                fontSize: 11,
                                color: '#fde047',
                                textShadow: '0 1px 3px #000',
                                pointerEvents: 'none',
                              }}
                            >
                              ▲
                            </span>
                          )}
                          <span className="army-count-badge">{s.count}</span>
                        </>
                      )}
                    </div>
                  </DelayedTooltip>
                );
              })}
            </div>
          </div>
        </div>
        )}
      </div>
      )}
    </div>
  );
};
