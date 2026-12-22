// ============================================================================
// WHAT'S THE TRASH? — Easy-to-Edit Game Configuration
// Edit image filenames, layer coordinates, animation tuning, and rounds here.
// ============================================================================

export type TrashSpriteKey =
  | 'trashDomestos'
  | 'jellyfishTorn'
  | 'trashTray'
  | 'trashKeys';

export type SpeakerName = 'FRIEND' | 'YOU';

export interface DialogueLine {
  speaker: SpeakerName;
  text: string;
}

export interface RoundConfig {
  id: number;
  spriteKey: TrashSpriteKey;
  spriteLabel: string;
  isMetal?: boolean; // Extra-bright golden halo + star-flare sparkles!
  driftScaleMultiplier?: number;
  revealScaleMultiplier?: number;
  startX: number;
  driftX: number;
  options: [string, string, string];
  correctIndex: number;
  preWaveDialogue: DialogueLine[];
  postDialogueCorrect: DialogueLine[];
  postDialogueWrong: DialogueLine[];
  // Starting tilt in radians (-6 deg ~ -0.105 rad)
  initialRotationRad: number;
}

/** 1. Image Filenames (relative to /public) */
export const IMAGE_ASSETS = {
  clouds: '/assets/aistudio/clouds_ccded830.jpeg',
  hills: '/assets/aistudio/back_view_2_724c0e9d.jpeg',
  ferry: '/assets/aistudio/ship_2_02f642cd.jpeg',
  waterBase: '/assets/aistudio/sea_c2d99aca.jpeg',
  quay: '/assets/aistudio/payment_2_266dec8b.jpeg',
  legs: '/assets/aistudio/legs_e53ce794.jpeg',
  jellyfishWhole: '/assets/aistudio/jellyfish_1_2b5c5338.jpeg',
  jellyfishTorn: '/assets/aistudio/jellyfish_2_e16756c9.jpeg',
  trashTray: '/assets/aistudio/meat_foam_2b5c79b1.jpeg',
  trashDomestos: '/assets/aistudio/domestos_bottle_e35af737.jpeg',
  trashKeys: '/assets/aistudio/keys_e203d5e5.png',
  npcTrashSheet: '/assets/aistudio/npc_trash_c5ab6752.png',
} as const;

/** 2. Layer Coordinates & Living Scene Tuning (1600 x 900 Logical Canvas) */
export const LAYER_CONFIG = {
  width: 1600,
  height: 900,
  horizonY: 408,

  // Sky & Clouds (1.06x scaled + gentle sinusoidal sway = zero vertical seam)
  cloudScale: 1.06,
  cloudSwayFreq: 0.15,
  cloudSwayAmp: 36,
  sunCenterX: 350,
  sunCenterY: 365,

  // Ferry (bottom hull sits cleanly on horizon water line y = 442)
  ferryStartX: 1120,
  ferryHullBottomY: 442,
  ferrySpeed: -11, // drifts slowly right-to-left across the horizon
  ferryBobAmpY: 0.4,
  ferryBobSpeed: 1.35,

  // Water, Two-Pass Breaching Jellyfish & High-Visibility Sea Waves
  jellyfishCount: 6,
  jellyfishWaterTop: 460,
  jellyfishWaterBottom: 675,
  jellyfishMinScale: 0.22,
  jellyfishMaxScale: 0.44,
  jellyfishBaseSizePx: 260,
  jellyfishAboveWaterAlpha: 0.92,
  jellyfishSubmergedAlpha: 0.32,
  jellyfishDeepAlpha: 0.12,
  mediumWaveCrestCount: 5,
  waveRippleCount: 25,
  waveRippleTopY: 445,
  waveRippleBottomY: 695,

  // Wave-Reveal Mechanic (Trash approaches from horizon y=435 to quay y=700)
  trashNormalizedBaseSize: 300, // Reference px height/width at scale = 1.0
  trashStartX: 790,
  trashStartY: 435,
  trashEndY: 700,
  trashStartScale: 0.12,
  trashEndScale: 0.95,
  peekStartVisibleRatio: 0.15, // 85% hidden behind wave at round start
  peekEndVisibleRatio: 1.0, // 100% revealed by end of timer
  waveStartScale: 0.85,
  waveEndScale: 1.75,
  sunGlareMaxAlpha: 0.92,

  // Dramatic Reveal Animation (1.5s glide to center with spring bounce)
  revealDurationSec: 1.5,
  revealTargetX: 800,
  revealTargetY: 390,
  revealTargetScale: 1.15,

  // Foreground Quay & Player Legs
  legsSwaySpeed: 1.4,
  legsKickIntervalSec: 4.5,

  // Gameplay & Scoring
  roundDurationSec: 30.0,
  wrongPenaltySec: 5.0,
  baseCorrectScore: 250,
  scorePerSecondBonus: 25,
  scoreboardStorageKey: 'whats_the_trash_fastest_squinters_v1',
} as const;

/** 3. Rounds & Multi-Line Pre-/Post-Wave Conversations (4-Wave Finale Arc) */
export const ROUNDS_DATA: RoundConfig[] = [
  {
    id: 1,
    spriteKey: 'trashDomestos',
    spriteLabel: 'Domestos Bleach Jug',
    isMetal: false,
    startX: 780,
    driftX: -24,
    options: [
      'A sea-glass bottle',
      'A Domestos bleach jug',
      'An emerald lantern',
    ],
    correctIndex: 1,
    initialRotationRad: (-6 * Math.PI) / 180,
    preWaveDialogue: [
      {
        speaker: 'FRIEND',
        text: "I'm so glad you actually came when I called. Seriously, thank you.",
      },
      {
        speaker: 'YOU',
        text: 'Of course. Wait—are you serious about getting kicked out of the house?',
      },
      {
        speaker: 'FRIEND',
        text: 'Dead serious. Packed one tote bag and came straight to the shore. Anyway... look at the water, this sea is full of sh*t.',
      },
    ],
    postDialogueCorrect: [
      {
        speaker: 'FRIEND',
        text: 'A Domestos bleach jug. Honestly, the Bosphorus is cleaner on the inside than my family group chat right now.',
      },
    ],
    postDialogueWrong: [
      {
        speaker: 'FRIEND',
        text: "Nope, it's a Domestos bleach jug! Somehow even the sea is trying to bleach my memory of today.",
      },
    ],
  },
  {
    id: 2,
    spriteKey: 'jellyfishTorn',
    spriteLabel: 'Bitten Moon Jellyfish',
    isMetal: false,
    startX: 830,
    driftX: 32,
    options: [
      'A torn wedding veil',
      'A crumpled BİM bag',
      'A bitten moon jellyfish',
    ],
    correctIndex: 2,
    initialRotationRad: (-6 * Math.PI) / 180,
    preWaveDialogue: [
      {
        speaker: 'YOU',
        text: "Okay, we'll figure out where you're crashing tonight in a minute. First, tell me you see that pale thing bobbing near the wave.",
      },
      {
        speaker: 'FRIEND',
        text: "Don't distract me with mystery garbage—actually wait, is that alive or is it grocery-store plastic?",
      },
    ],
    postDialogueCorrect: [
      {
        speaker: 'FRIEND',
        text: 'A bitten moon jellyfish (deniz anası) drifting in the current. Even half-eaten, its bell catches the sunset like a floating ghost.',
      },
    ],
    postDialogueWrong: [
      {
        speaker: 'FRIEND',
        text: "That's actually a bitten moon jellyfish! Poor guy is having an even rougher week than I am.",
      },
    ],
  },
  {
    id: 3,
    spriteKey: 'trashTray',
    spriteLabel: 'Supermarket Meat Tray',
    isMetal: false,
    startX: 745,
    driftX: 28,
    options: [
      'Uhm, a cup?',
      'A supermarket meat tray',
      "That's a bread, it gotta be...",
    ],
    correctIndex: 1,
    initialRotationRad: (-6 * Math.PI) / 180,
    preWaveDialogue: [
      {
        speaker: 'FRIEND',
        text: "If I have to sleep on your couch tonight, I'm at least winning this squinting contest. Look to the left of the swell.",
      },
      {
        speaker: 'YOU',
        text: "Deal. You're already taking the good blanket anyway.",
      },
    ],
    postDialogueCorrect: [
      {
        speaker: 'FRIEND',
        text: 'An empty supermarket styrofoam meat tray (et köpüğü). In the golden hour sun, cheap foam shines like porcelain.',
      },
    ],
    postDialogueWrong: [
      {
        speaker: 'FRIEND',
        text: "Fooled by a supermarket styrofoam meat tray (et köpüğü)! Sunset really turns anything into fine china out here.",
      },
    ],
  },
  {
    id: 4,
    spriteKey: 'trashKeys',
    spriteLabel: 'House Keys (Travis Scott Fish)',
    isMetal: true,
    driftScaleMultiplier: 0.35,
    revealScaleMultiplier: 0.45,
    startX: 810,
    driftX: -12,
    options: [
      'A shiny fishing lure',
      'A crumpled biscuit wrapper',
      'Wait... a set of house keys?',
    ],
    correctIndex: 2,
    initialRotationRad: (-6 * Math.PI) / 180,
    preWaveDialogue: [
      {
        speaker: 'FRIEND',
        text: 'Ow—wait, what is that blinding thing out there? Is the sun literally reflecting off a UFO?',
      },
      {
        speaker: 'YOU',
        text: "I think you're just squinting too hard. Let me look.",
      },
    ],
    postDialogueCorrect: [
      {
        speaker: 'FRIEND',
        text: '...Okay. Nobody panic. Those are my house keys.',
      },
      {
        speaker: 'YOU',
        text: 'Wait—why are YOUR keys in the Bosphorus? And is that... the Travis Scott fish?',
      },
      {
        speaker: 'FRIEND',
        text: "Don't judge my keychain, he's keeping them afloat! I got mad before I called you and threw them as far as I could. Then I saw him hit the water and immediately felt bad for littering.",
      },
      {
        speaker: 'YOU',
        text: "So you're locked out, guilty about the sea, and a plastic fish meme just tried to swim back to you.",
      },
      {
        speaker: 'FRIEND',
        text: 'Hey, he survived the Bosphorus, he deserves respect. No more throwing stuff in the sea, though.',
      },
    ],
    postDialogueWrong: [
      {
        speaker: 'FRIEND',
        text: '...Okay. Nobody panic. Those are actually my house keys.',
      },
      {
        speaker: 'YOU',
        text: 'Wait—why are YOUR keys in the Bosphorus? And is that... the Travis Scott fish?',
      },
      {
        speaker: 'FRIEND',
        text: "Don't judge my keychain, he's keeping them afloat! I got mad before I called you and threw them as far as I could. Then I saw him hit the water and immediately felt bad for littering.",
      },
      {
        speaker: 'YOU',
        text: "So you're locked out, guilty about the sea, and a plastic fish meme just tried to swim back to you.",
      },
      {
        speaker: 'FRIEND',
        text: 'Hey, he survived the Bosphorus, he deserves respect. No more throwing stuff in the sea, though.',
      },
    ],
  },
];
