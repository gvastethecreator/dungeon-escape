const skips = [1.02, 0.47, 1.23, 0.86, 1.57, 0.45, 0.96];
const spike = (time: number, at: number, width: number) =>
  Math.max(0, 1 - Math.abs(time - at) / width);
export class Heart {
  private age = 0;
  private next = 0;
  private stress = 0;
  private hitAge = 10;
  private healing = 0;
  private cycle = 0;
  private shown = 100;
  private health = 100;
  private strength = 0;
  private clock = 0;
  private painted = -1;
  private drops = 0;
  private dying = false;
  private sheet = new Image();

  constructor(private canvas: HTMLCanvasElement) {
    this.sheet.onload = () => this.draw(true);
    this.sheet.src = "/assets/ui/relicario/heart.webp";
  }
  setHealth(value: number, initial: boolean) {
    if (initial) {
      this.age = this.clock = this.strength = 0;
      this.shown = value;
      this.next = 0;
      this.dying = false;
      this.healing = this.stress = this.drops = 0;
      this.hitAge = 10;
      this.cycle = 0;
      this.painted = -1;
    } else if (value > this.health) {
      this.healing = 1;
      this.drops = this.stress = 0;
      this.hitAge = 10;
      this.next = 0.36;
    } else if (value < this.health) this.hit();
    this.health = value;
    if (initial) this.draw(true);
  }
  hit() {
    this.next = 0;
    this.hitAge = 0;
    this.healing = 0;
    this.drops = 1;
  }
  step(dt: number, distance: number | null, reduce: boolean, beat: (strength: number) => void) {
    const low = this.health <= 30;
    const target = distance === null ? 0 : Math.max(0, Math.min(1, 1 - distance / 14));
    this.stress += (target - this.stress) * (1 - Math.exp(-dt * (target > this.stress ? 6 : 0.6)));
    this.age += dt;
    this.hitAge += dt;
    this.clock += dt;
    this.next -= dt;
    // A new pursuer can interrupt the long rest between quiet beats.
    if (!low && target > 0.5 && !this.healing) this.next = Math.min(this.next, 0.49 - this.age);
    this.healing = Math.max(0, this.healing - dt * 0.86);
    this.shown += (this.health - this.shown) * (1 - Math.exp(-dt * (this.healing ? 4 : 9)));
    if (Math.abs(this.shown - this.health) < 0.3) this.shown = this.health;
    if (this.next <= 0 && !this.dying) {
      this.dying = this.health <= 0;
      this.age = 0;
      const alarm = Math.max(this.stress, Math.max(0, 1 - this.hitAge / 2)) * (1 - this.healing);
      this.strength = this.hitAge < 0.13 || this.dying ? 1 : low ? 0.34 : 0.22 + 0.74 * alarm;
      this.next = low ? skips[this.cycle++ % skips.length]! : 0.94 - 0.53 * alarm;
      beat(this.strength);
    }
    this.drops = Math.max(0, this.drops - dt * 0.68);
    this.draw(reduce);
  }

  private draw(reduce: boolean) {
    if (!this.sheet.complete || !this.sheet.naturalWidth) return;
    const low = this.health <= 30;
    const a = this.age;
    const small = reduce ? 0.1 : this.strength;
    const squeeze = small * (spike(a, 0.09, 0.09) + 0.67 * spike(a, 0.255, 0.1));
    // Columns squeeze the ventricles. Rows contract the atria independently.
    // The lower half contains the same poses with dried tissue.
    const ventricle = Math.round(squeeze * 10);
    const atrium = Math.round(small * spike(a, 0.04, 0.08) * 3);
    const bleed = !reduce && (this.drops > 0 || (low && !this.dying && !this.healing));
    const level = Math.round(this.shown * 0.9);
    const id = level * 44 + atrium * 11 + ventricle;
    if (!bleed && !this.healing && id === this.painted) return;
    this.painted = bleed || this.healing ? -1 : id;
    const sx = ventricle * 88,
      sy = atrium * 100;
    const c = this.canvas.getContext("2d")!;
    c.clearRect(0, 0, 88, 124);
    const y = level === 90 ? 0 : level === 0 ? 96 : 92 - level;
    if (y) c.drawImage(this.sheet, sx, sy + 400, 88, y, 0, 0, 88, y);
    c.drawImage(this.sheet, sx, sy + y, 88, 100 - y, 0, y, 88, 100 - y);
    if (this.healing) {
      c.globalCompositeOperation = "source-atop";
      c.fillStyle = `rgba(255,140,77,${0.35 * this.healing})`;
      c.fillRect(0, y, 88, 3);
      c.globalCompositeOperation = "source-over";
    }
    if (bleed) {
      for (let i = 0; i < (this.drops ? 5 : 2); i++) {
        const x = [37, 56, 22, 65, 46][i]!;
        const t = this.drops
          ? (1 - this.drops) * 1.45 - i * 0.1
          : (this.clock * 0.37 + i * 0.53) % 1;
        if (t <= 0 || t >= 1) continue;
        const start = Math.max(42, Math.min(71, y));
        const end = Math.round(start + (t * 0.72 + t ** 5 * 0.28) * (126 - start));
        const len = Math.min(36, Math.max(0, (1 - t) * 122));
        c.fillStyle = "#670d19";
        c.fillRect(x, Math.max(start, end - len), 2, Math.min(end - start, len));
        c.fillStyle = "#b71c25";
        c.fillRect(x - 1, end, 4, 5);
        c.fillRect(x, end - 3, 2, 4);
        c.fillStyle = "#f38765";
        c.fillRect(x, end + 1, 1, 2);
      }
    }
  }
}
