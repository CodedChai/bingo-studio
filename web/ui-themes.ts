// App-wide color schemes for the studio chrome. Card themes live in
// theme-options.js and are not affected by these.
export const UI_THEME_KEY = "bingo-studio:ui-theme";

export const uiThemes = Object.freeze([
  { id: "default", name: "Studio", note: "The original warm paper.", dark: false, bg: "#f5f3ed", ink: "#233c35", accent: "#c14f30", accent2: "#285644" },
  { id: "gruvbox-dark", name: "Gruvbox Dark", note: "Retro groove, after dark.", dark: true, bg: "#282828", ink: "#ebdbb2", accent: "#fe8019", accent2: "#b8bb26" },
  { id: "gruvbox-light", name: "Gruvbox Light", note: "Retro groove, daylight.", dark: false, bg: "#fbf1c7", ink: "#3c3836", accent: "#af3a03", accent2: "#79740e" },
  { id: "twilight", name: "Twilight", note: "Classic TextMate dusk.", dark: true, bg: "#141414", ink: "#ececec", accent: "#cda869", accent2: "#8f9d6a" },
  { id: "nord", name: "Nord", note: "Arctic, north-bluish calm.", dark: true, bg: "#2e3440", ink: "#eceff4", accent: "#88c0d0", accent2: "#a3be8c" },
  { id: "dracula", name: "Dracula", note: "Dark with a neon bite.", dark: true, bg: "#282a36", ink: "#f8f8f2", accent: "#ff79c6", accent2: "#50fa7b" },
  { id: "catppuccin-mocha", name: "Catppuccin Mocha", note: "Soothing pastel, dark roast.", dark: true, bg: "#1e1e2e", ink: "#cdd6f4", accent: "#cba6f7", accent2: "#a6e3a1" },
  { id: "catppuccin-latte", name: "Catppuccin Latte", note: "Soothing pastel, light roast.", dark: false, bg: "#eff1f5", ink: "#4c4f69", accent: "#8839ef", accent2: "#1e66f5" },
  { id: "solarized-dark", name: "Solarized Dark", note: "Precision colors, night.", dark: true, bg: "#002b36", ink: "#93a1a1", accent: "#cb4b16", accent2: "#2aa198" },
  { id: "solarized-light", name: "Solarized Light", note: "Precision colors, day.", dark: false, bg: "#fdf6e3", ink: "#586e75", accent: "#cb4b16", accent2: "#268bd2" },
]);

export type UiTheme = (typeof uiThemes)[number];
export function getUiTheme(id: string | null | undefined): UiTheme {
  return uiThemes.find((theme) => theme.id === id) || uiThemes[0];
}

export function readUiTheme(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): string {
  try {
    return getUiTheme(storage?.getItem(UI_THEME_KEY)).id;
  } catch {
    return "default";
  }
}

export function applyUiTheme(
  id: string,
  doc: Document = globalThis.document,
  storage: Pick<Storage, "setItem" | "removeItem"> | undefined = globalThis.localStorage,
): UiTheme {
  const theme = getUiTheme(id);
  if (theme.id === "default") doc.documentElement.removeAttribute("data-ui");
  else doc.documentElement.setAttribute("data-ui", theme.id);
  doc.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.bg);
  try {
    if (theme.id === "default") storage?.removeItem(UI_THEME_KEY);
    else storage?.setItem(UI_THEME_KEY, theme.id);
  } catch {}
  return theme;
}

export function mountUiThemes(doc = document) {
  const dialog = doc.getElementById("ui-theme-dialog") as HTMLDialogElement | null;
  const list = doc.getElementById("ui-theme-options");
  const open = doc.getElementById("ui-theme-open");
  if (!dialog || !list || !open) return;
  for (const theme of uiThemes) {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "ui-theme-choice";
    button.dataset.uiTheme = theme.id;
    const preview = doc.createElement("span");
    preview.className = "ui-theme-preview";
    preview.setAttribute("aria-hidden", "true");
    preview.style.setProperty("--p-bg", theme.bg);
    preview.style.setProperty("--p-ink", theme.ink);
    preview.style.setProperty("--p-accent", theme.accent);
    preview.style.setProperty("--p-accent2", theme.accent2);
    preview.append(doc.createElement("i"), doc.createElement("i"), doc.createElement("i"));
    const copy = doc.createElement("span");
    copy.className = "ui-theme-copy";
    const name = doc.createElement("strong");
    name.textContent = theme.name;
    const note = doc.createElement("small");
    note.textContent = theme.note;
    copy.append(name, note);
    button.append(preview, copy);
    button.addEventListener("click", () => sync(applyUiTheme(theme.id, doc).id));
    list.append(button);
  }
  const sync = (current: string) =>
    list.querySelectorAll<HTMLElement>("[data-ui-theme]").forEach((el) =>
      el.setAttribute("aria-pressed", String(el.dataset.uiTheme === current)),
    );
  sync(readUiTheme());
  open.addEventListener("click", () => {
    sync(readUiTheme());
    dialog.showModal();
    list.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  });
}
