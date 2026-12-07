// Tiny sounds, all synthesized with WebAudio: no files, no network. A
// kick thump, a pass tick, a whistle, and a crowd cheer built from filtered
// noise. The first user gesture unlocks the audio context; before that the
// calls are silent no-ops.

export function createSound() {
  let context = null;
  let master = null;

  function ensure() {
    if (context !== null) return context !== null && context.state === 'running';
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return false;
      context = new Ctor();
      master = context.createGain();
      master.gain.value = 0.16;
      master.connect(context.destination);
    } catch {
      context = null;
    }
    return context !== null;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure()) return;
    try {
      const t = context.currentTime;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch {
      // Audio is decoration; a failure must never break the game.
    }
  }

  function cheer(dur) {
    if (!ensure()) return;
    try {
      const t = context.currentTime;
      const len = Math.floor(context.sampleRate * dur);
      const buffer = context.createBuffer(1, len, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = context.createBufferSource();
      src.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      filter.Q.value = 0.6;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.5, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(t);
    } catch {
      // Audio is decoration; a failure must never break the game.
    }
  }

  return {
    /** Call once from a user gesture so the context is allowed to run. */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    kick() {
      tone(140, 0.12, 'sine', 0.9, 55);
    },
    pass() {
      tone(520, 0.06, 'triangle', 0.35, 760);
    },
    whistle() {
      tone(2350, 0.16, 'square', 0.12);
      tone(2350, 0.28, 'square', 0.12);
    },
    goal() {
      tone(523, 0.18, 'triangle', 0.4);
      tone(659, 0.18, 'triangle', 0.4);
      tone(784, 0.3, 'triangle', 0.45);
      cheer(1.4);
    },
    thunder() {
      tone(90, 0.3, 'sawtooth', 0.5, 45);
      tone(1200, 0.12, 'square', 0.15, 2400);
    },
    save() {
      tone(300, 0.1, 'sine', 0.5, 140);
    },
  };
}
