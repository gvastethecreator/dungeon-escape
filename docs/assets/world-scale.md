# World scale

Use metres, Y up. A tile spans 2.40 m and the ceiling sits at 4.40 m. Fit a standing 1.75 m figure through the door with a raised torch. The nominal eye reference is 1.62 m. The controller subtracts 0.08 m at the floor, so normalise soles against that same support plane for contact.

## Ancient reference

The baseline is the playable package at 12e025a. Wall and ceiling art dimensions below describe the unscaled atlas pieces. Dimensions are width × height × depth, before yaw. Measure transformed mesh vertices, including instances, with the chest closed. Apply the chest placement matrix before measuring. Omit halos, particles and lights. The handheld rig uses camera space. The floor stand and chest mount are separate from the weapon.

| Piece                                     | Baseline                         | Target                                    | Reason                                                         |
| ----------------------------------------- | -------------------------------- | ----------------------------------------- | -------------------------------------------------------------- |
| Player, eyes, tile, wall                  | 1.75, 1.62, 2.40, 4.40           | Same                                      | Reference                                                      |
| Door clear opening                        | 2.13 × 2.35                      | Same                                      | 60 cm above player for torch                                   |
| Gate and eye                              | 3.79 × 3.93 overall, eye at 1.56 | Keep gate. Lens 0.42 × 0.26, seal Ø0.90   | Meet standing gaze. Side eyes 0.25–0.42 wide in flush recesses |
| Key pedestal                              | Ø1.25 × 0.52                     | Ø0.76 × 0.52                              | Keep the seal inside the rim                                   |
| Four keys                                 | 0.60–0.64 long                   | Same, centre 1.39                         | Route markers above furniture                                  |
| Powers, curses, flasks, map and hourglass | 0.28–0.41 longest                | 0.32 longest, ±0.01 on floor and in chest | One readable size, half a key                                  |
| Shotgun                                   | Floor 1.22, chest 1.83           | 1.08 long in both. Keep hand rig          | Match both pickups                                             |
| Closed chest                              | 0.88 × 0.76 × 0.64               | 0.75 × 0.64 × 0.54                        | Below table, above seat                                        |
| Barrel, crate                             | Ø0.80 × 0.91, 1.05 × 0.84 × 0.89 | Keep barrel. Crate 0.84 × 0.67 × 0.71     | Waist and knee references                                      |
| Bench, chair, table, altar                | 0.50 seat, 1.13 back, 0.77, 0.76 | 0.46 seat, 1.04 back, 0.77, 0.76          | Space for legs                                                 |
| Shelf, cabinet, lectern, reliquary        | 2.48, 2.16, 1.52, 2.50 high      | 2.03, 2.05, 1.23, 2.05                    | Reachable shelves and reading height                           |
| Coffin, high chair, weapon rack           | 2.38 long, 1.91, 2.04            | 2.05 long, 1.72, 2.04                     | Body and door clearance                                        |
| Torch, brazier, fire                      | 1.01 mounted, 1.18, 0.47 high    | Keep torch and fire, brazier 0.94         | Below eyes                                                     |
| Tools, pulley, suspended weights          | 1.02 wide, 0.85 high, 1.26 high  | Keep. Leave 2.35 clear over walking lines | Read against masonry                                           |

## Visible creatures

The reference is the first movement frame at the material cutoff of 0.14 alpha. Multiply its visible pixel bounds by the billboard edge divided by 160. A billboard has zero geometric depth. Its collision footprint excludes limbs and wings. Choose one visible height per kind across all twelve biomes. Keep the aspect of each local drawing. The eye column uses the first visible iris marker above the floor.

| Creature          | Ancient width × height | Feet | Eyes | Height range across maps | Target height | Reference                        |
| ----------------- | ---------------------- | ---- | ---- | ------------------------ | ------------- | -------------------------------- |
| carrion           | 1.02 × 0.94            | 0.02 | 0.48 | 0.75–1.25                | 0.86          | Below the barrel rim             |
| goblin            | 1.08 × 1.43            | 0.02 | 1.20 | 1.10–1.87                | 1.42          | Below standing eyes              |
| ghost             | 1.26 × 1.95            | 0.24 | 2.00 | 1.95–2.38                | 1.84          | Floats above a human silhouette  |
| ratling           | 1.03 × 1.16            | 0.02 | 0.89 | 0.65–1.37                | 0.90          | Barrel height                    |
| husk              | 0.95 × 1.85            | 0.02 | 1.70 | 1.57–2.20                | 1.78          | Adult peer                       |
| imp               | 1.09 × 1.05            | 2.97 | 3.49 | 0.53–1.83                | 1.05          | Overhead until a dive            |
| zombie-orc        | 1.64 × 2.16            | 0.02 | 1.95 | 2.08–2.61                | 2.18          | Just clears the lintel           |
| spider            | 1.17 × 0.79            | 0.02 | 0.29 | 0.44–1.57                | 0.68          | Below the table                  |
| bone-slime        | 1.34 × 0.90            | 0.02 | 0.54 | 0.53–0.96                | 0.80          | Under the lid line of the barrel |
| white-eyed-shadow | 0.69 × 1.88            | 0.02 | 1.71 | 1.88–2.45                | 1.88          | Taller than a human              |
| carrion-stalker   | 1.05 × 1.04            | 0.02 | 0.52 | 0.54–1.34                | 1.10          | Below a lectern                  |

Use the current pose when judging jumps. The visible top can rise during a pounce or attack. A grounded spider and one in the air have different clearance. Keep a five-centimetre margin in the player’s favour.

## Crossing a stationary creature

With the default controller, time the approach so the feet clear the near edge of the body. These are the least demanding successful approaches in the reference run. A later arrival, a moving target or a raised attack can require a higher jump or a detour. The wall plus air technique uses the remaining air jump after the wall kick.

| Kind                                 | 30 fps        | 60 fps        | 144 fps       |
| ------------------------------------ | ------------- | ------------- | ------------- |
| Spider, bone slime, carrion, ratling | Single        | Single        | Single        |
| Carrion stalker, goblin, husk        | Double        | Double        | Double        |
| White-eyed shadow                    | Wall          | Double        | Double        |
| Ghost                                | Wall plus air | Wall          | Wall          |
| Zombie orc                           | Wall plus air | Wall plus air | Wall plus air |
| Imp on the ceiling                   | Walk under    | Walk under    | Walk under    |

Once above a body, the player can cross its footprint without catching on the way down. Landing moves the player off a heavier body or pushes a light one aside. Attacks still require vertical overlap. The imp dives to attack. Horizontal strike ranges, run speeds and push resistance are unchanged. Feet reserve a radius of 0.20–0.32 m against scenery. Shared routes allow 0.32 m so a large creature can follow them. The shotgun targets the visible centre and uses the body height without transparent padding. Phoenix vulnerability stays tied to the roster of each biome.

## Updating the measurements

Set the visible height in `EnemyArchetypes.ts`. After replacing a shipped atlas, run `python scripts/generate-enemy-visual-size-catalog.py --runtime-only` and review the generated measurements for all four movement and four attack poses. Add `--check` to compare the catalogue with the shipping WebP files. Keep the feet of each pose on the idle anchor.

Measure furniture after baking every local instance into the room batches. The Ancient pillar measures 0.96 × 2.73 × 0.96 m. A unit cylinder at the origin instead of the two decorative collars produces a 2 m wide column that extends below the floor.
