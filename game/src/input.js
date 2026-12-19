// input.js — keyboard, mouse and touch controls, normalised into the small
// control object aircraft.js consumes, plus one-shot actions for main.js.

export function createInput(canvas) {
  const keys = new Set();
  const pointer = { x: 0.5, y: 0.5, down: false, seen: false };
  const actions = [];

  const down = (e) => {
    if (e.repeat) return;
    keys.add(e.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    actions.push(e.code);
  };
  const up = (e) => keys.delete(e.code);
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);

  const setPointer = (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.x = (e.clientX - r.left) / r.width;
    pointer.y = (e.clientY - r.top) / r.height;
    pointer.seen = true;
  };
  canvas.addEventListener('pointermove', setPointer);
  canvas.addEventListener('pointerdown', (e) => { setPointer(e); pointer.down = true; actions.push('PointerDown'); });
  window.addEventListener('pointerup', () => { pointer.down = false; });

  return {
    pointer,
    // Drain one-shot action codes (key presses, clicks) since the last frame.
    takeActions() {
      return actions.splice(0, actions.length);
    },
    // Continuous controls for this frame. Mouse steering only bites while the
    // pointer is held, so keyboard pilots are never fought by a parked cursor.
    controls() {
      let pitch = 0;
      let roll = 0;
      let throttleDelta = 0;
      if (keys.has('ArrowUp') || keys.has('KeyW')) pitch -= 1;      // push: nose down
      if (keys.has('ArrowDown') || keys.has('KeyS')) pitch += 1;    // pull: nose up
      if (keys.has('ArrowLeft') || keys.has('KeyA')) roll -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) roll += 1;
      if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal')) throttleDelta += 1;
      if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus')) throttleDelta -= 1;
      if (pointer.down && pitch === 0 && roll === 0) {
        roll = clampUnit((pointer.x - 0.5) * 2.4);
        pitch = clampUnit((0.52 - pointer.y) * 2.2);
      }
      return { pitch, roll, throttleDelta };
    },
  };
}

function clampUnit(v) {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}
