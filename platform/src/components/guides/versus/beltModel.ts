/**
 * A toy model of the same conveyor belt in two games: one feeds turrets, one
 * feeds research. It is a drawing with numbers of our own, not game footage.
 */
const INK = "#101b32";
const COPPER = "#ff9a4a";
const WIDTH = 560;
const HEIGHT = 300;
type Point = [number, number];
type Pen = CanvasRenderingContext2D;
type Cargo = { s: number; color: string };

class Belt {
  private segments: { from: Point; to: Point; offset: number; length: number }[] = [];
  private length = 0;
  items: Cargo[] = [];
  cut: number | null = null;

  constructor(private path: Point[]) {
    for (let i = 1; i < path.length; i++) {
      const [from, to] = [path[i - 1], path[i]];
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
      this.segments.push({ from, to, offset: this.length, length });
      this.length += length;
    }
  }

  private at(s: number): Point {
    for (const { from, to, offset, length } of this.segments) {
      if (s > offset + length) continue;
      const t = (s - offset) / length;
      return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    }
    return this.path[this.path.length - 1];
  }

  add(color: string) {
    const last = this.items[this.items.length - 1];
    if (last && last.s < 15) return false;
    this.items.push({ s: 0, color });
    return true;
  }

  /** `take` says whether the machine at the end has room for the item. */
  step(dt: number, take: () => boolean) {
    let limit = this.length;
    for (const item of this.items) {
      let stop = limit;
      if (this.cut !== null && item.s <= this.cut - 8) stop = Math.min(stop, this.cut - 12);
      item.s = Math.min(Math.max(item.s, Math.min(item.s + 52 * dt, stop)), this.length);
      limit = item.s - 15;
    }
    if (this.items[0]?.s >= this.length - 0.5 && take()) this.items.shift();
  }

  draw(c: Pen, t: number) {
    c.lineJoin = "round";
    c.lineCap = "butt";
    for (const [color, width] of [[INK, 25], ["#5b6d84", 20], ["#40516a", 13]] as const) {
      c.beginPath();
      this.path.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke();
    }
    c.strokeStyle = "#8497ae";
    c.lineWidth = 2.4;
    for (let s = (t * 52) % 20; s < this.length - 3; s += 20) {
      const here = this.at(s);
      const next = this.at(Math.min(s + 1, this.length));
      c.save();
      c.translate(...here);
      c.rotate(Math.atan2(next[1] - here[1], next[0] - here[0]));
      c.beginPath();
      c.moveTo(-3, -5);
      c.lineTo(2, 0);
      c.lineTo(-3, 5);
      c.stroke();
      c.restore();
    }
    for (const item of this.items) {
      const [x, y] = this.at(item.s);
      c.fillStyle = item.color;
      c.strokeStyle = INK;
      c.lineWidth = 2;
      c.beginPath();
      c.roundRect(x - 6, y - 6, 12, 12, 3);
      c.fill();
      c.stroke();
    }
    if (this.cut === null) return;
    const [x, y] = this.at(this.cut);
    c.fillStyle = "#0f1b28";
    c.fillRect(x - 11, y - 15, 22, 30);
    c.strokeStyle = "#ff5b4d";
    c.lineWidth = 5;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(x - 9, y - 9);
    c.lineTo(x + 9, y + 9);
    c.moveTo(x + 9, y - 9);
    c.lineTo(x - 9, y + 9);
    c.stroke();
  }
}

function box(c: Pen, x: number, y: number, w: number, h: number, fill: string, radius = 7) {
  c.fillStyle = fill;
  c.strokeStyle = INK;
  c.lineWidth = 3;
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  c.fill();
  c.stroke();
}

function dot(c: Pen, x: number, y: number, radius: number, fill: string, outline = true) {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, radius, 0, 7);
  c.fill();
  if (outline) c.stroke();
}

function drill(c: Pen, x: number, y: number, t: number) {
  box(c, x - 21, y - 21, 42, 42, "#ffb648");
  c.save();
  c.translate(x, y);
  c.rotate(t * 5);
  c.fillStyle = "#fff3cf";
  c.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    c.lineTo(Math.cos(a) * 14, Math.sin(a) * 14);
    c.lineTo(Math.cos(a + 0.4) * 7, Math.sin(a + 0.4) * 7);
  }
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();
}

function meter(c: Pen, x: number, y: number, w: number, value: number, color: string) {
  c.fillStyle = INK;
  c.fillRect(x - 2, y - 2, w + 4, 11);
  c.fillStyle = "#33475d";
  c.fillRect(x, y, w, 7);
  c.fillStyle = color;
  c.fillRect(x, y, w * Math.max(0, Math.min(1, value)), 7);
}

function label(c: Pen, text: string, x: number, y: number, color = "#dbe7f3", align: CanvasTextAlign = "center") {
  c.font = "700 15px system-ui, sans-serif";
  c.textAlign = align;
  c.fillStyle = color;
  c.fillText(text, x, y);
}

function ground(color: string, spots: string, seed: number) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * 2;
  canvas.height = HEIGHT * 2;
  const c = canvas.getContext("2d")!;
  c.scale(2, 2);
  c.fillStyle = color;
  c.fillRect(0, 0, WIDTH, HEIGHT);
  let state = seed;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  c.fillStyle = spots;
  for (let i = 0; i < 150; i++) {
    c.globalAlpha = 0.18 + random() * 0.4;
    const x = random() * WIDTH;
    const y = random() * HEIGHT;
    const size = 4 + random() * 15;
    c.beginPath();
    c.ellipse(x, y, size, size * 0.6, random() * 3, 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;
  for (let i = 0; i < 13; i++) dot(c, 26 + random() * 66, 34 + random() * 92, 3 + random() * 4, i % 2 ? COPPER : "#c96a2e", false);
  return canvas;
}

type Enemy = { x: number; y: number; health: number; hit: number };
type Pop = { x: number; y: number; time: number; color: string };
const TURRETS: Point[] = [[356, 112], [356, 188]];

/** Copper is ammunition. When it stops, the core falls. */
class Defense {
  belt = new Belt([[78, 62], [270, 62], [270, 150], [322, 150]]);
  mined = 0;
  ammo = 16;
  enemies: Enemy[] = [];
  nextEnemy = 2;
  shots: { x: number; y: number; at: Enemy }[] = [];
  cooldown = [0, 0];
  aim = [0, 0];
  core = 1;
  lost = 0;
  pops: Pop[] = [];
  private floor = ground("#33262f", "#4a343c", 11);

  constructor() {
    for (let i = 0; i < 9; i++) this.belt.items.push({ s: 300 - i * 34, color: COPPER });
  }

  step(dt: number, drills: number) {
    this.mined += dt * drills;
    if (this.mined > 1 && this.belt.add(COPPER)) this.mined = 0;
    this.mined = Math.min(this.mined, 1.1);
    this.belt.step(dt, () => {
      if (this.ammo >= 22) return false;
      this.ammo += 4;
      return true;
    });
    if (this.lost) {
      this.lost = Math.max(0, this.lost - dt);
      if (!this.lost) {
        this.core = 1;
        this.enemies = [];
        this.nextEnemy = 3;
      }
      return;
    }
    this.nextEnemy -= dt;
    if (this.nextEnemy < 0) {
      this.nextEnemy = 1.25;
      this.enemies.push({ x: 575, y: 85 + Math.random() * 150, health: 3, hit: 0 });
    }
    for (const enemy of this.enemies) {
      const dx = 108 - enemy.x;
      const dy = 218 - enemy.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 52) {
        enemy.x += (dx / distance) * 30 * dt;
        enemy.y += (dy / distance) * 30 * dt;
        continue;
      }
      this.core -= 0.035 * dt;
      enemy.hit += dt;
      if (enemy.hit > 0.5) {
        enemy.hit = 0;
        this.pops.push({ x: enemy.x - 10, y: enemy.y, time: 0.3, color: "#ff5b4d" });
      }
    }
    TURRETS.forEach(([x, y], i) => {
      this.cooldown[i] -= dt;
      const target = this.enemies.filter((e) => Math.hypot(e.x - x, e.y - y) < 215).sort((a, b) => a.x - b.x)[0];
      if (!target) return;
      this.aim[i] = Math.atan2(target.y - y, target.x - x);
      if (this.cooldown[i] >= 0 || this.ammo < 1) return;
      this.ammo -= 1;
      this.cooldown[i] = drills > 1 ? 0.38 : 0.62;
      this.shots.push({ x, y, at: target });
    });
    this.shots = this.shots.filter((shot) => {
      const dx = shot.at.x - shot.x;
      const dy = shot.at.y - shot.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 11) {
        shot.at.health--;
        this.pops.push({ x: shot.at.x, y: shot.at.y, time: 0.25, color: "#ffe08a" });
        return false;
      }
      shot.x += (dx / distance) * 380 * dt;
      shot.y += (dy / distance) * 380 * dt;
      return true;
    });
    this.enemies = this.enemies.filter((enemy) => {
      if (enemy.health > 0) return true;
      this.pops.push({ x: enemy.x, y: enemy.y, time: 0.45, color: COPPER });
      return false;
    });
    if (this.ammo > 8 && this.core < 1) this.core = Math.min(1, this.core + 0.03 * dt);
    if (this.core <= 0) {
      this.lost = 4;
      this.core = 0;
    }
    this.pops = this.pops.filter((pop) => (pop.time -= dt) > 0);
  }

  draw(c: Pen, t: number, drills: number) {
    c.drawImage(this.floor, 0, 0, WIDTH, HEIGHT);
    this.belt.draw(c, t);
    for (let i = 0; i < drills; i++) drill(c, 56, 62 + i * 46, t);
    c.save();
    c.translate(108, 218);
    box(c, -38, -38, 76, 76, this.lost ? "#4a4f5a" : "#f2c45c", 12);
    box(c, -24, -24, 48, 48, this.lost ? "#33373f" : "#ffe7a3", 8);
    dot(c, 0, 0, 12, this.lost ? "#22252b" : "#ff8243");
    c.restore();
    meter(c, 70, 264, 76, this.core, this.core > 0.5 ? "#5df0bd" : "#ff5b4d");
    label(c, this.lost ? "Core lost" : "Core", 108, 290);

    const dry = this.ammo < 1;
    TURRETS.forEach(([x, y], i) => {
      box(c, x - 19, y - 19, 38, 38, "#6a7c94");
      c.save();
      c.translate(x, y);
      c.rotate(this.aim[i]);
      box(c, -9, -9, 31, 18, dry ? "#7c5560" : "#64e9ff", 5);
      c.restore();
      if (!dry || t % 1 >= 0.6) return;
      dot(c, x + 16, y - 20, 8, "#ff5b4d");
      c.fillStyle = "#fff";
      c.fillRect(x + 15, y - 25, 2.6, 6);
      c.fillRect(x + 15, y - 17, 2.6, 2.6);
    });
    meter(c, 322, 226, 68, this.ammo / 22, dry ? "#ff5b4d" : COPPER);
    label(c, "Ammo", 356, 252);

    for (const enemy of this.enemies) {
      c.save();
      c.translate(enemy.x, enemy.y);
      c.rotate(Math.atan2(218 - enemy.y, 108 - enemy.x));
      c.fillStyle = "#ff5b6e";
      c.strokeStyle = INK;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(14, 0);
      c.lineTo(-10, 11);
      c.lineTo(-5, 0);
      c.lineTo(-10, -11);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }
    for (const shot of this.shots) dot(c, shot.x, shot.y, 3.6, "#fff2b8", false);
    for (const pop of this.pops) {
      c.strokeStyle = pop.color;
      c.lineWidth = 4;
      c.globalAlpha = Math.min(1, pop.time * 4);
      c.beginPath();
      c.arc(pop.x, pop.y, 18 * (0.6 - pop.time) + 4, 0, 7);
      c.stroke();
      c.globalAlpha = 1;
    }
  }

  words(cut: boolean, drills: number) {
    if (this.lost) return "The core fell. In the real game that sector is lost, and you go back in with a better plan.";
    if (cut && this.ammo < 1) return "Turrets are dry and nothing is stopping them. You have seconds, and you will be fixing this belt under fire.";
    if (cut) return "No copper is arriving. The turrets are living off what they had. Watch the ammo bar.";
    if (drills > 1) return "More copper, faster fire. The second drill went straight into the defense, and the wave barely gets close.";
    return "Copper becomes ammunition. As long as the belt runs, the wave dies at the edge of the screen.";
  }
}

/** Ore becomes research. When it stops, everything just waits for you. */
class Factory {
  ore = new Belt([[78, 62], [232, 62]]);
  plates = new Belt([[290, 62], [430, 62], [430, 196], [372, 196]]);
  science = new Belt([[296, 196], [196, 196]]);
  mined = 0;
  waitingOre = 0;
  smelting = 0;
  waitingPlates = 2;
  assembling = 0;
  waitingScience = 0;
  studying = 0;
  research = 0.2;
  idle = 0;
  private floor = ground("#4a3f2b", "#5f5136", 29);

  constructor() {
    for (let i = 0; i < 4; i++) this.ore.items.push({ s: 140 - i * 38, color: COPPER });
    for (let i = 0; i < 7; i++) this.plates.items.push({ s: 300 - i * 42, color: "#ffd0a0" });
  }

  step(dt: number, drills: number) {
    this.mined += dt * drills;
    if (this.mined > 1 && this.ore.add(COPPER)) this.mined = 0;
    this.mined = Math.min(this.mined, 1.1);
    this.ore.step(dt, () => this.waitingOre < 3 && ++this.waitingOre > 0);
    if (this.smelting > 0) {
      this.smelting -= dt;
      if (this.smelting <= 0 && !this.plates.add("#ffd0a0")) this.smelting = 0.05;
    } else if (this.waitingOre > 0) {
      this.waitingOre--;
      this.smelting = 1.05;
    }
    this.plates.step(dt, () => this.waitingPlates < 6 && ++this.waitingPlates > 0);
    if (this.assembling > 0) {
      this.assembling -= dt;
      if (this.assembling <= 0 && !this.science.add("#ff6d84")) this.assembling = 0.05;
    } else if (this.waitingPlates >= 2) {
      this.waitingPlates -= 2;
      this.assembling = 1.6;
    }
    this.science.step(dt, () => this.waitingScience < 3 && ++this.waitingScience > 0);
    if (this.studying > 0) {
      this.studying -= dt;
      this.research = (this.research + 0.021 * dt) % 1;
      this.idle = 0;
    } else if (this.waitingScience > 0) {
      this.waitingScience--;
      this.studying = 2.1;
    } else this.idle += dt;
  }

  private get jammed() {
    return this.ore.items.length > 8;
  }

  draw(c: Pen, t: number, drills: number, cut: boolean) {
    c.drawImage(this.floor, 0, 0, WIDTH, HEIGHT);
    this.ore.draw(c, t);
    this.plates.draw(c, t);
    this.science.draw(c, t);
    for (let i = 0; i < drills; i++) drill(c, 56, 62 + i * 46, t);

    const hot = this.smelting > 0;
    box(c, 238, 34, 50, 56, "#a9b7c8");
    box(c, 250, 60, 26, 20, hot ? (t % 0.3 < 0.15 ? "#ffcf55" : "#ff8243") : "#3a4555", 5);
    if (hot) {
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.7 + i / 3) % 1;
        c.globalAlpha = 0.5 * (1 - p);
        dot(c, 276 + p * 12, 30 - p * 22, 5 + p * 7, "#d8dee8", false);
      }
      c.globalAlpha = 1;
    }
    label(c, this.jammed && !cut ? "Furnace: full up" : "Furnace", 263, 112);

    const busy = this.assembling > 0;
    box(c, 302, 162, 66, 66, "#7fd48f", 10);
    c.save();
    c.translate(335, 195);
    if (busy) c.rotate(t * 2.4);
    c.fillStyle = "#f4fbef";
    c.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const r = i % 4 < 2 ? 22 : 16;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    c.fill();
    c.stroke();
    dot(c, 0, 0, 7, "#4d8f61");
    c.restore();
    label(c, busy ? "Assembler" : "Assembler: idle", 335, 250, busy ? "#dbe7f3" : "#ff9a91");

    const lit = this.studying > 0;
    box(c, 122, 160, 70, 72, "#dfe9f5", 12);
    c.fillStyle = lit ? "#b39aff" : "#8b97a8";
    c.beginPath();
    for (const [x, y] of [[150, 172], [164, 172], [164, 190], [178, 218], [136, 218], [150, 190]]) c.lineTo(x, y);
    c.closePath();
    c.fill();
    c.stroke();
    if (lit) for (let i = 0; i < 3; i++) dot(c, 150 + i * 7, 214 - ((t + i / 3) % 1) * 22, 2.6, "#fff", false);
    meter(c, 28, 268, 164, this.research, lit ? "#b39aff" : "#ff9a91");
    const percent = `${Math.floor(this.research * 100)}%`;
    label(c, lit || !cut ? `Research ${percent}` : `Research stopped at ${percent}`, 204, 277, "#dbe7f3", "left");
    this.drawEngineer(c, t);
  }

  private drawEngineer(c: Pen, t: number) {
    c.save();
    c.translate(470, 232 + (this.idle > 1 ? 0 : Math.sin(t * 5) * 1.5));
    box(c, -11, -4, 22, 27, "#ff8243", 8);
    dot(c, 0, -13, 11, "#ffd9b0");
    c.fillStyle = "#ffcf55";
    c.beginPath();
    c.arc(0, -16, 12, Math.PI, 0);
    c.fill();
    c.stroke();
    if (this.idle > 1.5) {
      box(c, 12, -52, 28, 26, "#fff", 8);
      label(c, "?", 26, -33, INK);
    }
    c.restore();
  }

  words(cut: boolean, drills: number) {
    if (cut && this.idle > 1) return "Everything has stopped, and nobody is hurt. Factorio gives you all the time you need to work out why. That is the game.";
    if (cut) return "The machines are using up what was already on the belts. Nothing looks wrong yet, which is how it always starts.";
    if (drills > 1 && this.jammed) return "Twice the ore, same science. The furnace is now the slow part, so ore piles up behind it. Next you need a second furnace, then more of everything.";
    if (drills > 1) return "More ore is on its way. See whether research speeds up.";
    return "Ore becomes plates, plates become science, science becomes the next thing to build.";
  }
}

export class BeltLabModel {
  private defense = new Defense();
  private factory = new Factory();
  private time = 0;
  private cut = false;
  private drills = 1;

  set(cut: boolean, secondDrill: boolean) {
    this.cut = cut;
    this.drills = secondDrill ? 2 : 1;
    this.defense.belt.cut = cut ? 120 : null;
    this.factory.ore.cut = cut ? 80 : null;
  }

  step(dt: number) {
    this.time += dt;
    this.defense.step(dt, this.drills);
    this.factory.step(dt, this.drills);
  }

  skip(seconds: number) {
    for (let i = 0; i < seconds * 30; i++) this.step(1 / 30);
  }

  /** Both canvases are twice the model's size. */
  draw(mindustry: Pen, factorio: Pen) {
    mindustry.setTransform(2, 0, 0, 2, 0, 0);
    factorio.setTransform(2, 0, 0, 2, 0, 0);
    this.defense.draw(mindustry, this.time, this.drills);
    this.factory.draw(factorio, this.time, this.drills, this.cut);
  }

  words(): [mindustry: string, factorio: string] {
    return [this.defense.words(this.cut, this.drills), this.factory.words(this.cut, this.drills)];
  }
}
