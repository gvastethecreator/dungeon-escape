import { Box3, Matrix4, Vector3 } from "three";
import { findRoomEntrance } from "./RoomEntrance";
import { gridToWorld, worldToGrid } from "../dungeon/gridCollision";
import { HallBay, crossing } from "./HallBay";
import type { Floor, FloorScenes } from "./FloorScenes";
import type { SceneGeometry } from "./SceneGeometry";
import type { BurntHalls } from "./BurntHalls";
import { FloorOccupancyBit as Bit } from "./FloorOccupancyGrid";
import { isProtectedTraversalCell, keepsNeighboursJoined } from "./PropPlacement";

type Contact = (x: number, z: number, w: number, d: number, yaw: number, color: number) => void;

// The same Weathered scans as the abandoned camps. Stay in the existing
// room batches so the renderer and the culling distance do not change.
export function* torchlitRooms(
  floor: Floor,
  groups: SceneGeometry,
  props: SceneGeometry,
  effects: FloorScenes,
  halls: BurntHalls | undefined,
  reserved: Set<number>,
  mark: Contact,
) {
  const { mood, dungeon: d, tile, height } = floor;
  const heights = {
    verdant: 0.89,
    frost: 1.31,
    ancient: 1.17,
    molten: 0.92,
    ash: 1.11,
    grim: 0.56,
  };
  if (!(mood in heights)) return;
  const heat = halls?.fittings;
  // Reuse the room's bounded pool and its shaft colour. The point is at
  // the open side of the source so its own masonry doesn't occlude it.
  function pool(x: number, z: number, yaw: number, power: number, offset: number) {
    const position = new Vector3(
      x + offset * Math.sin(yaw),
      mood === "molten" ? 1.19 : 1.84,
      z + offset * Math.cos(yaw),
    );
    floor.life?.corners.push({
      site: { x, z, yaw },
      position,
      overhead: true,
      fracture: mood === "molten",
      gain: 0,
      passage: power,
    });
  }
  const frame = new Matrix4();
  // Use the existing ember pass. Keep the light just outside the burnt
  // surface and the particles attached to the exposed end.
  function ember(u: number, y: number, w: number, yaw: number, power: number) {
    const socket = new Vector3(u, y, w).applyMatrix4(frame);
    halls?.heat.push({
      kind: "coal",
      socket,
      x: socket.x + 0.83 * Math.sin(yaw),
      y: y + 0.29,
      z: socket.z + 0.83 * Math.cos(yaw),
      power,
      radius: 3.5,
      tint: 0xff8a43,
      gain: 0,
      yaw,
    });
  }
  function dress(b: HallBay, variant: number, entrance: boolean) {
    const { x, z, yaw } = b;
    const side = variant % 2 ? -1 : 1;
    const h = 0.68 + 0.25 * (variant % 3);
    frame.makeRotationY(yaw).setPosition(x, 0, z);
    mark(x, z, 2.2, 1.41, yaw, 0x100a06);
    switch (mood) {
      case "ancient": {
        // A guard kept watch at one end. The other has been stripped to a stump.
        b.carved("column", 0xe3cfad, 0, -0.07, 0, 0.68, h + 0.08, 0.51);
        b.carved("lintel", 0xe4d1a8, 0, h - 0.08, 0, 1.14, 0.24, 0.64);
        if (entrance || variant === 1) {
          b.carved("bones", 0xffe7bb, -0.19, h + 0.12, 0.06, 0.59, 0.29, 0.46, -0.25);
          b.carved("candles", 0xffcf80, 0.31, h + 0.13, 0.1, 0.31, 0.43, 0.28);
        } else b.carved("sacks", 0xe3b782, 0, h + 0.13, 0, 0.75, 0.59, 0.47, 0.17);
        b.carved(
          entrance ? "watch" : "bag",
          0xd3a773,
          side * 0.58,
          -0.048,
          0.23,
          0.86,
          entrance ? 0.89 : 0.39,
          0.56,
          -side * 0.39,
        );
        break;
      }
      case "molten": {
        // Dark secondary flue and a narrow, exposed firebrick throat.
        frame
          .multiply(new Matrix4().makeRotationZ(-Math.PI / 2))
          .setPosition(x, 1.25 + h * 0.36, z);
        heat?.pipe(frame, 3.04, 0, 0, 0.224);
        heat?.pipe(frame, 3.04, 0.43 * side, -0.08, 0.11);
        b.carved("rocks", 0xc08467, 0, -0.07, 0.12, 1.32, 0.51, 0.61, side * 0.21);
        b.carved("shards", 0xf38649, -side * 0.58, 0.004, 0.37, 0.55, 0.16, 0.45);
        break;
      }
      case "ash": {
        heat?.beam(frame, 0, -0.15, 0.05, height + 0.13, 0, 0.31, 0x77503e);
        heat?.beam(frame, 0, 2.8, side * 0.94, 2.05, 0.02, 0.18, 0xad7352, true);
        b.carved("planks", 0x835844, 0, -0.04, 0.21, 1.72, 0.31, 0.68, side * 0.19);
        b.carved("rocks", 0x8f7969, side * 0.53, -0.08, 0.14, 0.87, 0.42, 0.68);
        b.carved(
          entrance ? "ladder" : "shards",
          0xbd895c,
          -side * 0.49,
          0,
          0.12,
          0.63,
          entrance ? 1.8 : 0.17,
          0.42,
          0,
          -0.13 * side,
        );
        break;
      }
      case "verdant": {
        effects.growth?.fern(x, z, yaw, variant * 3 + 1, false);
        effects.growth?.buttress(frame, side, height);
        effects.growth?.roots.endCell(x, z);
        b.carved("column", 0x98c677, 0, -0.1, 0, 0.68, h + 0.28, 0.57);
        b.carved("roots", 0xd0b277, 0.14, -0.04, 0.22, 1.64, 0.49, 0.86, side * 0.35);
        b.carved("roots", 0xb0be61, 0, h + 0.04, 0, 0.88, 0.45, 0.73, -side * 0.65);
        break;
      }
      case "grim": {
        // Stagger the reliquaries so the candle banks lead into the room.
        const step = entrance ? 0.45 : h;
        b.carved("altar", 0xe7d8b1, 0, -0.05, 0, 1.24, step + 0.07, 0.52);
        b.carved("bones", 0xffeac9, side * 0.29, step - 0.01, 0.02, 0.56, 0.24, 0.39, 0.15);
        b.carved("candles", 0xffdc9f, -side * 0.24, step, 0.05, 0.48, 0.54, 0.37);
        if (entrance) b.carved("candles", 0xffd7a1, side * 0.65, 0, 0.31, 0.35, 0.31, 0.28, -0.31);
        break;
      }
      case "frost": {
        b.carved("rocks", 0xbce7ff, 0, -0.08, 0, 1.75, 0.57, 0.68);
        b.carved(
          entrance ? "watch" : "bones",
          0xd7f5ff,
          0.13,
          0.02,
          0.19,
          1.15,
          entrance ? 1.21 : 0.52,
          0.66,
          0.12,
        );
        b.carved("rocks", 0x97dafa, side * 0.55, -0.07, 0.25, 0.75, h * 0.6, 0.47, -0.22);
        break;
      }
    }
    for (let i = 0; i < 5; i++) {
      const a = i * 2.39 + variant;
      b.carved(
        "chip",
        i % 2 ? 0x917964 : 0xe1cfb5,
        0.91 * Math.cos(a),
        -0.012,
        0.47 + 0.34 * Math.sin(a),
        0.13 + 0.026 * i,
        0.06 + i * 0.016,
        0.12 + i * 0.021,
        a,
      );
    }
    heat?.endCell(x, z);
    b.finish(floor.site);
  }

  // Echo the roof damage over a single cross-section. Keep the whole
  // centre above head height, including the chain sockets.
  const span = crossing(floor, groups, props, 3);
  if (span && span.span >= 4) {
    const { bay } = span,
      half = span.span / 2;
    frame.makeRotationY(bay.yaw).setPosition(bay.x, 0, bay.z);
    if (mood === "molten") {
      heat?.pipe(frame, half, 3.11, 0.38, 0.24);
      heat?.pipe(frame, half, 3.45, 0.74, 0.14);
    } else if (mood === "ash") {
      heat?.beam(frame, -half - 0.1, 3.78, -0.72, 2.76, 0.58, 0.34, 0xb48152, true);
      heat?.beam(frame, half + 0.12, 3.72, 1.37, 2.25, 0.49, 0.34, 0x805236, true);
      heat?.beam(frame, half + 0.1, 3.79, -half - 0.1, 3.46, 1.09, 0.26, 0x99613c);
    } else if (mood === "ancient" || mood === "grim") {
      for (const s of [-1, 1]) {
        bay.carved("lintel", 0xcebaa0, s * (half - 0.27), 2.16, 0.69, 0.73, 0.48, 0.76);
        bay.carved("column", 0xb5a385, s * (half - 0.26), 2.59, 0.69, 0.63, height - 2.48, 0.68);
        bay.carved(
          "lintel",
          0xe6cc9d,
          s * (half - 0.59),
          2.63,
          0.69,
          1.69,
          0.41,
          0.79,
          0,
          -s * 0.32,
        );
        if (mood === "grim")
          bay.carved("bones", 0xffdfa6, s * (half - 0.37), 2.39, 1.01, 0.52, 0.29, 0.38);
      }
    }
    heat?.endCell(bay.x, bay.z);
    bay.finish(floor.site);
  }
  // Frame the first view on real masonry, never at an open branch.
  const dx = Math.sign(d.exit.x - d.spawn.x),
    dz = Math.sign(d.exit.y - d.spawn.y);
  // In the torch cone the floor carries the foreground. A single spill
  // trails from the nearest wall, below eye level and out of the centre.
  const start = gridToWorld(d, d.spawn, tile);
  // Ash often starts at the elbow of the circuit. Stage the collapse
  // against the same clear ray as MenuArrival, before adding its collider.
  const yaw =
    mood === "ash" ? findRoomEntrance(d, floor.colliders, []).lookYaw : Math.atan2(-dx, -dz);
  const forwardX = -Math.sin(yaw),
    forwardZ = -Math.cos(yaw);
  let threshold;
  const room = d.rooms.find((r) => r.id === d.entranceRoomId)!;
  const clear = (c: { x: number; y: number }) =>
    !!d.grid[c.y]?.[c.x] && !floor.occupancy.hasAny(c.x, c.y, Bit.Solid | Bit.Hazard);
  for (const side of [1, -1]) {
    const along = mood === "ash" ? 4.92 : 5.27;
    const shoulder = side * (mood === "frost" || mood === "molten" ? 2.25 : 1.96);
    const x = start.x + forwardX * along + forwardZ * shoulder;
    const z = start.z + forwardZ * along - forwardX * shoulder;
    const cell = worldToGrid(d, { x, z }, tile);
    if (
      !clear(cell) ||
      reserved.has(cell.y * d.width + cell.x) ||
      floor.occupancy.hasAny(cell.x, cell.y, Bit.Objective) ||
      isProtectedTraversalCell(d, cell) ||
      !keepsNeighboursJoined(room, cell, clear)
    )
      continue;
    if (floor.fires.some(({ root }) => Math.hypot(root.position.x - x, root.position.z - z) < 1))
      continue;
    threshold = { x, z, yaw };
    if (mood !== "frost") pool(x, z, yaw, mood === "ash" || mood === "molten" ? 13 : 9, 0.94);
    const top = heights[mood as keyof typeof heights];
    floor.solid(
      new Box3(new Vector3(x - 0.51, 0, z - 0.51), new Vector3(x + 0.51, top, z + 0.51)),
      cell,
    );
    const b = new HallBay(groups, props, x, z, yaw);
    frame.makeRotationY(yaw).setPosition(x, 0, z);
    mark(x, z, 3.31, 2.34, yaw, 0x080607);
    if (mood === "ancient") {
      // The last sentry, slumped against a fallen section of the lintel.
      b.carved("lintel", 0x80695a, -0.37, -0.08, -0.49, 2.13, 0.68, 0.84, -0.46);
      b.carved("watch", 0xfff2db, -0.03, -0.024, 0.32, 1.02, 1.24, 0.84, 0.51);
      b.carved("bag", 0x926b46, 0.89, -0.02, 0.08, 0.56, 0.39, 0.51, -0.53);
      b.carved("bones", 0xffeabd, 1.06, -0.012, -0.27, 0.84, 0.27, 0.67, 0.46);
      b.carved("candles", 0xffce82, 0.48, -0.008, 0.75, 0.32, 0.39, 0.32);
      b.carved("shards", 0xc59a65, 1.12, -0.016, 0.54, 0.73, 0.12, 0.52, -0.81);
    } else if (mood === "grim") {
      b.carved("altar", 0xcdad98, -0.28, -0.026, -0.34, 1.57, 0.55, 0.86, -0.35);
      b.carved("bones", 0xffe5b9, 0.02, 0.47, -0.22, 0.82, 0.43, 0.64, 0.35);
      for (const [u, y, w, s] of [
        [-0.56, 0.49, -0.32, 0.68],
        [0.43, 0, 0.18, 0.46],
        [-0.21, 0, 0.49, 0.31],
        [0.86, 0, 0.38, 0.23],
      ] as const)
        b.carved("candles", 0xffd195, u, y, w, s * 0.85, s, s * 0.72, u);
      b.carved("bones", 0xc0a488, 0.97, -0.03, -0.59, 0.77, 0.28, 0.68, -1.3);
    } else if (mood === "molten") {
      heat?.lowCrucible(frame, 1.02, height);
      ember(0, 0.815, 0.18, yaw, 5);
      // Scanned pieces break through the hot pool at different depths.
      for (let i = 0; i < 14; i++) {
        const a = i * 2.4,
          r = 0.39 * Math.sqrt(i / 14);
        const width = 0.17 + 0.11 * Math.cos(a) ** 2;
        b.carved(
          i % 3 === 1 ? "chip" : "rocks",
          i % 3 === 0 ? 0xcb4b1a : 0x57271a,
          Math.cos(a) * r,
          0.74 + 0.012 * Math.sin(a),
          Math.sin(a) * r,
          width,
          0.097 + 0.068 * Math.sin(i) ** 2,
          width * 0.77,
          a,
        );
      }
      b.carved("hearth", 0x976046, 0, -0.09, 0, 1.63, 0.32, 1.63);
      b.carved("rocks", 0xb15d39, 0.76, -0.064, 0.32, 0.89, 0.36, 0.72, -0.23);
      b.carved("shards", 0xffb264, 1.13, -0.023, 0.66, 0.72, 0.17, 0.63, 0.65);
    } else if (mood === "ash") {
      heat?.beam(frame, -0.54 * side, 0.05, 0.19 * side, 1.57, 0.36, 0.39, 0xffbd82, true);
      heat?.beam(frame, -0.91 * side, 1.15, 0.77 * side, 0.29, 0.62, 0.24, 0xffc28b, true);
      ember(0.19 * side, 1.5, 0.51, yaw, 9);
      // Charcoal at the impact, then pale slivers along the direction of travel.
      mark(x + 0.53 * forwardX, z + 0.53 * forwardZ, 3.7, 3.1, yaw, 0x060403);
      for (let i = 0; i < 7; i++) {
        const a = i * 2.39;
        b.carved(
          "chip",
          i % 3 === 0 ? 0x463631 : 0xffda98,
          side * (0.55 + 0.61 * Math.sin(a)),
          -0.014,
          0.38 + 0.19 * i,
          0.11 + 0.025 * i,
          0.085,
          0.38 + 0.39 * Math.cos(a) ** 2,
          0.56 * Math.sin(a),
        );
      }
      b.carved("planks", 0xffe1a5, 0.44 * side, -0.02, 0.72, 0.65, 0.24, 1.61, -0.51 * side);
      b.carved("planks", 0xf0ab75, -0.47 * side, 0.39, 0, 0.76, 1.29, 0.59, 0.41, 0.37 * side);
      heat?.beam(frame, -0.91, height + 0.16, 1.06, 2.58, 0, 0.36, 0x9d6243, true);
      b.carved("planks", 0xffcd94, -0.1, 0.46, -0.1, 2.24, 0.44, 0.92, 0.08, -0.49);
      b.carved("planks", 0x977359, -0.52, 0.18, 0.16, 1.49, 0.51, 1.16, -0.38, -0.26);
      b.carved("rocks", 0x9b8d82, -0.57, -0.05, -0.14, 1.42, 0.65, 1.13);
      b.carved("planks", 0xffc095, 0.27, -0.06, 0.25, 1.87, 0.38, 1.16, -0.83);
      b.carved("shards", 0xbc8955, 1.33, -0.015, 0.63, 0.85, 0.14, 0.77, 0.35);
    } else if (mood === "verdant") {
      // Fork towards the wall. The old inward fork crossed the eye line.
      frame.multiply(new Matrix4().makeTranslation(-0.37 * side, 0, -0.12));
      effects.growth?.buttress(frame, -side, height);
      effects.growth?.roots.endCell(x, z);
      effects.growth?.fern(x + 0.64 * dz * side, z - 0.64 * dx * side, yaw, 24, false);
      b.carved("roots", 0xceae78, -0.14, -0.056, 0, 1.73, 0.94, 1.74, 0.21);
      b.carved("roots", 0xbed58a, 0.88, -0.042, 0.29, 1.59, 0.41, 0.88, -0.73);
      b.carved("bones", 0xffda90, 0.87, 0.026, 0.79, 0.73, 0.31, 0.74, -0.56);
    } else {
      b.carved("rocks", 0x598bbc, -0.16, -0.13, 0, 1.95, 0.68, 1.65, 0.36);
      b.carved("rocks", 0x457cac, 0.83, -0.09, 0.26, 1.36, 0.46, 0.87, -0.47);
    }
    heat?.endCell(x, z);
    b.finish(floor.site);
    break;
  }
  yield;
  for (const [step, side] of [
    [3, 1],
    [4, -1],
  ] as const) {
    yield;
    const hall = crossing(floor, groups, props, step);
    if (
      !hall ||
      hall.span < 4 ||
      step * tile >= Math.hypot(d.exit.x - d.spawn.x, d.exit.y - d.spawn.y) * tile - 1
    )
      continue;
    const offset = (hall.span * 0.5 - 0.09) * side;
    const x = hall.bay.x + dz * offset,
      z = hall.bay.z - dx * offset;
    if (floor.fires.some(({ root }) => Math.hypot(root.position.x - x, root.position.z - z) < 1.04))
      continue;
    const b = new HallBay(groups, props, x, z, Math.atan2(-side * dz, side * dx));
    dress(b, step, step < 4);
    if (step === 3 && mood !== "frost") pool(x, z, b.yaw, 7, 1.19);
  }

  // Use actual pickup poses, including the small offsets on saved floors.
  // Keep broken pieces flush with the floor at the base of each pedestal.
  let variant = 0;
  for (const pickup of floor.pickups) {
    if (!pickup.available || !("kind" in pickup) || pickup.kind !== "key") continue;
    yield;
    const { x, z } = pickup.object.position;
    const b = new HallBay(groups, props, x, z, variant * 1.83);
    const tint =
      mood === "frost"
        ? 0xbbecff
        : mood === "verdant"
          ? 0xabc177
          : mood === "ash"
            ? 0x956c4f
            : 0xe8c6a3;
    for (const sign of [-1, 1]) {
      const size = sign < 0 ? 0.68 : 1.13;
      b.carved(
        mood === "verdant" ? "roots" : mood === "grim" ? "planks" : "rocks",
        tint,
        sign * 0.75,
        -0.045,
        sign * 0.37,
        size,
        0.14,
        0.55,
        0.67 * sign,
      );
      b.carved("shards", tint, sign * 0.81, -0.01, -sign * 0.61, 0.69, 0.09, 0.59, -sign);
    }
    b.finish(floor.site);
    mark(x, z, 2.72, 2.13, b.yaw, 0x0c0705);
    variant++;
  }
  // Keep the lid, hinges and pickup clear. Only low pieces touch the chest.
  for (const { root } of floor.chests) {
    yield;
    const { x, z } = root.position;
    const c = new HallBay(groups, props, x, z, root.rotation.y);
    const side = Math.sin(x + z) > 0 ? 1 : -1;
    const tint = mood === "frost" ? 0xa7dbff : mood === "ash" ? 0xb5744c : 0xe7caa3;
    if (mood === "verdant")
      c.carved("roots", 0xc4bf70, side * 0.82, -0.04, 0.09, 1.07, 0.39, 1.32, 0.27);
    else if (mood === "grim" || mood === "ancient") {
      c.carved("bones", tint, side * 0.95, -0.015, 0.2, 0.83, 0.31, 0.71, 0.74);
      c.carved("candles", 0xffcb8a, side * 0.78, 0, -0.24, 0.31, 0.51, 0.28, 0.32);
    } else {
      c.carved(
        mood === "ash" ? "planks" : "rocks",
        tint,
        side * 0.95,
        -0.042,
        0.15,
        0.89,
        0.34,
        1.16,
        0.35,
      );
      c.carved("shards", tint, -side * 0.8, -0.01, 0.26, 0.79, 0.17, 0.64, -0.4);
    }
    if (mood === "ash" || mood === "verdant" || mood === "ancient") pool(x, z, c.yaw, 6, 0.59);
    mark(x, z, 2.81, 1.84, c.yaw, 0x090503);
    c.finish(floor.site);
  }
  // Pick the inward-facing shoulder of each arm of the large rooms.
  // Keep the centreline, doors and the areas in front of fires clear.
  for (const room of d.rooms) {
    if (room.role !== "room" || room.width * room.height < 24) continue;
    yield;
    const faces = mood === "ash" || mood === "verdant";
    const seats = new Map<number, { score: number; bay: HallBay }>();
    for (let y = room.y; y < room.y + room.height; y++)
      for (let x = room.x; x < room.x + room.width; x++) {
        if (faces) {
          // At a bend both inner faces of a solid block are exposed.
          // Rest the brace on the longer return, just back from its edge.
          const ax = x - room.center.x,
            az = y - room.center.y;
          const sx = Math.sign(ax),
            sz = Math.sign(az);
          if (!sx || !sz || d.grid[y]?.[x] || !d.grid[y - sz]?.[x] || !d.grid[y]?.[x - sx])
            continue;
          const u = Math.abs(ax) >= Math.abs(az) ? -sx : 0,
            v = u ? 0 : -sz;
          const p = gridToWorld(d, { x, y }, tile),
            px = p.x + u * tile * 0.5,
            pz = p.z + v * tile * 0.5;
          if (
            floor.fires.some(
              ({ root }) => Math.hypot(root.position.x - px, root.position.z - pz) < 1.38,
            ) ||
            floor.chests.some(
              ({ root }) => Math.hypot(root.position.x - px, root.position.z - pz) < 1.4,
            ) ||
            floor.occupancy.hasAny(
              x + u,
              y + v,
              Bit.Hazard | Bit.Solid | Bit.Object | Bit.Objective,
            )
          )
            continue;
          const score = Math.hypot(ax, az) + (mood === "ash" ? Math.abs(v) : Math.abs(u));
          if (score < (seats.get(sx)?.score ?? Infinity))
            seats.set(sx, { score, bay: new HallBay(groups, props, px, pz, Math.atan2(u, v)) });
          continue;
        }
        if (
          !d.grid[y]?.[x] ||
          reserved.has(y * d.width + x) ||
          floor.occupancy.hasAny(
            x,
            y,
            Bit.Object | Bit.Hazard | Bit.Solid | Bit.WallDecoration | Bit.Objective,
          ) ||
          isProtectedTraversalCell(d, { x, y })
        )
          continue;
        for (const [u, v] of [
          [0, 1],
          [1, 0],
          [0, -1],
          [-1, 0],
        ] as const) {
          if (d.grid[y - v]?.[x - u]) continue;
          const across = (x - room.center.x) * v - (y - room.center.y) * u;
          const score =
            Math.abs(across - (room.id % 2 ? 1 : -1)) +
            0.21 * Math.hypot(x - room.center.x, y - room.center.y);
          const face = 0;
          if (score >= (seats.get(face)?.score ?? Infinity)) continue;
          const p = gridToWorld(d, { x, y }, tile),
            px = p.x - u * (tile * 0.5 - 0.09),
            pz = p.z - v * (tile * 0.5 - 0.09);
          if (
            floor.fires.some(
              ({ root }) => Math.hypot(root.position.x - px, root.position.z - pz) < 1.32,
            )
          )
            continue;
          seats.set(face, { score, bay: new HallBay(groups, props, px, pz, Math.atan2(u, v)) });
        }
      }
    for (const [face, { bay }] of seats) {
      yield;
      const s = face < 0 ? -1 : 1;
      const { x, z, yaw } = bay;
      const index = room.id + face + 2;
      if (!faces) dress(bay, room.id, false);
      else if (mood === "ash") {
        frame.makeRotationY(yaw).setPosition(x, 0, z);
        heat?.beam(frame, -0.63 * s, -0.09, 0.22 * s, height + 0.18, 0, 0.33, 0xcc8962);
        heat?.beam(frame, -1.03 * s, 2.61, 0.97 * s, 1.05, 0.04, 0.27, 0xffbe7a, true);
        ember(0.91 * s, 1.11, 0.2, yaw, 6);
        heat?.endCell(x, z);
        bay.carved("planks", 0xf0b480, 0.13, -0.07, 0.14, 1.99, 0.55, 0.87, 0.14, 0.17 * s);
        bay.carved("rocks", 0x908176, -0.49 * s, -0.09, 0.11, 1.15, 0.81, 0.81, 0.16);
        bay.carved("shards", 0xcd9c75, 0.67 * s, -0.03, 0.45, 1.17, 0.13, 0.69, 0.16);
        mark(x, z, 3.2, 2.14, yaw, 0x040302);
      } else if (mood === "verdant") {
        frame.makeRotationY(yaw).setPosition(x, 0, z);
        effects.growth?.buttress(frame, s, height);
        effects.growth?.roots.endCell(x, z);
        effects.growth?.fern(x, z, yaw, index + 3, false);
        bay.carved("roots", 0xc8b58a, 0, -0.12, 0.19, 1.84, 0.97, 0.81);
        bay.carved("lintel", 0xb7c993, 0, 0.54, 0.12, 1.57, 0.41, 0.56, 0.08, 0.39 * s);
        bay.carved("roots", 0xbebb7e, s * 0.37, 0.57, 0.15, 0.89, 1.26, 0.43);
        mark(x, z, 2.9, 1.73, yaw, 0x141207);
      }
      if (faces) bay.finish(floor.site);
      pool(x, z, yaw, faces ? 15 : 7, 1.24);
    }
  }
  return threshold;
}
