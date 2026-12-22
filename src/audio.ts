// Web Audio API synthesized SFX + Procedural Sea Waves + Real Bosphorus MP3s & FRIEND Voice

const FRIEND_VOICE_SRC = '/assets/aistudio/friend_voice_b79d0f1b.mp3';
const FRIEND_VOICE_VOLUME = 0.28;
const FRIEND_VOICE_FALLBACK_DURATION = 20.0;

const SEAGULL_SRC = '/assets/aistudio/seagull_sound_e2f40282.mp3';
const SEAGULL_VOLUME = 0.25;

const FERRY_HORN_SRC =
  '/assets/aistudio/Vapur_D_d____Sesi__Ship_Horn_Sound_Effect__Telifsiz_Ses_Efekti_75fec818.mp3';
const FERRY_HORN_VOLUME = 0.28;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  // Ambience state
  private ambienceStarted = false;
  private seaMasterGain: GainNode | null = null;
  private gullTimerId: number | null = null;
  private hornTimerId: number | null = null;
  private seagullAudio: HTMLAudioElement | null = null;
  private ferryHornAudio: HTMLAudioElement | null = null;

  // FRIEND voice clip state
  private friendVoice: HTMLAudioElement | null = null;
  private friendVoiceStopTimerId: number | null = null;
  private friendVoicePlayToken = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended' && !this.muted) {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private ensureFriendVoice(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.friendVoice) {
      const audio = new Audio(FRIEND_VOICE_SRC);
      audio.preload = 'auto';
      audio.volume = FRIEND_VOICE_VOLUME;
      this.friendVoice = audio;
    }
    return this.friendVoice;
  }

  private ensureSeagullAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.seagullAudio) {
      const audio = new Audio(SEAGULL_SRC);
      audio.preload = 'auto';
      audio.volume = SEAGULL_VOLUME;
      this.seagullAudio = audio;
    }
    return this.seagullAudio;
  }

  private ensureFerryHornAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.ferryHornAudio) {
      const audio = new Audio(FERRY_HORN_SRC);
      audio.preload = 'auto';
      audio.volume = FERRY_HORN_VOLUME;
      this.ferryHornAudio = audio;
    }
    return this.ferryHornAudio;
  }

  /** Starts the gentle Bosphorus ambience (call on user gesture like START GAME). */
  startAmbience(): void {
    if (typeof window === 'undefined') return;
    // Pre-warm audio elements on user gesture
    this.ensureFriendVoice();
    this.ensureSeagullAudio();
    this.ensureFerryHornAudio();

    if (this.ambienceStarted) {
      if (!this.muted) {
        this.resumeAmbienceAfterUnmute();
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ambienceStarted = true;

    // 1. Gentle Sea Waves (looped low-pass filtered pink noise ~340 Hz, swelling every ~7s)
    const bufferSize = ctx.sampleRate * 4;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    const seaLowPass = ctx.createBiquadFilter();
    seaLowPass.type = 'lowpass';
    seaLowPass.frequency.value = 340;
    seaLowPass.Q.value = 0.7;

    // Swell gain (~0.085 center ± 0.025 => 0.06 to 0.11 every ~7 seconds)
    const seaSwellGain = ctx.createGain();
    seaSwellGain.gain.value = 0.085;

    const swellLfo = ctx.createOscillator();
    swellLfo.type = 'sine';
    swellLfo.frequency.value = 1 / 7.0;
    const swellDepth = ctx.createGain();
    swellDepth.gain.value = 0.025;
    swellLfo.connect(swellDepth);
    swellDepth.connect(seaSwellGain.gain);

    // Master sea gate so muting silences it cleanly & instantaneously
    const seaMaster = ctx.createGain();
    seaMaster.gain.value = this.muted ? 0 : 1;
    this.seaMasterGain = seaMaster;

    noiseSrc.connect(seaLowPass);
    seaLowPass.connect(seaSwellGain);
    seaSwellGain.connect(seaMaster);
    seaMaster.connect(ctx.destination);

    noiseSrc.start();
    swellLfo.start();

    if (!this.muted) {
      this.scheduleNextGull();
      this.scheduleNextHorn();
    }
  }

  private clearAmbienceTimers(): void {
    if (this.gullTimerId !== null) {
      window.clearTimeout(this.gullTimerId);
      this.gullTimerId = null;
    }
    if (this.hornTimerId !== null) {
      window.clearTimeout(this.hornTimerId);
      this.hornTimerId = null;
    }
  }

  private resumeAmbienceAfterUnmute(): void {
    if (!this.ambienceStarted || this.muted) return;
    const ctx = this.ensureContext();
    if (ctx && this.seaMasterGain) {
      const now = ctx.currentTime;
      this.seaMasterGain.gain.cancelScheduledValues(now);
      this.seaMasterGain.gain.setTargetAtTime(1, now, 0.15);
    }
    if (this.gullTimerId === null) this.scheduleNextGull();
    if (this.hornTimerId === null) this.scheduleNextHorn();
  }

  private scheduleNextGull(): void {
    if (this.gullTimerId !== null || this.muted || !this.ambienceStarted) {
      return;
    }
    const delayMs = (9 + Math.random() * 9) * 1000; // 9–18 seconds
    this.gullTimerId = window.setTimeout(() => {
      this.gullTimerId = null;
      if (this.muted || !this.ambienceStarted) return;
      this.playSeagullMp3();
      this.scheduleNextGull();
    }, delayMs);
  }

  private playSeagullMp3(): void {
    if (this.muted) return;
    const audio = this.ensureSeagullAudio();
    if (!audio) return;
    try {
      audio.currentTime = 0;
    } catch {
      // Ignore seek error if metadata isn't ready yet
    }
    audio.volume = SEAGULL_VOLUME;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Ignore autoplay interruption cleanly
      });
    }
  }

  private scheduleNextHorn(): void {
    if (this.hornTimerId !== null || this.muted || !this.ambienceStarted) {
      return;
    }
    const delayMs = (35 + Math.random() * 20) * 1000; // 35–55 seconds
    this.hornTimerId = window.setTimeout(() => {
      this.hornTimerId = null;
      if (this.muted || !this.ambienceStarted) return;
      this.playFerryHornMp3();
      this.scheduleNextHorn();
    }, delayMs);
  }

  private playFerryHornMp3(): void {
    if (this.muted) return;
    const audio = this.ensureFerryHornAudio();
    if (!audio) return;
    try {
      audio.currentTime = 0;
    } catch {
      // Ignore seek error if metadata isn't ready yet
    }
    audio.volume = FERRY_HORN_VOLUME;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Ignore autoplay interruption cleanly
      });
    }
  }

  private stopAmbienceMedia(): void {
    if (this.seagullAudio) {
      this.seagullAudio.pause();
      try {
        this.seagullAudio.currentTime = 0;
      } catch {
        // Ignore seek error if media isn't ready yet
      }
    }
    if (this.ferryHornAudio) {
      this.ferryHornAudio.pause();
      try {
        this.ferryHornAudio.currentTime = 0;
      } catch {
        // Ignore seek error if media isn't ready yet
      }
    }
  }

  /** Stops any currently playing FRIEND voice snippet immediately. */
  stopFriendVoice(): void {
    this.friendVoicePlayToken += 1;
    if (this.friendVoiceStopTimerId !== null) {
      window.clearTimeout(this.friendVoiceStopTimerId);
      this.friendVoiceStopTimerId = null;
    }
    if (this.friendVoice) {
      this.friendVoice.pause();
    }
  }

  /** Plays a random slice of friend_voice.mp3 sized to the dialogue line (1.0s–3.2s). */
  playFriendVoice(text: string): void {
    this.stopFriendVoice();
    if (this.muted) return;

    const audio = this.ensureFriendVoice();
    if (!audio) return;

    const token = ++this.friendVoicePlayToken;
    // Scale duration cleanly from 1.0s (short line) to 3.2s (long line)
    const durationSec = Math.max(1.0, Math.min(3.2, 0.75 + text.length * 0.022));

    const startPlayback = () => {
      if (this.muted || token !== this.friendVoicePlayToken) return;
      const clipLen =
        Number.isFinite(audio.duration) && audio.duration > 2
          ? audio.duration
          : FRIEND_VOICE_FALLBACK_DURATION;
      const maxStart = Math.max(0, clipLen - durationSec - 0.15);
      const startAt = Math.random() * maxStart;
      try {
        audio.currentTime = startAt;
      } catch {
        // Ignore seek error if metadata isn't fully ready yet
      }
      audio.volume = FRIEND_VOICE_VOLUME;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Ignore autoplay interruption cleanly
        });
      }
      this.friendVoiceStopTimerId = window.setTimeout(() => {
        if (token !== this.friendVoicePlayToken) return;
        this.friendVoiceStopTimerId = null;
        audio.pause();
      }, durationSec * 1000);
    };

    if (audio.readyState >= 1) {
      startPlayback();
    } else {
      audio.addEventListener('loadedmetadata', startPlayback, { once: true });
      audio.load();
    }
  }

  setMuted(mute: boolean): void {
    this.muted = mute;
    if (mute) {
      // Immediately silence voice clip, sea ambience, scheduled timers, and active MP3 cues
      this.stopFriendVoice();
      this.clearAmbienceTimers();
      this.stopAmbienceMedia();
      if (this.ctx && this.seaMasterGain) {
        const now = this.ctx.currentTime;
        this.seaMasterGain.gain.cancelScheduledValues(now);
        this.seaMasterGain.gain.setValueAtTime(0, now);
      }
    } else {
      this.resumeAmbienceAfterUnmute();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  playClick(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.055);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  playYouBlip(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.07);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  playWaveStart(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [392, 523.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.07;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.07, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  playWrong(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(105, now + 0.22);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playCorrect(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  playScoreboard(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }
}

export const soundEngine = new SoundEngine();
