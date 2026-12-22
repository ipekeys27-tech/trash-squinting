import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { BosphorusCanvas, CanvasSimulationState } from './BosphorusCanvas';
import { soundEngine } from './audio';
import {
  LAYER_CONFIG,
  ROUNDS_DATA,
  RoundConfig,
  SpeakerName,
} from './gameConfig';
import { loadAllGameAssets, LoadedGameAssets } from './imageProcessor';

type GamePhase =
  | 'LOADING'
  | 'TITLE'
  | 'DIALOGUE'
  | 'PLAYING'
  | 'REVEAL'
  | 'SCOREBOARD';

interface DialogueEntry {
  speaker: SpeakerName;
  text: string;
  headline?: string;
  timedOut?: boolean;
}

interface DialogueSession {
  kind: 'pre-wave' | 'post-wave';
  waveIndex: number;
  lines: DialogueEntry[];
  lineIndex: number;
}

export interface ScoreEntry {
  id: string;
  name: string;
  score: number;
  solvedCount: number;
  totalRounds: number;
  dateLabel: string;
}

interface ShuffledChoice {
  originalIndex: number;
  text: string;
  correct: boolean;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function readLocalScoreboard(): ScoreEntry[] {
  try {
    const raw = localStorage.getItem(LAYER_CONFIG.scoreboardStorageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ScoreEntry[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (e) =>
          typeof e.name === 'string' &&
          typeof e.score === 'number' &&
          Number.isFinite(e.score)
      )
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);
  } catch {
    return [];
  }
}

function saveLocalScoreboard(entries: ScoreEntry[]): void {
  try {
    localStorage.setItem(
      LAYER_CONFIG.scoreboardStorageKey,
      JSON.stringify(entries.slice(0, 12))
    );
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export default function App() {
  const [assets, setAssets] = useState<LoadedGameAssets | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [phase, setPhase] = useState<GamePhase>('LOADING');
  const [roundIndex, setRoundIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [solvedCount, setSolvedCount] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState<number>(
    LAYER_CONFIG.roundDurationSec
  );

  // "LET ME GUESS" toggle hides choices until the player is ready to guess
  const [isGuessingOpen, setIsGuessingOpen] = useState(false);
  const [shuffledChoices, setShuffledChoices] = useState<ShuffledChoice[]>([]);
  const [disabledChoices, setDisabledChoices] = useState<number[]>([]);
  const [shakingChoice, setShakingChoice] = useState<number | null>(null);
  const [penaltyFlashKey, setPenaltyFlashKey] = useState(0);
  const [showPenaltyBadge, setShowPenaltyBadge] = useState(false);

  const [dialogueSession, setDialogueSession] =
    useState<DialogueSession | null>(null);
  const [revealOutcome, setRevealOutcome] = useState<{
    timedOut: boolean;
    points: number;
  } | null>(null);
  const [revealStartTimeMs, setRevealStartTimeMs] = useState(0);

  const [muted, setMuted] = useState(false);

  // Scoreboard state
  const [scoreboard, setScoreboard] = useState<ScoreEntry[]>(() =>
    readLocalScoreboard()
  );
  const [playerName, setPlayerName] = useState('');
  const [savedEntryId, setSavedEntryId] = useState<string | null>(null);
  const [canSaveScore, setCanSaveScore] = useState(false);

  // Isolated ref read by 60fps canvas loop so timer ticks never restart RAF
  const simStateRef = useRef<CanvasSimulationState>({
    phase: 'LOADING',
    currentRound: null,
    timeRemaining: LAYER_CONFIG.roundDurationSec,
    isPostWaveDialogue: false,
    revealStartTimeMs: 0,
  });

  // Load & process all hand-drawn assets on mount
  useEffect(() => {
    let active = true;
    loadAllGameAssets()
      .then((loaded) => {
        if (!active) return;
        setAssets(loaded);
        setPhase('TITLE');
        simStateRef.current.phase = 'TITLE';
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load game assets.'
        );
      });
    return () => {
      active = false;
    };
  }, []);

  // Keep canvas simulation ref in sync with React state
  useEffect(() => {
    const isPostWave =
      phase === 'DIALOGUE' && dialogueSession?.kind === 'post-wave';
    const activeRound: RoundConfig | null =
      phase === 'PLAYING' || phase === 'REVEAL' || isPostWave
        ? ROUNDS_DATA[roundIndex] ?? null
        : null;

    simStateRef.current = {
      phase,
      currentRound: activeRound,
      timeRemaining,
      isPostWaveDialogue: isPostWave,
      revealStartTimeMs,
    };
  }, [phase, roundIndex, timeRemaining, dialogueSession, revealStartTimeMs]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const openPreWaveConversation = useCallback((waveIdx: number) => {
    const round = ROUNDS_DATA[waveIdx];
    if (!round) return;
    setRoundIndex(waveIdx);
    setTimeRemaining(LAYER_CONFIG.roundDurationSec);
    setIsGuessingOpen(false);
    setDisabledChoices([]);
    setShakingChoice(null);
    setShowPenaltyBadge(false);
    setRevealOutcome(null);
    setDialogueSession({
      kind: 'pre-wave',
      waveIndex: waveIdx,
      lines: round.preWaveDialogue,
      lineIndex: 0,
    });
    setPhase('DIALOGUE');
  }, []);

  const startWave = useCallback((waveIdx: number) => {
    setRoundIndex(waveIdx);
    setTimeRemaining(LAYER_CONFIG.roundDurationSec);
    setIsGuessingOpen(false);
    setShuffledChoices([]);
    setDisabledChoices([]);
    setShakingChoice(null);
    setShowPenaltyBadge(false);
    setDialogueSession(null);
    setPhase('PLAYING');
    soundEngine.playWaveStart();
  }, []);

  const openChoices = useCallback(() => {
    if (phase !== 'PLAYING' || isGuessingOpen) return;
    const round = ROUNDS_DATA[roundIndex];
    if (!round) return;
    const options: ShuffledChoice[] = round.options.map((text, idx) => ({
      originalIndex: idx,
      text,
      correct: idx === round.correctIndex,
    }));
    setShuffledChoices(shuffleArray(options));
    setIsGuessingOpen(true);
    soundEngine.playClick();
  }, [phase, isGuessingOpen, roundIndex]);

  const handleStartGame = useCallback(() => {
    soundEngine.startAmbience();
    soundEngine.playClick();
    setScore(0);
    setSolvedCount(0);
    setSavedEntryId(null);
    setCanSaveScore(false);
    setPlayerName('');
    openPreWaveConversation(0);
  }, [openPreWaveConversation]);

  // Play FRIEND Animal Crossing voice clip (random slice, 1.0–3.2s) ONLY for FRIEND lines;
  // play subtle UI blip ONLY for YOU; immediately stop previous audio on line change or exit.
  useEffect(() => {
    if (phase !== 'DIALOGUE' || !dialogueSession) {
      soundEngine.stopFriendVoice();
      return;
    }
    const line = dialogueSession.lines[dialogueSession.lineIndex];
    if (!line) {
      soundEngine.stopFriendVoice();
      return;
    }

    if (line.speaker === 'FRIEND') {
      soundEngine.playFriendVoice(line.text);
    } else {
      soundEngine.stopFriendVoice();
      soundEngine.playYouBlip();
    }

    return () => {
      soundEngine.stopFriendVoice();
    };
  }, [
    phase,
    dialogueSession?.kind,
    dialogueSession?.waveIndex,
    dialogueSession?.lineIndex,
  ]);

  const triggerRoundEnd = useCallback(
    (timedOut: boolean, remaining: number) => {
      const round = ROUNDS_DATA[roundIndex];
      if (!round) return;

      const pts = timedOut
        ? 0
        : Math.round(
            LAYER_CONFIG.baseCorrectScore +
              Math.max(0, remaining) * LAYER_CONFIG.scorePerSecondBonus
          );

      if (timedOut) {
        soundEngine.playWrong();
      } else {
        soundEngine.playCorrect();
        setScore((prev) => prev + pts);
        setSolvedCount((prev) => prev + 1);
      }

      setIsGuessingOpen(false);
      setRevealOutcome({ timedOut, points: pts });
      setRevealStartTimeMs(performance.now());
      setPhase('REVEAL');
    },
    [roundIndex]
  );

  // After 1.5s Reveal Animation, transition into multi-line post-wave dialogue
  useEffect(() => {
    if (phase !== 'REVEAL' || !revealOutcome) return;
    const round = ROUNDS_DATA[roundIndex];
    if (!round) return;

    const timer = window.setTimeout(() => {
      const sourceLines = revealOutcome.timedOut
        ? round.postDialogueWrong
        : round.postDialogueCorrect;
      const headline = revealOutcome.timedOut
        ? `TIME'S UP! IT WAS: ${round.spriteLabel.toUpperCase()}`
        : `CORRECT! +${revealOutcome.points} PTS`;

      setDialogueSession({
        kind: 'post-wave',
        waveIndex: roundIndex,
        lineIndex: 0,
        lines: sourceLines.map((entry, idx) => ({
          speaker: entry.speaker,
          text: entry.text,
          headline: idx === 0 ? headline : undefined,
          timedOut: idx === 0 ? revealOutcome.timedOut : undefined,
        })),
      });
      setPhase('DIALOGUE');
    }, LAYER_CONFIG.revealDurationSec * 1000);

    return () => window.clearTimeout(timer);
  }, [phase, revealOutcome, roundIndex]);

  // Live countdown timer during active PLAYING phase
  useEffect(() => {
    if (phase !== 'PLAYING') return;
    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      setTimeRemaining((prev) => {
        const next = Math.max(0, prev - dt);
        simStateRef.current.timeRemaining = next;
        return next;
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [phase]);

  // Detect timer reaching 0 during PLAYING
  useEffect(() => {
    if (phase === 'PLAYING' && timeRemaining <= 0) {
      triggerRoundEnd(true, 0);
    }
  }, [phase, timeRemaining, triggerRoundEnd]);

  const handleChoiceSelect = useCallback(
    (choiceIdx: number) => {
      if (phase !== 'PLAYING' || !isGuessingOpen) return;
      if (disabledChoices.includes(choiceIdx)) return;

      const round = ROUNDS_DATA[roundIndex];
      if (!round) return;

      if (choiceIdx === round.correctIndex) {
        triggerRoundEnd(false, timeRemaining);
      } else {
        soundEngine.playWrong();
        setDisabledChoices((prev) => [...prev, choiceIdx]);
        setShakingChoice(choiceIdx);
        setPenaltyFlashKey((k) => k + 1);
        setShowPenaltyBadge(true);
        window.setTimeout(() => {
          setShakingChoice((curr) => (curr === choiceIdx ? null : curr));
        }, 380);
        window.setTimeout(() => {
          setShowPenaltyBadge(false);
        }, 900);

        setTimeRemaining((prev) => {
          const next = Math.max(0, prev - LAYER_CONFIG.wrongPenaltySec);
          simStateRef.current.timeRemaining = next;
          return next;
        });
      }
    },
    [
      phase,
      isGuessingOpen,
      disabledChoices,
      roundIndex,
      timeRemaining,
      triggerRoundEnd,
    ]
  );

  const handleAdvanceDialogue = useCallback(() => {
    if (phase !== 'DIALOGUE' || !dialogueSession) return;
    soundEngine.stopFriendVoice();

    const nextLineIdx = dialogueSession.lineIndex + 1;
    if (nextLineIdx < dialogueSession.lines.length) {
      setDialogueSession({
        ...dialogueSession,
        lineIndex: nextLineIdx,
      });
      return;
    }

    soundEngine.playClick();
    if (dialogueSession.kind === 'pre-wave') {
      startWave(dialogueSession.waveIndex);
      return;
    }

    // Post-wave dialogue finished -> next wave conversation or Scoreboard
    const nextWave = dialogueSession.waveIndex + 1;
    if (nextWave < ROUNDS_DATA.length) {
      openPreWaveConversation(nextWave);
    } else {
      soundEngine.playScoreboard();
      setScoreboard(readLocalScoreboard());
      setCanSaveScore(true);
      setPhase('SCOREBOARD');
    }
  }, [phase, dialogueSession, startWave, openPreWaveConversation]);

  const handleSaveScore = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (savedEntryId) return;
      const trimmed = playerName.trim().toUpperCase() || 'SQUINTER';
      const now = new Date();
      const dateLabel = now.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      });
      const newEntry: ScoreEntry = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: trimmed.slice(0, 14),
        score,
        solvedCount,
        totalRounds: ROUNDS_DATA.length,
        dateLabel,
      };
      const updated = [...readLocalScoreboard(), newEntry]
        .sort((a, b) => b.score - a.score)
        .slice(0, 12);
      saveLocalScoreboard(updated);
      setScoreboard(updated);
      setSavedEntryId(newEntry.id);
      soundEngine.playCorrect();
    },
    [playerName, savedEntryId, score, solvedCount]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
        return;
      }

      if (phase === 'TITLE' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        handleStartGame();
      } else if (phase === 'DIALOGUE' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        handleAdvanceDialogue();
      } else if (phase === 'PLAYING') {
        if (!isGuessingOpen && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          openChoices();
        } else if (isGuessingOpen && e.key === 'Escape') {
          e.preventDefault();
          soundEngine.playClick();
          setIsGuessingOpen(false);
        } else if (isGuessingOpen) {
          if (e.key === '1' && shuffledChoices[0]) {
            e.preventDefault();
            handleChoiceSelect(shuffledChoices[0].originalIndex);
          } else if (e.key === '2' && shuffledChoices[1]) {
            e.preventDefault();
            handleChoiceSelect(shuffledChoices[1].originalIndex);
          } else if (e.key === '3' && shuffledChoices[2]) {
            e.preventDefault();
            handleChoiceSelect(shuffledChoices[2].originalIndex);
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    isGuessingOpen,
    shuffledChoices,
    openChoices,
    handleStartGame,
    handleAdvanceDialogue,
    handleChoiceSelect,
    toggleMute,
  ]);

  const currentRound = ROUNDS_DATA[roundIndex];
  const currentDialogueLine =
    dialogueSession && dialogueSession.lines[dialogueSession.lineIndex]
      ? dialogueSession.lines[dialogueSession.lineIndex]
      : null;

  const savedRank = savedEntryId
    ? scoreboard.findIndex((entry) => entry.id === savedEntryId) + 1
    : 0;

  const showHud =
    phase === 'PLAYING' ||
    phase === 'REVEAL' ||
    (phase === 'DIALOGUE' && dialogueSession?.kind === 'post-wave');

  return (
    <main className="w-screen h-screen bg-[#15181b] flex items-center justify-center overflow-hidden select-none">
      {/* Responsive 16:9 Game Stage matching the 1600x900 canvas & mockup proportions */}
      <div
        className="relative aspect-video w-full max-w-[min(100vw,calc(100vh*16/9))] overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.7)]"
        style={{ containerType: 'size' }}
      >
        <BosphorusCanvas assets={assets} simStateRef={simStateRef} />

        {/* Loading / Error State */}
        {phase === 'LOADING' && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#c8d4da]/85">
            <div className="rpg-box px-[3cqw] py-[2cqw] text-center">
              {loadError ? (
                <p className="font-rpg-body text-[2cqw] text-red-300">
                  {loadError}
                </p>
              ) : (
                <p className="font-display-pixel text-[2cqw] text-white tracking-wide">
                  LOADING BOSPHORUS...
                </p>
              )}
            </div>
          </div>
        )}

        {/* Top-Right Utility Controls (Mute) */}
        {phase !== 'LOADING' && (
          <div className="absolute top-[2.2cqw] right-[2.5cqw] z-30 flex items-center gap-[1cqw]">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title={muted ? 'Unmute (M)' : 'Mute (M)'}
              className="rpg-box rpg-box-interactive px-[1cqw] py-[0.6cqw] text-neutral-100 flex items-center justify-center cursor-pointer"
            >
              {muted ? (
                <VolumeX className="w-[1.6cqw] h-[1.6cqw]" />
              ) : (
                <Volume2 className="w-[1.6cqw] h-[1.6cqw]" />
              )}
            </button>
          </div>
        )}

        {/* Top HUD during PLAYING, REVEAL & Post-Wave DIALOGUE */}
        {showHud && (
          <header className="pointer-events-none absolute top-[2.2cqw] left-[2.8cqw] right-[8.5cqw] z-20 flex items-center justify-between">
            <div className="flex items-center gap-[2cqw]">
              <div className="rpg-box px-[1.5cqw] py-[0.55cqw] flex items-center gap-[0.9cqw]">
                <span
                  className={`font-display-pixel text-[1.45cqw] tabular-nums tracking-tight ${
                    timeRemaining <= 7 ? 'text-amber-300' : 'text-white'
                  }`}
                >
                  TIME: {timeRemaining.toFixed(1)}s
                </span>
                {showPenaltyBadge && (
                  <span
                    key={penaltyFlashKey}
                    className="font-display-pixel text-[1.25cqw] text-rose-400 tabular-nums"
                  >
                    -5.0s
                  </span>
                )}
              </div>

              <span className="font-display-pixel text-[1.2cqw] text-[#1d2328] drop-shadow-[0_1px_0_rgba(255,255,255,0.6)] whitespace-nowrap">
                WAVE {roundIndex + 1}/{ROUNDS_DATA.length}
              </span>
            </div>

            <div className="rpg-box px-[1.5cqw] py-[0.55cqw]">
              <span className="font-display-pixel text-[1.45cqw] text-white tabular-nums tracking-tight">
                SCORE: {score}
              </span>
            </div>
          </header>
        )}

        {/* TITLE SCREEN */}
        {phase === 'TITLE' && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-between pt-[10.5cqw] pb-[15.5cqw] px-[4cqw] pointer-events-none">
            <div className="text-center">
              <h1 className="font-display-pixel text-[3.1cqw] leading-tight text-[#111315] tracking-tight drop-shadow-[0_3px_0_rgba(255,250,232,0.75)]">
                Squinting at Mystery Garbage
              </h1>
              <p className="font-rpg-body text-[1.75cqw] text-[#283138] mt-[1cqw] drop-shadow-[0_1px_0_rgba(255,255,255,0.6)]">
                Squint across the golden-hour Bosphorus before the wave hits the quay.
              </p>
            </div>

            <div className="flex flex-col items-center gap-[1.3cqw] pointer-events-auto">
              <div className="flex items-center gap-[1.5cqw]">
                <button
                  type="button"
                  onClick={handleStartGame}
                  className="rpg-box rpg-box-interactive px-[3.2cqw] py-[1.15cqw] font-display-pixel text-[1.85cqw] text-white cursor-pointer whitespace-nowrap"
                >
                  Start Game
                </button>
                {scoreboard.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setScoreboard(readLocalScoreboard());
                      setSavedEntryId(null);
                      setCanSaveScore(false);
                      setPhase('SCOREBOARD');
                    }}
                    className="rpg-box rpg-box-interactive px-[2.1cqw] py-[1.15cqw] font-display-pixel text-[1.35cqw] text-neutral-200 cursor-pointer whitespace-nowrap"
                  >
                    Scoreboard
                  </button>
                )}
              </div>

              <p className="font-rpg-body text-[1.35cqw] text-[#1e262c] bg-[#e9eceb]/75 px-[1.4cqw] py-[0.3cqw] border border-[#2b2f33]/30">
                Observe the water · Space/Click LET ME GUESS · 1–3 Choose · Esc Keep Observing
              </p>
            </div>
          </div>
        )}

        {/* PLAYING PHASE: Clean Observation Mode OR Choice Boxes Overlay */}
        {phase === 'PLAYING' && currentRound && (
          <div className="pointer-events-none absolute inset-0 z-20">
            {/* Centered Squinting at Mystery Garbage header in the sky */}
            <div className="absolute top-[11.5%] inset-x-[3cqw] text-center">
              <h1 className="font-display-pixel text-[2.9cqw] leading-tight text-[#111315] tracking-tight drop-shadow-[0_2px_0_rgba(255,250,235,0.6)]">
                Squinting at Mystery Garbage
              </h1>
            </div>

            {!isGuessingOpen ? (
              /* Clean observation mode: bottom-center LET ME GUESS button */
              <div className="pointer-events-auto absolute bottom-[4cqw] inset-x-0 flex justify-center">
                <button
                  type="button"
                  onClick={openChoices}
                  className="rpg-box rpg-box-interactive px-[2.8cqw] py-[1.05cqw] font-display-pixel text-[1.7cqw] text-white tracking-wide cursor-pointer whitespace-nowrap"
                >
                  LET ME GUESS
                </button>
              </div>
            ) : (
              /* Choice Boxes Open + ← KEEP OBSERVING toggle below */
              <div className="pointer-events-auto absolute top-[44%] left-[4%] right-[4%] flex flex-col items-center gap-[2.2cqw]">
                <div className="w-full grid grid-cols-3 gap-[2.8cqw] items-stretch">
                  {shuffledChoices.map((choice, idx) => {
                    const isDisabled = disabledChoices.includes(
                      choice.originalIndex
                    );
                    const isShaking = shakingChoice === choice.originalIndex;
                    return (
                      <button
                        key={`${currentRound.id}_${choice.originalIndex}`}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => handleChoiceSelect(choice.originalIndex)}
                        className={[
                          'rpg-box rpg-box-interactive relative min-h-[9.8cqw] px-[1.8cqw] py-[1.4cqw] flex items-center justify-center text-center cursor-pointer',
                          isShaking ? 'animate-choice-shake border-rose-400' : '',
                          isDisabled
                            ? 'opacity-45 cursor-not-allowed line-through text-neutral-400'
                            : 'text-white',
                        ].join(' ')}
                      >
                        <span className="font-rpg-body text-[1.85cqw] leading-[1.25] tracking-wide">
                          {choice.text}
                        </span>
                        <span
                          aria-hidden="true"
                          className="absolute top-[0.55cqw] left-[0.8cqw] font-display-pixel text-[0.95cqw] text-neutral-400/80"
                        >
                          {idx + 1}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setIsGuessingOpen(false);
                  }}
                  className="rpg-box rpg-box-interactive px-[1.8cqw] py-[0.65cqw] font-display-pixel text-[1.15cqw] text-neutral-200 cursor-pointer whitespace-nowrap"
                >
                  ← KEEP OBSERVING
                </button>
              </div>
            )}
          </div>
        )}

        {/* REVEAL PHASE: Subtle top banner during the 1.5s center showcase */}
        {phase === 'REVEAL' && revealOutcome && currentRound && (
          <div className="pointer-events-none absolute top-[11%] inset-x-0 z-20 flex justify-center">
            <div className="rpg-box px-[2.4cqw] py-[0.8cqw]">
              <p
                className={`font-display-pixel text-[1.85cqw] tracking-wide ${
                  revealOutcome.timedOut ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {revealOutcome.timedOut
                  ? `TIME'S UP! IT WAS: ${currentRound.spriteLabel.toUpperCase()}`
                  : `NICE EYE! +${revealOutcome.points} PTS`}
              </p>
            </div>
          </div>
        )}

        {/* DIALOGUE PHASE: Bottom-Right RPG Box with Dynamic FRIEND / YOU Nameplate */}
        {phase === 'DIALOGUE' && dialogueSession && currentDialogueLine && (
          <div className="absolute inset-0 z-20 pointer-events-none">
            <button
              type="button"
              onClick={handleAdvanceDialogue}
              aria-label="Continue dialogue"
              className="pointer-events-auto absolute left-[24%] right-[2.8%] bottom-[7.5%] min-h-[18.5cqw] text-left cursor-pointer group focus:outline-none"
            >
              {/* Overlapping Speaker Nameplate Tab (FRIEND right / YOU left) */}
              <div
                className={`rpg-nameplate absolute -top-[3.1cqw] z-10 px-[2.4cqw] py-[0.55cqw] ${
                  currentDialogueLine.speaker === 'YOU'
                    ? 'left-[1.4cqw]'
                    : 'right-[1.4cqw]'
                }`}
              >
                <span
                  className={`font-display-pixel text-[1.65cqw] tracking-wide ${
                    currentDialogueLine.speaker === 'YOU'
                      ? 'text-[#c5e0dc]'
                      : 'text-[#f3d27a]'
                  }`}
                >
                  {currentDialogueLine.speaker}
                </span>
              </div>

              {/* Main Charcoal Dialogue Container */}
              <div className="rpg-box w-full h-full min-h-[18.5cqw] px-[3.2cqw] pt-[2.5cqw] pb-[2cqw] flex flex-col justify-between gap-[1cqw] group-hover:bg-[rgba(54,59,64,0.95)] transition-colors">
                <div className="space-y-[0.65cqw]">
                  {currentDialogueLine.headline && (
                    <p
                      className={`font-display-pixel text-[1.3cqw] tracking-wide ${
                        currentDialogueLine.timedOut
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                      }`}
                    >
                      {currentDialogueLine.headline}
                    </p>
                  )}
                  <p className="font-rpg-body text-[1.82cqw] leading-[1.28] text-white">
                    {currentDialogueLine.text}
                  </p>
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-display-pixel text-[0.95cqw] text-neutral-400 tabular-nums">
                    {dialogueSession.lines.length > 1
                      ? `${dialogueSession.lineIndex + 1}/${dialogueSession.lines.length}`
                      : ''}
                  </span>
                  <span className="font-display-pixel text-[1.05cqw] text-neutral-300 animate-float-prompt">
                    {dialogueSession.kind === 'pre-wave' &&
                    dialogueSession.lineIndex ===
                      dialogueSession.lines.length - 1
                      ? `START WAVE ${dialogueSession.waveIndex + 1} ▼`
                      : dialogueSession.kind === 'post-wave' &&
                          dialogueSession.lineIndex ===
                            dialogueSession.lines.length - 1 &&
                          dialogueSession.waveIndex + 1 >= ROUNDS_DATA.length
                        ? 'VIEW SCOREBOARD ▼'
                        : 'CLICK TO CONTINUE ▼'}
                  </span>
                </div>
              </div>
            </button>
          </div>
        )}

        {/* END-OF-GAME FASTEST SQUINTERS SCOREBOARD */}
        {phase === 'SCOREBOARD' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#15181b]/45 px-[4cqw]">
            <div className="rpg-box w-[64cqw] max-w-full px-[3cqw] py-[2.4cqw] flex flex-col gap-[1.6cqw]">
              <div className="text-center border-b border-neutral-600/70 pb-[1.2cqw]">
                <h2 className="font-display-pixel text-[2.1cqw] text-white tracking-wide">
                  FASTEST SQUINTERS SCOREBOARD
                </h2>
                {canSaveScore && (
                  <p className="font-rpg-body text-[1.65cqw] text-amber-200 mt-[0.4cqw] tabular-nums">
                    YOUR SCORE: {score} PTS · IDENTIFIED {solvedCount}/
                    {ROUNDS_DATA.length}
                  </p>
                )}
              </div>

              {canSaveScore && !savedEntryId ? (
                <form
                  onSubmit={handleSaveScore}
                  className="flex items-center gap-[1cqw]"
                >
                  <label htmlFor="squinter-name" className="sr-only">
                    Your initials or name
                  </label>
                  <input
                    id="squinter-name"
                    type="text"
                    maxLength={14}
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="ENTER INITIALS / NAME"
                    autoFocus
                    className="flex-1 bg-[#1e2226] border-2 border-[#a6adb4] px-[1.2cqw] py-[0.7cqw] font-display-pixel text-[1.3cqw] text-white placeholder:text-neutral-500 focus:outline-none focus:border-amber-300 uppercase"
                  />
                  <button
                    type="submit"
                    className="rpg-box rpg-box-interactive px-[1.8cqw] py-[0.7cqw] font-display-pixel text-[1.25cqw] text-amber-200 cursor-pointer whitespace-nowrap"
                  >
                    Save Score
                  </button>
                </form>
              ) : canSaveScore && savedEntryId ? (
                <p className="text-center font-rpg-body text-[1.55cqw] text-emerald-300">
                  Saved! You ranked #{savedRank} on this browser.
                </p>
              ) : null}

              <div className="max-h-[20cqw] overflow-y-auto border border-neutral-600/60 bg-[#1f2327]/85">
                {scoreboard.length === 0 ? (
                  <p className="py-[2.2cqw] text-center font-rpg-body text-[1.5cqw] text-neutral-400">
                    No squinters recorded yet. Save your score above!
                  </p>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-neutral-600/70 font-display-pixel text-[1.05cqw] text-neutral-400">
                        <th className="py-[0.65cqw] px-[1.1cqw]">RANK</th>
                        <th className="py-[0.65cqw] px-[1.1cqw]">SQUINTER</th>
                        <th className="py-[0.65cqw] px-[1.1cqw] text-center">
                          HITS
                        </th>
                        <th className="py-[0.65cqw] px-[1.1cqw] text-right">
                          SCORE
                        </th>
                      </tr>
                    </thead>
                    <tbody className="font-rpg-body text-[1.5cqw]">
                      {scoreboard.map((entry, idx) => {
                        const isMine = entry.id === savedEntryId;
                        return (
                          <tr
                            key={entry.id}
                            className={`border-b border-neutral-700/40 ${
                              isMine
                                ? 'bg-amber-300/15 text-amber-200'
                                : 'text-neutral-100'
                            }`}
                          >
                            <td className="py-[0.55cqw] px-[1.1cqw] font-display-pixel text-[1.15cqw] tabular-nums">
                              #{idx + 1}
                            </td>
                            <td className="py-[0.55cqw] px-[1.1cqw]">
                              {entry.name}
                            </td>
                            <td className="py-[0.55cqw] px-[1.1cqw] text-center tabular-nums text-neutral-300">
                              {entry.solvedCount}/{entry.totalRounds}
                            </td>
                            <td className="py-[0.55cqw] px-[1.1cqw] text-right font-display-pixel text-[1.2cqw] tabular-nums">
                              {entry.score}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="flex items-center justify-center gap-[1.5cqw] pt-[0.4cqw]">
                <button
                  type="button"
                  onClick={handleStartGame}
                  className="rpg-box rpg-box-interactive px-[2.6cqw] py-[0.9cqw] font-display-pixel text-[1.45cqw] text-white cursor-pointer whitespace-nowrap"
                >
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setPhase('TITLE');
                  }}
                  className="rpg-box rpg-box-interactive px-[2cqw] py-[0.9cqw] font-display-pixel text-[1.25cqw] text-neutral-300 cursor-pointer whitespace-nowrap"
                >
                  Title Screen
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
