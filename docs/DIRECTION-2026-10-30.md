# Direction: brawl your way out

Dungeon Escape is a boomer shooter that you play as an escape. You enter a seeded dungeon,
fight through rooms with fists, boots and whatever the chests give you, bind four stones,
and reach the portal before the dungeon buries you.

## Core loop

1. **Enter a floor.** Rooms start with packs of two or three enemies. One room in three is quiet.
2. **Brawl forward.** Punch, kick and swing. Every hit flings the enemy back. A body that hits a
   wall takes extra damage.
3. **Loot chests.** Each chest hands out the next weapon, then refills the emptiest gun.
4. **Bind the stones.** Each stone adds a reinforcement wave and unlocks harder enemies.
5. **Escape.** The fourth stone opens the portal. The wave clock keeps adding enemies until you
   leave.

## Pillars

1. **You are never unarmed.** Fists (left click, hold to chain) and a kick (right click or V)
   always work. Weapons add reach and power. They never gate survival. Empty guns drop back to
   fists automatically.
2. **Every hit moves the enemy.** Knockback, a launch arc, a white hit flash, a short freeze
   frame, a camera jolt and an impact sound fire on every connect. Wall slams are a reward for
   aiming the fling. The kick is the crowd-control tool: it sends two enemies flying.
3. **Fast, readable movement.** The base run is 5.4 m/s and the sprint is 7.1 m/s. Strafing stays
   at full speed. Enemies telegraph with a windup, and a hit cancels that windup, so aggression
   is the best defense.
4. **Pressure comes from numbers, not from timers.** The dungeon refills about one enemy per room
   every 25 seconds. Bound stones raise that number. You escape by pushing through, not by
   waiting.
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

## Next steps

- Save chest weapons in the run save. Today a resume keeps only fists and the shotgun.
- Add enemy ranged attackers so that the guns have targets that do not walk into melee range.
- Add a final escape surge after the portal opens: faster waves and a collapse timer.
- Record real sound effects to replace the synthesized combat sounds.
