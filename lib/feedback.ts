// Tactile + audible feedback. The "click" is a synthesized wood-block tap — a
// short burst of band-passed noise (the contact) plus a quickly-damped woody
// body — run through a warm low-pass so it stays soft and cozy rather than
// beepy. Everything is generated with the Web Audio API, so the build stays
// 100% static (no audio assets to ship).

let ctx: AudioContext | null = null;
let master: AudioNode | null = null;
let noise: AudioBuffer | null = null;
let muted = false;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();

    // A gentle low-pass + slight headroom keeps every click soft and warm.
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1700;
    lp.Q.value = 0.2;
    const out = ctx.createGain();
    out.gain.value = 0.9;
    lp.connect(out).connect(ctx.destination);
    master = lp;

    // One reusable white-noise buffer (~120ms) for all the impact transients.
    const len = Math.ceil(ctx.sampleRate * 0.12);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Call from the first user gesture so audio is unlocked on mobile. */
export function primeAudio(): void {
  getCtx();
}

export function setMuted(value: boolean): void {
  muted = value;
}

export function isMuted(): boolean {
  return muted;
}

function vibrate(pattern: number | number[]): void {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {
      /* ignore — vibration is a nice-to-have */
    }
  }
}

// A single wooden tap at time `t`. `freq` sets the pitch of the little knock,
// `level` its loudness.
function woodTap(
  ac: AudioContext,
  t: number,
  freq: number,
  level: number,
): void {
  if (!master || !noise) return;
  const dest = master;

  // Contact transient: a very short, band-passed noise burst that "rings" a
  // touch thanks to a high-Q filter — the dry knock of two blocks meeting.
  const src = ac.createBufferSource();
  src.buffer = noise;
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = freq;
  bp.Q.value = 3.2; // lower Q → less ring, more damped
  const ng = ac.createGain();
  ng.gain.setValueAtTime(level, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.026);
  src.connect(bp).connect(ng).connect(dest);
  src.start(t);
  src.stop(t + 0.03);

  // Woody body: a couple of very-fast-decaying partials give it a hollow, warm
  // timbre instead of a pure click — short envelope keeps it dull/damped.
  [1, 1.5].forEach((mult, i) => {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq * 0.6 * mult, t);
    const peak = level * (i === 0 ? 0.55 : 0.22);
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + 0.025);
  });
}

// One wooden tap per move, regardless of how many squares it filled. A single
// tap keeps autotraced runs from stacking into a clipped, laggy rattle; longer
// runs just feel a touch firmer via the haptic.
export function playSteps(count: number): void {
  vibrate(count > 1 ? 14 : 8);
  if (muted) return;
  const ac = getCtx();
  if (!ac) return;
  woodTap(ac, ac.currentTime, 560, 0.5);
}

/** Quiet little tick when marking / unmarking a square. */
export function playMark(): void {
  vibrate(5);
  if (muted) return;
  const ac = getCtx();
  if (!ac) return;
  woodTap(ac, ac.currentTime, 470, 0.3);
}

/** Firmer, warmer knock when placing a crown. */
export function playPlace(): void {
  vibrate(14);
  if (muted) return;
  const ac = getCtx();
  if (!ac) return;
  woodTap(ac, ac.currentTime, 660, 0.5);
}

/** Softer, lower wooden knock when retracing the path. */
export function playBack(): void {
  vibrate(6);
  if (muted) return;
  const ac = getCtx();
  if (!ac) return;
  woodTap(ac, ac.currentTime, 380, 0.34);
}

/** A warm little wooden roll when the board is solved. */
export function playWin(): void {
  vibrate([0, 25, 35, 25, 35, 60]);
  if (muted) return;
  const ac = getCtx();
  if (!ac) return;
  const t0 = ac.currentTime;
  const notes = [520, 620, 700, 840];
  notes.forEach((f, i) => woodTap(ac, t0 + i * 0.11, f, 0.5));
}
