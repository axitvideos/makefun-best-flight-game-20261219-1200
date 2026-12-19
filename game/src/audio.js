// audio.js — every sound is synthesised with WebAudio: engine, wind, ring
// chimes, warnings and the touchdown thump. No audio files, no network.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 62;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();

    const noise = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buf;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 900;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter).connect(windGain).connect(ctx.destination);
    noise.start();
    return true;
  }

  function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null) {
    if (!ctx || muted) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur + 0.02);
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; if (muted && engineGain) engineGain.gain.value = 0; return muted; },
    get muted() { return muted; },
    // Continuous engine + wind bed, driven by throttle and airspeed.
    update(throttle, speed, flying) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(48 + throttle * 74, t, 0.08);
      engineGain.gain.setTargetAtTime(flying ? 0.018 + throttle * 0.05 : 0, t, 0.1);
      windGain.gain.setTargetAtTime(flying ? Math.min(0.06, speed / 2600) : 0, t, 0.15);
    },
    ring(quality) {
      tone(880, 0.22, 'sine', 0.14);
      setTimeout(() => tone(quality > 0.8 ? 1568 : 1175, 0.3, 'sine', 0.13), 70);
    },
    clip() { tone(180, 0.25, 'square', 0.1, 90); },
    warn() { tone(1180, 0.12, 'square', 0.05); },
    gear() { tone(320, 0.14, 'triangle', 0.1, 210); },
    touchdown(soft) {
      tone(soft ? 96 : 64, 0.4, 'sine', 0.24, 40);
      if (soft) setTimeout(() => { tone(1046, 0.25); setTimeout(() => tone(1318, 0.4), 110); }, 180);
    },
    crash() { tone(140, 0.7, 'sawtooth', 0.2, 34); },
    click() { tone(660, 0.06, 'triangle', 0.07); },
  };
}
