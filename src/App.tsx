import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  advanceTurnToNextPlayer,
  castTownPortal,
  moveHeroAlongPath,
  resolveJoinOffer,
  resolveTreasureChest,
} from './engine/adventure';
import { ARTIFACTS } from './engine/data/artifacts';
import { executeAITurn } from './engine/ai';
import { applyCombatOutcomeToGame, canHeroUseTactics, initCombat } from './engine/combat';
import { cloneGameState, equipArtifact, getHeroEffectiveStats, optimizeHeroArtifacts, unequipArtifact } from './engine/helpers';
import { generateNewGame } from './engine/mapgen';
import { buildMeleeCombatSession, createDefaultMeleeConfig, MeleeConfig } from './engine/melee';
import { musicEngine } from './engine/music';
import { annotatePathDays, findAdventurePath, PathStep } from './engine/pathfinding';
import {
  autosaveGame,
  deleteSaveSlot,
  exportGameStateJson,
  listSaveSlots,
  loadGameFromSlot,
  parseImportedGameState,
  saveGameToSlot,
  SaveSlotMeta,
} from './engine/storage';
import {
  buildInTown,
  hireTavernHero,
  recruitCreature,
  recruitFromExternalDwelling,
  splitArmyStack,
  swapArmySlots,
  tradeMarketplace,
  transferAllGarrisonToHero,
  transferStackToArmy,
  upgradeStackInTown,
  upgradeTownDwelling,
} from './engine/town';
import {
  ArtifactSlot,
  BuildingId,
  CombatContext,
  CombatSide,
  CombatState,
  GameState,
  NewGameConfig,
  ResourceType,
  SecondarySkillId,
  SkillLevel,
} from './engine/types';
import { AdventureCanvas } from './ui/AdventureCanvas';
import { CombatView } from './ui/CombatView';
import { EncyclopediaModal } from './ui/EncyclopediaModal';
import { HeroExchangeModal } from './ui/HeroExchangeModal';
import { HeroModal } from './ui/HeroModal';
import { KingdomOverviewModal } from './ui/KingdomOverviewModal';
import { preloadCoreAssets } from './ui/imageCache';
import {
  ExternalDwellingModal,
  JoinOfferModal,
  LevelUpModal,
  SaveLoadModal,
  TreasureChestModal,
  VictoryModal,
} from './ui/Modals';
import { ResourceTopBar, SidebarHUD } from './ui/SidebarHUD';
import { TitleScreen } from './ui/TitleScreen';
import { MeleeSetupScreen } from './ui/MeleeSetupScreen';
import { TownScreen } from './ui/TownScreen';

function cloneState(s: GameState): GameState {
  return cloneGameState(s);
}

function computeHeroSavedPath(state: GameState, heroId: string | null): PathStep[] {
  if (!heroId) return [];
  const hero = state.heroes.find((h) => h.id === heroId);
  if (!hero || !hero.plannedTarget) return [];
  if (hero.x === hero.plannedTarget.x && hero.y === hero.plannedTarget.y) return [];
  const path = findAdventurePath(state, hero, hero.plannedTarget.x, hero.plannedTarget.y);
  return path && path.length > 0 ? path : [];
}

export function App() {
  const [game, setGame] = useState<GameState | null>(null);
  const [saves, setSaves] = useState<SaveSlotMeta[]>(() => listSaveSlots());
  const [plannedPath, setPlannedPath] = useState<PathStep[]>([]);
  const [cameraTarget, setCameraTarget] = useState<{ x: number; y: number; nonce: number } | null>(null);
  const [cameraView, setCameraView] = useState({ cx: 8, cy: 20, tilesW: 16, tilesH: 12 });

  const [openTownId, setOpenTownId] = useState<string | null>(null);
  const [openHeroModal, setOpenHeroModal] = useState(false);
  const [openKingdomOverview, setOpenKingdomOverview] = useState(false);
  const [openSaveLoad, setOpenSaveLoad] = useState(false);
  const [openCodex, setOpenCodex] = useState(false);
  const [exchangeHeroIds, setExchangeHeroIds] = useState<[string, string] | null>(null);

  const [activeCombat, setActiveCombat] = useState<{ state: CombatState; humanSide: CombatSide } | null>(null);
  const [meleeConfig, setMeleeConfig] = useState<MeleeConfig>(() => createDefaultMeleeConfig());
  const [meleeSetupOpen, setMeleeSetupOpen] = useState(false);
  const [meleeSession, setMeleeSession] = useState<{
    battleKey: number;
    gameState: GameState;
    combat: CombatState;
    humanSide: CombatSide;
  } | null>(null);
  const [aiBanner, setAiBanner] = useState<string | null>(null);
  const [isHeroMoving, setIsHeroMoving] = useState(false);
  const moveCancelRef = useRef(false);
  const moveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (moveTimerRef.current !== null) window.clearTimeout(moveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    preloadCoreAssets();
  }, []);

  // Automatically switch low-key faction music score to match active Town, Adventure Kingdom, or Melee Faction!
  useEffect(() => {
    if (game) {
      if (openTownId) {
        const t = game.towns.find((x) => x.id === openTownId);
        if (t) {
          musicEngine.setFaction(t.faction);
          return;
        }
      }
      const humanP = game.players.find((p) => !p.isAI) ?? game.players[0];
      if (humanP) musicEngine.setFaction(humanP.faction);
    } else if (meleeSetupOpen || meleeSession) {
      musicEngine.setFaction(meleeConfig.player.faction);
    }
  }, [game, openTownId, meleeSetupOpen, meleeSession, meleeConfig.player.faction]);

  const refreshSaves = () => setSaves(listSaveSlots());

  const jumpCamera = useCallback((x: number, y: number) => {
    setCameraTarget({ x, y, nonce: Date.now() + Math.random() });
  }, []);

  const handleStartNewGame = (config: NewGameConfig) => {
    const fresh = generateNewGame(config);
    setGame(fresh);
    setPlannedPath([]);
    setOpenTownId(null);
    setOpenHeroModal(false);
    setOpenKingdomOverview(false);
    setActiveCombat(null);
    autosaveGame(fresh);
    refreshSaves();
    const startHero = fresh.heroes[0];
    if (startHero) jumpCamera(startHero.x, startHero.y);
  };

  const handleLoadSlot = (slotId: string) => {
    const loaded = loadGameFromSlot(slotId);
    if (!loaded) return;
    setGame(loaded);
    const h = loaded.heroes.find((x) => x.id === loaded.selectedHeroId) ?? loaded.heroes[0];
    setPlannedPath(computeHeroSavedPath(loaded, h?.id ?? null));
    setOpenTownId(null);
    setOpenKingdomOverview(false);
    setOpenSaveLoad(false);
    setActiveCombat(null);
    if (h) jumpCamera(h.x, h.y);
  };

  const launchCombat = useCallback(
    (state: GameState, ctx: CombatContext, humanSide: CombatSide, _forceManual = false) => {
      const humanHeroId = humanSide === 'attacker' ? ctx.attackerHeroId : ctx.defenderHeroId;
      const humanHero = humanHeroId ? state.heroes.find((h) => h.id === humanHeroId) ?? null : null;
      const tacticsSide = canHeroUseTactics(humanHero, false) ? humanSide : null;
      const combat = initCombat(state, ctx, true, tacticsSide);
      setActiveCombat({ state: combat, humanSide });
    },
    []
  );

  // Execute a hero move smoothly step-by-step along plannedPath
  const executePlannedMove = useCallback(
    (overridePath?: PathStep[]) => {
      if (!game || aiBanner || activeCombat || isHeroMoving) return;
      const path = overridePath ?? plannedPath;
      if (path.length === 0 || !game.selectedHeroId) return;

      const heroId = game.selectedHeroId;
      moveCancelRef.current = false;
      setIsHeroMoving(true);

      const STEP_MS = 145;
      let working = cloneState(game);
      let remaining = [...path];
      const finalDest = remaining[remaining.length - 1];
      const startHero = working.heroes.find((h) => h.id === heroId);
      if (startHero && finalDest) {
        startHero.plannedTarget = { x: finalDest.x, y: finalDest.y };
      }

      const runNextStep = () => {
        if (moveCancelRef.current || remaining.length === 0) {
          setIsHeroMoving(false);
          const curHero = working.heroes.find((h) => h.id === heroId);
          if (remaining.length === 0) {
            if (curHero) curHero.plannedTarget = null;
            setGame(working);
            setPlannedPath([]);
          } else {
            setPlannedPath(
              curHero ? annotatePathDays(remaining, curHero.movement, curHero.maxMovement) : remaining
            );
          }
          return;
        }

        const nextStep = remaining[0];
        const isFinalStep = remaining.length === 1;
        const nextState = cloneState(working);
        const res = moveHeroAlongPath(nextState, heroId, [nextStep], true, isFinalStep);

        const movedHero = nextState.heroes.find((h) => h.id === heroId);
        if (movedHero) jumpCamera(movedHero.x, movedHero.y);

        if (res.triggeredCombat) {
          if (movedHero) movedHero.plannedTarget = null;
          setGame(nextState);
          setPlannedPath([]);
          setIsHeroMoving(false);
          launchCombat(nextState, res.triggeredCombat, 'attacker');
          return;
        }

        if (res.enteredTownId) {
          if (movedHero) movedHero.plannedTarget = null;
          setGame(nextState);
          setPlannedPath([]);
          setIsHeroMoving(false);
          setOpenTownId(res.enteredTownId);
          return;
        }

        if (res.openedChest || res.openedJoinOffer) {
          if (movedHero) movedHero.plannedTarget = null;
          setGame(nextState);
          setPlannedPath([]);
          setIsHeroMoving(false);
          return;
        }

        if (res.movedSteps === 0) {
          // Out of movement for today — keep hero.plannedTarget & remaining path highlighted for tomorrow!
          setGame(nextState);
          setPlannedPath(
            movedHero ? annotatePathDays(remaining, movedHero.movement, movedHero.maxMovement) : remaining
          );
          setIsHeroMoving(false);
          return;
        }

        working = nextState;
        remaining = remaining.slice(1);
        if (remaining.length === 0) {
          const arrivedHero = working.heroes.find((h) => h.id === heroId);
          if (arrivedHero) arrivedHero.plannedTarget = null;
          setGame(working);
          setPlannedPath([]);
          setIsHeroMoving(false);
          return;
        }
        if (movedHero) {
          remaining = annotatePathDays(remaining, movedHero.movement, movedHero.maxMovement);
        }
        setGame(nextState);
        setPlannedPath(remaining);

        moveTimerRef.current = window.setTimeout(runNextStep, STEP_MS);
      };

      runNextStep();
    },
    [game, aiBanner, activeCombat, isHeroMoving, plannedPath, jumpCamera, launchCombat]
  );

  // Click on Adventure Map tile: Click 1 = preview path, Click 2 on destination = move!
  const handleTileClick = useCallback(
    (tx: number, ty: number) => {
      if (!game || aiBanner || activeCombat) return;
      if (isHeroMoving) {
        // Clicking during a ride gracefully halts the hero on the current step!
        moveCancelRef.current = true;
        return;
      }
      const human = game.players.find((p) => !p.isAI);
      if (!human) return;

      // Clicked one of our own heroes?
      // - If already selected -> open Hero Sheet (or Town if in town)
      // - If adjacent to currently selected hero -> open Hero Exchange Modal to trade troops/items!
      // - Otherwise -> select that hero
      const clickedHero = game.heroes.find((h) => h.x === tx && h.y === ty && h.ownerId === human.id);
      if (clickedHero) {
        if (clickedHero.id === game.selectedHeroId) {
          if (clickedHero.inTownId) setOpenTownId(clickedHero.inTownId);
          else setOpenHeroModal(true);
          return;
        }
        const curHero = game.heroes.find((h) => h.id === game.selectedHeroId && h.ownerId === human.id);
        if (
          curHero &&
          Math.max(Math.abs(curHero.x - clickedHero.x), Math.abs(curHero.y - clickedHero.y)) <= 1
        ) {
          setExchangeHeroIds([curHero.id, clickedHero.id]);
          setPlannedPath([]);
          return;
        }
        setGame((g) => (g ? { ...g, selectedHeroId: clickedHero.id } : g));
        setPlannedPath(computeHeroSavedPath(game, clickedHero.id));
        return;
      }

      // If clicking the exact end of the already-planned path -> MOVE!
      const last = plannedPath[plannedPath.length - 1];
      if (last && last.x === tx && last.y === ty) {
        executePlannedMove();
        return;
      }

      // Otherwise compute & preview A* path from selected hero (and remember destination across days!)
      const hero = game.heroes.find((h) => h.id === game.selectedHeroId && h.ownerId === human.id);
      if (!hero) {
        // Clicking own town with no hero opens town
        const town = game.towns.find((t) => t.x === tx && t.y === ty && t.ownerId === human.id);
        if (town) setOpenTownId(town.id);
        return;
      }

      const path = findAdventurePath(game, hero, tx, ty);
      if (path && path.length > 0) {
        setGame((g) =>
          g
            ? {
                ...g,
                heroes: g.heroes.map((h) =>
                  h.id === hero.id ? { ...h, plannedTarget: { x: tx, y: ty } } : h
                ),
              }
            : g
        );
        setPlannedPath(path);
      } else {
        // Check if clicking own town directly
        const town = game.towns.find((t) => t.x === tx && t.y === ty && t.ownerId === human.id);
        if (town) setOpenTownId(town.id);
        else {
          setGame((g) =>
            g
              ? {
                  ...g,
                  heroes: g.heroes.map((h) =>
                    h.id === hero.id ? { ...h, plannedTarget: null } : h
                  ),
                }
              : g
          );
          setPlannedPath([]);
        }
      }
    },
    [game, aiBanner, activeCombat, isHeroMoving, plannedPath, executePlannedMove]
  );

  const handleTileDoubleClick = useCallback(
    (tx: number, ty: number) => {
      if (!game || aiBanner || activeCombat) return;
      const human = game.players.find((p) => !p.isAI);
      if (!human) return;
      const clickedHero = game.heroes.find((h) => h.x === tx && h.y === ty && h.ownerId === human.id);
      if (clickedHero && !clickedHero.inTownId) {
        setGame((g) => (g ? { ...g, selectedHeroId: clickedHero.id } : g));
        setOpenHeroModal(true);
        return;
      }
      const town = game.towns.find((t) => t.x === tx && t.y === ty && t.ownerId === human.id);
      if (town) {
        setOpenTownId(town.id);
        return;
      }
      const hero = game.heroes.find((h) => h.id === game.selectedHeroId && h.ownerId === human.id);
      if (!hero) return;
      const path = findAdventurePath(game, hero, tx, ty);
      if (path && path.length > 0) {
        executePlannedMove(path);
      }
    },
    [game, aiBanner, activeCombat, executePlannedMove]
  );

  // Multi-AI Sequential Turn Processor
  const continueTurnCycle = useCallback(
    (workingState: GameState) => {
      const next = cloneState(workingState);
      advanceTurnToNextPlayer(next);

      if (next.winnerPlayerId) {
        setGame(next);
        setAiBanner(null);
        return;
      }

      const curPlayer = next.players[next.currentPlayerIndex];
      if (!curPlayer.isAI) {
        // Back to Human's turn! Autosave cleanly and restore the selected hero's remembered path with fresh movement!
        const sel =
          next.heroes.find((h) => h.id === next.selectedHeroId) ??
          next.heroes.find((h) => h.ownerId === curPlayer.id);
        if (sel) next.selectedHeroId = sel.id;
        setGame(next);
        setAiBanner(null);
        autosaveGame(next);
        refreshSaves();
        setPlannedPath(computeHeroSavedPath(next, sel?.id ?? null));
        if (sel) jumpCamera(sel.x, sel.y);
        return;
      }

      // AI Player Turn!
      setGame(next);
      setAiBanner(`🤖 ${curPlayer.name} is taking their turn...`);

      window.setTimeout(() => {
        const aiState = cloneState(next);
        try {
          const outcome = executeAITurn(aiState, curPlayer.id);
          if (outcome.humanDefenseCombat) {
            setGame(aiState);
            setAiBanner(null);
            launchCombat(aiState, outcome.humanDefenseCombat, 'defender', true);
            return;
          }
        } catch (err) {
          console.error('AI turn error:', err);
        }
        continueTurnCycle(aiState);
      }, 320);
    },
    [jumpCamera, launchCombat]
  );

  const handleEndTurn = useCallback(() => {
    if (!game || aiBanner || activeCombat || game.winnerPlayerId) return;
    setPlannedPath([]);
    setOpenTownId(null);
    continueTurnCycle(game);
  }, [game, aiBanner, activeCombat, continueTurnCycle]);

  // Global hotkeys (Esc closes topmost modal; ? toggles Codex on ANY screen!)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === '?') {
        setOpenCodex((v) => !v);
        return;
      }
      if (e.key === 'Escape' && openCodex) {
        setOpenCodex(false);
        return;
      }
      if (!game || activeCombat) return;
      if (e.key === 'Escape') {
        if (isHeroMoving) {
          moveCancelRef.current = true;
          return;
        }
        if (exchangeHeroIds) {
          setExchangeHeroIds(null);
          return;
        }
        if (openHeroModal) {
          setOpenHeroModal(false);
          return;
        }
        if (openKingdomOverview) {
          setOpenKingdomOverview(false);
          return;
        }
        if (openSaveLoad) {
          setOpenSaveLoad(false);
          return;
        }
        if (openTownId) {
          setOpenTownId(null);
          return;
        }
        if (plannedPath.length > 0 && game.selectedHeroId) {
          const hid = game.selectedHeroId;
          setGame((g) =>
            g
              ? {
                  ...g,
                  heroes: g.heroes.map((h) => (h.id === hid ? { ...h, plannedTarget: null } : h)),
                }
              : g
          );
          setPlannedPath([]);
        }
        return;
      }
      if (openTownId || openHeroModal || openSaveLoad || openCodex || exchangeHeroIds) return;
      if (e.key === 'r' || e.key === 'R' || e.key === 'k' || e.key === 'K') {
        setOpenKingdomOverview((v) => !v);
        return;
      }
      if (openKingdomOverview) return;
      if (e.key === 'e' || e.key === 'E') handleEndTurn();
      else if ((e.key === 'm' || e.key === 'M' || e.key === ' ') && plannedPath.length > 0) {
        e.preventDefault();
        executePlannedMove();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game, activeCombat, isHeroMoving, openTownId, openHeroModal, openKingdomOverview, openSaveLoad, openCodex, exchangeHeroIds, plannedPath, handleEndTurn, executePlannedMove]);

  // Finish Combat -> Apply outcome to GameState & resume AI cycle if AI was attacking!
  const handleFinishCombat = (finishedCombat: CombatState) => {
    if (!game) return;
    const next = cloneState(game);
    const wasAIDefense =
      activeCombat?.humanSide === 'defender' || Boolean(next.players[next.currentPlayerIndex]?.isAI);
    applyCombatOutcomeToGame(next, finishedCombat);
    setActiveCombat(null);
    setGame(next);

    if (wasAIDefense && !next.winnerPlayerId) {
      continueTurnCycle(next);
    }
  };

  const handleUpdateCombat = useCallback((nextCombat: CombatState) => {
    setActiveCombat((prev) => (prev ? { ...prev, state: nextCombat } : null));
  }, []);

  // Replay Auto-Resolved Battle Manually from pre-battle snapshot (preserving defender side on AI attacks!)
  const handleReplayManually = (preBattleJson: string, ctx: CombatContext) => {
    const restored = parseImportedGameState(preBattleJson);
    const humanPlayer = restored.players.find((p) => !p.isAI);
    const attHero = restored.heroes.find((h) => h.id === ctx.attackerHeroId);
    const replaySide: CombatSide =
      humanPlayer && attHero && attHero.ownerId === humanPlayer.id
        ? 'attacker'
        : activeCombat?.humanSide ?? 'defender';
    setGame(restored);
    launchCombat(restored, ctx, replaySide, true);
  };

  const handleStartMeleeBattle = useCallback(() => {
    const session = buildMeleeCombatSession(meleeConfig);
    setMeleeSession({ ...session, battleKey: Date.now() });
    setMeleeSetupOpen(false);
  }, [meleeConfig]);

  if (!game) {
    if (meleeSession) {
      return (
        <>
          <CombatView
            key={meleeSession.battleKey}
            gameState={meleeSession.gameState}
            combat={meleeSession.combat}
            humanSide={meleeSession.humanSide}
            onUpdateCombat={(nextCombat) =>
              setMeleeSession((prev) => (prev ? { ...prev, combat: nextCombat } : null))
            }
            onFinishCombat={() => {
              setMeleeSession(null);
              setMeleeSetupOpen(true);
            }}
            onOpenCodex={() => setOpenCodex(true)}
            meleeActions={{
              onRematch: handleStartMeleeBattle,
              onConfigure: () => {
                setMeleeSession(null);
                setMeleeSetupOpen(true);
              },
              onMainMenu: () => {
                setMeleeSession(null);
                setMeleeSetupOpen(false);
              },
            }}
          />
          {openCodex && <EncyclopediaModal onClose={() => setOpenCodex(false)} />}
        </>
      );
    }

    if (meleeSetupOpen) {
      return (
        <>
          <MeleeSetupScreen
            config={meleeConfig}
            onChangeConfig={setMeleeConfig}
            onStartBattle={handleStartMeleeBattle}
            onOpenCodex={() => setOpenCodex(true)}
            onBack={() => setMeleeSetupOpen(false)}
          />
          {openCodex && <EncyclopediaModal onClose={() => setOpenCodex(false)} />}
        </>
      );
    }

    return (
      <>
        <TitleScreen
          saves={saves}
          onStartNewGame={handleStartNewGame}
          onOpenMelee={() => setMeleeSetupOpen(true)}
          onLoadSave={handleLoadSlot}
          onOpenLoadModal={() => setOpenSaveLoad(true)}
          onOpenCodex={() => setOpenCodex(true)}
        />
        {openCodex && <EncyclopediaModal onClose={() => setOpenCodex(false)} />}
        {openSaveLoad && (
          <SaveLoadModal
            canSave={false}
            saves={saves}
            onSaveNew={() => {}}
            onOverwrite={() => {}}
            onLoad={handleLoadSlot}
            onDelete={(id) => {
              deleteSaveSlot(id);
              refreshSaves();
            }}
            onExportJson={() => {}}
            onImportJson={(text) => {
              const imported = parseImportedGameState(text);
              setGame(imported);
              setOpenSaveLoad(false);
              autosaveGame(imported);
              refreshSaves();
            }}
            onClose={() => setOpenSaveLoad(false)}
          />
        )}
      </>
    );
  }

  const human = game.players.find((p) => !p.isAI) ?? game.players[0];
  const selectedHero =
    game.heroes.find((h) => h.id === game.selectedHeroId && h.ownerId === human.id) ??
    game.heroes.find((h) => h.ownerId === human.id) ??
    null;
  const adjacentAllyHero = selectedHero
    ? game.heroes.find(
        (h) =>
          h.ownerId === human.id &&
          h.id !== selectedHero.id &&
          Math.max(Math.abs(h.x - selectedHero.x), Math.abs(h.y - selectedHero.y)) <= 1
      ) ?? null
    : null;
  const exchangeHeroA = exchangeHeroIds ? game.heroes.find((h) => h.id === exchangeHeroIds[0]) ?? null : null;
  const exchangeHeroB = exchangeHeroIds ? game.heroes.find((h) => h.id === exchangeHeroIds[1]) ?? null : null;
  const heroWithLevelUp = game.heroes.find((h) => h.ownerId === human.id && Boolean(h.pendingLevelUp)) ?? null;

  return (
    <div className="game-layout">
      <ResourceTopBar
        state={game}
        onOpenSaveLoad={() => setOpenSaveLoad(true)}
        onOpenKingdomOverview={() => setOpenKingdomOverview(true)}
        onOpenCodex={() => setOpenCodex(true)}
        onReturnToTitle={() => setGame(null)}
      />

      <AdventureCanvas
        state={game}
        plannedPath={plannedPath}
        cameraTarget={cameraTarget}
        paused={Boolean(openTownId || activeCombat || openKingdomOverview)}
        onTileClick={handleTileClick}
        onTileDoubleClick={handleTileDoubleClick}
        onCameraChange={setCameraView}
        onOpenHeroModal={(heroId?: string) => {
          if (heroId) {
            setGame((g) => (g ? { ...g, selectedHeroId: heroId } : g));
            setPlannedPath(computeHeroSavedPath(game, heroId));
            setOpenHeroModal(true);
            return;
          }
          if (selectedHero) setOpenHeroModal(true);
        }}
        onOpenTown={(tid) => setOpenTownId(tid)}
        onJumpCamera={jumpCamera}
        onSelectHero={(hid) => {
          setGame((g) => (g ? { ...g, selectedHeroId: hid } : g));
          const target = game.heroes.find((h) => h.id === hid);
          if (target) jumpCamera(target.x, target.y);
          setPlannedPath(computeHeroSavedPath(game, hid));
        }}
      />

      <SidebarHUD
        state={game}
        cameraView={cameraView}
        onJumpCamera={jumpCamera}
        onSelectHero={(hid) => {
          if (hid === game.selectedHeroId) {
            setOpenHeroModal(true);
            return;
          }
          setGame((g) => (g ? { ...g, selectedHeroId: hid } : g));
          setPlannedPath(computeHeroSavedPath(game, hid));
        }}
        onOpenTown={(tid) => setOpenTownId(tid)}
        onOpenHeroModal={() => selectedHero && setOpenHeroModal(true)}
        adjacentAllyHero={adjacentAllyHero ? { id: adjacentAllyHero.id, name: adjacentAllyHero.name } : null}
        onOpenExchange={(otherId) => selectedHero && setExchangeHeroIds([selectedHero.id, otherId])}
        onEndTurn={handleEndTurn}
        onMovePlanned={() => executePlannedMove()}
        hasPlannedPath={plannedPath.length > 0}
        isAITurn={Boolean(aiBanner) || isHeroMoving}
      />

      {/* AI Turn Banner */}
      {aiBanner && <div className="hmm-panel ai-banner">{aiBanner}</div>}

      {/* Full-Screen Kingdom Overview */}
      {openKingdomOverview && !openTownId && !openHeroModal && !activeCombat && (
        <KingdomOverviewModal
          state={game}
          onClose={() => setOpenKingdomOverview(false)}
          onOpenCodex={() => setOpenCodex(true)}
          onOpenTown={(tid) => {
            setOpenKingdomOverview(false);
            setOpenTownId(tid);
          }}
          onLocateHero={(hid) => {
            setGame((g) => (g ? { ...g, selectedHeroId: hid } : g));
            const target = game.heroes.find((h) => h.id === hid);
            if (target) jumpCamera(target.x, target.y);
            setPlannedPath(computeHeroSavedPath(game, hid));
            setOpenKingdomOverview(false);
          }}
          onInspectHero={(hid) => {
            setGame((g) => (g ? { ...g, selectedHeroId: hid } : g));
            const target = game.heroes.find((h) => h.id === hid);
            if (target) jumpCamera(target.x, target.y);
            setPlannedPath(computeHeroSavedPath(game, hid));
            setOpenKingdomOverview(false);
            setOpenHeroModal(true);
          }}
        />
      )}

      {/* Town Screen Overlay */}
      {openTownId && (
        <TownScreen
          state={game}
          townId={openTownId}
          onClose={() => setOpenTownId(null)}
          onBuild={(tid: string, bid: BuildingId) => {
            setGame((prev) => {
              if (!prev) return prev;
              const next = cloneState(prev);
              return buildInTown(next, tid, bid) ? next : prev;
            });
          }}
          onUpgradeDwelling={(tid: string, tier: 1 | 2 | 3 | 4 | 5 | 6) => {
            setGame((prev) => {
              if (!prev) return prev;
              const next = cloneState(prev);
              return upgradeTownDwelling(next, tid, tier) ? next : prev;
            });
          }}
          onUpgradeStack={(tid: string, kind: 'garrison' | 'visiting', idx: number) => {
            setGame((prev) => {
              if (!prev) return prev;
              const next = cloneState(prev);
              return upgradeStackInTown(next, tid, kind, idx) ? next : prev;
            });
          }}
          onRecruit={(tid, uid, cnt, target) => {
            const next = cloneState(game);
            if (recruitCreature(next, tid, uid, cnt, target)) setGame(next);
          }}
          onHireHero={(tid, tplId) => {
            const next = cloneState(game);
            const h = hireTavernHero(next, tid, tplId);
            if (h) {
              next.selectedHeroId = h.id;
              setGame(next);
            }
          }}
          onTrade={(sell: ResourceType, buy: ResourceType, amt: number) => {
            const next = cloneState(game);
            const p = next.players.find((x) => x.id === human.id)!;
            if (tradeMarketplace(next, p, sell, buy, amt)) setGame(next);
          }}
          onSwapArmy={(srcKind, srcIdx, dstKind, dstIdx) => {
            const next = cloneState(game);
            const t = next.towns.find((x) => x.id === openTownId);
            if (!t) return;
            const vh =
              (t.visitingHeroId ? next.heroes.find((h) => h.id === t.visitingHeroId) : null) ??
              next.heroes.find((h) => h.ownerId === t.ownerId && h.x === t.x && h.y === t.y) ??
              null;
            if (vh && !t.visitingHeroId) {
              t.visitingHeroId = vh.id;
              vh.inTownId = t.id;
            }
            const srcArr = srcKind === 'garrison' ? t.garrison : vh?.army;
            const dstArr = dstKind === 'garrison' ? t.garrison : vh?.army;
            if (srcArr && dstArr) {
              const moved = swapArmySlots(
                srcArr,
                srcIdx,
                dstArr,
                dstIdx,
                srcKind === 'visiting',
                dstKind === 'visiting'
              );
              if (moved) {
                if (vh) vh.maxMovement = getHeroEffectiveStats(vh).maxMovement;
                setGame(next);
              }
            }
          }}
          onQuickTransfer={(srcKind, srcIdx) => {
            const next = cloneState(game);
            const t = next.towns.find((x) => x.id === openTownId);
            if (!t) return;
            const vh =
              (t.visitingHeroId ? next.heroes.find((h) => h.id === t.visitingHeroId) : null) ??
              next.heroes.find((h) => h.ownerId === t.ownerId && h.x === t.x && h.y === t.y) ??
              null;
            if (!vh) return;
            const ok =
              srcKind === 'garrison'
                ? transferStackToArmy(t.garrison, srcIdx, vh.army, false)
                : transferStackToArmy(vh.army, srcIdx, t.garrison, true);
            if (ok) {
              vh.maxMovement = getHeroEffectiveStats(vh).maxMovement;
              setGame(next);
            }
          }}
          onTakeAllGarrison={() => {
            const next = cloneState(game);
            const t = next.towns.find((x) => x.id === openTownId);
            if (!t) return;
            const vh =
              (t.visitingHeroId ? next.heroes.find((h) => h.id === t.visitingHeroId) : null) ??
              next.heroes.find((h) => h.ownerId === t.ownerId && h.x === t.x && h.y === t.y) ??
              null;
            if (vh && transferAllGarrisonToHero(t, vh)) {
              setGame(next);
            }
          }}
          onOpenVisitingHero={(hid) => {
            setGame((g) => (g ? { ...g, selectedHeroId: hid } : g));
            setOpenHeroModal(true);
          }}
          onSelectTown={(tid) => setOpenTownId(tid)}
          allowArrowNav={!openCodex && !openHeroModal}
          onOpenCodex={() => setOpenCodex(true)}
          onSplitStack={(kind, idx, mode = 'half') => {
            const next = cloneState(game);
            const t = next.towns.find((x) => x.id === openTownId);
            if (!t) return;
            const vh =
              (t.visitingHeroId ? next.heroes.find((h) => h.id === t.visitingHeroId) : null) ??
              next.heroes.find((h) => h.ownerId === t.ownerId && h.x === t.x && h.y === t.y) ??
              null;
            const arr = kind === 'garrison' ? t.garrison : vh?.army;
            if (arr && splitArmyStack(arr, idx, mode)) setGame(next);
          }}
        />
      )}

      {/* Hero Sheet Modal */}
      {openHeroModal && selectedHero && (
        <HeroModal
          hero={selectedHero}
          heroes={game.heroes.filter((h) => h.ownerId === human.id)}
          ownedTowns={game.towns.filter((t) => t.ownerId === human.id).map((t) => ({ id: t.id, name: t.name }))}
          isAITurn={Boolean(aiBanner) || isHeroMoving}
          onSelectHero={(hid) => {
            setGame((g) => (g ? { ...g, selectedHeroId: hid } : g));
            const target = game.heroes.find((h) => h.id === hid);
            if (target) jumpCamera(target.x, target.y);
            setPlannedPath(computeHeroSavedPath(game, hid));
          }}
          onCastTownPortal={(hid, townId) => {
            const next = cloneState(game);
            if (castTownPortal(next, hid, townId)) {
              setGame(next);
              setPlannedPath([]);
              const t = next.towns.find((x) => x.id === townId);
              if (t) jumpCamera(t.x, t.y);
            }
          }}
          allowArrowNav={!openCodex}
          onClose={() => setOpenHeroModal(false)}
          onOpenCodex={() => setOpenCodex(true)}
          onEquipArtifact={(hid, artId) => {
            const next = cloneState(game);
            const h = next.heroes.find((x) => x.id === hid);
            if (h) {
              equipArtifact(h, artId);
              setGame(next);
            }
          }}
          onUnequipArtifact={(hid, slot: ArtifactSlot) => {
            const next = cloneState(game);
            const h = next.heroes.find((x) => x.id === hid);
            if (h) {
              unequipArtifact(h, slot);
              setGame(next);
            }
          }}
          onOptimizeArtifacts={(hid) => {
            const next = cloneState(game);
            const h = next.heroes.find((x) => x.id === hid);
            if (h && optimizeHeroArtifacts(h)) {
              setGame(next);
            }
          }}
          onSwapArmy={(hid, a, b) => {
            const next = cloneState(game);
            const h = next.heroes.find((x) => x.id === hid);
            if (h) {
              swapArmySlots(h.army, a, h.army, b);
              setGame(next);
            }
          }}
          onSplitStack={(hid, idx, mode = 'half') => {
            const next = cloneState(game);
            const h = next.heroes.find((x) => x.id === hid);
            if (h && splitArmyStack(h.army, idx, mode)) setGame(next);
          }}
          onDismissStack={(hid, idx) => {
            const next = cloneState(game);
            const h = next.heroes.find((x) => x.id === hid);
            if (!h || !h.army[idx]) return;
            const nonEmpty = h.army.filter((s) => s && s.count > 0).length;
            if (nonEmpty <= 1) return;
            h.army[idx] = null;
            h.maxMovement = getHeroEffectiveStats(h).maxMovement;
            setGame(next);
          }}
        />
      )}

      {/* External Dwelling Recruit Modal */}
      {game.pendingDwelling && !activeCombat && (
        <ExternalDwellingModal
          state={game}
          heroId={game.pendingDwelling.heroId}
          objectId={game.pendingDwelling.objectId}
          onRecruit={(cnt, closeAfter) => {
            setGame((prev) => {
              if (!prev?.pendingDwelling) return prev;
              const next = cloneState(prev);
              recruitFromExternalDwelling(
                next,
                next.pendingDwelling!.heroId,
                next.pendingDwelling!.objectId,
                cnt
              );
              if (closeAfter) {
                next.pendingDwelling = null;
              }
              return next;
            });
          }}
          onClose={() => {
            setGame((prev) => {
              if (!prev) return prev;
              const next = cloneState(prev);
              next.pendingDwelling = null;
              return next;
            });
          }}
        />
      )}

      {/* Treasure Chest Modal */}
      {game.pendingChest && (
        <TreasureChestModal
          gold={game.pendingChest.gold}
          xp={game.pendingChest.xp}
          onChoose={(choice) => {
            const next = cloneState(game);
            resolveTreasureChest(next, choice);
            setGame(next);
          }}
        />
      )}

      {/* Roaming Army Join Offer Modal */}
      {game.pendingJoinOffer && (
        <JoinOfferModal
          offer={game.pendingJoinOffer}
          onDecision={(accept) => {
            const next = cloneState(game);
            const combatCtx = resolveJoinOffer(next, accept);
            setGame(next);
            if (combatCtx) {
              launchCombat(next, combatCtx, 'attacker');
            }
          }}
        />
      )}

      {/* Hero Level-Up Modal */}
      {heroWithLevelUp && !activeCombat && (
        <LevelUpModal
          hero={heroWithLevelUp}
          onChooseSkill={(skillId: SecondarySkillId, nextLevel: SkillLevel) => {
            const next = cloneState(game);
            const h = next.heroes.find((x) => x.id === heroWithLevelUp.id);
            if (h) {
              h.skills[skillId] = nextLevel;
              delete h.pendingLevelUp;
              const eff = getHeroEffectiveStats(h);
              h.maxMovement = eff.maxMovement;
              h.maxMana = eff.maxMana;
              setGame(next);
            }
          }}
        />
      )}

      {/* Tactical Combat Overlay */}
      {activeCombat && (
        <CombatView
          gameState={game}
          combat={activeCombat.state}
          humanSide={activeCombat.humanSide}
          onUpdateCombat={handleUpdateCombat}
          onFinishCombat={handleFinishCombat}
          onOpenCodex={() => setOpenCodex(true)}
          onReplayManually={handleReplayManually}
        />
      )}

      {/* Save / Load Modal */}
      {openSaveLoad && (
        <SaveLoadModal
          canSave={true}
          saves={saves}
          onSaveNew={(name) => {
            saveGameToSlot(game, name);
            refreshSaves();
          }}
          onOverwrite={(id, name) => {
            saveGameToSlot(game, name, id);
            refreshSaves();
          }}
          onLoad={handleLoadSlot}
          onDelete={(id) => {
            deleteSaveSlot(id);
            refreshSaves();
          }}
          onExportJson={() => exportGameStateJson(game)}
          onImportJson={(text) => {
            const imported = parseImportedGameState(text);
            setGame(imported);
            setOpenSaveLoad(false);
            autosaveGame(imported);
            refreshSaves();
          }}
          onClose={() => setOpenSaveLoad(false)}
        />
      )}

      {/* Hero-to-Hero Army & Artifact Exchange Modal */}
      {exchangeHeroA && exchangeHeroB && (
        <HeroExchangeModal
          heroA={exchangeHeroA}
          heroB={exchangeHeroB}
          onSwapArmy={(srcSide, srcIdx, dstSide, dstIdx) => {
            setGame((prev) => {
              if (!prev) return prev;
              const next = cloneState(prev);
              const ha = next.heroes.find((h) => h.id === exchangeHeroA.id);
              const hb = next.heroes.find((h) => h.id === exchangeHeroB.id);
              if (!ha || !hb) return prev;
              const srcArr = srcSide === 'a' ? ha.army : hb.army;
              const dstArr = dstSide === 'a' ? ha.army : hb.army;
              const ok = swapArmySlots(srcArr, srcIdx, dstArr, dstIdx, true, true);
              if (!ok) return prev;
              ha.maxMovement = getHeroEffectiveStats(ha).maxMovement;
              hb.maxMovement = getHeroEffectiveStats(hb).maxMovement;
              return next;
            });
          }}
          onQuickTransferStack={(srcSide, srcIdx) => {
            setGame((prev) => {
              if (!prev) return prev;
              const next = cloneState(prev);
              const ha = next.heroes.find((h) => h.id === exchangeHeroA.id);
              const hb = next.heroes.find((h) => h.id === exchangeHeroB.id);
              if (!ha || !hb) return prev;
              const ok =
                srcSide === 'a'
                  ? transferStackToArmy(ha.army, srcIdx, hb.army, true)
                  : transferStackToArmy(hb.army, srcIdx, ha.army, true);
              if (!ok) return prev;
              ha.maxMovement = getHeroEffectiveStats(ha).maxMovement;
              hb.maxMovement = getHeroEffectiveStats(hb).maxMovement;
              return next;
            });
          }}
          onSplitStack={(side, idx, mode = 'half') => {
            setGame((prev) => {
              if (!prev) return prev;
              const next = cloneState(prev);
              const h = next.heroes.find((x) => x.id === (side === 'a' ? exchangeHeroA.id : exchangeHeroB.id));
              if (!h || !splitArmyStack(h.army, idx, mode)) return prev;
              return next;
            });
          }}
          onTransferArtifact={(fromSide, artifactId, fromEquippedSlot) => {
            setGame((prev) => {
              if (!prev) return prev;
              const next = cloneState(prev);
              const fromH = next.heroes.find((h) => h.id === (fromSide === 'a' ? exchangeHeroA.id : exchangeHeroB.id));
              const toH = next.heroes.find((h) => h.id === (fromSide === 'a' ? exchangeHeroB.id : exchangeHeroA.id));
              if (!fromH || !toH) return prev;
              if (fromEquippedSlot) {
                if (fromH.artifacts[fromEquippedSlot] !== artifactId) return prev;
                delete fromH.artifacts[fromEquippedSlot];
              } else {
                const idx = fromH.backpack.indexOf(artifactId);
                if (idx === -1) return prev;
                fromH.backpack.splice(idx, 1);
              }
              toH.backpack.push(artifactId);
              // Auto-equip on receiver if that artifact's slot is open!
              const artDef = ARTIFACTS[artifactId];
              if (artDef && !toH.artifacts[artDef.slot]) {
                equipArtifact(toH, artifactId);
              }
              const effF = getHeroEffectiveStats(fromH);
              fromH.maxMana = effF.maxMana;
              fromH.maxMovement = effF.maxMovement;
              const effT = getHeroEffectiveStats(toH);
              toH.maxMana = effT.maxMana;
              toH.maxMovement = effT.maxMovement;
              return next;
            });
          }}
          onOpenCodex={() => setOpenCodex(true)}
          onClose={() => setExchangeHeroIds(null)}
        />
      )}

      {/* Royal Codex & Bestiary Modal */}
      {openCodex && <EncyclopediaModal onClose={() => setOpenCodex(false)} />}

      {/* Victory / Defeat Modal */}
      {(game.winnerPlayerId || human.eliminated) && !openSaveLoad && (
        <VictoryModal
          state={game}
          onNewGame={() => setGame(null)}
          onOpenLoad={() => setOpenSaveLoad(true)}
        />
      )}
    </div>
  );
}

export default App;
