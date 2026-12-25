import React, { useRef, useState } from 'react';
import { FACTIONS } from '../engine/data/factions';
import { SECONDARY_SKILLS, SKILL_RANK_NAMES } from '../engine/data/skills';
import { SPELLS } from '../engine/data/spells';
import { UNITS } from '../engine/data/units';
import { formatStackGroupPhrase } from '../engine/helpers';
import { DelayedTooltip, UnitTooltipContent } from './DelayedTooltip';
import { SaveSlotMeta } from '../engine/storage';
import { FactionId, GameState, Hero, PendingJoinOffer, SecondarySkillId, SkillLevel, SpellId } from '../engine/types';

// ================= LEVEL-UP MODAL =================
export const LevelUpModal: React.FC<{
  hero: Hero;
  onChooseSkill: (skillId: SecondarySkillId, nextLevel: SkillLevel) => void;
}> = ({ hero, onChooseSkill }) => {
  const pending = hero.pendingLevelUp;
  if (!pending) return null;

  const statLabels = {
    attack: '⚔️ Attack +1',
    defense: '🛡️ Defense +1',
    spellPower: '🔥 Spell Power +1',
    knowledge: '📘 Knowledge +1',
  };

  return (
    <div className="modal-backdrop">
      <div className="hmm-parchment" style={{ width: 'min(520px, 94vw)', padding: 22, textAlign: 'center' }}>
        <h2 className="font-display" style={{ margin: '0 0 6px', fontSize: 24, color: '#6b3e0d' }}>
          Level Up!
        </h2>
        <div style={{ display: 'flex', justifyContent: 'center', margin: '10px 0' }}>
          <img
            src={hero.portrait}
            alt={hero.name}
            style={{ width: 82, height: 82, borderRadius: 8, border: '3px solid #8c6320', objectFit: 'cover' }}
          />
        </div>
        <p style={{ margin: '6px 0', fontSize: 17 }}>
          <strong>{hero.name}</strong> has reached <strong>Level {hero.level}</strong>!
        </p>
        <div
          className="font-heading"
          style={{
            display: 'inline-block',
            padding: '5px 14px',
            borderRadius: 20,
            background: '#2b1c11',
            color: '#fde047',
            fontSize: 14,
            marginBottom: 14,
          }}
        >
          {statLabels[pending.statIncreased]}
        </div>

        <div className="font-heading" style={{ fontSize: 14, marginBottom: 10, color: '#45270b' }}>
          Choose a Secondary Skill to learn or master:
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {pending.skillChoices.map((ch) => {
            const def = SECONDARY_SKILLS[ch.skillId];
            return (
              <button
                key={ch.skillId}
                className="hmm-btn"
                style={{ flexDirection: 'column', padding: 12, textAlign: 'center', gap: 5 }}
                onClick={() => onChooseSkill(ch.skillId, ch.nextLevel)}
              >
                <span style={{ fontSize: 24 }}>{def.icon}</span>
                <span style={{ color: '#fde047', fontSize: 14 }}>
                  {SKILL_RANK_NAMES[ch.nextLevel]} {def.name}
                </span>
                <span style={{ fontSize: 12, fontFamily: 'Crimson Pro, serif', fontWeight: 400, color: '#e7dac0' }}>
                  {def.descriptions[ch.nextLevel - 1]}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// ================= TREASURE CHEST MODAL =================
export const TreasureChestModal: React.FC<{
  gold: number;
  xp: number;
  onChoose: (choice: 'gold' | 'xp') => void;
}> = ({ gold, xp, onChoose }) => (
  <div className="modal-backdrop">
    <div className="hmm-parchment" style={{ width: 'min(440px, 92vw)', padding: 22, textAlign: 'center' }}>
      <h2 className="font-display" style={{ margin: '0 0 8px', color: '#6b3e0d' }}>
        Treasure Chest!
      </h2>
      <img
        src="./assets/objects/chest.png"
        alt="Treasure Chest"
        style={{ width: 84, height: 84, objectFit: 'contain', margin: '4px auto' }}
      />
      <p style={{ fontSize: 16, margin: '8px 0 16px' }}>
        After scouring the area, your scouts uncover an ancient chest brimming with gold. Claim the wealth for your
        treasury, or distribute it to the local peasants for heroic Experience?
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <button className="hmm-btn hmm-btn-gold" onClick={() => onChoose('gold')}>
          {gold.toLocaleString()} Gold
        </button>
        <button className="hmm-btn hmm-btn-green" onClick={() => onChoose('xp')}>
          {xp.toLocaleString()} XP
        </button>
      </div>
    </div>
  </div>
);

// ================= ROAMING ARMY JOIN OFFER MODAL =================
export const JoinOfferModal: React.FC<{
  offer: PendingJoinOffer;
  onDecision: (accept: boolean) => void;
}> = ({ offer, onDecision }) => {
  const u = UNITS[offer.unitId];
  const f = FACTIONS[u.faction];
  const groupPhrase = formatStackGroupPhrase(offer.count, u.plural);
  return (
    <div className="modal-backdrop">
      <div className="hmm-parchment" style={{ width: 'min(460px, 92vw)', padding: 22, textAlign: 'center' }}>
        <h2 className="font-display" style={{ margin: '0 0 8px', color: '#6b3e0d' }}>
          {offer.sameFaction ? 'Kindred Forces Rally!' : 'Creatures Offer to Join!'}
        </h2>
        <DelayedTooltip content={<UnitTooltipContent unitId={offer.unitId} />}>
          <img
            src={u.sprite}
            alt={u.name}
            style={{ width: 96, height: 96, objectFit: 'contain', margin: '4px auto', display: 'block' }}
          />
        </DelayedTooltip>
        <p style={{ fontSize: 16, margin: '8px 0 14px', lineHeight: 1.4 }}>
          {offer.sameFaction ? (
            <>
              <strong>{groupPhrase}</strong> recognize a fellow champion of <strong>{f.title}</strong> and eagerly offer to join your army!
            </>
          ) : (
            <>
              <strong>{groupPhrase}</strong>, awed by the strength of your forces, offer to join your banner.
            </>
          )}
        </p>
        {!offer.hasRoom && (
          <p style={{ fontSize: 13, color: '#991b1b', fontWeight: 700, margin: '0 0 12px' }}>
            Your hero has no empty army slot or matching stack to take them in.
          </p>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <button
            className="hmm-btn hmm-btn-green"
            disabled={!offer.hasRoom}
            onClick={() => onDecision(true)}
          >
            Welcome Them
          </button>
          <button className="hmm-btn hmm-btn-danger" onClick={() => onDecision(false)}>
            Attack for XP
          </button>
        </div>
      </div>
    </div>
  );
};

// ================= SPELLBOOK MODAL =================
export const SpellbookModal: React.FC<{
  hero: Hero;
  mode: 'adventure' | 'combat';
  ownedTowns?: Array<{ id: string; name: string }>;
  onSelectCombatSpell?: (spellId: SpellId) => void;
  onCastTownPortal?: (townId: string) => void;
  onClose: () => void;
}> = ({ hero, mode, ownedTowns = [], onSelectCombatSpell, onCastTownPortal, onClose }) => {
  const [pickingTown, setPickingTown] = useState(false);

  const visibleSpells = hero.spells
    .map((id) => SPELLS[id])
    .filter((s) => (mode === 'adventure' ? Boolean(s.adventureOnly) : !s.adventureOnly));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="hmm-parchment"
        style={{ width: 'min(660px, 94vw)', maxHeight: '85vh', overflowY: 'auto', padding: 20 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h2 className="font-display" style={{ margin: 0, fontSize: 22, color: '#5c340b' }}>
              📖 {hero.name}&apos;s Spellbook
            </h2>
            <div style={{ fontSize: 14, color: '#1d4ed8', fontWeight: 700 }}>
              Mana: {hero.mana} / {hero.maxMana}
            </div>
          </div>
          <button className="hmm-btn hmm-btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        {pickingTown ? (
          <div>
            <div className="font-heading" style={{ fontSize: 15, marginBottom: 10 }}>
              Select Destination Town for Town Portal (16 Mana):
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {ownedTowns.map((t) => (
                <button
                  key={t.id}
                  className="hmm-btn hmm-btn-gold"
                  onClick={() => {
                    onCastTownPortal?.(t.id);
                    onClose();
                  }}
                >
                  Warp to {t.name}
                </button>
              ))}
            </div>
          </div>
        ) : visibleSpells.length === 0 ? (
          <p style={{ fontSize: 16, padding: 14 }}>
            {mode === 'adventure'
              ? 'No Adventure Spells learned yet. Build a Level 3 Mage Guild to learn Town Portal!'
              : 'No Combat Spells learned yet.'}
          </p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {visibleSpells.map((sp) => {
              const canCast = hero.mana >= sp.manaCost;
              return (
                <button
                  key={sp.id}
                  disabled={!canCast}
                  onClick={() => {
                    if (sp.id === 'town_portal') {
                      setPickingTown(true);
                    } else {
                      onSelectCombatSpell?.(sp.id);
                      onClose();
                    }
                  }}
                  style={{
                    textAlign: 'left',
                    padding: 10,
                    borderRadius: 6,
                    cursor: canCast ? 'pointer' : 'not-allowed',
                    opacity: canCast ? 1 : 0.45,
                    border: '2px solid #8a6321',
                    background: 'rgba(35, 24, 15, 0.92)',
                    color: '#fef3c7',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="font-heading" style={{ fontSize: 14, color: sp.color, fontWeight: 700 }}>
                      {sp.icon} {sp.name}
                    </span>
                    <span style={{ fontSize: 12, color: '#7dd3fc', fontWeight: 700 }}>{sp.manaCost} Mana</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#e5d6b8', marginTop: 4 }}>{sp.description}</div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

// ================= SAVE / LOAD MODAL =================
export const SaveLoadModal: React.FC<{
  canSave: boolean;
  saves: SaveSlotMeta[];
  onSaveNew: (name: string) => void;
  onOverwrite: (slotId: string, name: string) => void;
  onLoad: (slotId: string) => void;
  onDelete: (slotId: string) => void;
  onExportJson: () => void;
  onImportJson: (text: string) => void;
  onClose: () => void;
}> = ({
  canSave,
  saves,
  onSaveNew,
  onOverwrite,
  onLoad,
  onDelete,
  onExportJson,
  onImportJson,
  onClose,
}) => {
  const [slotName, setSlotName] = useState('');
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        onImportJson(String(reader.result));
        setError('');
      } catch (err) {
        setError((err as Error).message || 'Invalid save file.');
      }
    };
    reader.readAsText(f);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="hmm-panel"
        style={{ width: 'min(620px, 95vw)', maxHeight: '86vh', overflowY: 'auto', padding: 18 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 className="font-display" style={{ margin: 0, fontSize: 20, color: '#fde047' }}>
            💾 Save &amp; Restore Realm
          </h2>
          <button className="hmm-btn hmm-btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        {canSave && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input
              placeholder="New save slot name (e.g. Before Siege)"
              value={slotName}
              onChange={(e) => setSlotName(e.target.value)}
              style={{
                flex: 1,
                padding: '7px 10px',
                borderRadius: 5,
                border: '1.5px solid #8a6626',
                background: '#120c08',
                color: '#fef3c7',
                fontSize: 14,
              }}
            />
            <button
              className="hmm-btn hmm-btn-gold hmm-btn-sm"
              onClick={() => {
                onSaveNew(slotName);
                setSlotName('');
              }}
            >
              Save Slot
            </button>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          {canSave && (
            <button className="hmm-btn hmm-btn-sm" onClick={onExportJson}>
              Export Save (.json)
            </button>
          )}
          <button className="hmm-btn hmm-btn-sm" onClick={() => fileRef.current?.click()}>
            Import Save (.json)
          </button>
          <input ref={fileRef} type="file" accept=".json" style={{ display: 'none' }} onChange={handleFile} />
        </div>

        {error && <div style={{ color: '#fca5a5', marginBottom: 10, fontSize: 13 }}>{error}</div>}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {saves.length === 0 ? (
            <div style={{ color: '#c2b08e', padding: 14, textAlign: 'center' }}>No saved games yet.</div>
          ) : (
            saves.map((s) => (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '8px 10px',
                  borderRadius: 5,
                  background: 'rgba(0,0,0,0.35)',
                  border:
                    s.id === 'autosave' || s.id === 'autosave_prev' ? '1px solid #38bdf8' : '1px solid #785923',
                }}
              >
                <div>
                  <div className="font-heading" style={{ fontSize: 14, color: '#fde047', fontWeight: 700 }}>
                    {s.name}
                  </div>
                  <div style={{ fontSize: 12, color: '#c2b08e' }}>
                    {s.playerName} ({FACTIONS[s.faction as FactionId]?.name ?? s.faction}) • M{s.month} W{s.week} D{s.day} • Seed {s.seed}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="hmm-btn hmm-btn-green hmm-btn-sm" onClick={() => onLoad(s.id)}>
                    Load
                  </button>
                  {canSave && s.id !== 'autosave' && s.id !== 'autosave_prev' && (
                    <button className="hmm-btn hmm-btn-sm" onClick={() => onOverwrite(s.id, s.name)}>
                      Overwrite
                    </button>
                  )}
                  <button className="hmm-btn hmm-btn-danger hmm-btn-sm" onClick={() => onDelete(s.id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

// ================= VICTORY / DEFEAT MODAL =================
export const VictoryModal: React.FC<{
  state: GameState;
  onNewGame: () => void;
  onOpenLoad?: () => void;
}> = ({ state, onNewGame, onOpenLoad }) => {
  const human = state.players.find((p) => !p.isAI);
  const humanEliminated = Boolean(human?.eliminated);
  const winner = state.players.find((p) => p.id === state.winnerPlayerId);
  if (!winner && !humanEliminated) return null;
  const humanWon = Boolean(winner && !winner.isAI && !humanEliminated);

  return (
    <div className="modal-backdrop">
      <div className="hmm-parchment" style={{ width: 'min(480px, 92vw)', padding: 26, textAlign: 'center' }}>
        <h2 className="font-display" style={{ margin: '0 0 8px', fontSize: 28, color: humanWon ? '#7c470b' : '#991b1b' }}>
          {humanWon ? 'Glorious Victory!' : 'Defeat — Your Kingdom Has Fallen'}
        </h2>
        <p style={{ fontSize: 17, margin: '10px 0 18px', lineHeight: 1.4 }}>
          {humanWon
            ? `${winner!.name} has conquered all rival lords in Month ${state.month}, Week ${state.week}, Day ${state.day} (${state.totalDays} days)!`
            : `All of your heroes and towns have been lost by Month ${state.month}, Week ${state.week}, Day ${state.day}.`}
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
          {!humanWon && onOpenLoad && (
            <button className="hmm-btn" style={{ padding: '10px 18px', fontSize: 15 }} onClick={onOpenLoad}>
              Load Saved Game
            </button>
          )}
          <button className="hmm-btn hmm-btn-gold" style={{ padding: '10px 22px', fontSize: 15 }} onClick={onNewGame}>
            Return to Title Screen
          </button>
        </div>
      </div>
    </div>
  );
};

// ================= EXTERNAL DWELLING RECRUIT MODAL =================

export const ExternalDwellingModal: React.FC<{
  state: GameState;
  heroId: string;
  objectId: string;
  onRecruit: (count: number) => void;
  onClose: () => void;
}> = ({ state, heroId, objectId, onRecruit, onClose }) => {
  const hero = state.heroes.find((h) => h.id === heroId);
  const obj = state.objects.find((o) => o.id === objectId);
  const player = hero ? state.players.find((p) => p.id === hero.ownerId) : null;
  if (!hero || !obj || !obj.dwellingUnitId || !player) return null;

  const u = UNITS[obj.dwellingUnitId];
  const avail = obj.availableCount ?? 0;
  let maxBuy = avail;
  for (const [k, v] of Object.entries(u.cost)) {
    if (!v) continue;
    maxBuy = Math.min(maxBuy, Math.floor(player.resources[k as keyof typeof player.resources] / v));
  }
  const hasRoom = hero.army.some((s) => !s || s.unitId === u.id);
  if (!hasRoom) maxBuy = 0;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="hmm-parchment"
        style={{ width: 'min(440px, 92vw)', padding: 22, textAlign: 'center' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display" style={{ margin: '0 0 6px', fontSize: 23, color: '#6b3e0d' }}>
          {obj.name}
        </h3>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, margin: '12px 0' }}>
          <img src={u.sprite} alt={u.name} style={{ width: 82, height: 82, objectFit: 'contain' }} />
          <div style={{ textAlign: 'left', fontSize: 16 }}>
            <div className="font-heading" style={{ fontSize: 20, fontWeight: 700, color: '#451a03' }}>
              {u.plural}
            </div>
            <div>Available: <strong>{avail}</strong> (+{u.growth}/wk)</div>
            <div>
              Cost:{' '}
              <strong>
                {Object.entries(u.cost)
                  .map(([k, v]) => `${v} ${k[0].toUpperCase() + k.slice(1)}`)
                  .join(', ')}
              </strong>
            </div>
          </div>
        </div>
        {!hasRoom && (
          <div style={{ color: '#991b1b', fontSize: 14, marginBottom: 10 }}>
            {hero.name}&apos;s army slots are full!
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button className="hmm-btn" style={{ width: 100 }} onClick={onClose}>
            Close
          </button>
          <button
            className="hmm-btn"
            style={{ width: 100 }}
            disabled={maxBuy < 1}
            onClick={() => onRecruit(1)}
          >
            Hire 1
          </button>
          <button
            className="hmm-btn hmm-btn-gold"
            style={{ width: 140 }}
            disabled={maxBuy < 1}
            onClick={() => {
              onRecruit(maxBuy);
              onClose();
            }}
          >
            Hire Max ({maxBuy})
          </button>
        </div>
      </div>
    </div>
  );
};
