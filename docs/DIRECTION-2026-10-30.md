# Archived combat design from October 2026

> Superseded on December 25, 2026. See [Play](../README.md#play) for the current escape rules.

Dungeon Escape is a boomer shooter that you play as an escape. You enter a seeded dungeon,
fight through rooms with fists, boots and whatever the chests give you, bind four stones,
and reach the portal before the dungeon buries you.

## Core loop

1. **Enter a floor.** The map gives each room a beat. Skirmish rooms hold a short fight. Arena rooms
   run a set piece in waves and pay a weapon and 30 health. Treasure rooms hold one or two enemies.
   Safe rooms are quiet. The first arenas teach: goblins, then an imp, then a charger.
2. **Brawl forward.** Punch, kick and swing. Every hit flings the enemy back. A body that hits a
   wall takes extra damage.
3. **Loot chests.** The first enemy that you beat with bare hands drops a weapon. Each chest hands
   out the next weapon, then refills the emptiest gun.
4. **Bind the stones.** Each stone springs an ambush, fills rooms behind you again and unlocks
   harder enemies.
5. **Escape.** The fourth stone opens the portal and starts the cave-in clock: 75 seconds, plus 30
   for each floor still between you and the portal. Enemies frenzy while the dungeon rumbles. Packs
   block the way and chase, guards hold the portal and rocks fall where a shadow shows. When the
   clock hits zero, the ceiling hits for 10 every second until you leave or die.

## Pillars

1. **You are never unarmed.** Fists (left click, hold to chain) and a kick (right click or V) always
   work. Weapons add reach and power. They never gate survival. An empty gun drops back
   to your best blade, or to fists if you have none. The left hand carries the torch and the right
   hand carries the weapon.
2. **Every hit moves the enemy.** Knockback, a launch arc, a white hit flash, a short freeze frame,
   a camera jolt and an impact sound fire on every connect. Wall slams are a reward for aiming the
   fling. The kick is the crowd-control tool: it sends two enemies flying.
3. **Fast, readable movement.** The base run is 5.4 m/s and the sprint is 7.1 m/s. Strafing stays at
   full speed. Enemies telegraph with a windup of 0.38 s or more, and in melee they take turns. A
   hit cancels the windup, so aggression is the best defense. Imps throw slow bolts: sidestep them
   or hit them back. Zombie orcs charge in a marked line: step aside and punish the stun.
4. **Pressure builds toward the exit.** Danger rises with each stone, each cleared arena and each
   door from the entrance. It never starts high. Fights follow a curve of tension, peak and rest. A
   cleared set piece gives 8 quiet seconds. After 10 seconds without a fight, two hunters come for
   you. A slow refill keeps visited rooms alive. Only the escape has a clock, so exploring stays
   free and the last run to the portal is a sprint. Weapons, rounds and the clock survive a save and
   resume. A cleared arena stays cleared.
5. **One hand-made look.** Viewmodels are pixel-art strips in the same dark-fantasy style as the
   enemies. They are built from Cozy Studio sheets with `scripts/build-weapon-viewmodels.py`.

## Arsenal

| Slot | Weapon        | Role                                    |
| ---- | ------------- | --------------------------------------- |
| 1    | Fists         | Fast alternating jabs and crosses       |
| -    | Kick          | Big knockback, hits two, own cooldown   |
| 2    | Cleaver       | Fast, single target                     |
| 3    | Bastard sword | Wide sweep, up to four targets          |
| 4    | War mace      | Slow, heavy launch, up to three targets |
| 5    | Hand cannon   | 8 rounds, long-range heavy hit          |
| 6    | Crossbow      | 12 bolts, pierces three                 |
| 7    | Shotgun       | Existing pump shotgun, one-shot blast   |

## Pace and feel values

`src/game/PaceTuning.ts` holds every value for the pace (`PACE`) and the feel (`FEEL`). Weapon
timing is in `src/game/Arsenal.ts`.

## Next steps

- Record real sound effects to replace the synthesized combat and rumble sounds.
