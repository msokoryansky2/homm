# Hires Of Medium Might — Roadmap & Art To-Do

## Visual Standard
- **Cohesive Painted Fantasy Art:** Every visual asset in the game (units, heroes, castles, town landscapes, town buildings, map mines/landmarks, trees, mountains, combat obstacles, siege structures, artifacts, and resource icons) uses hand-painted retro-fantasy artwork — zero flat geometric/vector placeholders.

---

## 1. Painted Fantasy Asset Pack — COMPLETED!
- [x] **Wildwood Units:** Pixie, Stonekin/Ironbeard, Woodstrider/Sylvan Marksman, Thornmage/Arch-Shaman, Silverhorn, Firebird
- [x] **Vanguard Units:** Footman, Bowman/Longbowman, Halberdier/Gilded Halberdier, Bladesman/Royal Guard, Lancer/Banner Knight, Templar/Sunblade
- [x] **Cinderhold Units:** Wildrider, Stonewing, Skyclaw, Hornblade/Hornlord, Manyfang, Emerald Drake/Crimson Wyrm/Obsidian Wyrm
- [x] **Duskveil Units:** Bonewalker, Shambler/Blighthusk, Tombguard/Pharaoh Guard, Nightstalker/Crimson Baron, Deathcaster/Dread Necromage, Skeletal Wyrm
- [x] **Adventure Map Mines & Landmarks:** Sawmill, Ore Mine, Rare Mine, Gold Mine, Treasure Chest, Windmill, Magic Well, Sun Shrine, Wyrm Vault, Ancient Crypt, Watchtower
- [x] **Adventure Props & Combat Obstacles:** Lush Oak Grove, Pine Cluster, Gnarled Dead Tree, Snow-Capped Mountain Peak, Mossy Boulders, Fallen Mossy Log, Volcanic Crystal Cluster, Ruined Stone Pillar
- [x] **Resource & Pickup Icons:** Gold, Wood, Ore, Mercury, Sulfur, Crystal, Gems, Relic Pedestal (wired into Top Bar, Town Screen, and Adventure Map!)
- [x] **Unique Artifact Icons (23 items):** Hand-painted art for every artifact (including *Sovereign's Golden Chalice*, *Diadem of the Tactician*, *Colossus Broadsword*, *Sphere of Gales*, *Grimoire of Secrets*) wired into Hero Screen, Hero Exchange, Codex, and Adventure Map pickups!
- [x] **Castle Siege Battlefield Pack:** Stone Castle Wall, Gatehouse with Drawbridge, Breached Wall Rubble, Arrow Defense Tower, Siege Catapult, Defensive Moat

## 2. Dynamic Layered Town Screens — COMPLETED!
- [x] **Empty Landscapes (all 4 factions):** `town_knight_empty.jpg`, `town_sorceress_empty.jpg`, `town_warlock_empty.jpg`, `town_necromancer_empty.jpg` (zero buildings)
- [x] **Transparent 4×4 Building Sprite Sheets (all 4 factions — 64 buildings):** `public/assets/towns/<faction>/<buildingId>.png`
- [x] **Layered Rendering in `TownScreen.tsx`:** Renders ONLY constructed buildings from `town.buildings` pixel-locked onto each faction's empty landscape (automatically replacing `Town Hall → City Hall`, `Fort → Citadel → Castle`, `Mage Guild Lv.1 → 2 → 3`), depth-sorted in 2.5D, directly clickable with golden hover rim & delayed tooltips, and animated with a golden reveal shimmer when newly built!

## 3. Gameplay & Polish Ideas
- [x] Smooth tile-by-tile animated Hero walking on Adventure Map
- [x] Combat animations (unit walk/fly tweening, melee lunge, arrow/fireball/lightning projectile VFX, catapult/tower arcs)
- [x] Procedural medieval fantasy & rock faction soundtracks
- [ ] Campaign mode & additional factions (later)
