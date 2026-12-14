export const themeOptions = Object.freeze([
  {
    id: "ink",
    name: "Forest",
    description: "Warm paper, evergreen ink.",
    color: "#285644",
    art: false,
  },
  {
    id: "sea",
    name: "Ocean",
    description: "Cool paper, deep blue ink.",
    color: "#6392ab",
    art: false,
  },
  {
    id: "rose",
    name: "Rose",
    description: "Soft blush, berry ink.",
    color: "#b26c7f",
    art: false,
  },
  {
    id: "neon",
    name: "Neon Arcade",
    description: "Electric glow. Arcade energy.",
    color: "#7763ff",
    art: true,
    thumbnail: "./theme-thumbnails/neon.webp",
  },
  {
    id: "manga",
    name: "Manga Club",
    description: "Bold ink. A little main-character energy.",
    color: "#ef4b3b",
    art: true,
    thumbnail: "./theme-thumbnails/manga.webp",
  },
  {
    id: "afterhours",
    name: "After Hours",
    description: "Analog warmth. Cinematic type.",
    color: "#9b4a55",
    art: true,
    thumbnail: "./theme-thumbnails/afterhours.webp",
  },
  {
    id: "blueprint",
    name: "Blueprint",
    description: "Cobalt blue. Very specific predictions.",
    color: "#2449d8",
    art: true,
    thumbnail: "./theme-thumbnails/blueprint.webp",
  },
  {
    id: "bubblegum",
    name: "Bubblegum Pop",
    description: "Polka dots. Sticker energy.",
    color: "#ff5fa2",
    art: true,
    thumbnail: "./theme-thumbnails/bubblegum.webp",
  },
  {
    id: "space",
    name: "Space Cadet",
    description: "Nebula glow. Launch-day nerves.",
    color: "#2a1768",
    art: true,
    thumbnail: "./theme-thumbnails/space.webp",
  },
  {
    id: "diner",
    name: "Jukebox Diner",
    description: "Checkerboard. Order up.",
    color: "#d62839",
    art: true,
    thumbnail: "./theme-thumbnails/diner.webp",
  },
  {
    id: "pixel",
    name: "Pixel Quest",
    description: "8-bit sky. Press start.",
    color: "#4fb3ff",
    art: true,
    thumbnail: "./theme-thumbnails/pixel.webp",
  },
  {
    id: "beach",
    name: "Beach Day",
    description: "Sun, surf, and sand.",
    color: "#4cc9ea",
    art: true,
    thumbnail: "./theme-thumbnails/beach.webp",
  },
  {
    id: "spooky",
    name: "Spooky Season",
    description: "Moonlit and a little haunted.",
    color: "#ff8a1f",
    art: true,
    thumbnail: "./theme-thumbnails/spooky.webp",
  },
  {
    id: "western",
    name: "Wild West",
    description: "Wanted: bold predictions.",
    color: "#a3281a",
    art: true,
    thumbnail: "./theme-thumbnails/western.webp",
  },
  {
    id: "sweater",
    name: "Cozy Sweater",
    description: "Knit, tinsel, and gift tags.",
    color: "#c8323c",
    art: true,
    thumbnail: "./theme-thumbnails/sweater.webp",
  },
  {
    id: "torii",
    name: "Torii Twilight",
    description: "Shrine gate. Sunset over Fuji.",
    color: "#d6342c",
    art: true,
    thumbnail: "./theme-thumbnails/torii.webp",
  },
  {
    id: "deepsea",
    name: "Deep Sea Dive",
    description: "Portholes, bubbles, jellyfish.",
    color: "#0a4f7f",
    art: true,
    thumbnail: "./theme-thumbnails/deepsea.webp",
  },
  {
    id: "crayon",
    name: "Crayon Doodle",
    description: "Wobbly lines. Bright crayons.",
    color: "#2b6fd6",
    art: true,
    thumbnail: "./theme-thumbnails/crayon.webp",
  },
  {
    id: "casino",
    name: "High Roller",
    description: "Felt, chips, and playing cards.",
    color: "#14633d",
    art: true,
    thumbnail: "./theme-thumbnails/casino.webp",
  },
]);
export const artThemeOptions = Object.freeze(themeOptions.filter((t) => t.art));
export function getThemeOption(id: string) {
  return themeOptions.find((t) => t.id === id) || themeOptions[0];
}
type Box = { x: number; y: number; width: number; height: number };
type OverlayBox = { left: string; top: string; width: string; height: string };
export function placeCardOverlays(layout: { title?: Box; grid?: Box } | null | undefined): Record<"title" | "grid", OverlayBox> {
  if (!layout?.title || !layout?.grid)
    throw new TypeError("A card layout with title and grid boxes is required.");
  const boxes = {} as Record<"title" | "grid", OverlayBox>;
  for (const key of ["title", "grid"] as const) {
    const box = layout[key] as Box;
    if (
      ![box.x, box.y, box.width, box.height].every(Number.isFinite) ||
      box.width <= 0 ||
      box.height <= 0
    )
      throw new TypeError(
        "Card layout coordinates must be finite and nonempty.",
      );
    boxes[key] = {
      left: `${(box.x / 1600) * 100}%`,
      top: `${(box.y / 1900) * 100}%`,
      width: `${(box.width / 1600) * 100}%`,
      height: `${(box.height / 1900) * 100}%`,
    };
  }
  return boxes;
}
