import type { AttackType, SFXConfig } from '../shared/gameTypes.ts';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export const DEFAULT_CLASH_AUDIO_URL =
  '/assets/aistudio/limbus-company-clash-made-with-Voicemod_35040a9a.mp3';

let preloadedClashAudio = false;
function ensureClashAudioPreloaded(): void {
  if (preloadedClashAudio || typeof Audio === 'undefined') return;
  preloadedClashAudio = true;
  try {
    const a = new Audio(DEFAULT_CLASH_AUDIO_URL);
    a.preload = 'auto';
  } catch {
    // Ignore preload issue
  }
}

export function playSfx(sfx: SFXConfig, muted = false): boolean {
  if (muted) return true;
  if (!sfx.customAudioDataUrl) return false;

  try {
    const audio = new Audio(sfx.customAudioDataUrl);
    audio.volume = Math.max(0, Math.min(1, sfx.volume ?? 0.7));
    audio.play().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export function playClashPingSfx(
  customSfx: SFXConfig,
  _clashIndex: number,
  muted = false
): void {
  if (muted) return;
  ensureClashAudioPreloaded();

  if (playSfx(customSfx, muted)) return;

  playSfx(
    {
      customAudioDataUrl: DEFAULT_CLASH_AUDIO_URL,
      volume: customSfx.volume ?? 0.75,
    },
    muted
  );
}

export function playClashBreakSfx(customSfx: SFXConfig, muted = false): void {
  if (muted) return;
  if (playSfx(customSfx, muted)) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.16);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  } catch {
    // Ignore synth fallback error
  }
}

export function playAttackHitSfx(
  customSfx: SFXConfig,
  attackType: AttackType,
  muted = false
): void {
  if (muted) return;
  if (playSfx(customSfx, muted)) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (attackType === 'slash') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.12);
    } else if (attackType === 'pierce') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.09);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.16);
    }

    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  } catch {
    // Ignore synth fallback error
  }
}
