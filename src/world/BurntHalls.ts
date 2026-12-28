import { Matrix4, Object3D, Vector3 } from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { salvagePart, type Piece } from "./AbandonedPlaces";
import type { FireTraces } from "./FireTraces";
import { charredBeam } from "./AshTimber";
import { kilnIronwork } from "./KilnIronwork";
import { FireJoinery } from "./FireJoinery";
import { selectKeyPlacements } from "./KeyPlacement";
import { FloorOccupancyBit as Bit, type FloorOccupancyGrid } from "./FloorOccupancyGrid";
import type { SceneGeometry } from "./SceneGeometry";
import type { ScenePlace } from "./ScenePlaces";

// Work in the plane of the opening. Positive Z faces the approaching player.
export class BurntHalls {
  readonly heat: FireTraces["sources"] = [];
  readonly fittings = new FireJoinery();
  private readonly frame = new Matrix4();
  private readonly pose = new Object3D();
  private readonly size = new Vector3();
  private yaw = 0;

  constructor(
    private readonly stone: SceneGeometry,
    private readonly height: number,
  ) {}

  private face(x: number, z: number, yaw: number) {
    this.frame.makeRotationY(yaw).setPosition(x, 0, z);
    this.yaw = yaw;
  }

  private piece(
    part: Piece,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    turn = 0,
    roll = 0,
  ) {
    const g = salvagePart(part);
    const size = g.boundingBox!.getSize(this.size);
    const pose = this.pose;
    pose.rotation.set(0, turn, roll, "ZXY");
    pose.scale.set(w / size.x, h / size.y, d / size.z);
    pose.position.set(x, y, z);
    pose.updateMatrix();
    pose.matrix.multiply(new Matrix4().makeTranslation(0, -size.y / 2, 0));
    this.stone.append(g, pose.matrix.premultiply(this.frame), tint);
  }

  private source(
    kind: FireTraces["sources"][number]["kind"],
    x: number,
    y: number,
    z: number,
    power: number,
  ) {
    const socket = new Vector3(x, y, z).applyMatrix4(this.frame);
    // Let the hot face shed light onto the object below the lip. A source
    // coplanar with the wood cannot light its grain at grazing angles.
    const lift = kind === "coal" ? 0.42 : kind === "pot" && y > 2 ? 1.02 : 0;
    const reach = kind === "coal" ? 0.54 : 0;
    this.heat.push({
      kind,
      socket,
      x: socket.x + reach * Math.sin(this.yaw),
      y: y - lift,
      z: socket.z + reach * Math.cos(this.yaw),
      yaw: this.yaw,
      power,
      radius: 4.1,
      tint: 0xff772c,
      gain: 0,
    });
  }

  // The low entrance basket sheds light over its rim. The hanging
  // crucibles light the path from below their refractory lining.
  crucible(x: number, z: number, yaw: number, rim: number, power: number) {
    this.face(x, z, yaw);
    if (rim < 2) this.fittings.lowCrucible(this.frame, rim, this.height);
    else this.fittings.crucible(this.frame, rim, this.height);
    this.source("pot", 0, rim + 0.08, 0, power);
  }

  // Rest each springer on the actual wall even where the approach widens.
  entrance(dungeon: DungeonData, tile: number, molten: boolean) {
    const dx = Math.sign(dungeon.exit.x - dungeon.spawn.x);
    const dz = Math.sign(dungeon.exit.y - dungeon.spawn.y);
    if (Math.abs(dx) + Math.abs(dz) !== 1) return;
    let half = Infinity;
    for (const distance of [2, 3, 4]) {
      const x = dungeon.spawn.x + distance * dx,
        y = dungeon.spawn.y + distance * dz;
      if (!dungeon.grid[y]?.[x]) break;
      let left = 0,
        right = 0;
      while (left < 3 && dungeon.grid[y - (left + 1) * dx]?.[x + (left + 1) * dz]) left++;
      while (right < 3 && dungeon.grid[y + (right + 1) * dx]?.[x - (right + 1) * dz]) right++;
      const span = ((1 + left + right) * tile) / 2;
      if (span >= half || left === 3 || right === 3) continue;
      const p = gridToWorld(dungeon, { x, y }, tile);
      const shift = ((right - left) * tile) / 2;
      this.face(p.x - dz * shift, p.z + dx * shift, Math.atan2(-dx, -dz));
      half = span;
    }
    if (!Number.isFinite(half)) return;
    if (molten) this.kiln(half);
    else this.collapse(half);
    const p = new Vector3().setFromMatrixPosition(this.frame);
    this.stone.endCell(p.x, p.z);
    this.fittings.endCell(p.x, p.z);
    if (
      !molten ||
      Math.hypot(dungeon.exit.x - dungeon.spawn.x, dungeon.exit.y - dungeon.spawn.y) < 9
    )
      return;
    // Repeat the crucible from the key rooms beyond the arch. Keep the
    // fire above the path and leave the approach to the gate open.
    const cell = { x: dungeon.spawn.x + 5 * dx, y: dungeon.spawn.y + 5 * dz };
    if (!dungeon.grid[cell.y]?.[cell.x]) return;
    const { x, z } = gridToWorld(dungeon, cell, tile);
    this.crucible(x, z, this.yaw, 3.04, 18);
    this.fittings.endCell(x, z);
  }

  *passages(dungeon: DungeonData, tile: number, occupancy: FloorOccupancyGrid, molten: boolean) {
    const topology = dungeon.topology;
    if (!topology?.routes) return;
    // Pick an actual straight section of each connecting route. Leave room
    // sockets and the approach to the gate entirely to their own fittings.
    for (const route of topology.routes) {
      const middle = Math.floor(route.length / 2);
      for (let n = 0; n < route.length; n++) {
        const i = middle + (n % 2 ? -(n + 1) / 2 : n / 2);
        const cell = route[i],
          a = route[i - 1],
          b = route[i + 1];
        if (!cell || !a || !b || topology.roomIds[cell.y * dungeon.width + cell.x]! >= 0) continue;
        const dx = cell.x - a.x,
          dz = cell.y - a.y;
        if (dx !== b.x - cell.x || dz !== b.y - cell.y) continue;
        if (
          occupancy.hasAny(
            cell.x,
            cell.y,
            Bit.CeilingDecoration | Bit.Objective | Bit.Hazard | Bit.Object,
          )
        )
          continue;
        if (Math.hypot(cell.x - dungeon.exit.x, cell.y - dungeon.exit.y) < 4) continue;
        const { x, z } = gridToWorld(dungeon, cell, tile);
        if (this.heat.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 25)) continue;
        let left = 0,
          right = 0;
        while (left < 3 && dungeon.grid[cell.y + (left + 1) * dx]?.[cell.x - (left + 1) * dz])
          left++;
        while (right < 3 && dungeon.grid[cell.y - (right + 1) * dx]?.[cell.x + (right + 1) * dz])
          right++;
        if (left + right > 2) continue;
        const half = (tile * (1 + left + right)) / 2,
          shift = (tile * (right - left)) / 2;
        this.face(x + dz * shift, z - dx * shift, Math.atan2(dx, dz));
        const even = (cell.x + cell.y) % 2 === 0;
        if (molten) this.conduit(half, even);
        else this.shore(half, even ? 1 : -1);
        this.fittings.endCell(x, z);
        this.stone.endCell(x, z);
        yield;
        break;
      }
    }
  }

  // Only the surviving side is shored up. Cinders below the broken joint
  // continue around the corner along the foot of the wall.
  private shore(half: number, side: number) {
    const wall = side * half;
    const oak = this.fittings;
    const top = this.height - 0.33;
    const end = -wall * 0.32;
    oak.beam(this.frame, -half - 0.1, top + 0.14, half + 0.1, top - 0.08, -0.42, 0.45, 0xb9a791);
    charredBeam(oak, this.frame, wall + side * 0.04, top, end, 2.68, 0.11, 0.32, true);
    oak.beam(this.frame, -wall, 2.18, -wall * 0.4, top, -0.39, 0.27, 0x9b8066);
    oak.beam(this.frame, wall + side * 0.04, 0.02, wall + side * 0.04, top, 0.11, 0.3, 0x846d5b);
    this.piece("rocks", wall, 0.13, 0.06, 0.68, 0.32, 0.96, 0x76675f, 0.21);
    this.piece("planks", wall - side * 0.25, 0.065, -0.18, 0.46, 0.16, 1.22, 0x584642, side * 0.24);
    this.source("coal", end + 0.12 * side, 2.7, 0.21, 9.8);
    this.source("cinders", wall - side * 0.41, 0.15, 0.28, 3);
  }

  private conduit(half: number, paired: boolean) {
    const y = paired ? 2.98 : 3.27;
    this.fittings.pipe(this.frame, half, y, 0, 0.275);
    if (paired) this.fittings.pipe(this.frame, half, y + 0.56, -0.42, 0.155);
    for (const sign of [-1, 1]) {
      const end = sign * half;
      this.piece("lintel", end, y - 0.44, 0, 0.77, 0.37, 0.93, 0xb79881);
      this.piece("lintel", end + sign * 0.16, 0.19, 0, 0.61, 0.4, 0.87, 0x86624c);
    }
    this.source("duct", 0, y - 0.29, 0, 10);
  }

  *keyRooms(dungeon: DungeonData, tile: number, occupancy: FloorOccupancyGrid) {
    for (const { cell, keyId, room } of selectKeyPlacements(dungeon)) {
      // Offset the heat from the vertical key signal and the player's sight line.
      const positions =
        keyId === "bone"
          ? [0, 1, 2, 3]
          : keyId === "eye"
            ? [0, 2]
            : keyId === "iron"
              ? [1, 3]
              : [1, 2, 3];
      for (const i of positions) {
        const angle = Math.PI / 4 + (i * Math.PI) / 2;
        const seat = {
          x: cell.x + Math.sign(Math.sin(angle)),
          y: cell.y + Math.sign(Math.cos(angle)),
        };
        if (
          !dungeon.grid[seat.y]?.[seat.x] ||
          occupancy.hasAny(seat.x, seat.y, Bit.CeilingDecoration | Bit.Hazard)
        )
          continue;
        const { x, z } = gridToWorld(dungeon, seat, tile);
        const rim = 3.01 + 0.28 * ((i + room.id) % 3);
        this.crucible(x, z, angle, rim, 9.5);
        this.fittings.endCell(x, z);
      }
      yield;
    }
  }

  // The ruined gallery follows the surviving columns, including missing bays.
  gallery(dungeon: DungeonData, tile: number) {
    for (const room of dungeon.rooms) {
      if (room.role !== "room") continue;
      const pillars = dungeon.decoration?.filter(
        (o) => o.roomId === room.id && o.kind === "pillar",
      );
      if (!pillars?.length) continue;
      const oak = this.fittings;
      for (const pier of pillars) {
        const { x, z } = gridToWorld(dungeon, pier, tile);
        const dx = Math.sign(room.center.x - pier.x),
          dz = Math.sign(room.center.y - pier.y);
        if (!dx || !dz) continue;
        this.face(x, z, Math.atan2(0, dz));
        const top = this.height - 0.12;
        // A mortised post ties each surviving capital into the rafters.
        oak.beam(this.frame, 0, 2.51, 0, top + 0.18, 0, 0.56, 0x9f8678);
        oak.beam(this.frame, -0.79, 2.86, 0.79, 2.86, 0, 0.32, 0xc3a489);
        const reach = dx * dz;
        oak.beam(this.frame, 0, 2.88, reach * 1.43, top, 0, 0.31, 0xb39985);
        oak.beam(this.frame, 0, top, reach * tile * 1.14, top, -0.11, 0.41, 0xc89e7a, true);
        this.face(x, z, Math.atan2(dx, 0));
        const axis = -dz * dx;
        const low = axis > 0 ? 2.57 : 3.16;
        oak.beam(
          this.frame,
          0,
          3.72,
          axis * tile * (axis > 0 ? 0.88 : 0.71),
          low,
          0.04,
          0.41,
          0x937261,
          true,
        );
        oak.beam(this.frame, 0, 2.81, axis * 0.87, 3.36, 0.04, 0.25, 0x997a63);
        this.piece("planks", axis * 0.81, 3.79, 0, 1.71, 0.39, 1.57, 0x6b5141, 0.21, -axis * 0.34);
        this.source("coal", axis * tile * (axis > 0 ? 0.81 : 0.63), low, 0.27, 10);
        this.fittings.endCell(x, z);
        this.stone.endCell(x, z);
      }
    }
  }

  furnace({ kind, x, z, yaw }: ScenePlace, variant: number) {
    if (kind === "barricade") return;
    this.face(x, z, yaw);
    const back = kind === "camp" ? -1.54 : -0.98;
    const tall = kind === "camp" || kind === "workshop" || kind === "altar";
    const y = tall ? 2.12 : 1.76 + 0.15 * (variant % 3);
    // The masonry around the hot mouth is flush with the wall. Only the
    // stepped lintel and the broad iron hood come forward above head height.
    if (tall) {
      for (const side of [-1, 1]) {
        this.piece("column", 0.72 * side, 1.37, back - 0.07, 0.48, 2.41, 0.47, 0xb9a391);
        this.piece("lintel", 0.72 * side, 0.18, back - 0.06, 0.57, 0.38, 0.62, 0x877568);
      }
      this.piece("lintel", 0, y + 0.51, back + 0.19, 0.96, 0.41, 2.05, 0xe0c0a2, Math.PI / 2);
      this.fittings.hood(this.frame, y + 0.63, back, this.height);
    } else {
      this.fittings.hood(this.frame, y + 0.42, back, this.height);
    }
    this.piece(
      "lintel",
      0,
      y - 0.43,
      back - 0.035,
      0.39,
      0.19,
      tall ? 1.31 : 1.02,
      0xa9896e,
      Math.PI / 2,
    );
    this.source(tall ? "hearth" : "flue", 0, y, back + 0.048, tall ? 13 : 8);
    this.fittings.endCell(x, z);
  }

  burntBay({ kind, x, z, yaw }: ScenePlace, variant: number) {
    if (kind === "barricade") return;
    const z0 = kind === "camp" ? -1.54 : -0.98;
    const side = variant % 2 === 0 ? 1 : -1;
    this.face(x, z, yaw);
    const oak = this.fittings;
    const wide = kind === "altar" || kind === "archive" || kind === "store";
    const a = side * (wide ? 0.86 : 0.63);
    // The surviving bracket carries one end. The other drops from the
    // wall plate, leaving the splinters hanging over the charred shelf.
    oak.beam(this.frame, a, 0, a, this.height, z0, 0.26, 0x847064);
    oak.beam(this.frame, a, 1.38, a * 0.13, 2.37, z0 + 0.05, 0.205, 0xa69077);
    oak.beam(this.frame, a * 1.27, 2.32, -a * 0.6, 2.23, z0 + 0.06, 0.23, 0x997663, true);
    oak.beam(this.frame, -a, this.height, -a * 0.69, 2.69, z0, 0.33, 0x947b67, true);
    if (wide) {
      this.piece("planks", 0, 2.49, z0 + 0.12, 1.72, 0.24, 0.62, 0x7d6558, 0.08, side * 0.08);
      this.piece("bones", 0, 2.63, z0 + 0.22, 0.72, 0.25, 0.48, 0xbfb4a3);
    } else {
      oak.beam(this.frame, -a * 1.14, this.height, a, 3.33, z0 + 0.12, 0.225, 0xb39371);
    }
    this.source("coal", -a * 0.48, 2.26, z0 + 0.16, wide ? 8.5 : 5.5);
    this.fittings.endCell(x, z);
  }

  private collapse(half: number) {
    const oak = this.fittings;
    const top = this.height - 0.22;
    charredBeam(oak, this.frame, -half - 0.15, top, half + 0.15, top, -0.82, 0.57);
    for (const side of [-1, 1]) {
      const start = side * (half + 0.12);
      const end = side === 1 ? half * 0.34 : -half * 0.05;
      const low = side === 1 ? 3.22 : 2.63;
      charredBeam(oak, this.frame, start, top - 0.17, end, low, 0.18, 0.48, true);
      charredBeam(oak, this.frame, start, 2.28, side * half * 0.69, top - 0.43, 0.2, 0.29);
      this.piece(
        "planks",
        side * half * 0.53,
        top + 0.05,
        -0.12,
        half * 0.96,
        0.56,
        1.91,
        0x7e6d65,
        0.14,
        side * 0.19,
      );
      this.piece("lintel", side * (half + 0.07), 2.22, 0.17, 0.85, 0.42, 0.83, 0x968678);
      this.source("coal", end + side * 0.16, low - 0.05, 0.365, side === 1 ? 11 : 16);
      const foot = side * (half - 0.09);
      this.piece("rocks", foot, 0.105, 0.28, 0.72, 0.28, 1.44, 0xaaa198, side * 0.13);
      this.piece("shards", foot - side * 0.23, 0.034, 0.48, 0.53, 0.085, 1.58, 0xc3b4ac);
    }
  }

  private kiln(half: number) {
    const spring = 2.32,
      rise = this.height - spring - 0.51;
    // Fan individually worn stones around an elliptical intrados. The inner
    // edge of the piers stays recessed in the collision wall below the spring.
    for (const side of [-1, 1]) {
      const x = side * (half + 0.19);
      this.piece("column", x, 1.15, 0, 0.63, 1.97, 0.76, 0xb89b8a, side * 0.14);
      this.piece("lintel", x, 0.16, 0, 0.75, 0.36, 0.97, 0xa48977);
      this.piece("lintel", x, 2.29, 0, 0.96, 0.39, 1.02, 0xd2b29a);
    }
    const count = half < 2 ? 9 : 15;
    const step = Math.PI / count;
    for (let i = 0; i < count; i++) {
      const a = (i - (count - 1) / 2) * step;
      const u = Math.sin(a),
        v = Math.cos(a);
      const width = Math.hypot(half * v, rise * u) * step;
      const crown = Math.abs(a) < 0.01;
      this.piece(
        "lintel",
        half * u,
        spring + rise * v,
        0,
        crown ? 1.14 : 0.84,
        crown ? 1.25 : 0.94,
        1.24 * width,
        crown ? 0xe6c3a2 : i % 2 ? 0xb69b8a : 0xc2afa2,
        Math.PI / 2,
        -Math.atan2(rise * u, half * v),
      );
    }
    kilnIronwork(this.fittings, this.frame, half, this.height);
    for (const side of [-1, 1]) {
      this.piece(
        "rocks",
        side * (half - 0.06),
        0.11,
        0.67,
        0.64,
        0.28,
        1.26,
        0x806052,
        side * 0.17,
      );
      this.piece(
        "rocks",
        side * (half - 0.22),
        0.058,
        0.85,
        0.54,
        0.14,
        0.81,
        0x745448,
        side * 0.53,
      );
      // Small fragments spread from the foot of the pier into the torch pool.
      for (let i = 0; i < 5; i++) {
        const size = 0.29 - 0.035 * i;
        this.piece(
          "rocks",
          side * (half - 0.18 - size * (i % 3)),
          size * 0.14,
          1.22 + i * 0.23 + 0.15 * side,
          size * 1.3,
          size * 0.39,
          size * 1.67,
          i % 2 ? 0x92725b : 0x644b40,
          side * (0.8 + i * 1.71),
        );
      }
    }
    this.source("grate", 0, 0.38, 0, 7);
    for (const sign of [-1, 1]) {
      this.source("duct", sign * half * 0.47, this.height - 0.68, 2.32, 9);
    }
    this.source("kiln", 0, this.height - 0.86, 0.7, 17);
  }
}
