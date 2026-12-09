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
]);
export const artThemeOptions = Object.freeze(themeOptions.filter((t) => t.art));
export function getThemeOption(id) {
  return themeOptions.find((t) => t.id === id) || themeOptions[0];
}
export function placeCardOverlays(layout) {
  if (!layout?.title || !layout?.grid)
    throw new TypeError("A card layout with title and grid boxes is required.");
  const boxes = {};
  for (const key of ["title", "grid"]) {
    const box = layout[key];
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
