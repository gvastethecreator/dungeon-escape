---
name: creature-sprites-eight
description: Bake eight animated views from a rig or a textured GLB for Dungeon Escape, compare the pixel treatments, pack an Ancient floor and check eyes, foot plants, memory and timing in the game.
---

# Eight views from a creature model

This draft runs in the Dungeon Escape clone. Use Blender in background mode. See the renderer comparison below before considering a viewer that imports only static meshes. Keep the originals and the large masters outside the runtime package.

## Build the ten painted biome atlases

The baker renders the private GLBs listed in `biome_models.RIGS` and uses painted parts with Ancient poses for the remaining creatures. Set `$models` to the private library containing `<biome>/<species>/model.glb`. Before adding a mesh, check the front, both profiles and back together in Cozy. Match the orientation, joints and eye sockets to that specific mesh. Keep the masters out of Git. Use the original front sheets as input and the current Ancient atlas and landmarks as pose masters. Start with Molten, then run the same command for the other names. Append `--preview` for a contact sheet without the pack.

```powershell
$root = '.scratch/painted-enemies'
New-Item -ItemType Directory -Path $root -Force
git archive -o "$root/fronts.tar" 1ab20a09 public/assets/sprites/enemies-v8/biomes 'public/assets/textures/relief/*-enemies.webp'
tar -xf "$root/fronts.tar" -C $root
python -B skill/biome_turns.py "$root/public/assets" "$root/out" molten --models $models
python -B skill/biome_turns.py "$root/public/assets" "$root/out" ash backrooms frost fungal grim iron obsidian sunken verdant --models $models
```

Compare `<biome>-check.png` with the original front. Check a turn in motion before accepting the result. Install the two WebPs under the matching paths in `public/assets` and the matching `<biome>-eyes.json` in `src/world` together. Format the eye files with the project formatter. Keep the 640 × 3520 front strip and its relief pixel-exact. The other columns contain 144 px cells in pose order, seven angles each for six steps, windup and contact. The relief uses half resolution. The game takes the movement and attack timing from `BiomeTurns.ts`.

## Bake the eleven-creature Ancient atlas

Start from the 640 × 3520 drawing for colours and poses, the approved eleven-creature floor for the protected fronts, and both pilot masters for the seven other directions. Run the pilot bake below first when their cropped WebPs and manifests are missing. Use the same Blender and Python environment described below and a fresh output folder. Set `$models` to the local folder containing `<kind>/model.glb` in Y-up, +Z-forward coordinates. Check for an indexed primitive with packed position and UV accessors before reusing this reader.

```powershell
$root = 'B:/sprites8/review'
$models = '../creatures3d'
$nine = 'spider bone-slime ghost ratling husk imp zombie-orc white-eyed-shadow carrion-stalker'.Split(' ')
New-Item -ItemType Directory -Path "$root/approved" -Force
$colour = 'public/assets/sprites/enemies-v8/biomes/ancient-enemies.webp'
$relief = 'public/assets/textures/relief/ancient-enemies.webp'
git archive -o "$root/source.tar" fc3b262 $colour
tar -xf "$root/source.tar" -C $root
$pilots = '.scratch/creature-review'
git archive -o "$root/pilots.tar" 14de764 $colour $relief src/world/ancient-eyes.json
tar -xf "$root/pilots.tar" -C "$root/approved"
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup -t 3 --python-exit-code 1 -P skill/roster_pose.py -- $models $root @nine
python skill/roster.py $root $models grey @nine
```

Stop here and inspect each `outlines.png`. The drawing and new front share the first two rows. Both diagonals follow. Correct any clipping, joined fingers or weak anticipation in 3D. Inspect the wrist and thigh separately. When they overlap in projection, separate them by mesh connectivity below the elbow. A detached claw, moving eye on the back of a head or planted foot stretched into a wrist fails review. Use the species-specific pivots, contact pose, jaw and socket landmarks in `roster_pose.py`. The grey and colour passes use the same triangle positions and camera. Check the first three species in Ancient before extending a new method to the rest.

```powershell
python skill/roster.py $root $models preview @nine
# Review the front attack before the longer eight-view bake.
python skill/roster.py $root $models full @nine
python skill/roster_floor.py $root $pilots $root
# Check budget.json, then install all three files together.
Copy-Item "$root/assets/sprites/enemies-v8/biomes/ancient-enemies.webp" $colour
Copy-Item "$root/assets/textures/relief/ancient-enemies.webp" $relief
Copy-Item "$root/ancient-eyes.json" src/world/ancient-eyes.json
python scripts/generate-enemy-visual-size-catalog.py --runtime-only
foreach ($name in 'carrion','goblin') {
    New-Item -ItemType Directory -Path "$root/$name" -Force
    Copy-Item "$pilots/$name/reference.png" "$root/$name/"
}
python skill/reel.py $root @nine carrion goblin
```

Inspect `attack.png` and `turn.webm` for every new creature. They read the packed WebP and use the installed rectangles. The proof includes the four-pose reference, heading, 12 Hz movement, six poses at 16 Hz, flinch and death. The reference has no side or death images.

## Reproduce the two pilot inputs

Use the two original rigs and their sibling four-view `sheet.png` files. The front, like the seven other views, comes from the rig. The drawing supplies the colour ramp, landmarks and pose targets. Use a new output directory. The input to `--reference` is the **drawn** Ancient sheet, 640 × 3520. The packed texture in the working tree has a different layout.

The verified host used Blender 5.3.1 in background mode, Python 3.13.17, NumPy 2.5.5, SciPy 1.18.1, Pillow 13.0.0 and Numba 0.68.1. The existing `~/.agents/skills/spritesheet-expert/scripts` supplies `sheet`, `composite_with_extrusion`, `frame_bbox`, `alpha_center` and `make_onion`. Keep it read-only. Use FFmpeg with libvpx for the reels. Allow about four minutes per rig on this host and use a separate temporary directory for the pose cache. Check space and the shared heavy job lock first.

```powershell
$root = ".scratch/creature-review"
$src = "$root/reference"
New-Item -ItemType Directory -Path $src
git archive -o "$root/source.tar" fc3b262 public/assets/sprites/enemies-v8/biomes/ancient-enemies.webp public/assets/textures/relief/ancient-enemies.webp
tar -xf "$root/source.tar" -C $src
$ref = "$src/public/assets/sprites/enemies-v8/biomes/ancient-enemies.webp"
python skill/bake.py skill/goblin.json ../creatures3d/goblin/actions.glb "$root/goblin" --reference $ref --scratch "$root/work"
python skill/bake.py skill/carrion.json ../creatures3d/carrion/rig.glb "$root/carrion" --reference $ref --scratch "$root/work"
python skill/study.py $root
$approved = "$root/approved"
New-Item -ItemType Directory -Path $approved
# Use the checkout with the approved eight-view movement, including after a rebase.
git archive -o "$root/approved.tar" fd46f0e public/assets/sprites/enemies-v8/biomes/ancient-enemies.webp public/assets/textures/relief/ancient-enemies.webp
tar -xf "$root/approved.tar" -C $approved
python skill/floor.py $root "$src/public/assets" "$root/assets" --attack-only "$approved/public/assets"
python skill/capacity.py $root
```

Use `--attack-only` to preserve approved artwork when revising the attack and hit reaction. The whole palette would otherwise change when the histogram shifts. Omit the switch when packing a new roster. Keep the normal pose presets and eye markers fixed for a partial update. Compare both decoded atlases and eye lists outside the two clips with the previous revision.

Stop on an error. Use `--blender` to locate a different Blender executable. Each bake emits a grey contact sheet before inking, a 2K painted texture, five state sheets, onion skins, two cropped WebP masters, a manifest, a local viewer, a technique study and a JSON audit. The viewer compares the front with a rotating copy. Keep these intermediate pilot sheets separate from the packed eleven-character output.

## Tune a species

- Copy the matching preset. Set the atlas row, height in pixels per metre, ground line, camera pitch in radians, walking speed and clip durations. Coordinates use metres with Y up and +Z forward.
- In `rig`, bind the root, head and limb chains. Each side lists the arm or front leg first and the hind leg second. Each chain names a proximal joint, elbow or knee, and wrist or ankle. Inspect the bind mesh. Record one pair of eye landmarks in head bind space as positive half-spacing, height and depth. The baker transforms both landmarks and checks occlusion per pose. For asymmetric eyes replace the paired landmark definition before using this recipe.
- Place the lower jaw hinge by height, depth and half-width on the bind mesh. For the first-round comparison only, in `face`, set the original eye midpoint for idle and open mouth, projection scale X and Y, then material radii X and Y. Retune these once for the model and artwork. Never place a separate pair of glowing points in each frame.
- In each `curves` list, row zero gives normalized phase. The following nine rows control lateral displacement, vertical displacement, forward tilt, forward displacement, arm lift, reach, jaw angle, head recoil and torso twist. Keep matching row lengths and end the loops on the first pose. Use metres for displacements, radians for rotations and normalized lift and reach. Use the four source poses for the action extremes. Tune the support leg and the drive before adding secondary motion.
- Set one `claw` row for each of the six attack frames. Each row gives wrist XYZ in metres, XYZ angles in radians and finger spread from zero to one. Check the bind-space wrist cut in `pose.py`. Keep the feet and original costume outside it. The attack uses its own triangle list. Each of the four digits has a local chain of joints and an ivory tip. The other clips keep the original hand.
- Use orthographic projection except at the front during attacks. Set `strikeCamera` per species. Its axis is in 224 × 160 cell pixels. The focus depth and lens distance are in metres. Animate the perspective factor with the six samples. Project vertices and eye landmarks together. Compare black silhouettes first, with the strongest drawn pose beside the new contact. At 200 ms the hand should open towards the player and the mouth should read separately from the teeth. Check both claws, jaw tips, knees and projected soles before accepting a pose.
- `pose.py` uses volume-preserving skinning and two-link IK. Keep the muzzle rigid in head space, pivot the separate lower jaw, and attach accessories in bone space in `details.py`. Retune the bind-space ranges, fingers and teeth for a new skeleton. In `finish.py`, register the four views once against UVs, before moving the mesh. Check the dorsal seam, side wraps, wounds and vest.
- Idle, walk and hit sample at 12 fps. The walk covers 0.975 m or 0.775 m in 500 ms. In play advance by distance travelled. A strike uses six poses over 400 ms. Sample around the 200 ms contact at 16 Hz. The outer two poses hold for 75 ms each and the middle four for 62.5 ms each. The damage clock remains in the simulation.
- For a biome pass that biome's atlas through `--reference`, clone the preset, and register that variant's landmarks and palette. Inspect straps, skull, scars, claws, costume and body proportions first. A different silhouette needs its own approved source. Never recolour a creature into an unrelated variant.
- Render all eight views on these two rigs. Mirroring is valid only if the silhouette, materials, weapon, straps, scars, dominant hand, light, eye positions and motion remain correct. Reverse the horizontal component of the tangent normal and exchange eye indices if using a mirrored pair elsewhere.

## Choose the treatment

Use the same six poses at 1× and 2×. Read `tones.json` in sheet order. Each triple gives distinct opaque RGB colours, covered pixels and the standard deviation of mean RGB. The last value measures global contrast, so inspect teeth and brows separately.

The combined treatment won on these rigs. Rasterize at 3×. Derive normals, rim, occlusion and line masks from depth, surface breaks and mesh parts. Use four light intervals, a selective edge multiplier of 0.56, a 2.1 extra weight for wounds, metal and teeth, linear-light area reduction, 0.38 sharpening and OKLab mapping. The shared palette per species has 112 base colours and up to 20 rare highlights. The 4×4 shadow pattern adds grain when the silhouette moves. The generic converter scattered highlights on the muzzle. Plain area reduction lost the teeth. Show all six alternatives beside the combined result.

## Integrate and verify

Each species has 23 poses in pose-major order with eight headings per pose. Movement occupies poses 0 to 5, attack 6 to 11, hit 12 to 14, death 15 and idle 16 to 22. Reverse the interior idle samples to complete the twelve-frame breath. The first four numbers in each `ancient-eyes.json` record are x, y, width and height in colour pixels. The rest are visible eye pairs in the local 160 × 160 UV space. Use the alpha outline inside that rectangle. Centre horizontally. Scale each side by its stored width and height divided by 112. For a front, divide by its own height. Use `bottom[1 + pose * 8 + view]` from the generated catalogue to preserve the foot anchor. Index zero calibrates the idle pose. Keep body metres unchanged. Relief is half size in each dimension. No mipmaps.

Enforce 8,000,000 download bytes including the formatted frame table and 96,000,000 resident bytes. A single 4096 × 4096 colour atlas and half-size relief occupy 83,886,080 bytes. Keep Goblin and Carrion fronts at 160 pixels and every other view at 112 before trimming. Preserve every approved front exactly, except the material corrections to Husk and White-Eyed Shadow. Derive all turns from the full masters. Keep the same pixel scale even when removing transparent rows. Retain the full height for shotgun fragments. Sort by height and use even shelf coordinates for the half-size relief.

Verify all 2,024 cells for overlap and transparent borders and compare every pupil to the projected head in the source pose. Check the sides of Ratling’s tail, the incisors, the Imp’s face, Ghost’s wrists, the Orc’s knuckles and the far Stalker claw. Review the Orc and Shadow first at 1.5, 2.5 and 4 m, both front diagonals and both profiles with the torch on and off. For Shadow, check the inner thigh bevel in the attack. A shaft reflection can look like a duplicate eye even with correct pupil coordinates. Keep its relief matte and its light response on the shared material. Check the dull violet hood, leather and dark cloth of Husk separately from the shared bone palette.

Run the affected presentation, roster and world tests and the project gate. In Ancient inspect walking past, retreat, pursuit, attack, freeze, the light on the coat, shadows, trails and the shotgun cut. Confirm no eye glow behind the head. Check the front attack at 1.5, 2.5 and 4 m with the torch on and off. Review at 4 and 8 m under torchlight, shadow and cold light. Compare short alternating 60-actor batches against the reference on both renderers. Record adapter, lights, program count and frame-time distributions. Distinguish a staged diagnostic run from free play.

## Reproducing the renderer comparison

The `probe_*.py` scripts are independent diagnostics. In Blender run `-b --factory-startup -t 4 --python-exit-code 1 -P skill/probe_blender.py -- DIR` with the original actions file copied to `DIR/goblin.glb`. It creates the six-part control, imports both rigs, evaluates the supplied clips and writes EXR passes and static GLBs. For a model change, confirm that different poses have different GLB hashes.

Probe both original GLBs first. Inspect the headless Bloodshot viewer's state and compare the Sculta GLB round trip for skins, attributes and animations. For the frozen pose test run `probe_sculta.py` from DIR with the verified release in `sculta/sculta.exe`. Run `probe_bloodshot.py` in a private WSL folder containing `cli/bloodshot`, its local libraries and the frozen inputs. Collect the PNGs and timings in DIR. Run `python skill/probe_review.py DIR` from the clone with OpenEXR 3.5.5 and an existing `.scratch/proof` directory. Inspect normal, depth and transparency separately. A viewer screenshot includes the viewer chrome. It cannot certify a usable sprite render.
