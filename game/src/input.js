// Keyboard and mouse/touch input. Arrows or WASD drive, Shift or Space
// drifts, E or Enter uses the held item, P pauses, M mutes, R restarts.
// Holding the mouse on the left/right of the screen steers that way;
// on-screen pedals appear for touch pointers.

export function makeInput(canvas, hooks) {
  const state = {
    left: false, right: false, up: false, down: false,
    drift: false, item: false, pointerX: null, pointerDown: false,
  };
  const keys = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ShiftLeft: 'drift', ShiftRight: 'drift', Space: 'drift',
  };
  window.addEventListener('keydown', (e) => {
    if (keys[e.code]) { state[keys[e.code]] = true; e.preventDefault(); }
    if (e.code === 'KeyE' || e.code === 'Enter') { state.item = true; hooks.onItem(); }
    if (e.code === 'KeyP' || e.code === 'Escape') hooks.onPause();
    if (e.code === 'KeyM') hooks.onMute();
    if (e.code === 'KeyR') hooks.onRestart();
    if (e.code === 'Space' || e.code === 'Enter') hooks.onConfirm();
    hooks.onAnyInput();
  });
  window.addEventListener('keyup', (e) => {
    if (keys[e.code]) state[keys[e.code]] = false;
    if (e.code === 'KeyE' || e.code === 'Enter') state.item = false;
  });
  const setPointer = (e) => {
    const rect = canvas.getBoundingClientRect();
    state.pointerX = (e.clientX - rect.left) / rect.width;
    state.pointerY = (e.clientY - rect.top) / rect.height;
  };
  canvas.addEventListener('pointerdown', (e) => {
    state.pointerDown = true; setPointer(e); hooks.onAnyInput(); hooks.onConfirm();
  });
  canvas.addEventListener('pointermove', setPointer);
  window.addEventListener('pointerup', () => { state.pointerDown = false; });
  return state;
}

export function steerAxis(input) {
  let axis = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (input.pointerDown && input.pointerX !== null && input.pointerY < 0.78) {
    axis += Math.max(-1, Math.min(1, (input.pointerX - 0.5) * 2.6));
  }
  return Math.max(-1, Math.min(1, axis));
}

export function throttleAxis(input) {
  let axis = (input.up ? 1 : 0) - (input.down ? 0.8 : 0);
  if (input.pointerDown && input.pointerY >= 0.78) {
    axis = input.pointerX > 0.5 ? 1 : -0.8;   // touch pedals: right gas, left brake
  }
  return axis;
}
