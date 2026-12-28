# Hierro

Original pixel lettering for Dungeon Escape. Edit the drawings here, then run
the following command from the repo root.

```powershell
uv run --with fonttools --with brotli python typeface/build.py
```

The two Regular cuts go to `.scratch/build/typeface/`. Pass an output
directory as the first argument to compare a second build. Keep the TTFs
there for local use. Copy only `hierro-text.woff2` and `hierro-display.woff2`
into `public/assets/fonts/`. This build uses fontTools 4.69.1 and Brotli 1.2.1.

## Grid and sizes

Each em has 1200 units. Use the tokens in `src/styles/typography.css`.
They round the intended size to whole cells after applying the panel zoom
and the browser's device pixel ratio. The title uses the `ss01` capitals
from `alternates.txt`. Regular and alternate capitals share advances.

| Cut     | Physical pixels per em | Cap height | x-height | Digit advance |
| ------- | ---------------------- | ---------- | -------- | ------------- |
| Text    | 12, 24, 36, …          | 9 cells    | 6 cells  | 5 cells       |
| Display | 24, 48, 72, 96, 120, … | 20 cells   | 14 cells | 11 cells      |

Use `--type-micro`, `--type-small`, `--type-body` and `--type-action` for
Text. Use `--type-label`, `--type-heading` and `--type-title` for Display.
A new zoomed panel needs the scale declarations and its combined zoom in
`--type-zoom`. Keep normal letter spacing and reserve room for accents.
For canvas labels, use the same sizes in backing pixels. Kerning moves
pairs by one cell. Keep digits out of the pair list so timers stay fixed.

## Drawing and coverage

- Each block starts with the character, then its drawing from top to bottom.
  A suffix like `:2` puts the last two rows below the baseline. A filled
  square is `#`. Leave an empty row of dots below raised punctuation for
  each square of clearance. Separate blocks with one blank line.
- `text.txt` and `display.txt` override the common drawings in `signs.txt`.
  `marks.txt` uses the combining character as the key. The builder composes
  accented letters with a blank row above the base and supplies the smaller
  diagonal strokes for Display accents.
- Each cut covers 362 characters including printable ASCII, Latin-1, Latin
  Extended-A and extra UI symbols. Player names accept Unicode beyond that
  repertoire. Keep the name validator independent of the fonts.
