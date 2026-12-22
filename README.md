# Hires Of Medium Might

A self-contained, browser-based turn-based fantasy strategy game built with Vite, React, TypeScript, and HTML5 Canvas — ready to deploy directly to **GitHub Pages**.

## Features

- **4 Asymmetric Factions & 39 Units (Base + Upgraded):**
  - **Vanguard** *(Footman, Bowman/Longbowman, Halberdier/Gilded Halberdier, Bladesman/Royal Guard, Lancer/Banner Knight, Templar/Sunblade)*
  - **Wildwood** *(Pixie, Stonekin/Ironbeard, Woodstrider/Sylvan Marksman, Thornmage/Arch-Shaman, Silverhorn, Firebird)*
  - **Cinderhold** *(Wildrider, Stonewing, Skyclaw, Hornblade/Hornlord, Manyfang, Emerald Drake/Crimson Wyrm/Obsidian Wyrm)*
  - **Duskveil** *(Bonewalker, Shambler/Blighthusk, Tombguard/Pharaoh Guard, Nightstalker/Crimson Baron, Deathcaster/Dread Necromage, Skeletal Wyrm)*
- **Structured Zone-Based Random Map Generator:** Fair starting zones on native biomes, guaranteed Sawmill & Ore Pit, natural mountain/lake chokepoints, winding roads, contested rare mines, guarded Wyrm Vaults, reproducible Seeds, and BFS reachability verification.
- **Tactical 11×9 Hex Combat & Castle Sieges:**
  - Rich passive unit traits (*Flying, Double Shot, Double Strike, No Retaliation, Unlimited Retaliation, Jousting, Blind, Breath Attack, All-Around Attack, Life Drain, Death Cloud, Dread Aura, Spell Immunity*).
  - Full Castle Sieges with destructible walls, Drawbridge Gate, defensive Moat, Arrow Towers, and Catapult.
  - Modern QoL: live hover **Damage & Retaliation preview**, **Wait** & **Defend**, Initiative Turn-Order Ribbon, and **Auto-Resolve** with a **Replay Manually** option.
- **Heroes, Progression, Artifacts & Streamlined Magic:** Primary stats, 12 impactful Secondary Skills, 23 equipable Artifacts (including *Sovereign's Golden Chalice* & *Diadem of the Tactician*), and 12 Mage Guild spells (Levels 1–3).
- **Procedural Faction Soundtracks:** Built-in Web Audio API music engine with Classic chamber and Modern live-band arrangements for all 4 factions.
- **Multi-AI Opponents:** 1–3 AI Lords managing town construction, recruitment, map exploration, mine capture, neutral fights, and sieges completely client-side.
- **Client-Side Save / Restore:** Multiple named save slots + automatic end-of-turn autosave in `localStorage`, plus Export/Import `.json` save files.

## Quick Start

```bash
npm install
npm run dev
```

## Deploy to GitHub Pages

The Vite build (`vite.config.ts`) uses `base: './'` and includes `.github/workflows/deploy.yml`:

```bash
npm run build
```

Push to `main` and enable **Settings → Pages → Source: GitHub Actions** to publish automatically.
