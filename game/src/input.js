// Keyboard and mouse input, translated into one control shape.
//
// Keys: arrows or WASD drive, Shift (or X) drifts, Space (or E) uses the
// held item, P/Esc pauses, R restarts, M mutes. The mouse clicks menu
// buttons; during a race, holding the pointer on the left or right third of
// the screen steers that way and holding the middle accelerates, so the
// game is playable with either hand on either device.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pointer = { down: false, x: 0, y: 0 };
    this.pressed = new Set(); // edge-triggered actions, consumed by main
    this.canvas = canvas;

    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        event.preventDefault();
      }
      if (!event.repeat) {
        if (key === ' ' || key === 'e') this.pressed.add('item');
        if (key === 'p' || key === 'escape') this.pressed.add('pause');
        if (key === 'r') this.pressed.add('restart');
        if (key === 'm') this.pressed.add('mute');
        if (key === 'enter') this.pressed.add('confirm');
        if (key === '1' || key === '2' || key === '3') this.pressed.add(`track-${key}`);
      }
      this.keys.add(key);
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.key.toLowerCase());
    });
    window.addEventListener('blur', () => this.keys.clear());

    const toGame = (event) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (event.clientX - rect.left) / rect.width * canvas.width,
        y: (event.clientY - rect.top) / rect.height * canvas.height,
      };
    };
    canvas.addEventListener('pointerdown', (event) => {
      const p = toGame(event);
      this.pointer = { down: true, x: p.x, y: p.y };
      this.pressed.add('click');
      this.clickPoint = p;
    });
    canvas.addEventListener('pointermove', (event) => {
      const p = toGame(event);
      this.pointer.x = p.x;
      this.pointer.y = p.y;
    });
    window.addEventListener('pointerup', () => { this.pointer.down = false; });
  }

  /** Current driving controls: { steer -1..1, accel, brake, drift }. */
  controls() {
    const k = this.keys;
    let steer = 0;
    if (k.has('arrowleft') || k.has('a')) steer -= 1;
    if (k.has('arrowright') || k.has('d')) steer += 1;
    let accel = k.has('arrowup') || k.has('w');
    const brake = k.has('arrowdown') || k.has('s');
    const drift = k.has('shift') || k.has('x');

    if (this.pointer.down && steer === 0) {
      const third = this.canvas.width / 3;
      if (this.pointer.x < third) steer = -1;
      else if (this.pointer.x > third * 2) steer = 1;
      else accel = true;
    }
    return { steer, accel, brake, drift };
  }

  /** True once per press; consuming clears it. */
  consume(action) {
    if (!this.pressed.has(action)) return false;
    this.pressed.delete(action);
    return true;
  }
}
