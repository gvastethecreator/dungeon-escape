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

- The em has 1200 units. Both cuts use a 12-cell grid for spacing. A digit
  advances 6 cells in Text and 7 in Display. Kerning values are whole cells.
- Use Hierro Text at 12 or 24 CSS px. Each drawn cell spans 100 units.
- Use Hierro Display at 36, 48, 60 or 72 CSS px. Each cell splits into
  four 50-unit squares for the carved ends. Multiples of 24 px land exactly
  on the pixel grid at 100% zoom, device scale 1 and integer origins.
  At 36 and 60 px, TrueType instructions snap those edges to whole pixels
  on renderers that support hinting. Other renderers can smooth the edges.
  Fractional tracking and transforms can also soften the result.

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
