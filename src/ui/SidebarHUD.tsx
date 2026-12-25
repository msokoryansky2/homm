import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Crown, Footprints, Hourglass, Map as MapIcon, Users, X } from 'lucide-react';
import { FACTIONS } from '../engine/data/factions';
import { SPELLS } from '../engine/data/spells';
import { UNITS } from '../engine/data/units';
import { getHeroEffectiveStats, getPlayerDailyIncome, RESOURCE_META, RESOURCE_TYPES } from '../engine/helpers';
import { getDisplayMovement } from '../engine/pathfinding';
import { isTownMaxedOut } from '../engine/town';
import { GameState } from '../engine/types';
import { DelayedTooltip, UnitTooltipContent } from './DelayedTooltip';
import { MusicControl } from './MusicControl';
import { useMobileLayout } from './useMobile';

interface SidebarHUDProps {
  state: GameState;
  cameraView: { cx: number; cy: number; tilesW: number; tilesH: number };
  quickCombat: boolean;
  onToggleQuickCombat: () => void;
  onJumpCamera: (x: number, y: number) => void;
  onSelectHero: (heroId: string) => void;
  onOpenTown: (townId: string) => void;
  onOpenHeroModal: () => void;
  onOpenSpellbook: () => void;
  onOpenExchange?: (otherHeroId: string) => void;
  adjacentAllyHero?: { id: string; name: string } | null;
  onOpenSaveLoad: () => void;
  onReturnToTitle: () => void;
  onEndTurn: () => void;
  onMovePlanned: () => void;
  hasPlannedPath: boolean;
  isAITurn: boolean;
}

export const ResourceTopBar: React.FC<{
  state: GameState;
  onOpenKingdomOverview: () => void;
  onOpenCodex: () => void;
}> = ({ state, onOpenKingdomOverview, onOpenCodex }) => {
  const { isMobile } = useMobileLayout();
  const human = state.players.find((p) => !p.isAI) ?? state.players[0];
  const income = getPlayerDailyIncome(state, human.id);

  return (
    <div className="resource-topbar">
      <div className="topbar-resources">
        {RESOURCE_TYPES.map((rt) => {
          const m = RESOURCE_META[rt];
          const inc = income[rt];
          return (
            <DelayedTooltip key={rt} content={`${m.label}: ${human.resources[rt].toLocaleString()} (+${inc}/day)`}>
              <div className="resource-pill">
                <img
                  src={m.sprite}
                  alt={m.label}
                  className="resource-pill-icon"
                />
                <span style={{ color: '#fef3c7' }}>{human.resources[rt].toLocaleString()}</span>
                {inc > 0 && <span className="resource-delta">+{inc}</span>}
              </div>
            </DelayedTooltip>
          );
        })}
      </div>

      <div className="topbar-actions">
        <DelayedTooltip
          content={
            <div>
              <div className="font-heading" style={{ color: '#fde047', fontWeight: 700 }}>
                Month {state.month} · Week {state.week} · Day {state.day}
              </div>
              {state.weekFlavor && <div style={{ marginTop: 4 }}>{state.weekFlavor}</div>}
            </div>
          }
        >
          <div className="font-heading topbar-date">
            <span className="topbar-date-full">
              Month {state.month} · Week {state.week} · Day {state.day}
            </span>
            <span className="topbar-date-compact">
              M{state.month}·W{state.week}·D{state.day}
            </span>
          </div>
        </DelayedTooltip>
        <MusicControl />
        <DelayedTooltip content="Realm Overview — All Cities & Heroes (R)">
          <button
            className="hmm-btn hmm-btn-sm topbar-action-btn"
            aria-label="Realm Overview"
            onClick={onOpenKingdomOverview}
          >
            {isMobile ? <Crown size={16} /> : 'Realm'}
          </button>
        </DelayedTooltip>
        <DelayedTooltip content="Royal Codex & Bestiary (?)">
          <button
            className="hmm-btn hmm-btn-sm topbar-action-btn"
            aria-label="Royal Codex"
            onClick={onOpenCodex}
          >
            {isMobile ? <BookOpen size={16} /> : 'Codex'}
          </button>
        </DelayedTooltip>
      </div>
    </div>
  );
};

export const SidebarHUD: React.FC<SidebarHUDProps> = ({
  state,
  cameraView,
  quickCombat,
  onToggleQuickCombat,
  onJumpCamera,
  onSelectHero,
  onOpenTown,
  onOpenHeroModal,
  onOpenSpellbook,
  onOpenExchange,
  adjacentAllyHero,
  onOpenSaveLoad,
  onReturnToTitle,
  onEndTurn,
  onMovePlanned,
  hasPlannedPath,
  isAITurn,
}) => {
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const { isMobile } = useMobileLayout();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const human = state.players.find((p) => !p.isAI) ?? state.players[0];
  const myHeroes = state.heroes.filter((h) => h.ownerId === human.id);
  const myTowns = state.towns.filter((t) => t.ownerId === human.id);
  const selectedHero = myHeroes.find((h) => h.id === state.selectedHeroId) ?? myHeroes[0] ?? null;
  const eff = selectedHero ? getHeroEffectiveStats(selectedHero) : null;
  const hasAdventureSpell = Boolean(selectedHero?.spells.some((id) => SPELLS[id]?.adventureOnly));
  const anyTownCanBuild = myTowns.some((t) => !t.builtToday && !isTownMaxedOut(t));
  const quickTown = myTowns.find((t) => !t.builtToday && !isTownMaxedOut(t)) ?? myTowns[0] ?? null;

  useEffect(() => {
    if (!isMobile && drawerOpen) setDrawerOpen(false);
  }, [isMobile, drawerOpen]);

  // Render crisp minimap
  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 264;
    canvas.width = size;
    canvas.height = size;
    const sx = size / state.width;
    const sy = size / state.height;

    // Ultra-fast ImageData pixel pass (instant even on 144x144 Huge maps!)
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const rgb: Record<string, [number, number, number]> = {
      grass: [106, 174, 62],
      forest: [76, 134, 86],
      volcanic: [76, 56, 82],
      cursed: [49, 61, 58],
      dirt: [143, 111, 68],
      road: [194, 166, 116],
      water: [29, 105, 158],
      mountain: [100, 102, 115],
    };

    const w = state.width;
    const h = state.height;
    for (let py = 0; py < size; py++) {
      const ty = Math.min(h - 1, Math.floor((py * h) / size));
      const rowOff = ty * w;
      for (let px = 0; px < size; px++) {
        const tx = Math.min(w - 1, Math.floor((px * w) / size));
        const di = (py * size + px) * 4;
        if (!human.explored[rowOff + tx]) {
          data[di] = 12;
          data[di + 1] = 9;
          data[di + 2] = 7;
          data[di + 3] = 255;
        } else {
          const tile = state.tiles[rowOff + tx];
          const c = rgb[tile.terrain] ?? [68, 68, 68];
          const shade = tile.decor === 'tree' ? 0.72 : 1;
          data[di] = Math.round(c[0] * shade);
          data[di + 1] = Math.round(c[1] * shade);
          data[di + 2] = Math.round(c[2] * shade);
          data[di + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // Towns (crisp bordered squares)
    for (const town of state.towns) {
      if (!human.explored[town.y * state.width + town.x]) continue;
      const owner = town.ownerId ? state.players.find((p) => p.id === town.ownerId) : null;
      const cx = (town.x + 0.5) * sx;
      const cy = (town.y + 0.5) * sy;
      ctx.fillStyle = '#0c0805';
      ctx.fillRect(cx - 5, cy - 5, 10, 10);
      ctx.fillStyle = owner ? owner.hexColor : '#e2e8f0';
      ctx.fillRect(cx - 3.5, cy - 3.5, 7, 7);
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - 3.5, cy - 3.5, 7, 7);
    }

    // Heroes: enemy heroes as crisp diamonds, our heroes as high-contrast circles, selected hero on top with gold ring!
    const visibleHeroes = state.heroes
      .filter((h) => human.explored[h.y * state.width + h.x])
      .sort((a, b) => {
        const score = (h: typeof a) => (h.id === state.selectedHeroId ? 2 : h.ownerId === human.id ? 1 : 0);
        return score(a) - score(b);
      });

    for (const hero of visibleHeroes) {
      const owner = state.players.find((p) => p.id === hero.ownerId);
      const cx = (hero.x + 0.5) * sx;
      const cy = (hero.y + 0.5) * sy;
      const isMine = hero.ownerId === human.id;
      const isSelected = hero.id === state.selectedHeroId;
      const fill = owner?.hexColor ?? '#ffffff';

      if (isMine) {
        const triPath = (r: number) => {
          ctx.beginPath();
          ctx.moveTo(cx, cy - r * 1.15);
          ctx.lineTo(cx + r * 1.05, cy + r * 0.85);
          ctx.lineTo(cx - r * 1.05, cy + r * 0.85);
          ctx.closePath();
        };

        if (isSelected) {
          // Prominent golden outer halo around currently selected hero triangle
          triPath(8.2);
          ctx.fillStyle = 'rgba(253, 224, 71, 0.3)';
          ctx.fill();
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        // High-contrast dark backing + player-color fill + crisp white rimmed triangle!
        triPath(isSelected ? 5.6 : 5.0);
        ctx.fillStyle = '#0b0704';
        ctx.fill();

        triPath(isSelected ? 4.4 : 3.9);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = isSelected ? '#fef08a' : '#ffffff';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      } else {
        // Enemy hero: bold high-contrast crossed X marker (unmistakable vs square towns & triangle player heroes!)
        const arm = 5.2;
        const drawX = () => {
          ctx.beginPath();
          ctx.moveTo(cx - arm, cy - arm);
          ctx.lineTo(cx + arm, cy + arm);
          ctx.moveTo(cx + arm, cy - arm);
          ctx.lineTo(cx - arm, cy + arm);
        };
        ctx.save();
        ctx.lineCap = 'round';
        // Thick dark backing so X pops clearly over any terrain or town square
        drawX();
        ctx.strokeStyle = '#0b0704';
        ctx.lineWidth = 4.6;
        ctx.stroke();
        // Crisp light outer rim for instant shape contrast regardless of faction color
        drawX();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.8;
        ctx.stroke();
        // Enemy player color core
        drawX();
        ctx.strokeStyle = fill;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Camera viewport box
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(
      (cameraView.cx - cameraView.tilesW / 2) * sx,
      (cameraView.cy - cameraView.tilesH / 2) * sy,
      cameraView.tilesW * sx,
      cameraView.tilesH * sy
    );
  }, [state, cameraView, human, isMobile, drawerOpen]);

  const jumpFromMinimapPoint = (canvas: HTMLCanvasElement, clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    const tx = Math.max(0, Math.min(state.width - 1, Math.floor(((clientX - rect.left) / rect.width) * state.width)));
    const ty = Math.max(0, Math.min(state.height - 1, Math.floor(((clientY - rect.top) / rect.height) * state.height)));
    onJumpCamera(tx, ty);
  };

  const handleMinimapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    jumpFromMinimapPoint(e.currentTarget, e.clientX, e.clientY);
    if (isMobile) setDrawerOpen(false);
  };

  const sidebarContent = (
    <>
      {isMobile && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexShrink: 0,
          }}
        >
          <span className="font-heading" style={{ fontSize: 16, fontWeight: 700, color: '#fde047' }}>
            Command &amp; Map
          </span>
          <button
            className="hmm-btn hmm-btn-sm"
            aria-label="Close drawer"
            style={{ padding: '5px 10px' }}
            onClick={() => setDrawerOpen(false)}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Pinned Top: Minimap + Action Buttons + Selected Hero */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0 }}>
        {/* Minimap (clean single border, no nested box) */}
        <div style={{ display: 'flex', justifyContent: 'center' }}>
        <canvas
          ref={minimapRef}
          onClick={handleMinimapClick}
          style={{
            width: isMobile ? 176 : 204,
            height: isMobile ? 176 : 204,
            display: 'block',
            borderRadius: 4,
            border: '2px solid #8c6724',
            cursor: 'crosshair',
            touchAction: 'none',
          }}
        />
      </div>

      {/* Action Buttons — fixed slot layout so Selected Hero & lists never jump */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <button
          className="hmm-btn hmm-btn-gold"
          style={{ width: '100%', padding: '9px 14px', fontSize: 19 }}
          disabled={isAITurn}
          onClick={() => {
            if (isMobile) setDrawerOpen(false);
            onEndTurn();
          }}
        >
          End Turn{isMobile ? '' : ' (E)'}
        </button>
        <DelayedTooltip
          content={hasPlannedPath ? 'Move selected hero along the planned path (M / Space)' : 'Click a destination tile on the map to plan a route'}
        >
          <button
            className={`hmm-btn ${hasPlannedPath ? 'hmm-btn-green' : ''}`}
            style={{ width: '100%', padding: '7px 12px', fontSize: 16 }}
            disabled={!hasPlannedPath || isAITurn}
            onClick={() => {
              if (isMobile) setDrawerOpen(false);
              onMovePlanned();
            }}
          >
            Move Along Path{isMobile ? '' : ' (M)'}
          </button>
        </DelayedTooltip>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <DelayedTooltip
            content={
              hasAdventureSpell
                ? 'Cast Town Portal to warp to an owned town'
                : 'Requires a hero who has learned Town Portal (Mage Guild Lv. 3)'
            }
          >
            <button
              className="hmm-btn hmm-btn-sm"
              style={{ width: '100%', padding: '5px 8px', fontSize: 14, whiteSpace: 'nowrap' }}
              disabled={!hasAdventureSpell || !selectedHero || isAITurn}
              onClick={() => {
                if (isMobile) setDrawerOpen(false);
                onOpenSpellbook();
              }}
            >
              Town Portal
            </button>
          </DelayedTooltip>
          <DelayedTooltip
            content={
              adjacentAllyHero
                ? `Exchange troops & artifacts with ${adjacentAllyHero.name}`
                : 'Move adjacent to an allied Hero to trade troops & artifacts'
            }
          >
            <button
              className={`hmm-btn hmm-btn-sm ${adjacentAllyHero ? 'hmm-btn-green' : ''}`}
              style={{
                width: '100%',
                padding: '5px 8px',
                fontSize: 14,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
              disabled={!adjacentAllyHero || !onOpenExchange || isAITurn}
              onClick={() => {
                if (!adjacentAllyHero) return;
                if (isMobile) setDrawerOpen(false);
                onOpenExchange?.(adjacentAllyHero.id);
              }}
            >
              {adjacentAllyHero ? `Trade: ${adjacentAllyHero.name.split(' ')[0]}` : 'Trade Hero'}
            </button>
          </DelayedTooltip>
        </div>
      </div>

      <div className="sidebar-divider" />

      {/* Selected Hero Section — borderless inside sidebar! */}
      {selectedHero && eff && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <DelayedTooltip content="Click to open Hero Sheet">
            <div
              onClick={() => {
                if (isMobile) setDrawerOpen(false);
                onOpenHeroModal();
              }}
              style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer' }}
            >
              <img
                src={selectedHero.portrait}
                alt={selectedHero.name}
                style={{
                  width: 62,
                  height: 62,
                  borderRadius: 6,
                  border: '2px solid #eab308',
                  objectFit: 'cover',
                }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="font-heading" style={{ fontSize: 18, color: '#fde047', fontWeight: 700 }}>
                  {selectedHero.name}
                </div>
                <div style={{ fontSize: 14, color: '#d8c5a0' }}>
                  Lv.{selectedHero.level} {selectedHero.title || FACTIONS[selectedHero.faction].name}
                </div>
                <div style={{ display: 'flex', gap: 8, fontSize: 14, marginTop: 2, color: '#f5ead6', whiteSpace: 'nowrap' }}>
                  <span>Atk {eff.attack}</span>
                  <span>Def {eff.defense}</span>
                  <span>Pwr {eff.spellPower}</span>
                  <span>Knw {eff.knowledge}</span>
                  <span style={{ color: '#86efac', fontWeight: 600 }}>Spd {eff.maxMovement}</span>
                </div>
              </div>
            </div>
          </DelayedTooltip>

          {/* Movement & Mana Bars */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13 }}>
            <DelayedTooltip
              content={
                <div>
                  <div className="font-heading" style={{ color: '#fde047', fontSize: 16, fontWeight: 700 }}>
                    Effective Speed: {eff.maxMovement} steps/day
                  </div>
                  <div style={{ marginTop: 4 }}>
                    {eff.maxMovement} tiles on grass · {eff.maxMovement * 2} on roads
                  </div>
                  {eff.slowestUnitName && (
                    <div style={{ marginTop: 4, color: '#93c5fd' }}>
                      Slowest unit: <strong>{eff.slowestUnitName}</strong> (Speed {eff.slowestUnitSpeed})
                    </div>
                  )}
                  {eff.bonusMove > 0 && (
                    <div style={{ marginTop: 3, color: '#86efac' }}>Artifacts: +{eff.bonusMove}</div>
                  )}
                  {eff.logisticsPct > 0 && (
                    <div style={{ marginTop: 3, color: '#86efac' }}>Logistics: +{eff.logisticsPct}%</div>
                  )}
                </div>
              }
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                  <span>Move</span>
                  <strong>
                    {getDisplayMovement(selectedHero.movement)}/{eff.maxMovement}
                  </strong>
                </div>
                <div style={{ height: 7, background: '#111', borderRadius: 4, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${getDisplayMovement(selectedHero.movement) === 0 ? 0 : Math.min(100, (selectedHero.movement / eff.maxMovement) * 100)}%`,
                      height: '100%',
                      background: '#4ade80',
                    }}
                  />
                </div>
              </div>
            </DelayedTooltip>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                <span>Mana</span>
                <strong>
                  {selectedHero.mana}/{eff.maxMana}
                </strong>
              </div>
              <div style={{ height: 7, background: '#111', borderRadius: 4, overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${Math.min(100, (selectedHero.mana / eff.maxMana) * 100)}%`,
                    height: '100%',
                    background: '#38bdf8',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Hero Army Strip */}
          <div className="army-strip">
            {selectedHero.army.map((s, idx) => (
              <DelayedTooltip
                key={idx}
                content={s ? <UnitTooltipContent unitId={s.unitId} count={s.count} /> : null}
              >
                <div
                  className="army-slot"
                  onClick={() => {
                    if (isMobile) setDrawerOpen(false);
                    onOpenHeroModal();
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
            ))}
          </div>
        </div>
      )}

      </div>

      <div className="sidebar-divider" />

      {/* Scrollable Middle: Heroes & Towns Quick Switchers */}
      <div
        className="custom-scroll"
        style={{
          flex: '1 1 auto',
          minHeight: 0,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 5,
          paddingRight: 4,
        }}
      >
        {myHeroes.map((h) => (
          <button
            key={h.id}
            className={`hmm-btn hmm-btn-sm ${h.id === state.selectedHeroId ? 'hmm-btn-gold' : ''}`}
            onClick={() => {
              onSelectHero(h.id);
              onJumpCamera(h.x, h.y);
              if (isMobile) setDrawerOpen(false);
            }}
            style={{
              width: '100%',
              justifyContent: 'flex-start',
              padding: '5px 9px',
              gap: 9,
              textAlign: 'left',
            }}
          >
            <img
              src={h.portrait}
              alt={h.name}
              style={{ width: 30, height: 30, borderRadius: 4, objectFit: 'cover', border: '1px solid #9a7420' }}
            />
            <span style={{ flex: 1, fontSize: 15 }}>{h.name}</span>
            <span
              style={{
                fontFamily: 'Crimson Pro, Georgia, serif',
                fontSize: 14,
                fontWeight: 700,
                color: h.id === state.selectedHeroId ? '#1f1307' : '#86efac',
              }}
            >
              {getDisplayMovement(h.movement)}mp
            </span>
          </button>
        ))}

        {myTowns.map((t) => {
          const maxed = isTownMaxedOut(t);
          return (
            <DelayedTooltip
              key={t.id}
              content={
                maxed
                  ? `${t.name}: Fully built (all buildings and upgrades complete)`
                  : t.builtToday
                    ? `${t.name}: Already constructed a building today`
                    : `${t.name}: You can construct 1 building today`
              }
            >
              <button
                className="hmm-btn hmm-btn-sm"
                onClick={() => {
                  if (isMobile) setDrawerOpen(false);
                  onOpenTown(t.id);
                }}
                style={{
                  width: '100%',
                  justifyContent: 'flex-start',
                  padding: '5px 9px',
                  gap: 9,
                  textAlign: 'left',
                }}
              >
                <img
                  src={FACTIONS[t.faction].castleSprite}
                  alt={t.name}
                  style={{ width: 30, height: 30, objectFit: 'contain' }}
                />
                <span style={{ flex: 1, fontSize: 15 }}>{t.name}</span>
                <span
                  style={{
                    fontFamily: 'Crimson Pro, Georgia, serif',
                    fontSize: 14,
                    fontWeight: 600,
                    color: maxed ? '#86efac' : t.builtToday ? '#94a3b8' : '#fde047',
                  }}
                >
                  {maxed ? 'Maxed' : t.builtToday ? 'Built today' : 'Can build'}
                </span>
              </button>
            </DelayedTooltip>
          );
        })}
      </div>

      {/* Pinned Bottom: Auto-Resolve Battles + Save / Load & Menu */}
      <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="sidebar-divider" />
        <DelayedTooltip content="Automatically resolve battles instead of playing them manually (you can still Replay Manually afterward)">
          <label className="hmm-checkbox-row" style={{ color: quickCombat ? '#fde68a' : undefined }}>
            <span>Auto-Resolve Battles</span>
            <input
              type="checkbox"
              checked={quickCombat}
              onChange={onToggleQuickCombat}
            />
            <span className="hmm-checkbox-box" aria-hidden="true">
              ✓
            </span>
          </label>
        </DelayedTooltip>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
          <button
            className="hmm-btn hmm-btn-sm"
            style={{ width: '100%' }}
            onClick={() => {
              if (isMobile) setDrawerOpen(false);
              onOpenSaveLoad();
            }}
          >
            Save / Load
          </button>
          <button
            className="hmm-btn hmm-btn-sm"
            style={{ width: '100%' }}
            onClick={() => {
              if (isMobile) setDrawerOpen(false);
              onReturnToTitle();
            }}
          >
            Menu
          </button>
        </div>
      </div>
    </>
  );

  if (!isMobile) {
    return <aside className="sidebar-hud">{sidebarContent}</aside>;
  }

  return (
    <>
      {/* Mobile Floating Bottom Action Dock */}
      <div className="mobile-hud-dock" role="toolbar" aria-label="Adventure actions">
        {selectedHero && eff && (
          <button
            className="hmm-btn hmm-btn-sm mobile-dock-hero"
            aria-label={`Open ${selectedHero.name}`}
            onClick={onOpenHeroModal}
          >
            <img
              src={selectedHero.portrait}
              alt={selectedHero.name}
              style={{
                width: 34,
                height: 34,
                borderRadius: 4,
                border: '1.5px solid #eab308',
                objectFit: 'cover',
                flexShrink: 0,
              }}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, width: 38, minWidth: 0 }}>
              <div style={{ height: 5, background: '#111', borderRadius: 3, overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${getDisplayMovement(selectedHero.movement) === 0 ? 0 : Math.min(100, (selectedHero.movement / eff.maxMovement) * 100)}%`,
                    height: '100%',
                    background: '#4ade80',
                  }}
                />
              </div>
              <div style={{ height: 5, background: '#111', borderRadius: 3, overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${Math.min(100, (selectedHero.mana / eff.maxMana) * 100)}%`,
                    height: '100%',
                    background: '#38bdf8',
                  }}
                />
              </div>
            </div>
          </button>
        )}

        <button
          className={`hmm-btn hmm-btn-sm mobile-dock-btn ${hasPlannedPath ? 'hmm-btn-green' : ''}`}
          disabled={!hasPlannedPath || isAITurn}
          onClick={onMovePlanned}
        >
          <Footprints size={16} />
          <span>Move</span>
        </button>

        {adjacentAllyHero && onOpenExchange && (
          <button
            className="hmm-btn hmm-btn-sm hmm-btn-green mobile-dock-btn"
            disabled={isAITurn}
            onClick={() => onOpenExchange(adjacentAllyHero.id)}
          >
            <Users size={16} />
            <span>Trade</span>
          </button>
        )}

        {quickTown && (
          <button
            className="hmm-btn hmm-btn-sm mobile-dock-btn"
            aria-label={`Open ${quickTown.name}`}
            style={{ position: 'relative' }}
            onClick={() => onOpenTown(quickTown.id)}
          >
            <img
              src={FACTIONS[quickTown.faction].castleSprite}
              alt={quickTown.name}
              style={{ width: 22, height: 22, objectFit: 'contain' }}
            />
            <span>Town</span>
            {anyTownCanBuild && <span className="mobile-badge-dot" aria-hidden="true" />}
          </button>
        )}

        <button
          className="hmm-btn hmm-btn-sm hmm-btn-gold mobile-dock-btn"
          disabled={isAITurn}
          onClick={onEndTurn}
        >
          <Hourglass size={15} />
          <span>End</span>
        </button>

        <button
          className={`hmm-btn hmm-btn-sm mobile-dock-btn ${drawerOpen ? 'hmm-btn-gold' : ''}`}
          aria-label="Open map and command drawer"
          style={{ position: 'relative' }}
          onClick={() => setDrawerOpen((v) => !v)}
        >
          <MapIcon size={16} />
          <span>Map</span>
          {hasAdventureSpell && !drawerOpen && <span className="mobile-badge-dot" style={{ background: '#38bdf8' }} />}
        </button>
      </div>

      {/* Slide-Out Command & Minimap Drawer */}
      {drawerOpen && (
        <div
          className="mobile-drawer-backdrop"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            className="sidebar-hud mobile-drawer-panel"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};
