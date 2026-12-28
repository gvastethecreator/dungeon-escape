// A small, folded brass needle on a plane tilted towards the player.
// Coordinates are dial units. Keep the projection separate from route finding.
const tilt = (39 * Math.PI) / 180;
const up = Math.cos(tilt);
const depth = Math.sin(tilt);
const focal = 88;

class Vertex {
  x = 0;
  y = 0;

  project(x: number, y: number, z: number, sin: number, cos: number) {
    const near = x * sin + y * cos;
    const scale = focal / (focal - near * depth - z * up);
    this.x = (x * cos - y * sin) * scale;
    this.y = (near * up - z * depth) * scale;
  }
}

export class GateNeedle {
  private readonly c: CanvasRenderingContext2D;
  private readonly tip = new Vertex();
  private readonly left = new Vertex();
  private readonly heel = new Vertex();
  private readonly right = new Vertex();
  private readonly underTip = new Vertex();
  private readonly underLeft = new Vertex();
  private readonly underHeel = new Vertex();
  private readonly underRight = new Vertex();
  private readonly ridge = new Vertex();
  private readonly gold: CanvasGradient;
  private readonly light: CanvasGradient;

  constructor(private readonly canvas: HTMLCanvasElement) {
    // Keep this tiny dial on the CPU. Compiling its gradient and stroke paths
    // on the GPU can stall the first open gate while the dungeon is drawing.
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    this.c = c;
    const unit = canvas.width / 44;
    c.setTransform(unit, 0, 0, unit, canvas.width / 2, canvas.height / 2);
    c.lineJoin = "round";
    this.gold = c.createLinearGradient(-11, -15, 8, 14);
    this.gold.addColorStop(0, "#fff2a0");
    this.gold.addColorStop(0.44, "#c57b1e");
    this.gold.addColorStop(0.78, "#8d460e");
    this.gold.addColorStop(1, "#e8a334");
    this.light = c.createLinearGradient(-8, -16, 9, 15);
    this.light.addColorStop(0, "#fffad0");
    this.light.addColorStop(0.4, "#ffe78c");
    this.light.addColorStop(0.6, "#ffca47");
    this.light.addColorStop(1, "#df8b19");
  }

  get hidden() {
    return Boolean(this.canvas.hidden);
  }

  set hidden(hidden: boolean) {
    this.canvas.hidden = hidden;
  }

  point(angle: number) {
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const { c, tip, left, right, heel, ridge, underTip, underLeft, underRight, underHeel } = this;
    tip.project(0, -19, 0, sin, cos);
    left.project(-11, 12, 0, sin, cos);
    right.project(11, 12, 0, sin, cos);
    heel.project(0, 5, 0, sin, cos);
    ridge.project(0, 1, 4, sin, cos);
    underTip.project(0, -19, -4, sin, cos);
    underLeft.project(-11, 12, -4, sin, cos);
    underRight.project(11, 12, -4, sin, cos);
    underHeel.project(0, 5, -4, sin, cos);
    c.clearRect(-22, -22, 44, 44);

    // Clockwise winding exposes only the near edges of the extrusion.
    this.edge(tip, right, underRight, underTip);
    this.edge(right, heel, underHeel, underRight);
    this.edge(heel, left, underLeft, underHeel);
    this.edge(left, tip, underTip, underLeft);

    c.beginPath();
    c.moveTo(tip.x, tip.y);
    c.lineTo(right.x, right.y);
    c.lineTo(heel.x, heel.y);
    c.lineTo(left.x, left.y);
    c.closePath();
    c.fillStyle = this.gold;
    c.fill();

    // A fixed light above the left shoulder sweeps across the bevels.
    const side = 0.44 * cos + 0.23 * sin;
    const back = 0.23 * cos - 0.44 * sin;
    this.facet(tip, left, 0.5 + side);
    this.facet(right, tip, 0.5 - side);
    this.facet(left, heel, 0.5 - back - side * 0.2);
    this.facet(heel, right, 0.5 - back + side * 0.2);
    c.globalAlpha = 1;
    c.beginPath();
    c.moveTo(heel.x, heel.y);
    c.lineTo(left.x, left.y);
    c.lineTo(tip.x, tip.y);
    c.lineTo(right.x, right.y);
    c.closePath();
    c.lineWidth = 0.75;
    c.strokeStyle = "#ffe48a";
    c.stroke();
    c.beginPath();
    c.moveTo(tip.x, tip.y);
    c.lineTo(ridge.x, ridge.y);
    c.lineWidth = 0.65;
    c.strokeStyle = "#fff7bf";
    c.stroke();
  }

  private facet(a: Vertex, b: Vertex, brightness: number) {
    const { c, ridge } = this;
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.lineTo(ridge.x, ridge.y);
    c.closePath();
    c.globalAlpha = Math.min(1, Math.max(0, brightness));
    c.fillStyle = this.light;
    c.fill();
  }

  private edge(a: Vertex, b: Vertex, lowerB: Vertex, lowerA: Vertex) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (dx * (lowerA.y - a.y) >= dy * (lowerA.x - a.x)) return;
    const c = this.c;
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.lineTo(lowerB.x, lowerB.y);
    c.lineTo(lowerA.x, lowerA.y);
    c.closePath();
    c.fillStyle = dy < 0 ? "#ad6318" : "#763708";
    c.fill();
    c.lineWidth = 0.54;
    c.strokeStyle = "#512603";
    c.stroke();
  }
}
