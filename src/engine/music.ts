import { FactionId } from './types';

export type MusicMode = 'classic' | 'modern';

export interface MusicSettings {
  enabled: boolean;
  volume: number; // 0..1
  faction: FactionId;
  mode: MusicMode;
}

export const FACTION_SCORE_TITLES: Record<FactionId, string> = {
  knight: 'Pavane of the Sunlit Bastion',
  sorceress: 'Nocturne of the Emerald Glade',
  warlock: 'Spire of Basalt',
  necromancer: 'Elegy of the Pale Ossuary',
};

export const MODERN_SCORE_TITLES: Record<FactionId, string> = {
  knight: 'Banner of the Dawn',
  sorceress: 'Emerald Pulse',
  warlock: 'Obsidian Overdrive',
  necromancer: 'Neon Crypt',
};

export function getScoreTitle(faction: FactionId, mode: MusicMode): string {
  return mode === 'modern' ? MODERN_SCORE_TITLES[faction] : FACTION_SCORE_TITLES[faction];
}

const STORAGE_KEY = 'hires_medium_might_music_prefs_v1';

// Helper: MIDI note number -> Hz
function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface ScoreTrack {
  bpm: number;
  stepsPerBar: number;
  // Each step is an eighth note; null = rest
  bass: (number | null)[];
  arp: (number | null)[];
  melody: (number | null)[];
  style: FactionId;
}

// Live drum kit symbols per eighth-note step (combinable):
// 'K'=kick, 'S'=snare, 'C'=rim/clap accent, 'H'=closed hi-hat, 'O'=open hi-hat,
// 'R'=ride cymbal, 'X'=crash cymbal, 'T'=rack tom, 'F'=floor tom
type DrumStep = string | null;

interface ModernScoreTrack {
  bpm: number;
  // 16 bars = 128 eighth-note steps for full A (verse) -> B (epic chorus) band arrangements!
  bass: (number | null)[];
  arp: (number | null)[];
  melody: (number | null)[];
  // Rhythm power chords / acoustic chord strums / organ chords per step (array of MIDI notes or null)
  chords: (readonly number[] | null)[];
  drums: DrumStep[];
  style: FactionId;
}

// 4 authentic, low-key baroque/medieval chamber compositions (8 bars = 64 eighth-note steps each)
const CLASSIC_SCORES: Record<FactionId, ScoreTrack> = {
  // KNIGHT: Stately D Major / Dorian Renaissance Pavane (lute + warm strings + soft flute)
  knight: {
    bpm: 84,
    stepsPerBar: 8,
    style: 'knight',
    bass: [
      50, null, null, null, 57, null, null, null,
      48, null, null, null, 55, null, null, null,
      47, null, null, null, 54, null, null, null,
      45, null, null, null, 52, null, 50, null,
      50, null, null, null, 57, null, null, null,
      55, null, null, null, 50, null, null, null,
      52, null, null, null, 57, null, null, null,
      50, null, null, null, 45, null, null, null,
    ],
    arp: [
      62, 66, 69, 66, 62, 69, 66, 62,
      60, 64, 67, 64, 60, 67, 64, 60,
      59, 62, 66, 62, 59, 66, 62, 59,
      57, 61, 64, 61, 57, 64, 61, 57,
      62, 66, 69, 74, 69, 66, 62, 66,
      67, 71, 74, 71, 67, 62, 67, 71,
      64, 67, 69, 73, 69, 67, 64, 61,
      62, 66, 69, 66, 62, null, 69, null,
    ],
    melody: [
      74, null, null, 73, 74, null, 76, null,
      79, null, 76, null, 74, null, null, null,
      71, null, 74, null, 73, null, 71, null,
      69, null, null, null, null, null, 73, null,
      74, null, 76, null, 78, null, 76, 74,
      79, null, 78, null, 74, null, null, null,
      76, null, 74, 73, 71, null, 73, null,
      74, null, null, null, null, null, null, null,
    ],
  },

  // SORCERESS: Peaceful G Major / Lydian Celtic Harp & Woodland Flute Nocturne
  sorceress: {
    bpm: 76,
    stepsPerBar: 8,
    style: 'sorceress',
    bass: [
      43, null, null, null, null, null, null, null,
      47, null, null, null, null, null, null, null,
      48, null, null, null, null, null, null, null,
      50, null, null, null, 45, null, null, null,
      52, null, null, null, null, null, null, null,
      48, null, null, null, null, null, null, null,
      45, null, null, null, 50, null, null, null,
      43, null, null, null, null, null, null, null,
    ],
    arp: [
      55, 59, 62, 67, 62, 59, 67, 71,
      59, 62, 66, 71, 66, 62, 66, 71,
      60, 64, 67, 72, 67, 64, 67, 71,
      62, 66, 69, 74, 69, 66, 62, 66,
      64, 67, 71, 76, 71, 67, 64, 67,
      60, 64, 67, 72, 67, 64, 60, 64,
      57, 60, 64, 69, 62, 66, 69, 74,
      55, 59, 62, 67, 71, 67, 62, null,
    ],
    melody: [
      null, null, 79, null, 78, null, 74, null,
      71, null, null, 74, 76, null, null, null,
      79, null, 81, null, 79, null, 76, null,
      74, null, null, null, null, null, 76, null,
      79, null, 83, null, 81, null, 79, null,
      76, null, 74, null, 72, null, null, null,
      74, null, 76, null, 78, null, 74, null,
      79, null, null, null, null, null, null, null,
    ],
  },

  // WARLOCK: Brooding D Minor / Phrygian Dark Strings & Harpsichord Ostinato
  warlock: {
    bpm: 72,
    stepsPerBar: 8,
    style: 'warlock',
    bass: [
      38, null, null, null, 45, null, null, null,
      39, null, null, null, 46, null, null, null,
      38, null, null, null, 45, null, null, null,
      43, null, null, null, 41, null, 40, null,
      38, null, null, null, 45, null, null, null,
      46, null, null, null, 43, null, null, null,
      45, null, null, null, 40, null, null, null,
      38, null, null, null, null, null, null, null,
    ],
    arp: [
      50, 53, 57, 53, 50, 57, 53, 50,
      51, 55, 58, 55, 51, 58, 55, 51,
      50, 53, 57, 62, 57, 53, 50, 57,
      55, 58, 62, 58, 53, 57, 52, 57,
      50, 53, 57, 53, 50, 62, 57, 53,
      58, 62, 65, 62, 55, 58, 62, 58,
      57, 61, 64, 61, 57, 64, 61, 57,
      50, 53, 57, 53, 50, null, null, null,
    ],
    melody: [
      69, null, null, 70, 69, null, 65, null,
      67, null, null, 65, 63, null, null, null,
      69, null, 74, null, 72, null, 70, null,
      69, null, null, null, 67, null, 64, null,
      62, null, null, 65, 69, null, 70, null,
      74, null, 70, null, 67, null, null, null,
      69, null, 67, null, 65, null, 64, null,
      62, null, null, null, null, null, null, null,
    ],
  },

  // NECROMANCER: Haunting C Harmonic Minor Cathedral Pipe Organ & Slow Baroque Cello
  necromancer: {
    bpm: 64,
    stepsPerBar: 8,
    style: 'necromancer',
    bass: [
      36, null, null, null, null, null, null, null,
      44, null, null, null, null, null, null, null,
      43, null, null, null, null, null, null, null,
      36, null, null, null, 43, null, null, null,
      41, null, null, null, null, null, null, null,
      44, null, null, null, 41, null, null, null,
      43, null, null, null, 47, null, null, null,
      36, null, null, null, null, null, null, null,
    ],
    arp: [
      48, 51, 55, 60, 55, 51, null, 55,
      48, 51, 56, 60, 56, 51, null, 56,
      47, 50, 55, 59, 55, 50, null, 55,
      48, 51, 55, 60, 55, 50, 55, 59,
      53, 56, 60, 65, 60, 56, null, 60,
      51, 56, 60, 63, 56, 53, null, 56,
      50, 55, 59, 62, 59, 55, 50, 59,
      48, 51, 55, 60, null, null, null, null,
    ],
    melody: [
      67, null, null, 68, 67, null, 63, null,
      68, null, null, 67, 63, null, 60, null,
      62, null, 67, null, 71, null, 67, null,
      72, null, null, null, null, null, 71, null,
      72, null, 75, null, 72, null, 68, null,
      67, null, 68, null, 65, null, 63, null,
      62, null, 65, null, 63, null, 62, null,
      60, null, null, null, null, null, null, null,
    ],
  },
};

// Helpers to build live-band 16-bar arrangements cleanly (128 eighth-note steps each)
function repeatBar<T>(bar: readonly T[], times: number): T[] {
  const out: T[] = [];
  for (let i = 0; i < times; i++) out.push(...bar);
  return out;
}

function rockBassBar(root: number, groove: 'rock8' | 'bounce' | 'postpunk' | 'metal'): (number | null)[] {
  const fifth = root + 7;
  const oct = root + 12;
  if (groove === 'rock8') return [root, root, root, fifth, root, root, oct, fifth];
  if (groove === 'bounce') return [root, null, fifth, root, null, oct, fifth, root];
  if (groove === 'postpunk') return [root, oct, null, root, fifth, oct, root, fifth];
  // 'metal' — tight driving rock/metal chug with occasional fifth punch
  return [root, root, root, root, root, fifth, root, oct];
}

function buildStrumBars(
  chords: ReadonlyArray<readonly number[]>,
  pattern: 'rockStrum' | 'acousticStrum' | 'metalChug' | 'gothStab'
): (readonly number[] | null)[] {
  const out: (readonly number[] | null)[] = [];
  for (let barIdx = 0; barIdx < chords.length; barIdx++) {
    const ch = chords[barIdx];
    const inChorus = barIdx >= 8;
    if (pattern === 'rockStrum') {
      out.push(
        ch, null, null, inChorus ? ch : null,
        ch, null, ch, null
      );
    } else if (pattern === 'acousticStrum') {
      out.push(
        ch, null, null, ch,
        null, null, ch, null
      );
    } else if (pattern === 'metalChug') {
      // Heavy power chord rhythm: tight punch in verse, driving 8th chug in chorus!
      out.push(
        ch, ch, null, ch,
        ch, null, ch, inChorus ? ch : null
      );
    } else {
      // 'gothStab' — atmospheric organ + guitar chord on beats 1 & 3 (+ chorus lift on 4&)
      out.push(
        ch, null, null, null,
        ch, null, null, inChorus ? ch : null
      );
    }
  }
  return out;
}

// 4 Modern Live-Band 16-bar Arrangements (Real Karplus-Strong Guitars, Electric Bass & Acoustic Rock Drums!)
const MODERN_SCORES: Record<FactionId, ModernScoreTrack> = {
  // 1. KNIGHT — "Banner of the Dawn" (124 BPM, Heroic Folk-Rock / Arena Rock Anthem!)
  // Acoustic + Clean Guitar arps, Electric Bass, Overdriven Rock Lead Guitar, Live Rock Drums w/ Crash & Ride!
  knight: {
    bpm: 124,
    style: 'knight',
    bass: [
      ...rockBassBar(38, 'rock8'), // D2
      ...rockBassBar(45, 'rock8'), // A2
      ...rockBassBar(47, 'rock8'), // B2
      ...rockBassBar(43, 'rock8'), // G2
      ...rockBassBar(38, 'rock8'), // D2
      ...rockBassBar(45, 'rock8'), // A2
      ...rockBassBar(43, 'rock8'), // G2
      ...[45, 45, 52, 45, 45, 47, 49, 45], // A2 rock bass walkup
      // Chorus B: big driving arena-rock bassline!
      ...rockBassBar(47, 'rock8'), // B2
      ...rockBassBar(43, 'rock8'), // G2
      ...rockBassBar(38, 'rock8'), // D2
      ...rockBassBar(45, 'rock8'), // A2
      ...rockBassBar(43, 'rock8'), // G2
      ...rockBassBar(38, 'rock8'), // D2
      ...rockBassBar(40, 'rock8'), // E2
      ...[45, 45, 57, 52, 49, 47, 45, 43], // triumphant bass turnaround
    ],
    arp: [
      // Crisp acoustic steel-string guitar fingerpicking!
      50, 57, 62, 66, 62, 57, 62, 66,
      45, 52, 57, 61, 57, 52, 57, 61,
      47, 54, 59, 62, 59, 54, 59, 62,
      43, 50, 55, 59, 55, 50, 55, 59,
      50, 57, 62, 66, 69, 66, 62, 57,
      45, 52, 57, 61, 64, 61, 57, 52,
      43, 50, 55, 59, 62, 59, 55, 50,
      45, 52, 57, 61, 64, 61, 57, 52,
      // Chorus B: higher ringing guitar arpeggio sparkle
      54, 59, 62, 66, 71, 66, 62, 59,
      50, 55, 59, 62, 67, 62, 59, 55,
      50, 57, 62, 66, 69, 66, 62, 57,
      52, 57, 61, 64, 69, 64, 61, 57,
      50, 55, 59, 62, 67, 62, 59, 55,
      50, 57, 62, 66, 69, 66, 62, 57,
      52, 55, 59, 64, 67, 64, 59, 55,
      52, 57, 61, 64, 69, 64, 61, 57,
    ],
    melody: [
      // Section A: catchy heroic electric rock guitar melody (guitar register D4..D6)
      62, null, 66, null, 69, null, 66, 64,
      61, null, null, 62, 64, null, null, null,
      62, null, 59, null, 62, null, 64, 62,
      59, null, null, 62, 67, null, 66, 64,
      62, null, 66, null, 69, null, 71, 69,
      64, null, null, 66, 69, null, 64, null,
      67, null, 66, null, 62, null, 64, 66,
      64, null, null, null, 61, null, 64, null,
      // Section B: SOARING ARENA-ROCK LEAD GUITAR CHORUS!
      71, null, 71, 69, 66, null, 62, null,
      67, null, 67, 66, 62, null, null, null,
      69, null, 69, 71, 74, null, 69, 66,
      64, null, null, 66, 69, null, null, null,
      67, null, 71, null, 74, null, 71, 69,
      66, null, 69, null, 62, null, 66, null,
      64, null, 67, null, 66, null, 64, 62,
      64, null, 69, null, 64, null, 61, null,
    ],
    chords: buildStrumBars(
      [
        [50, 57, 62], [45, 52, 57], [47, 54, 59], [43, 50, 55],
        [50, 57, 62], [45, 52, 57], [43, 50, 55], [45, 52, 57],
        [47, 54, 59, 62], [43, 50, 55, 59], [50, 57, 62, 66], [45, 52, 57, 61],
        [43, 50, 55, 59], [50, 57, 62, 66], [40, 47, 52, 55], [45, 52, 57, 61],
      ],
      'rockStrum'
    ),
    drums: [
      'KX', 'H', 'SH', 'H', 'KH', 'K', 'SH', 'O', // Bar 1 crash!
      ...repeatBar(['KH', 'H', 'SH', 'H', 'KH', 'K', 'SH', 'O'], 6),
      'KH', 'H', 'SH', 'H', 'KT', 'T', 'SF', 'F', // Bar 8 live tom fill into chorus!
      'KX', 'R', 'SR', 'R', 'KR', 'K', 'SR', 'O', // Bar 9 CHORUS CRASH + RIDE CYMBAL!
      ...repeatBar(['KR', 'R', 'SR', 'R', 'KR', 'K', 'SR', 'O'], 6),
      'KR', 'R', 'SR', 'K', 'T', 'T', 'SF', 'FO', // Bar 16 big arena drum fill!
    ],
  },

  // 2. SORCERESS — "Emerald Pulse" (118 BPM, Uplifting Acoustic Indie Folk-Rock Groove!)
  // Fingerpicked Steel-String Acoustic Guitar, Warm Round Fingered Bass, Shimmering Clean Electric Guitar Lead, Live Groove Drums!
  sorceress: {
    bpm: 118,
    style: 'sorceress',
    bass: [
      ...rockBassBar(43, 'bounce'), // G2
      ...rockBassBar(40, 'bounce'), // E2
      ...rockBassBar(48, 'bounce'), // C3
      ...rockBassBar(50, 'bounce'), // D3
      ...rockBassBar(43, 'bounce'), // G2
      ...rockBassBar(47, 'bounce'), // B2
      ...rockBassBar(48, 'bounce'), // C3
      ...[50, null, 57, 50, 52, 54, 50, 47], // melodic bass slide
      // Chorus B: fuller grooving bassline
      ...rockBassBar(48, 'rock8'), // C3
      ...rockBassBar(50, 'rock8'), // D3
      ...rockBassBar(47, 'rock8'), // B2
      ...rockBassBar(40, 'rock8'), // E2
      ...rockBassBar(45, 'rock8'), // A2
      ...rockBassBar(47, 'rock8'), // B2
      ...rockBassBar(48, 'rock8'), // C3
      ...[50, 50, 57, 50, 54, 52, 50, 45], // warm turnaround
    ],
    arp: [
      // Sparkling steel-string acoustic guitar fingerpicking
      55, 59, 62, 67, 71, 67, 62, 59,
      52, 55, 59, 64, 67, 64, 59, 55,
      48, 52, 55, 60, 64, 60, 55, 52,
      50, 54, 57, 62, 66, 62, 57, 54,
      55, 59, 62, 67, 71, 74, 71, 67,
      54, 59, 62, 66, 71, 66, 62, 59,
      52, 55, 60, 64, 67, 64, 60, 55,
      50, 54, 57, 62, 66, 69, 66, 62,
      // Chorus B: bright ringing upper-neck guitar arps!
      55, 60, 64, 67, 72, 67, 64, 60,
      57, 62, 66, 69, 74, 69, 66, 62,
      54, 59, 62, 66, 71, 66, 62, 59,
      55, 59, 64, 67, 71, 67, 64, 59,
      52, 57, 60, 64, 69, 64, 60, 57,
      54, 59, 62, 66, 71, 66, 62, 59,
      55, 60, 64, 67, 72, 67, 64, 60,
      57, 62, 66, 69, 74, 69, 66, 62,
    ],
    melody: [
      // Clean electric Stratocaster / woodland acoustic-electric lead hook!
      67, null, 66, 67, 71, null, 67, null,
      64, null, null, 62, 59, null, 62, null,
      64, null, 67, null, 66, null, 64, 62,
      62, null, null, null, null, 62, 64, 66,
      67, null, 71, null, 74, null, 71, 69,
      66, null, null, 67, 66, null, 62, null,
      64, null, 67, null, 69, null, 67, 64,
      66, null, null, null, 62, null, 66, null,
      // Chorus B: soaring bright clean-electric guitar hook!
      71, null, 69, null, 67, null, 64, 67,
      69, null, 74, null, 69, null, null, null,
      71, null, 74, null, 71, null, 69, 67,
      64, null, null, 67, 71, null, null, null,
      69, null, 67, null, 64, null, 67, 69,
      71, null, 69, null, 66, null, 67, 69,
      71, null, 74, null, 71, null, 67, null,
      69, null, 66, null, 62, null, null, null,
    ],
    chords: buildStrumBars(
      [
        [55, 59, 62, 66], [52, 55, 59, 62], [48, 52, 55, 59], [50, 54, 57, 62],
        [55, 59, 62, 66], [47, 54, 59, 62], [48, 52, 55, 59], [50, 54, 57, 62],
        [48, 52, 55, 60], [50, 54, 57, 62], [47, 54, 59, 62], [52, 55, 59, 64],
        [45, 52, 57, 60], [47, 54, 59, 62], [48, 52, 55, 60], [50, 54, 57, 62],
      ],
      'acousticStrum'
    ),
    drums: [
      'KX', 'H', 'SCH', 'O', 'KH', 'H', 'SCH', 'H',
      ...repeatBar(['KH', 'H', 'SCH', 'O', 'KH', 'K', 'SCH', 'H'], 6),
      'KH', 'H', 'SCH', 'O', 'K', 'T', 'S', 'FO',
      'KX', 'R', 'SR', 'O', 'KR', 'K', 'SR', 'R',
      ...repeatBar(['KR', 'R', 'SR', 'O', 'KR', 'K', 'SR', 'R'], 6),
      'KR', 'R', 'SR', 'K', 'T', 'T', 'SF', 'O',
    ],
  },

  // 3. WARLOCK — "Obsidian Overdrive" (128 BPM, Symphonic Hard Rock / Power Metal!)
  // Chugging Overdriven Power Chords, Heavy Picked Bass, Blazing Tube Lead Guitar, Double-Kick Rock Drums!
  warlock: {
    bpm: 128,
    style: 'warlock',
    bass: [
      ...rockBassBar(38, 'metal'), // D2
      ...rockBassBar(46, 'metal'), // Bb2
      ...rockBassBar(48, 'metal'), // C3
      ...rockBassBar(38, 'metal'), // D2
      ...rockBassBar(38, 'metal'), // D2
      ...rockBassBar(39, 'metal'), // Eb2 (Phrygian metal!)
      ...rockBassBar(48, 'metal'), // C3
      ...[45, 45, 52, 45, 45, 49, 48, 45], // A2 heavy gallop
      // Chorus B: relentless power-metal drive!
      ...rockBassBar(46, 'rock8'), // Bb2
      ...rockBassBar(48, 'rock8'), // C3
      ...rockBassBar(38, 'rock8'), // D2
      ...rockBassBar(41, 'rock8'), // F2
      ...rockBassBar(43, 'rock8'), // G2
      ...rockBassBar(39, 'rock8'), // Eb2
      ...rockBassBar(45, 'metal'), // A2
      ...[45, 45, 52, 45, 49, 48, 46, 45], // chromatic riff back to D!
    ],
    arp: [
      // Crisp picked electric guitar dark arpeggios cutting through the mix
      50, 57, 62, 57, 53, 57, 62, 57,
      58, 62, 65, 62, 58, 65, 62, 58,
      60, 64, 67, 64, 60, 67, 64, 60,
      50, 57, 62, 65, 62, 57, 53, 57,
      50, 57, 62, 57, 53, 57, 62, 57,
      51, 58, 63, 58, 55, 58, 63, 58,
      60, 64, 67, 72, 67, 64, 60, 64,
      57, 61, 64, 69, 64, 61, 57, 61,
      // Chorus B: high picked neoclassical rock arps!
      58, 62, 65, 70, 65, 62, 65, 70,
      60, 64, 67, 72, 67, 64, 67, 72,
      62, 65, 69, 74, 69, 65, 69, 74,
      60, 65, 69, 72, 69, 65, 60, 65,
      55, 58, 62, 67, 62, 58, 62, 67,
      55, 58, 63, 67, 63, 58, 63, 67,
      57, 62, 64, 69, 64, 62, 64, 69,
      57, 61, 64, 69, 73, 69, 64, 61,
    ],
    melody: [
      // Blazing tube-overdriven lead guitar riff!
      62, null, 62, 65, 64, null, 62, 57,
      58, null, null, 62, 58, null, 57, null,
      60, null, 60, 64, 62, null, 60, 55,
      57, null, null, null, 57, 58, 60, null,
      62, null, 62, 65, 64, null, 62, 57,
      63, null, null, 62, 58, null, 55, null,
      60, null, 62, null, 64, null, 60, null,
      61, null, null, null, 57, null, 61, null,
      // Chorus B: EPIC DRAGON-METAL SOLO HOOK!
      70, null, 70, 69, 65, null, 62, null,
      67, null, 67, 65, 64, null, 60, null,
      69, null, 69, 70, 74, null, 69, 65,
      69, null, null, 67, 65, null, 62, null,
      67, null, 65, null, 62, null, 58, 62,
      63, null, 62, null, 58, null, 55, null,
      62, null, 64, null, 62, null, 61, null,
      64, null, 69, null, 61, null, null, null,
    ],
    // Tight crisp rock power chords in true guitar register (above bass guitar so low end stays super clean!)
    chords: buildStrumBars(
      [
        [50, 57, 62], [46, 53, 58], [48, 55, 60], [50, 57, 62],
        [50, 57, 62], [51, 58, 63], [48, 55, 60], [45, 52, 57],
        [46, 53, 58], [48, 55, 60], [50, 57, 62], [53, 60, 65],
        [43, 50, 55], [51, 58, 63], [45, 52, 57], [45, 52, 57],
      ],
      'rockStrum'
    ),
    drums: [
      'KX', 'K', 'SH', 'H', 'KH', 'K', 'SH', 'O',
      ...repeatBar(['KH', 'K', 'SH', 'H', 'KH', 'K', 'SH', 'O'], 6),
      'KH', 'K', 'SH', 'K', 'T', 'T', 'SF', 'FS',
      'KX', 'K', 'SR', 'K', 'KR', 'K', 'SR', 'O',
      ...repeatBar(['KR', 'K', 'SR', 'K', 'KR', 'K', 'SR', 'O'], 6),
      'KR', 'K', 'S', 'K', 'T', 'TS', 'F', 'FX',
    ],
  },

  // 4. NECROMANCER — "Neon Crypt" (120 BPM, Gothic Post-Punk / Baroque Rock Groove!)
  // Prominent Groovy Post-Punk Electric Bass, Jangling Clean Gothic Guitar Arps, Warm Hammond Rock Organ, Overdriven Lead Guitar!
  necromancer: {
    bpm: 120,
    style: 'necromancer',
    bass: [
      ...rockBassBar(36, 'postpunk'), // C2
      ...rockBassBar(44, 'postpunk'), // Ab2
      ...rockBassBar(43, 'postpunk'), // G2
      ...rockBassBar(36, 'postpunk'), // C2
      ...rockBassBar(36, 'postpunk'), // C2
      ...rockBassBar(41, 'postpunk'), // F2
      ...rockBassBar(44, 'postpunk'), // Ab2
      ...[43, 55, 43, 50, 47, 43, 41, 43], // G2 post-punk bass fill
      // Chorus B: driving gothic rock groove!
      ...rockBassBar(41, 'rock8'), // F2
      ...rockBassBar(36, 'rock8'), // C2
      ...rockBassBar(44, 'rock8'), // Ab2
      ...rockBassBar(43, 'rock8'), // G2
      ...rockBassBar(41, 'rock8'), // F2
      ...rockBassBar(39, 'rock8'), // Eb2
      ...rockBassBar(38, 'rock8'), // D2
      ...[43, 43, 50, 43, 47, 50, 55, 43], // G7 rock climax
    ],
    arp: [
      // Jangling clean electric gothic guitar arps (The Cure / Castlevania vibe!)
      48, 55, 60, 63, 60, 55, 60, 63,
      44, 51, 56, 60, 56, 51, 56, 60,
      43, 50, 55, 59, 55, 50, 55, 59,
      48, 55, 60, 63, 67, 63, 60, 55,
      48, 55, 60, 63, 60, 55, 60, 63,
      48, 53, 56, 60, 65, 60, 56, 53,
      44, 51, 56, 60, 63, 60, 56, 51,
      47, 50, 55, 59, 62, 59, 55, 50,
      // Chorus B: high ringing gothic guitar arpeggios!
      53, 56, 60, 65, 68, 65, 60, 56,
      55, 60, 63, 67, 72, 67, 63, 60,
      56, 60, 63, 68, 72, 68, 63, 60,
      55, 59, 62, 67, 71, 67, 62, 59,
      53, 56, 60, 65, 68, 65, 60, 56,
      55, 58, 63, 67, 70, 67, 63, 58,
      53, 56, 62, 65, 68, 65, 62, 56,
      55, 59, 62, 67, 71, 67, 62, 59,
    ],
    melody: [
      // Catchy gothic rock lead guitar hook (with C harmonic minor Ab -> B -> C bite!)
      60, null, 63, null, 67, null, 63, 62,
      60, null, 56, null, 60, null, null, null,
      59, null, 62, null, 67, null, 62, 59,
      60, null, null, 63, 67, null, 63, null,
      60, null, 63, null, 67, null, 68, 67,
      65, null, 63, null, 60, null, null, null,
      63, null, 60, null, 56, null, 59, 62,
      59, null, null, null, 55, null, 59, null,
      // Chorus B: SOARING GOTHIC ROCK GUITAR CHORUS!
      68, null, 68, 67, 65, null, 60, null,
      67, null, 67, 65, 63, null, 60, null,
      68, null, 67, null, 63, null, 60, 63,
      62, null, null, 65, 67, null, 62, null,
      68, null, 72, null, 68, null, 65, 63,
      67, null, 70, null, 67, null, 63, null,
      65, null, 62, null, 60, null, 59, 62,
      67, null, 62, null, 59, null, null, null,
    ],
    // Warm Rock Hammond Organ / Power Chords supporting the gothic rock groove
    chords: buildStrumBars(
      [
        [48, 55, 60, 63], [44, 51, 56, 60], [43, 50, 55, 59], [48, 55, 60, 63],
        [48, 55, 60, 63], [41, 48, 53, 56], [44, 51, 56, 60], [43, 50, 55, 59],
        [41, 48, 53, 56], [48, 55, 60, 63], [44, 51, 56, 60], [43, 50, 55, 59],
        [41, 48, 53, 56], [39, 46, 51, 55], [38, 44, 50, 53], [43, 50, 55, 59],
      ],
      'gothStab'
    ),
    drums: [
      'KX', 'O', 'KSH', 'H', 'KH', 'O', 'KSH', 'H',
      ...repeatBar(['KH', 'O', 'KSH', 'H', 'KH', 'O', 'KSH', 'H'], 6),
      'KH', 'O', 'KSH', 'H', 'KT', 'T', 'SF', 'O',
      'KX', 'R', 'KSR', 'R', 'KR', 'O', 'KSR', 'R',
      ...repeatBar(['KR', 'R', 'KSR', 'R', 'KR', 'O', 'KSR', 'R'], 6),
      'KR', 'R', 'KSR', 'K', 'T', 'T', 'SF', 'O',
    ],
  },
};

type StringPreset = 'acoustic' | 'cleanElec' | 'rockLead' | 'powerChord' | 'elecBass';

class FactionMusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private warmthFilter: BiquadFilterNode | null = null;
  private reverbInput: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private stringCache = new Map<string, AudioBuffer>();
  private tubeCurveLead: Float32Array<ArrayBuffer> | null = null;
  private tubeCurveCrunch: Float32Array<ArrayBuffer> | null = null;
  private schedulerId: number | null = null;
  private suspendTimerId: number | null = null;
  private nextNoteTime = 0;
  private stepIndex = 0;
  private settings: MusicSettings;
  private listeners = new Set<() => void>();
  private gestureBound = false;

  constructor() {
    this.settings = this.loadPrefs();
    this.bindFirstGesture();
  }

  private loadPrefs(): MusicSettings {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<MusicSettings>;
        return {
          enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
          volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.55,
          faction: 'knight',
          mode: parsed.mode === 'modern' ? 'modern' : 'classic',
        };
      }
    } catch {
      // ignore
    }
    return { enabled: true, volume: 0.55, faction: 'knight', mode: 'classic' };
  }

  private savePrefs(): void {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          enabled: this.settings.enabled,
          volume: this.settings.volume,
          mode: this.settings.mode,
        })
      );
    } catch {
      // ignore
    }
  }

  private isActivelyAudible(): boolean {
    return this.settings.enabled && this.settings.volume > 0.001;
  }

  private cancelPendingSuspend(): void {
    if (this.suspendTimerId !== null) {
      window.clearTimeout(this.suspendTimerId);
      this.suspendTimerId = null;
    }
  }

  private scheduleSuspendAfterFade(): void {
    this.cancelPendingSuspend();
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.suspendTimerId = window.setTimeout(() => {
      this.suspendTimerId = null;
      if (!this.isActivelyAudible() && this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }, 260);
  }

  private bindFirstGesture(): void {
    if (typeof window === 'undefined' || this.gestureBound) return;
    this.gestureBound = true;
    const unlock = () => {
      if (!this.isActivelyAudible()) return;
      if (!this.ensureAudioContext() || !this.ctx) return;
      this.cancelPendingSuspend();
      if (this.ctx.state === 'suspended') {
        this.ctx
          .resume()
          .then(() => {
            if (this.isActivelyAudible() && this.schedulerId === null) this.startLoop();
          })
          .catch(() => {});
      } else if (this.schedulerId === null) {
        this.startLoop();
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private targetMasterGain(): number {
    return this.settings.enabled ? Math.max(0.0001, this.settings.volume * 0.88) : 0.0001;
  }

  private targetWarmthHz(): number {
    return this.settings.mode === 'modern' ? 10500 : 3200;
  }

  private makeTubeCurve(drive: number): Float32Array<ArrayBuffer> {
    const n = 2048;
    const curve = new Float32Array(new ArrayBuffer(n * 4));
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      // Warm asymmetric tube overdrive (rich even+odd guitar harmonics, never harsh digital clipping!)
      curve[i] = Math.tanh(drive * (x + 0.14 * x * x)) / Math.tanh(drive);
    }
    return curve;
  }

  private ensureAudioContext(): boolean {
    if (typeof window === 'undefined') return false;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.targetMasterGain(), this.ctx.currentTime);

      // Gentle bus compressor glues drums, bass, and guitars like a real studio rock/folk mix
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -13;
      comp.knee.value = 15;
      comp.ratio.value = 3.2;

      this.warmthFilter = this.ctx.createBiquadFilter();
      this.warmthFilter.type = 'lowpass';
      this.warmthFilter.frequency.value = this.targetWarmthHz();
      this.warmthFilter.Q.value = 0.5;

      // Natural room / hall stereo ambience tail
      const delayL = this.ctx.createDelay(1.0);
      delayL.delayTime.value = 0.28;
      const delayR = this.ctx.createDelay(1.0);
      delayR.delayTime.value = 0.41;
      const fbL = this.ctx.createGain();
      fbL.gain.value = 0.2;
      const fbR = this.ctx.createGain();
      fbR.gain.value = 0.19;
      const wetGain = this.ctx.createGain();
      wetGain.gain.value = 0.26;

      this.reverbInput = this.ctx.createGain();
      this.reverbInput.gain.value = 1.0;

      // Tight dry bus for kick, bass guitar, and close-miked drums
      this.dryBus = this.ctx.createGain();
      this.dryBus.gain.value = 1.0;

      this.dryBus.connect(this.warmthFilter);
      this.reverbInput.connect(this.warmthFilter);

      this.reverbInput.connect(delayL);
      delayL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(fbR);
      fbR.connect(delayL);
      delayL.connect(wetGain);
      delayR.connect(wetGain);
      wetGain.connect(this.warmthFilter);

      this.warmthFilter.connect(comp);
      comp.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Crisp 1.2s white noise buffer for snare wires, hi-hats & crash/ride cymbals
      const bufLen = Math.floor(this.ctx.sampleRate * 1.2);
      this.noiseBuffer = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
      const ch = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufLen; i++) {
        ch[i] = Math.random() * 2 - 1;
      }

      this.tubeCurveLead = this.makeTubeCurve(2.2);
      this.tubeCurveCrunch = this.makeTubeCurve(1.75);
    }
    return true;
  }

  /**
   * Karplus-Strong physical vibrating-string synthesis with fractional delay compensation!
   * Produces genuinely organic steel-string acoustic guitar, clean electric guitar,
   * tube-overdriven rock guitar, and warm fingered/picked electric bass at exact concert pitch.
   */
  private getPluckedStringBuffer(midi: number, preset: StringPreset): AudioBuffer | null {
    if (!this.ctx) return null;
    const key = `${preset}_${midi}`;
    const cached = this.stringCache.get(key);
    if (cached) return cached;

    const sr = this.ctx.sampleRate;
    const freq = midiToHz(midi);
    const durSec =
      preset === 'elecBass'
        ? 0.95
        : preset === 'rockLead'
          ? 1.5
          : preset === 'powerChord'
            ? 0.72
            : 1.15;
    const totalSamples = Math.floor(sr * durSec);
    const buf = this.ctx.createBuffer(1, totalSamples, sr);
    const out = buf.getChannelData(0);

    // Exact fractional period accounting for 0.5-sample averaging low-pass group delay!
    const exactPeriod = Math.max(4, sr / freq - 0.5);
    const intDelay = Math.floor(exactPeriod);
    const frac = exactPeriod - intDelay;

    // Seed vibrating string with shaped pick/finger excitation burst
    const initLen = intDelay + 2;
    const ring = new Float32Array(initLen);
    let lpState = 0;
    const excAlpha =
      preset === 'elecBass'
        ? 0.24 // warm round fingered/picked bass thump
        : preset === 'acoustic'
          ? 0.62 // crisp steel-string pick brilliance
          : preset === 'cleanElec'
            ? 0.54 // bright glassy Stratocaster pluck
            : 0.72; // crisp pick attack before tube amp drive!

    // Deterministic seeded PRNG per note so cached guitar strings always sound clean & balanced
    let seed = (midi * 2654435761 + preset.charCodeAt(0) * 97) >>> 0;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    };

    // Comb-shaped pluck position (real guitar pick hits ~1/6th up from bridge!)
    const pickPos = Math.max(2, Math.floor(intDelay * (preset === 'elecBass' ? 0.28 : 0.17)));
    let dcSum = 0;
    for (let i = 0; i < initLen; i++) {
      const white = nextRand();
      lpState = lpState + excAlpha * (white - lpState);
      // Add subtle fundamental warmth on bass so low strings feel fat & full
      const bodyBoost = preset === 'elecBass' ? 0.35 * Math.sin((2 * Math.PI * i) / exactPeriod) : 0;
      ring[i] = lpState + bodyBoost;
      dcSum += ring[i];
    }
    const dcAvg = dcSum / initLen;
    for (let i = 0; i < initLen; i++) ring[i] -= dcAvg;
    // Apply pick-position comb notch for authentic guitar string timbre!
    const temp = new Float32Array(ring);
    for (let i = 0; i < initLen; i++) {
      ring[i] = temp[i] - 0.45 * temp[(i + pickPos) % initLen];
    }

    // Frequency-aware natural string damping (longer sustain on rockLead, tighter on bass & chug!)
    const decay =
      preset === 'rockLead'
        ? 0.9982
        : preset === 'elecBass'
          ? 0.9968
          : preset === 'powerChord'
            ? 0.9958
            : preset === 'acoustic'
              ? 0.9964
              : 0.9972;

    // Brightness blend: 0.5 = standard warm string damping; lower = brighter steel string
    const damp =
      preset === 'elecBass'
        ? 0.58
        : preset === 'acoustic'
          ? 0.46
          : preset === 'rockLead'
            ? 0.44
            : 0.48;

    let idx = 0;
    let maxPeak = 0.001;
    for (let n = 0; n < totalSamples; n++) {
      const i0 = idx;
      const i1 = (idx + 1) % initLen;
      const i2 = (idx + 2) % initLen;
      // Fractional-delay linear interpolation + 2-point string damping filter
      const s0 = ring[i0] * (1 - frac) + ring[i1] * frac;
      const s1 = ring[i1] * (1 - frac) + ring[i2] * frac;
      const nextVal = decay * ((1 - damp) * s0 + damp * s1);
      out[n] = s0;
      if (Math.abs(s0) > maxPeak) maxPeak = Math.abs(s0);
      ring[i0] = nextVal;
      idx = i1;
    }

    // Normalize peak cleanly to 0.88 + smooth 3ms fade-in & 25ms tail fade-out
    const norm = 0.88 / maxPeak;
    const fadeInSamples = Math.min(totalSamples, Math.floor(sr * 0.003));
    const fadeOutSamples = Math.min(totalSamples, Math.floor(sr * 0.03));
    for (let n = 0; n < totalSamples; n++) {
      let env = 1;
      if (n < fadeInSamples) env = n / fadeInSamples;
      else if (n > totalSamples - fadeOutSamples) env = (totalSamples - n) / fadeOutSamples;
      out[n] *= norm * env;
    }

    this.stringCache.set(key, buf);
    return buf;
  }

  private playGuitarOrBass(
    midi: number,
    durationSec: number,
    preset: StringPreset,
    gainLevel: number,
    when: number
  ): void {
    if (!this.ctx || !this.dryBus || !this.reverbInput || this.ctx.state !== 'running') return;
    const buf = this.getPluckedStringBuffer(midi, preset);
    if (!buf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const env = this.ctx.createGain();
    const dur = Math.max(0.14, durationSec);
    const release = preset === 'elecBass' ? 0.06 : preset === 'powerChord' ? 0.08 : 0.18;
    const stopAt = Math.min(when + buf.duration, when + dur + release);

    env.gain.setValueAtTime(gainLevel, when);
    if (stopAt > when + 0.05) {
      env.gain.setValueAtTime(gainLevel, Math.max(when + 0.02, stopAt - release));
      env.gain.exponentialRampToValueAtTime(0.0001, stopAt);
    }

    if (preset === 'elecBass') {
      // Warm Fender P-Bass amp tone: tight punchy low-mid, clean dry bus!
      const tone = this.ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.setValueAtTime(1150, when);
      tone.Q.value = 0.9;
      const warmth = this.ctx.createBiquadFilter();
      warmth.type = 'lowshelf';
      warmth.frequency.value = 110;
      warmth.gain.value = 5.5;
      src.connect(tone);
      tone.connect(warmth);
      warmth.connect(env);
      env.connect(this.dryBus);
    } else if (preset === 'rockLead' || preset === 'powerChord') {
      // Smooth warm classic-rock tube overdrive (gentle saturation that keeps real guitar string tone, zero harsh buzz!)
      const preGain = this.ctx.createGain();
      preGain.gain.value = preset === 'powerChord' ? 1.25 : 1.38;

      const shaper = this.ctx.createWaveShaper();
      shaper.curve = preset === 'powerChord' ? this.tubeCurveCrunch : this.tubeCurveLead;
      shaper.oversample = 'none';

      // Warm guitar amp cabinet EQ: clean low-cut so bass guitar breathes, smooth top roll-off, zero fizz!
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = preset === 'powerChord' ? 175 : 200;

      const midPresence = this.ctx.createBiquadFilter();
      midPresence.type = 'peaking';
      midPresence.frequency.value = preset === 'powerChord' ? 780 : 1450;
      midPresence.Q.value = 0.9;
      midPresence.gain.value = preset === 'powerChord' ? 2.0 : 3.0;

      const cabLP = this.ctx.createBiquadFilter();
      cabLP.type = 'lowpass';
      cabLP.frequency.value = preset === 'powerChord' ? 2150 : 2800;
      cabLP.Q.value = 0.7;

      src.connect(preGain);
      preGain.connect(shaper);
      shaper.connect(hp);
      hp.connect(midPresence);
      midPresence.connect(cabLP);
      cabLP.connect(env);
      env.connect(preset === 'powerChord' ? this.dryBus : this.reverbInput);
      if (preset === 'powerChord') {
        const roomSend = this.ctx.createGain();
        roomSend.gain.value = 0.24;
        env.connect(roomSend);
        roomSend.connect(this.reverbInput);
      }
    } else if (preset === 'acoustic') {
      // Steel-string acoustic body resonance + crisp wooden sparkle
      const body = this.ctx.createBiquadFilter();
      body.type = 'peaking';
      body.frequency.value = 240;
      body.Q.value = 1.1;
      body.gain.value = 3.5;

      const air = this.ctx.createBiquadFilter();
      air.type = 'lowpass';
      air.frequency.value = 5400;

      src.connect(body);
      body.connect(air);
      air.connect(env);
      env.connect(this.reverbInput);
    } else {
      // 'cleanElec' — glossy Fender Twin clean electric guitar with warm treble bell
      const bell = this.ctx.createBiquadFilter();
      bell.type = 'peaking';
      bell.frequency.value = 2100;
      bell.Q.value = 1.0;
      bell.gain.value = 3.0;

      const cab = this.ctx.createBiquadFilter();
      cab.type = 'lowpass';
      cab.frequency.value = 4600;

      src.connect(bell);
      bell.connect(cab);
      cab.connect(env);
      env.connect(this.reverbInput);
    }

    src.start(when);
    src.stop(stopAt + 0.02);
  }

  private playStrummedChord(
    chord: readonly number[],
    durationSec: number,
    preset: StringPreset,
    gainLevel: number,
    when: number,
    strumSpreadSec = 0.016
  ): void {
    const perString = gainLevel / Math.sqrt(Math.max(1, chord.length));
    for (let i = 0; i < chord.length; i++) {
      this.playGuitarOrBass(chord[i], durationSec, preset, perString, when + i * strumSpreadSec);
    }
  }

  // Warm Hammond Rock Organ / Rhodes Electric Piano chord backing (organic, non-synthy!)
  private playRockOrganChord(
    chord: readonly number[],
    durationSec: number,
    gainLevel: number,
    when: number
  ): void {
    if (!this.ctx || !this.reverbInput || this.ctx.state !== 'running') return;
    const perNote = gainLevel / Math.max(2, chord.length);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, when);
    filter.Q.value = 0.7;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    const endT = when + durationSec * 1.05;
    env.gain.linearRampToValueAtTime(perNote, when + 0.03);
    env.gain.setValueAtTime(perNote * 0.85, Math.max(when + 0.06, when + durationSec * 0.82));
    env.gain.exponentialRampToValueAtTime(0.0001, endT);

    filter.connect(env);
    env.connect(this.reverbInput);

    // Classic Hammond drawbar harmonics (8' + 4' + soft 2 2/3' sine waves)
    for (const midi of chord) {
      const f = midiToHz(midi);
      for (const [mult, amp] of [
        [1, 0.7],
        [2, 0.35],
        [3, 0.14],
      ] as const) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f * mult, when);
        g.gain.value = amp;
        osc.connect(g);
        g.connect(filter);
        osc.start(when);
        osc.stop(endT + 0.03);
      }
    }
  }

  // --- Classic Chamber Voices ---
  private playClassicVoice(
    midi: number,
    durationSec: number,
    voice: 'lute' | 'harp' | 'strings' | 'organ' | 'flute',
    gainLevel: number,
    when: number
  ): void {
    if (!this.ctx || !this.reverbInput || this.ctx.state !== 'running') return;
    const freq = midiToHz(midi);
    const dur = Math.max(0.45, durationSec);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const mix2 = this.ctx.createGain();

    let stopAt = when + dur * 1.8;

    if (voice === 'harp') {
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, when);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 2, when);
      mix2.gain.value = 0.16;
      const endT = when + Math.max(0.65, dur * 2.0);
      env.gain.linearRampToValueAtTime(gainLevel, when + 0.018);
      env.gain.exponentialRampToValueAtTime(0.0001, endT);
      stopAt = endT + 0.05;
    } else if (voice === 'lute') {
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, when);
      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(freq, when);
      mix2.gain.value = 0.1;
      const endT = when + Math.max(0.5, dur * 1.5);
      env.gain.linearRampToValueAtTime(gainLevel, when + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, endT);
      stopAt = endT + 0.05;
    } else if (voice === 'strings') {
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, when);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 1.003, when);
      mix2.gain.value = 0.65;
      const atkT = when + 0.22;
      const holdT = Math.max(atkT + 0.08, when + dur * 0.78);
      const endT = holdT + Math.max(0.35, dur * 0.55);
      env.gain.linearRampToValueAtTime(gainLevel, atkT);
      env.gain.setValueAtTime(gainLevel * 0.85, holdT);
      env.gain.exponentialRampToValueAtTime(0.0001, endT);
      stopAt = endT + 0.05;
    } else if (voice === 'organ') {
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, when);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 2, when);
      mix2.gain.value = 0.24;
      const atkT = when + 0.14;
      const holdT = Math.max(atkT + 0.08, when + dur * 0.82);
      const endT = holdT + Math.max(0.3, dur * 0.45);
      env.gain.linearRampToValueAtTime(gainLevel, atkT);
      env.gain.setValueAtTime(gainLevel * 0.9, holdT);
      env.gain.exponentialRampToValueAtTime(0.0001, endT);
      stopAt = endT + 0.05;
    } else {
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, when);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, when);
      mix2.gain.value = 0.08;
      const endT = when + Math.max(0.55, dur * 1.35);
      env.gain.linearRampToValueAtTime(gainLevel, when + 0.08);
      env.gain.exponentialRampToValueAtTime(0.0001, endT);
      stopAt = endT + 0.05;
    }

    osc1.connect(env);
    osc2.connect(mix2);
    mix2.connect(env);
    env.connect(this.reverbInput);

    osc1.start(when);
    osc2.start(when);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  }

  // --- Live Acoustic / Rock Drum Kit ---
  private playLiveDrum(spec: string, when: number): void {
    if (!this.ctx || !this.dryBus || !this.reverbInput || !this.noiseBuffer) return;

    // 1. Acoustic Rock Kick Drum ('K') — deep chest thump + beater click!
    if (spec.includes('K')) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, when);
      osc.frequency.exponentialRampToValueAtTime(48, when + 0.068);
      osc.frequency.exponentialRampToValueAtTime(38, when + 0.24);
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.linearRampToValueAtTime(0.76, when + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.26);
      osc.connect(gain);
      gain.connect(this.dryBus);
      osc.start(when);
      osc.stop(when + 0.28);

      // Subtle drum beater click transient so kick cuts clearly through bass guitar!
      const click = this.ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2400;
      bp.Q.value = 1.6;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.22, when);
      cg.gain.exponentialRampToValueAtTime(0.0001, when + 0.018);
      click.connect(bp);
      bp.connect(cg);
      cg.connect(this.dryBus);
      click.start(when);
      click.stop(when + 0.025);
    }

    // 2. Live Acoustic Snare ('S') — resonant shell + crisp snare-wire rattle + room splash!
    if (spec.includes('S')) {
      // Snare drum shell body (dual partials)
      const shell = this.ctx.createOscillator();
      const sGain = this.ctx.createGain();
      shell.type = 'triangle';
      shell.frequency.setValueAtTime(220, when);
      shell.frequency.exponentialRampToValueAtTime(135, when + 0.055);
      sGain.gain.setValueAtTime(0.36, when);
      sGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.13);
      shell.connect(sGain);
      sGain.connect(this.dryBus);
      shell.start(when);
      shell.stop(when + 0.15);

      // Snare wire rattle
      const wires = this.ctx.createBufferSource();
      wires.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1350;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 6800;
      const wGain = this.ctx.createGain();
      wGain.gain.setValueAtTime(0.42, when);
      wGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.19);
      wires.connect(hp);
      hp.connect(lp);
      lp.connect(wGain);
      wGain.connect(this.dryBus);
      const room = this.ctx.createGain();
      room.gain.value = 0.34;
      wGain.connect(room);
      room.connect(this.reverbInput);
      wires.start(when);
      wires.stop(when + 0.21);
    }

    // 3. Woody Rimshot / Stick Crack Accent ('C')
    if (spec.includes('C')) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(480, when);
      osc.frequency.exponentialRampToValueAtTime(240, when + 0.025);
      g.gain.setValueAtTime(0.22, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
      osc.connect(g);
      g.connect(this.reverbInput);
      osc.start(when);
      osc.stop(when + 0.06);
    }

    // 4. Crisp Acoustic Hi-Hats ('H' closed, 'O' open)
    if (spec.includes('H') || spec.includes('O')) {
      const isOpen = spec.includes('O');
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(isOpen ? 6200 : 7600, when);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(isOpen ? 0.17 : 0.13, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + (isOpen ? 0.22 : 0.048));
      noise.connect(hp);
      hp.connect(g);
      g.connect(this.dryBus);
      noise.start(when);
      noise.stop(when + (isOpen ? 0.25 : 0.06));
    }

    // 5. Shimmering Metallic Ride Cymbal ('R') — drives the chorus!
    if (spec.includes('R')) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 6400;
      bp.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.15, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.28);
      noise.connect(bp);
      bp.connect(g);
      g.connect(this.reverbInput);
      noise.start(when);
      noise.stop(when + 0.31);

      // Metallic ride bell ping
      const bell = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      bell.type = 'triangle';
      bell.frequency.value = 3420;
      bg.gain.setValueAtTime(0.04, when);
      bg.gain.exponentialRampToValueAtTime(0.0001, when + 0.14);
      bell.connect(bg);
      bg.connect(this.reverbInput);
      bell.start(when);
      bell.stop(when + 0.16);
    }

    // 6. Big Epic Crash Cymbal ('X') — hits on Bar 1 & Chorus drop!
    if (spec.includes('X')) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3400;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 9800;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, when);
      g.gain.linearRampToValueAtTime(0.28, when + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 1.05);
      noise.connect(hp);
      hp.connect(lp);
      lp.connect(g);
      g.connect(this.reverbInput);
      noise.start(when);
      noise.stop(when + 1.12);
    }

    // 7. Live Acoustic Rack Tom ('T') & Deep Floor Tom ('F') for epic fills!
    if (spec.includes('T') || spec.includes('F')) {
      const isFloor = spec.includes('F');
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isFloor ? 132 : 205, when);
      osc.frequency.exponentialRampToValueAtTime(isFloor ? 68 : 108, when + 0.17);
      g.gain.setValueAtTime(0.44, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.24);
      osc.connect(g);
      g.connect(this.reverbInput);
      osc.start(when);
      osc.stop(when + 0.26);
    }
  }

  private scheduleStep(when: number): number {
    if (!this.settings.enabled || !this.ctx || this.ctx.state !== 'running') return 0.25;

    if (this.settings.mode === 'classic') {
      const score = CLASSIC_SCORES[this.settings.faction];
      const stepDurSec = 60 / score.bpm / 2;
      const idx = this.stepIndex % score.arp.length;

      const bassNote = score.bass[idx];
      const arpNote = score.arp[idx];
      const melNote = score.melody[idx];

      if (score.style === 'knight') {
        if (bassNote !== null) this.playClassicVoice(bassNote, stepDurSec * 4, 'strings', 0.38, when);
        if (arpNote !== null) this.playClassicVoice(arpNote, stepDurSec * 1.4, 'lute', 0.28, when);
        if (melNote !== null) this.playClassicVoice(melNote, stepDurSec * 2.4, 'flute', 0.34, when);
      } else if (score.style === 'sorceress') {
        if (bassNote !== null) this.playClassicVoice(bassNote, stepDurSec * 7, 'strings', 0.34, when);
        if (arpNote !== null) this.playClassicVoice(arpNote, stepDurSec * 1.8, 'harp', 0.3, when);
        if (melNote !== null) this.playClassicVoice(melNote, stepDurSec * 2.8, 'flute', 0.32, when);
      } else if (score.style === 'warlock') {
        if (bassNote !== null) this.playClassicVoice(bassNote, stepDurSec * 4, 'strings', 0.42, when);
        if (arpNote !== null) this.playClassicVoice(arpNote, stepDurSec * 1.4, 'lute', 0.26, when);
        if (melNote !== null) this.playClassicVoice(melNote, stepDurSec * 2.6, 'organ', 0.28, when);
      } else {
        if (bassNote !== null) this.playClassicVoice(bassNote, stepDurSec * 7, 'organ', 0.4, when);
        if (arpNote !== null) this.playClassicVoice(arpNote, stepDurSec * 2.0, 'harp', 0.24, when);
        if (melNote !== null) this.playClassicVoice(melNote, stepDurSec * 3.0, 'strings', 0.32, when);
      }

      this.stepIndex = (this.stepIndex + 1) % score.arp.length;
      return stepDurSec;
    }

    // Modern Live-Band Arrangements (Acoustic Drums + Electric Bass + Acoustic/Clean/Rock Guitars + Hammond Organ!)
    const score = MODERN_SCORES[this.settings.faction];
    const stepDurSec = 60 / score.bpm / 2;
    const idx = this.stepIndex % score.arp.length;
    const inChorus = idx >= 64;

    const drum = score.drums[idx];
    const bassNote = score.bass[idx];
    const arpNote = score.arp[idx];
    const melNote = score.melody[idx];
    const chord = score.chords[idx];

    if (drum) this.playLiveDrum(drum, when);

    if (score.style === 'knight') {
      // Heroic Folk-Rock / Arena Rock: Acoustic strums + Electric Bass + Overdriven Lead Guitar!
      if (bassNote !== null) this.playGuitarOrBass(bassNote, stepDurSec * 1.05, 'elecBass', 0.56, when);
      if (arpNote !== null) this.playGuitarOrBass(arpNote, stepDurSec * 1.35, 'acoustic', 0.24, when);
      if (chord) {
        this.playStrummedChord(
          chord,
          stepDurSec * 2.1,
          inChorus ? 'powerChord' : 'acoustic',
          inChorus ? 0.22 : 0.24,
          when,
          0.015
        );
      }
      if (melNote !== null) {
        this.playGuitarOrBass(
          melNote,
          stepDurSec * 2.1,
          inChorus ? 'rockLead' : 'cleanElec',
          inChorus ? 0.34 : 0.38,
          when
        );
      }
    } else if (score.style === 'sorceress') {
      // Uplifting Indie Acoustic-Rock Groove: Steel-string fingerpicking + Warm Bass + Clean Strat Lead!
      if (bassNote !== null) this.playGuitarOrBass(bassNote, stepDurSec * 1.25, 'elecBass', 0.54, when);
      if (arpNote !== null) this.playGuitarOrBass(arpNote, stepDurSec * 1.6, 'acoustic', 0.28, when);
      if (chord) {
        this.playStrummedChord(chord, stepDurSec * 2.6, 'acoustic', inChorus ? 0.26 : 0.2, when, 0.02);
        if (inChorus && idx % 8 === 0) {
          this.playRockOrganChord(chord, stepDurSec * 7.5, 0.16, when);
        }
      }
      if (melNote !== null) {
        this.playGuitarOrBass(melNote, stepDurSec * 2.3, 'cleanElec', inChorus ? 0.42 : 0.38, when);
      }
    } else if (score.style === 'warlock') {
      // Driving Classic Hard Rock: Warm Crunch Power Chords + Punchy Picked Bass + Singing Overdriven Lead Guitar!
      if (bassNote !== null) this.playGuitarOrBass(bassNote, stepDurSec * 0.98, 'elecBass', 0.58, when);
      if (arpNote !== null) this.playGuitarOrBass(arpNote, stepDurSec * 1.2, 'cleanElec', 0.24, when);
      if (chord) {
        this.playStrummedChord(chord, stepDurSec * 1.5, 'powerChord', inChorus ? 0.22 : 0.18, when, 0.012);
      }
      if (melNote !== null) {
        this.playGuitarOrBass(
          melNote,
          stepDurSec * 2.05,
          inChorus ? 'rockLead' : 'cleanElec',
          inChorus ? 0.36 : 0.38,
          when
        );
      }
    } else {
      // Necromancer — Gothic Post-Punk / Baroque Rock: Upfront Bass + Jangle Clean Guitar + Hammond Organ + Lead Guitar!
      if (bassNote !== null) this.playGuitarOrBass(bassNote, stepDurSec * 1.1, 'elecBass', 0.62, when);
      if (arpNote !== null) this.playGuitarOrBass(arpNote, stepDurSec * 1.4, 'cleanElec', 0.26, when);
      if (chord) {
        this.playRockOrganChord(chord, stepDurSec * 3.8, inChorus ? 0.24 : 0.18, when);
        if (inChorus) {
          this.playStrummedChord(chord.slice(0, 3), stepDurSec * 1.6, 'powerChord', 0.18, when, 0.01);
        }
      }
      if (melNote !== null) {
        this.playGuitarOrBass(
          melNote,
          stepDurSec * 2.1,
          inChorus ? 'rockLead' : 'cleanElec',
          inChorus ? 0.34 : 0.38,
          when
        );
      }
    }

    this.stepIndex = (this.stepIndex + 1) % score.arp.length;
    return stepDurSec;
  }

  private pumpScheduler(): void {
    if (!this.settings.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const lookaheadSec = 0.18;
    if (this.nextNoteTime < this.ctx.currentTime - 0.15) {
      this.nextNoteTime = this.ctx.currentTime + 0.02;
    }
    while (this.nextNoteTime < this.ctx.currentTime + lookaheadSec) {
      const stepDur = this.scheduleStep(this.nextNoteTime);
      this.nextNoteTime += stepDur;
    }
  }

  private startLoop(): void {
    this.stopLoop();
    if (!this.settings.enabled || !this.ctx) return;
    if (this.warmthFilter) {
      this.warmthFilter.frequency.setTargetAtTime(this.targetWarmthHz(), this.ctx.currentTime, 0.04);
    }
    this.nextNoteTime = this.ctx.currentTime + 0.03;
    this.pumpScheduler();
    this.schedulerId = window.setInterval(() => this.pumpScheduler(), 60);
  }

  private stopLoop(): void {
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  public getSettings(): MusicSettings {
    return { ...this.settings };
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  public setEnabled(enabled: boolean): void {
    this.settings.enabled = enabled;
    this.savePrefs();
    if (this.isActivelyAudible()) {
      this.cancelPendingSuspend();
      if (this.ensureAudioContext() && this.ctx && this.masterGain) {
        const startNow = () => {
          if (!this.isActivelyAudible() || !this.ctx || !this.masterGain) return;
          this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
          this.masterGain.gain.setTargetAtTime(this.targetMasterGain(), this.ctx.currentTime, 0.03);
          this.startLoop();
        };
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().then(startNow).catch(() => {});
        } else {
          startNow();
        }
      }
    } else {
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      }
      this.stopLoop();
      this.scheduleSuspendAfterFade();
    }
    this.emit();
  }

  public setVolume(vol: number): void {
    this.settings.volume = Math.max(0, Math.min(1, vol));
    this.savePrefs();
    if (this.isActivelyAudible()) {
      this.cancelPendingSuspend();
      if (this.ensureAudioContext() && this.ctx && this.masterGain) {
        const applyVolume = () => {
          if (!this.isActivelyAudible() || !this.ctx || !this.masterGain) return;
          this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
          this.masterGain.gain.setTargetAtTime(this.targetMasterGain(), this.ctx.currentTime, 0.04);
          if (this.schedulerId === null) this.startLoop();
        };
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().then(applyVolume).catch(() => {});
        } else {
          applyVolume();
        }
      }
    } else {
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      }
      this.stopLoop();
      this.scheduleSuspendAfterFade();
    }
    this.emit();
  }

  public setMode(mode: MusicMode): void {
    if (this.settings.mode === mode) return;
    this.settings.mode = mode;
    this.stepIndex = 0;
    this.savePrefs();

    if (this.ctx && this.warmthFilter) {
      this.warmthFilter.frequency.setTargetAtTime(this.targetWarmthHz(), this.ctx.currentTime, 0.04);
    }
    if (this.isActivelyAudible()) {
      this.cancelPendingSuspend();
      if (this.ensureAudioContext() && this.ctx && this.masterGain) {
        const kickOff = () => {
          if (!this.isActivelyAudible() || !this.ctx || !this.masterGain) return;
          this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
          this.masterGain.gain.setTargetAtTime(this.targetMasterGain(), this.ctx.currentTime, 0.03);
          this.startLoop();
        };
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().then(kickOff).catch(() => {});
        } else {
          kickOff();
        }
      }
    }
    this.emit();
  }

  public setFaction(faction: FactionId): void {
    const changed = this.settings.faction !== faction;
    this.settings.faction = faction;
    if (changed) this.stepIndex = 0;

    if (this.isActivelyAudible()) {
      this.cancelPendingSuspend();
      if (this.ensureAudioContext() && this.ctx && this.masterGain) {
        const kickOff = () => {
          if (!this.isActivelyAudible() || !this.ctx || !this.masterGain) return;
          this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
          this.masterGain.gain.setTargetAtTime(this.targetMasterGain(), this.ctx.currentTime, 0.03);
          if (changed || this.schedulerId === null) this.startLoop();
        };
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().then(kickOff).catch(() => {});
        } else {
          kickOff();
        }
      }
    }
    if (changed) this.emit();
  }

  public dispose(): void {
    this.cancelPendingSuspend();
    this.stopLoop();
    this.stringCache.clear();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

const g = globalThis as unknown as { __hmmMusicEngine?: FactionMusicEngine };
if (g.__hmmMusicEngine) {
  g.__hmmMusicEngine.dispose();
}
export const musicEngine = (g.__hmmMusicEngine = new FactionMusicEngine());
