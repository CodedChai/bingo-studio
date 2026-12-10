# Bingo Studio theme fonts

The application ships actual subsetted TrueType files in `../fonts/`, fetched on demand.
Both SVG outline generation and optional HTML `FontFace` registration consume
these same bytes. There are no font URLs, CDNs, remote requests or runtime npm
packages. Font parsing is synchronous and cached; exports do not wait for HTML
font loading.

## Provenance and licensing

- **Bingo Sans 600/700** derives from Lato Semibold/Bold.
- **Bingo Display 900** derives from Lato Black.
- **Bingo Arcade italic 900** derives from Lato Black Italic.
  Copyright (c) 2010–2011 Łukasz Dziedzic, licensed under SIL OFL 1.1.
  Full notice and license: [OFL-Lato.txt](OFL-Lato.txt).
- **Bingo Serif 400/700** derives from DejaVu Serif Regular/Bold.
- **Bingo Mono 400** derives from DejaVu Sans Mono Regular.
  Copyright (c) 2003 Bitstream, Inc.; DejaVu changes are public domain.
  Full notice and license: [LICENSE-DejaVu.txt](LICENSE-DejaVu.txt).

All modified font family, typographic family, full, unique, style and PostScript
names are renamed to Bingo families; source copyright and licensing metadata is
retained. Font software retains its original license and is not relicensed as
application code. These are local derivatives, not endorsements by font authors.

`FONT_MANIFEST` records each exact source file, renamed CSS family, style,
weight, decoded byte count, license filename and SHA-256 checksum.

## Reproducible preparation (development only)

Install the Debian `fonts-lato` and `fonts-dejavu-core` source font packages, then:

```
uv run --with fonttools==4.69.1 python scripts/prepare-theme-fonts.py
```

The script reads `/usr/share/fonts/truetype/{lato,dejavu}`, subsets Latin,
Latin Extended, combining marks and common typographic punctuation/symbols,
removes hinting, renames family metadata and fixes timestamps. Generated files
are committed/shipped, so building and running never require Python, FontTools,
uv, system fonts or a package installation. The generator copies the upstream
license notices from the Debian font packages; Debian packaging code is not
bundled.

## Standalone outline parser

`opentype.js` is upstream **opentype.js 1.3.4**, the minified standalone build
from the versioned npm tarball. MIT license: [LICENSE-opentype.txt](LICENSE-opentype.txt).
The only adaptation is a local ESM `exports`/`module` wrapper and removal of the
source map URL. It has no runtime dependencies. To refresh, use `npm pack
opentype.js@1.3.4` in a scratch directory, not `npm install` in this project.

## Unicode limitation

Characters absent from a font subset are not silently replaced or dropped.
An entire affected line is kept as escaped SVG `<text>` with a generic system
fallback family and a deterministic `textLength`. This preserves Unicode and
complex runs (including emoji sequences), but their exact appearance/glyph
availability depends on the rasterizer's installed fallback fonts. Supported
Latin text and all theme chrome are pure SVG outlines and portable. No renderer
can supply arbitrary world-script glyphs without shipping corresponding fonts.
