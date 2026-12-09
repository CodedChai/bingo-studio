# Download theme concepts — approval pending

These are visual studies only. No production export renderer, editor theme options, or deployed assets were changed.

- **A — Neon Arcade:** dark indigo, electric violet, pink/lime accents, arcade UI details.
- **B — Manga Club:** warm paper, bold ink panels, screentone texture, vermilion graphic accents.
- **C — After Hours:** plum-to-terracotta gradient, cream tiles, serif poster typography, analog sunset.
- **D — Blueprint:** cobalt/white, acid-yellow sticker, registration details, graphic grid.

`theme-directions.png` is the labeled comparison sheet. Individual PNGs are 1600×1900. `bingo-theme-previews.zip` includes the sheet and four full-size cards. All four use the same 25 fictional example predictions.

Run `python3 make_previews.py` to regenerate. Uses Pillow and local Lato/DejaVu fonts; the preview generator checks every rendered text block against its square bounds. The runtime app currently uses system fonts: matching approved typography in actual browser exports may require bundling licensed font assets or an appropriate rendering change.

Before implementation, get approval of the desired directions and refinements. Preserve custom title/text, grid sizes and free-center behavior in any eventual production theme. Verify actual downloadable images and print output, not just the editor colors. Do not deploy a theme based solely on this concept folder's existence.
