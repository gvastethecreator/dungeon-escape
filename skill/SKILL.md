---
name: creature-sprites-eight
description: Bake and inspect eight directional creature sprites for Dungeon Escape from an existing rigged GLB and the approved drawn atlas. Use for an offline pilot and compare 12 and 16 fps before deciding whether to integrate.
---

# Eight views from a rigged creature

Draft for Dungeon Escape. Keep outputs outside the runtime package. The two presets cover a Mixamo biped and a four-legged SmartRig. A successful bake proves that the atlas can be read back. It cannot decide whether the character belongs in the game.

## Inputs and setup

Use the game clone as working directory. Provide a GLB with one skinned mesh, one armature, UVs and an embedded base colour texture. Read the species' two adjacent rows in the 640 × 3520 reference atlas. Each row has four 160 px cells. Record provenance and keep the original files intact. Verify that the left and right sides, camera, scale, contacts, mouth and striking hand match the accepted drawing before animating.

The verified host used Blender 5.3.1 in background mode, Python 3.13.17, NumPy 2.5.5, SciPy 1.18.1, Pillow 13.0.0 and Numba 0.68.1. The existing `~/.agents/skills/spritesheet-expert/scripts` supplies `sheet`, `composite_with_extrusion`, `frame_bbox`, `alpha_center` and `make_onion`. Keep it read-only. The colour conversion here uses a fixed per-species ramp sampled from the game and a projected facial material. A generic reduction of each frame would change that ramp. Set aside a private empty scratch directory on a volume with room for the pose cache. Use a fresh destination per revision.

## Bake

Run one command per species. Use a new path after `--scratch`. The baker creates it. Adjust the input paths if the model archive moves. Pass `--blender` for a different Blender binary.

```powershell
python skill/bake.py skill/goblin.json ../creatures3d/goblin/actions.glb .scratch/proof/goblin --scratch B:/sprites8-job
python skill/bake.py skill/carrion.json ../creatures3d/carrion/rig.glb .scratch/proof/carrion --scratch B:/sprites8-job
```

The baker imports the rig and clears animation tracks. It solves the limbs from the preset, then lets Blender apply the weights. It renders the evaluated triangles in orthographic projection at three samples per pixel axis. The skinning and the mouth hinge operate in 3D. The face uses the approved drawing as a texture on the moving head. The depth buffer chooses the visible surface. A fixed palette, recessed lines and lit edges finish the sprite. Raw vertex arrays are temporary.

For each rate, inspect the local `turn.html` in the output directory. It embeds the atlas, shows the fixed front and the selected direction, and supports pause, rotation and action selection. The optional comparison uses FFmpeg with VP9 and Windows Segoe UI. Run `python skill/reel.py .scratch/proof/goblin` or substitute the Carrion output. The two six-second silent films show frame sampling and the eight poses in isolation. The distance board approximates a 336 px high render at 70° vertical field of view. Its last columns correspond to 4 m and 8 m. This is an offline visual check.

## Tune a species

- Copy the matching preset. Set the atlas row, height in pixels per metre, ground line, camera pitch in radians, walking speed and clip durations. Coordinates use metres with Y up and +Z forward.
- In `rig`, bind the root, head and limb chains. Each side lists the arm or front leg first and the hind leg second. Each chain names a proximal joint, elbow or knee, and wrist or ankle. Inspect the bind mesh. Record one pair of eye landmarks in head bind space as positive half-spacing, height and depth. The baker transforms both landmarks and checks occlusion per pose. For asymmetric eyes replace the paired landmark definition before using this recipe.
- Place the lower jaw hinge by height, depth and half-width on the bind mesh. In `face`, set the original eye midpoint for idle and open mouth, projection scale X and Y, then material radii X and Y. Retune these once for the model and artwork. Never place a separate pair of glowing points in each frame.
- In each `curves` list, row zero gives normalized phase. The following nine rows control lateral displacement, vertical displacement, forward tilt, forward displacement, arm lift, reach, jaw angle, head recoil and torso twist. Keep matching row lengths and end the loops on the first pose. Use metres for displacements, radians for rotations and normalized lift and reach. Use the four source poses for the action extremes. Tune the support leg and the drive before adding secondary motion.
- The move cycle lasts 500 ms. The attack lasts 400 ms, with contact at 200 ms. Select the first half of the samples before contact and the rest from contact onward. In the 12 fps preset that means two frames before and three from contact. The 16 fps preset uses three on either side. Use the game's pulse for phase. Never change damage timing to suit the bake.
- For a biome pass that biome's atlas through `--reference`, clone the preset, and register that variant's landmarks and palette. Inspect straps, skull, scars, claws, costume and body proportions first. A different silhouette needs its own approved source. Never recolour a creature into an unrelated variant.
- Render all eight views on these two rigs. Mirroring is valid only if the silhouette, materials, weapon, straps, scars, dominant hand, light, eye positions and motion remain correct. Reverse the horizontal component of the tangent normal and exchange eye indices if using a mirrored pair elsewhere.

## Output and acceptance

Each rate has a lossless colour WebP, a full-resolution relief WebP with normal XYZ in RGB and camera depth in A, and `atlas.json`. This is a study of geometry. The game's existing half-size relief uses a different height convention. Compare the two in the target lighting before choosing a runtime encoding.

The logical canvas is 224 × 160, retaining the centre of the original 160 px square and adding 32 px at each side for the reaching hand. The pivot is in logical pixels from the top left. Every key is `action-index-view`. View 0 is the front, 2 and 6 are profiles and 4 is the back. A positive step moves the camera 45° toward +X. Copy the atlas `rect` at `origin` on the logical canvas. Preserve the same pivot for eyes, motion trails and cut pieces. Avoid filtering across the two-pixel gutters.

1. Read `audit.json`. Check hashes, native dimensions, decoded rectangles, alpha, positive margin, view-specific eye counts and actual displacement of the same planted sole vertices. Small joint target error alone does not guarantee skin contact.
2. Review each action's contact sheet and onion overlay. Check weight transfer on both diagonals, the contact at 200 ms, mouth shape, and the wrist from the side. Compare each front frame to the reference at native size, then play through the loops. Read `motion.json` as a measure of changing silhouettes, never as an aesthetic score.
3. Compare release-sized bytes and texture memory for the complete floor. Count both textures and the atlas shared by the other creatures. Test the same frames in a second directory and compare hashes before claiming repeatability.
4. Stop before integration if the frontal artwork loses clarity or threat. Preserve the comparison and the exact candidate. Only after approval evaluate camera-relative orientation with hysteresis, gaze and occlusion, trails, breakup, both rendering paths, program warm-up and frame time in the real game.

## Reproducing the renderer comparison

The `probe_*.py` scripts are independent diagnostics. In Blender run `-b --factory-startup -t 4 --python-exit-code 1 -P skill/probe_blender.py -- DIR` with the original actions file copied to `DIR/goblin.glb`. It creates the six-part control, imports both rigs, evaluates the supplied clips and writes EXR passes and static GLBs. For a model change, confirm that different poses have different GLB hashes.

Probe both original GLBs first. Inspect the headless Bloodshot viewer's state and compare the Sculta GLB round trip for skins, attributes and animations. For the frozen pose test run `probe_sculta.py` from DIR with the verified release in `sculta/sculta.exe`. Run `probe_bloodshot.py` in a private WSL folder containing `cli/bloodshot`, its local libraries and the frozen inputs. Collect the PNGs and timings in DIR. Run `python skill/probe_review.py DIR` from the clone with OpenEXR 3.5.5 and an existing `.scratch/proof` directory. Inspect normal, depth and transparency separately. A viewer screenshot includes the viewer chrome. It cannot certify a usable sprite render.
