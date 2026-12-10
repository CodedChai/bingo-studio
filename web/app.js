import {
  emptyDraft,
  parseDraft,
  shuffleCells,
  importList,
  cardSVG,
  getCardLayout,
  withSiteCredit,
} from "./core.js";
import {
  countFilled,
  hasContent,
  changeGrid,
  exportFilename,
  importStats,
  limitText,
} from "./editor.js";
import { getThemeOption, placeCardOverlays, themeOptions } from "./theme-options.js";
import { loadThemeFonts, ensureThemeFonts, onThemeFontsChange, prefetchThemeFonts } from "./theme-fonts.js";
import { RoomEditorIsolation, patchRoomFields } from "./room-editor.js";
import { EditHistory } from "./edit-history.js";
import { createSolo, toggleSolo, readSolo } from "./solo-play.js";
import { markedCardSVG } from "./room-art.js";
import { readCardLink } from "./card-link.js";
import { mountRooms } from "./rooms.js";
import { mountSavedCards } from "./saved-cards-ui.js";
import { mountUIMotion } from "./ui-motion.js";
import { mountDialogViewport } from "./dialog-viewport.js";
import { mountUiThemes } from "./ui-themes.js";
const $ = (s) => document.querySelector(s);
const key = "bingo-studio.draft.v1";

let state = emptyDraft(),
  storageOK = true,
  toastTimer,
  saveTimer,
  previewTimer,
  previewStamp,
  pendingAction,
  cellIndex = 0,
  roomHooks = null,
  readyImage = null;
const history = new EditHistory();
mountDialogViewport();
mountUiThemes();
loadThemeFonts(); // before the first render, so CSS faces register as they arrive
const uiMotion = mountUIMotion();
try {
  const raw = localStorage.getItem(key);
  if (raw) state = parseDraft(raw);
} catch {
  storageOK = false;
}
history.reset(state);
const grid = $("#grid"),
  title = $("#card-title"),
  measure = document.createElement("canvas").getContext("2d");
const mobile = matchMedia("(max-width: 740px)");
const isolation = new RoomEditorIsolation({
  read: () => ({ draft: state, history: history.export() }),
  write: value => { state = value.draft; history.restore(value.history); },
  persist: draft => localStorage.setItem(key, JSON.stringify(draft)),
});
const soloKey = "bingo-studio.solo.v1";
let solo = null, soloActive = false, soloUnreadable = false, soloSaved = true, soloEditorBackup = null;
try {
  const raw = localStorage.getItem(soloKey);
  if (raw !== null) { const loaded = readSolo(raw); solo = loaded.card; if (loaded.active) { soloEditorBackup = {draft: structuredClone(state), history: history.export()}; state = structuredClone(solo.draft); soloActive = true; } }
} catch { soloUnreadable = true; soloSaved = false; }
function persistSolo() {
  if (soloUnreadable) { soloSaved = false; return false; }
  try { localStorage.setItem(soloKey, JSON.stringify({version:1,active:soloActive,card:solo})); soloSaved = true; }
  catch { soloSaved = false; }
  return soloSaved;
}
function soloRefresh() {
  document.body.classList.toggle('solo-playing', soloActive && !roomHooks);
  $('#solo-panel').hidden = !soloActive || !!roomHooks;
  $('#play-solo').hidden = soloActive || !!roomHooks;
  const sameCard = !!solo && JSON.stringify(solo.draft) === JSON.stringify(parseDraft(state));
  $('#play-solo').textContent = sameCard ? 'Resume solo' : 'Play solo';
  $('#resume-solo').hidden = soloActive || !!roomHooks || !solo || sameCard;
  if (soloActive && solo) {
    const count=solo.marks.filter(Boolean).length, lines=solo.winningLines.length;
    $('#solo-progress').textContent = `${count} marked · ${lines} completed ${lines===1?'line':'lines'}${lines?' · Bingo!':''}`;
    $('#solo-storage').textContent = !soloSaved ? 'Not saved on this device; storage is unavailable.' : 'Saved on this device';
  }
}
function leaveSolo() { if (!soloActive) return; soloActive=false; const saved=persistSolo(); state=soloEditorBackup.draft; history.restore(soloEditorBackup.history); soloEditorBackup=null; previewStamp=null; render(); if (!saved) $('#save-status').textContent='Solo state could not be saved; reload might resume play.'; }
function enterSolo() {
  clearTimeout(saveTimer);
  try { isolation.persist(state); storageOK=true; $('#save-status').textContent='Saved only on this device'; } catch { storageOK=false; $('#save-status').textContent='Storage unavailable; export before leaving'; }
  soloEditorBackup={draft:structuredClone(state), history:history.export()};
  state=structuredClone(solo.draft); soloActive=true; persistSolo(); previewStamp=null; render(); focusSolo();
}
function focusSolo() { grid.querySelector('.room-mark-button:not(:disabled)')?.focus({preventScroll:true}); }
const canEdit = () => !soloActive && (!roomHooks || roomHooks.policy.editable);
function currentSVG(prefix) {
  return roomHooks ? markedCardSVG({ ...roomHooks.card, draft: state }, { prefix }) : soloActive ? markedCardSVG(solo, { prefix }) : cardSVG(state);
}
function updateRoomControls() {
  const editable = canEdit();
  title.readOnly = !editable;
  title.tabIndex = editable ? 0 : -1;
  grid.querySelectorAll('textarea').forEach(input => { input.readOnly = !editable; input.tabIndex = editable ? 0 : -1; });
  for (const id of ['paste-open','shuffle','undo','redo']) {
    if (!editable) $('#' + id).disabled = true;
    else if (id === 'paste-open') $('#' + id).disabled = false;
  }
  $('#example').disabled = !!roomHooks || soloActive;
  $('#new-card').disabled = !!roomHooks || soloActive;
  document.querySelectorAll('[data-size]').forEach(button => button.disabled = !!roomHooks || soloActive);
  $('#free-center').disabled = !!roomHooks || soloActive || state.size === 4;
  $('#theme-open').disabled = soloActive || (!!roomHooks && !roomHooks.policy.themeAllowed);
  document.querySelectorAll('[data-theme]').forEach(button => button.disabled = soloActive || (!!roomHooks && !roomHooks.policy.themeAllowed));
  $('#card').classList.toggle('room-locked', !editable);
  $('#cell-input').readOnly = !editable;
  if (!editable) for (const id of ['cell-dialog','paste-dialog']) if ($('#' + id).open) $('#' + id).close();
  grid.querySelectorAll('.cell').forEach((cell, index) => {
    let button = cell.querySelector('.room-mark-button');
    if ((roomHooks?.policy.markable || soloActive) && index !== center()) {
      if (!button) {
        button = document.createElement('button');button.type = 'button';button.className = 'room-mark-button';
        button.addEventListener('click', () => { if (soloActive) { toggleSolo(solo,index); persistSolo(); updateMeta(); paintPreview(); } else roomHooks?.onMark(index); });cell.append(button);
      }
      button.disabled = !state.cells[index].trim();
      button.setAttribute('aria-label', `Square ${index + 1}: ${state.cells[index] || 'Blank; cannot mark'}`);
      button.setAttribute('aria-pressed', String(!!(soloActive ? solo.marks[index] : roomHooks.card.marks[index])));
    } else button?.remove();
  });
  soloRefresh();
}

function updateHistoryControls() {
  $("#undo").disabled = !canEdit() || !history.canUndo;
  $("#redo").disabled = !canEdit() || !history.canRedo;
}
function snapshot() {
  history.checkpoint(state);
  updateHistoryControls();
}
function save() {
  history.changed(state);
  updateHistoryControls();
  queuePreview();
  clearTimeout(saveTimer);
  if (isolation.changed(state)) return;
  $("#save-status").textContent = storageOK
    ? "Saving your draft…"
    : "Storage unavailable; export before leaving";
  saveTimer = setTimeout(() => {
    try {
      isolation.persist(state);
      storageOK = true;
      $("#save-status").textContent = "Saved only on this device";
    } catch {
      storageOK = false;
      $("#save-status").textContent =
        "Storage unavailable; export before leaving";
    }
  }, 250);
}
function toast(message, allowUndo = false) {
  clearTimeout(toastTimer);
  const el = $("#toast");
  el.replaceChildren(document.createTextNode(message));
  if (allowUndo) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Undo";
    button.addEventListener("click", undo);
    el.append(button);
  }
  el.hidden = false;
  uiMotion.play(el,'toast');
  toastTimer = setTimeout(() => (el.hidden = true), allowUndo ? 7000 : 4500);
}
function center() {
  return state.free && state.size % 2 ? Math.floor(state.cells.length / 2) : -1;
}
function updateMeta() {
  const filled = countFilled(state),
    total = state.size ** 2;
  $("#filled-count").textContent = `${filled} of ${total} filled`;
  $("#progress").style.width = `${(filled / total) * 100}%`;
  $("#shuffle").disabled =
    state.cells.filter((s, i) => i !== center() && s.trim()).length < 2;

  $("#download").disabled = filled === 0;
  if (readyImage && readyImage.stamp !== JSON.stringify(state)) {
    readyImage = null;
    $("#download span").textContent = "Download image";
  }
  $("#save-card").disabled = soloActive || !hasContent(state);
  $("#print").disabled = filled === 0;
  updateHistoryControls();
  updateRoomControls();
  $("#export-hint").textContent = !filled
    ? "Add a few predictions, then take your card with you."
    : filled === total
      ? "Looking good. Save a crisp image or a print-ready PDF."
      : `${total - filled} empty ${total - filled === 1 ? "square will" : "squares will"} stay blank. Keep adding, or save it as is.`;
}
function createCardNode(prefix, { credit = false } = {}) {
  const svg = currentSVG(prefix);
  const parsed = new DOMParser().parseFromString(
    credit ? withSiteCredit(svg, state) : svg,
    "image/svg+xml",
  );
  if (parsed.querySelector("parsererror"))
    throw new Error(
      "Could not render this card. Try a shorter title or reload the page.",
    );
  const root = document.importNode(parsed.documentElement, true);
  const nodes = [root, ...root.querySelectorAll("*")];
  const ids = new Map();
  for (const el of nodes)
    if (el.id) {
      ids.set(el.id, `${prefix}-${el.id}`);
      el.id = `${prefix}-${el.id}`;
    }
  // The preview and native print SVG coexist. Keep their paint-server IDs separate.
  for (const el of nodes)
    for (const attr of Array.from(el.attributes)) {
      let value = attr.value.replace(
        /url\(\s*(['"]?)#([^)\s'"]+)\1\s*\)/g,
        (match, quote, id) => (ids.has(id) ? `url(#${ids.get(id)})` : match),
      );
      if (
        attr.localName === "href" &&
        value.startsWith("#") &&
        ids.has(value.slice(1))
      )
        value = `#${ids.get(value.slice(1))}`;
      if (value !== attr.value)
        el.setAttributeNS(attr.namespaceURI, attr.name, value);
    }
  return root;
}
function paintPreview() {
  clearTimeout(previewTimer);
  const stamp = JSON.stringify([state, roomHooks?.card.marks, roomHooks?.card.winningLines, soloActive, solo?.marks, solo?.winningLines]);
  if (stamp === previewStamp) return;
  const boxes = placeCardOverlays(getCardLayout(state));
  Object.assign(title.style, boxes.title);
  Object.assign(grid.style, boxes.grid);
  $("#card-art").replaceChildren(createCardNode("preview"));
  previewStamp = stamp;
  markEditingArt();
}
// The artwork draws every square's text under its transparent textarea. While a
// square is being typed in, the textarea shows live text, so hide that square's
// artwork label to avoid two copies overlapping.
function markEditingArt(active = document.activeElement) {
  const index = active?.matches?.("#grid textarea") ? active.dataset.index : null;
  $("#card-art")
    .querySelectorAll("[data-cell]")
    .forEach((cell) => cell.classList.toggle("is-editing", cell.dataset.cell === index));
}
grid.addEventListener("focusin", (event) => markEditingArt(event.target));
grid.addEventListener("focusout", (event) => markEditingArt(event.relatedTarget));
function queuePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(paintPreview, 100);
}
function lineCount(text, width, font) {
  measure.font = `600 ${font}px Arial`;
  let count = 0;
  for (const paragraph of (text || "+").split("\n")) {
    let line = "";
    for (const token of paragraph.split(/(?<=\s)/u)) {
      if (measure.measureText(line + token).width <= width) {
        line += token;
        continue;
      }
      if (line.trim()) {
        count++;
        line = "";
      }
      if (measure.measureText(token).width > width) {
        for (const char of Array.from(token)) {
          if (line && measure.measureText(line + char).width > width) {
            count++;
            line = "";
          }
          line += char;
        }
      } else line = token;
    }
    count++;
  }
  return count;
}
function fitCell(el) {
  const w = el.clientWidth,
    h = el.clientHeight;
  if (!w || !h) return;
  const text = el.value;
  let font = state.size === 3 ? 23 : state.size === 4 ? 18 : 16;
  const min = 3;
  const words = text.split(/\s+/u).filter((s) => Array.from(s).length <= 18);
  const wordFits = () => {
    measure.font = `600 ${font}px Arial`;
    return words.every((s) => measure.measureText(s).width <= w - 15);
  };
  let lines = lineCount(text, w - 15, font);
  while (font > min && (lines * font * 1.2 > h - 18 || !wordFits())) {
    font -= 0.5;
    lines = lineCount(text, w - 15, font);
  }
  el.style.fontSize = `${font}px`;
  el.style.paddingTop = "5px";
  el.style.paddingBottom = "5px";
  // Browser wrapping can differ from canvas estimates. Verify the real box.
  while (el.scrollHeight > h && font > min) {
    font -= 0.5;
    el.style.fontSize = `${font}px`;
  }
  lines = lineCount(text, w - 15, font);
  const contentHeight = lines * font * 1.2;
  el.style.paddingTop = `${Math.max(5, (h - contentHeight) / 2)}px`;
  if (el.scrollHeight > h) el.style.paddingTop = "5px";
  el.scrollTop = 0;
}
function fitTitle() {
  const card = $("#card"),
    box = getCardLayout(state).title;
  const height = (card.clientHeight * box.height) / 1900;
  let font = Math.max(
    16,
    (card.clientWidth / 1600) * (getThemeOption(state.theme).art ? 126 : 76),
  );
  title.style.height = `${height}px`;
  title.style.fontSize = `${font}px`;
  while (font > 16 && title.scrollHeight > height + 1) {
    font -= 1;
    title.style.fontSize = `${font}px`;
  }
}
function fitAll() {
  fitTitle();
  grid.querySelectorAll("textarea").forEach(fitCell);
}
function render() {
  title.value = state.title;
  $("#card").className = `card theme-${state.theme}`;
  grid.className = `bingo-grid size-${state.size}`;
  grid.replaceChildren();
  state.cells.forEach((text, i) => {
    const cell = document.createElement("div");
    cell.className = "cell";
    if (i === center()) {
      cell.classList.add("free");
      cell.setAttribute("aria-label", "Free center square");
      const inner = document.createElement("div");
      inner.className = "free-inner";
      const star = document.createElement("span");
      star.textContent = "✳";
      star.setAttribute("aria-hidden", "true");
      inner.append(star, document.createTextNode("FREE"));
      cell.append(inner);
    } else {
      cell.tabIndex = -1;
      cell.setAttribute('role','group');
      cell.setAttribute('aria-label',`Square ${i + 1}`);
      const input = document.createElement("textarea");
      input.rows = 1;
      input.maxLength = 400;
      input.value = text;
      input.dataset.index = i;
      input.spellcheck = true;
      input.setAttribute(
        "aria-label",
        `Square ${i + 1}, row ${Math.floor(i / state.size) + 1}, column ${(i % state.size) + 1}`,
      );
      input.placeholder = i === 0 ? "Type a prediction" : "+";
      input.addEventListener("focus", () => {
        if (!canEdit()) return;
        if (mobile.matches) {
          openCell(i);
          return;
        }
        snapshot();
      });
      input.addEventListener("input", () => {
        if (!canEdit()) return;
        input.value = limitText(input.value, 200);
        state.cells[i] = input.value;
        fitCell(input);
        updateMeta();
        save();
      });
      input.addEventListener("paste", (event) => {
        const data = event.clipboardData?.getData("text/plain");
        if (data && data.trim().includes("\n")) {
          event.preventDefault();
          openPaste(data);
        }
      });
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          const next = editableIndices().find((n) => n > i);
          if (next !== undefined)
            grid.querySelector(`[data-index="${next}"]`)?.focus();
          else $("#download").focus();
        }
        if (event.key === "Escape") input.blur();
      });
      const number = document.createElement("span");
      number.className = "cell-number";
      number.setAttribute("aria-hidden", "true");
      number.textContent = String(i + 1).padStart(2, "0");
      cell.append(input, number);
    }
    grid.append(cell);
  });
  document
    .querySelectorAll("[data-size]")
    .forEach((el) =>
      el.setAttribute(
        "aria-pressed",
        String(Number(el.dataset.size) === state.size),
      ),
    );
  document
    .querySelectorAll("[data-theme]")
    .forEach((el) =>
      el.setAttribute("aria-pressed", String(el.dataset.theme === state.theme)),
    );
  $("#theme-name").textContent = getThemeOption(state.theme).name;
  $("#theme-swatch").className = `theme-trigger-swatch swatch-${state.theme}`;
  $("#theme-open").setAttribute(
    "aria-label",
    `Card theme: ${getThemeOption(state.theme).name}. Choose a look.`,
  );
  $("#free-center").checked = state.free && state.size % 2 === 1;
  $("#free-center").disabled = state.size === 4;
  $("#free-hint").textContent =
    state.size === 4 ? "Available on odd-sized grids." : "A little head start.";
  updateMeta();
  paintPreview();
  requestAnimationFrame(fitAll);
}
function apply(next, message) {
  if (!canEdit()) return;
  snapshot();
  state = parseDraft(next);
  render();
  save();
  uiMotion.play($('#card'),'card');
  if (message) toast(message, true);
}
function undo() {
  if (!canEdit()) return;
  const previous = history.undo(state);
  if (previous === undefined) { updateMeta();return; }
  state = previous;
  render();
  save();
  uiMotion.play($('#card'),'card');
  toast("Last change undone.");
}
function redo() {
  if (!canEdit()) return;
  const next = history.redo(state);
  if (next === undefined) { updateMeta();return; }
  state = next;
  render();
  save();
  uiMotion.play($('#card'),'card');
  toast("Last change redone.");
}
function confirmAction(heading, copy, label, fn) {
  $("#confirm-title").textContent = heading;
  $("#confirm-copy").textContent = copy;
  $("#confirm-action").textContent = label;
  pendingAction = fn;
  $("#confirm-dialog").showModal();
}
function openPaste(text) {
  if (!canEdit()) return;
  if (typeof text === "string") $("#paste-text").value = text;
  $("#replace-note").textContent = state.cells.some((s) => s.trim())
    ? "This replaces your current squares. Your title and style stay the same. You can undo it."
    : "This fills your card in reading order. You can shuffle it afterward.";
  updatePaste();
  $("#paste-dialog").showModal();
  $("#paste-text").focus();
}
function updatePaste() {
  const stats = importStats($("#paste-text").value, state.size, state.free);
  $("#paste-info").textContent =
    `${stats.unique} ${stats.unique === 1 ? "prediction" : "predictions"}${stats.duplicates ? ` · ${stats.duplicates} ${stats.duplicates === 1 ? "repeat" : "repeats"} skipped` : ""}`;
  $("#paste-capacity").textContent = `${stats.capacity} squares available`;
  $("#paste-error").textContent = stats.error;
  $("#paste-error").hidden = !stats.error;
  $("#paste-submit").disabled = !stats.unique || !!stats.error;
}
function editableIndices() {
  return state.cells.map((_, i) => i).filter((i) => i !== center());
}
function showCell(i,direction=0) {
  cellIndex = i;
  $("#cell-position").textContent =
    `SQUARE ${String(i + 1).padStart(2, "0")} / ROW ${Math.floor(i / state.size) + 1}`;
  $("#cell-input").value = state.cells[i];
  $("#cell-characters").textContent =
    `${Array.from(state.cells[i]).length} / 200`;
  const indices = editableIndices(),
    at = indices.indexOf(i);
  $("#cell-prev").disabled = at === 0;
  $("#cell-next").disabled = at === indices.length - 1;
  if($('#cell-dialog').open) {
    $("#cell-input").focus({preventScroll:true});
    if(direction)uiMotion.play($('#cell-input'),'square',direction);
  }
}
function openCell(i) {
  if (!canEdit()) return;
  snapshot();
  showCell(i);
  // Native dialogs restore their pre-open focus on close. Remember a square,
  // not its textarea, so returning to the card does not reopen the keyboard.
  grid.querySelector(`[data-index="${i}"]`)?.parentElement.focus({preventScroll:true});
  $("#cell-dialog").showModal();
  $("#cell-input").focus({preventScroll:true});
}
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function svgImage() {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(
      new Blob([withSiteCredit(currentSVG("download"), state)], { type: "image/svg+xml;charset=utf-8" }),
    );
    const image = new Image();
    image.onload = () => resolve({ image, url });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(
        new Error(
          "Image export is unavailable in this browser. Try Print / PDF instead.",
        ),
      );
    };
    image.src = url;
  });
}
$("#paste-open").addEventListener("click", () => openPaste());
$("#paste-text").addEventListener("input", updatePaste);
$("#paste-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if ($("#paste-submit").disabled) return;
  try {
    apply(
      {
        ...state,
        cells: importList($("#paste-text").value, state.size, state.free),
      },
      "Your predictions are in.",
    );
    $("#paste-dialog").close();
  } catch (error) {
    $("#paste-error").hidden = false;
    $("#paste-error").textContent = error.message;
  }
});
title.addEventListener("focus", snapshot);
title.addEventListener("input", () => {
  if (!canEdit()) return;
  title.value = limitText(title.value, 100);
  state.title = title.value;
  fitTitle();
  updateMeta();
  save();
});
title.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    grid.querySelector("textarea")?.focus();
  }
});
document.querySelectorAll("[data-size]").forEach((el) =>
  el.addEventListener("click", () => {
    try {
      if (roomHooks) return;
      const size = Number(el.dataset.size);
      if (size !== state.size)
        apply(changeGrid(state, size), `Switched to ${size} × ${size}.`);
    } catch (error) {
      if(error.code==='grid_overflow') savedCards.startNew(Number(el.dataset.size),{resize:true});
      else toast(error.message);
    }
  }),
);
$("#theme-open").addEventListener("click", () => {
  $("#theme-open").focus();
  $("#theme-dialog").showModal();
  const selected =
    $("#theme-dialog button[data-theme][aria-pressed=true]") ||
    $("#theme-dialog .theme-choice");
  selected?.focus();
});
document.querySelectorAll("[data-theme]").forEach((el) =>
  el.addEventListener("click", () => {
    if (roomHooks) {
      if (roomHooks.policy.themeAllowed && el.dataset.theme !== state.theme) roomHooks.onTheme(el.dataset.theme);
    } else if (el.dataset.theme !== state.theme) apply({ ...state, theme: el.dataset.theme });
    $("#theme-dialog").close();
  }),
);
$("#free-center").addEventListener("change", (event) => {
  if (roomHooks) return;
  const turnOn = event.target.checked;
  apply(
    { ...state, free: turnOn },
    turnOn
      ? "Free square added. Any text underneath is kept."
      : "Center square is yours again.",
  );
});
$("#shuffle").addEventListener("click", () => {
  try {
    apply(
      { ...state, cells: shuffleCells(state.cells, state.free) },
      "A fresh arrangement.",
    );
  } catch (error) {
    toast(error.message);
  }
});
$("#undo").addEventListener("click", undo);
$("#redo").addEventListener("click", redo);

const example = [
  "A surprise sequel",
  "“One more thing”",
  "A very dramatic door",
  "Release date: next year",
  "A cozy farming sim",
  "An unexpected crossover",
  "A suspiciously long hallway",
  "Someone says “immersive”",
  "A remake of a remake",
  "An orchestral trailer",
  "An adorable sidekick",
  "Fishing minigame",
  "A new JRPG",
  "A big sword",
  "A reveal within a reveal",
  "A game with a dog",
  "“Available today”",
  "A mysterious countdown",
  "Space, but make it spooky",
  "A returning fan favorite",
  "The crowd loses it",
  "A beautiful pixel-art game",
  "A cinematic slow walk",
  "A new indie obsession",
  "“Wishlist now”",
];
$("#example").addEventListener("click", () => {
  if (roomHooks) return;
  const run = () =>
    apply(
      {
        title: "Showcase predictions",
        size: 5,
        theme: state.theme,
        free: false,
        cells: example.slice(),
      },
      "Example loaded. Make it your own.",
    );
  if (hasContent(state))
    confirmAction(
      "Try the example?",
      "This replaces your current title and squares with sample showcase predictions. You can undo it.",
      "Load example",
      run,
    );
  else run();
});
$("#confirm-action").addEventListener("click", () => {
  const action = pendingAction;
  pendingAction = null;
  $("#confirm-dialog").close();
  action?.();
});
document
  .querySelectorAll(".dialog-close")
  .forEach((el) =>
    el.addEventListener("click", () => el.closest("dialog").close()),
  );
document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      dialog.close();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const nodes = Array.from(
      dialog.querySelectorAll(
        "button:not(:disabled),textarea:not(:disabled),input:not(:disabled),a[href]",
      ),
    ).filter((el) => el.getClientRects().length);
    const first = nodes[0],
      last = nodes.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  });
});
$("#cell-input").addEventListener("input", (event) => {
  if (!canEdit()) return;
  event.target.value = limitText(event.target.value, 200);
  state.cells[cellIndex] = event.target.value;
  const el = grid.querySelector(`[data-index="${cellIndex}"]`);
  if (el) {
    el.value = event.target.value;
    fitCell(el);
  }
  $("#cell-characters").textContent =
    `${Array.from(event.target.value).length} / 200`;
  updateMeta();
  save();
});
$("#cell-input").addEventListener("paste", (event) => {
  if (event.clipboardData?.getData("text/plain").split("\n").length > 1) {
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    $("#cell-dialog").close();
    openPaste(text);
  }
});
for (const [id, dir] of [
  ["cell-prev", -1],
  ["cell-next", 1],
])
  $("#" + id).addEventListener("click", () => {
    const indices = editableIndices(),
      next = indices[indices.indexOf(cellIndex) + dir];
    if (next !== undefined) {
      snapshot();
      showCell(next,dir);
    }
  });
// Dismiss editable focus, including the soft keyboard, before native close.
$("#cell-dialog").addEventListener("beforetoggle", (event) => {
  if(event.newState==='closed' && $('#cell-dialog').contains(document.activeElement))document.activeElement?.blur();
});
$("#cell-dialog").addEventListener("close", () => {
  if(document.querySelector('dialog[open]'))return;
  const square=grid.querySelector(`[data-index="${cellIndex}"]`)?.parentElement;
  square?.focus({preventScroll:true});
  if(state.cells[cellIndex]?.trim())uiMotion.play(square,'square-done');
});
// Phones get the share sheet (Save Image, Photos, any chat app); in-app
// browsers often ignore <a download>. Desktops keep a normal file download.
const sharesFiles = (file) =>
  matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [file] });
async function deliverImage(blob, name) {
  const file = typeof File === "function" ? new File([blob], name, { type: "image/png" }) : null;
  if (file && sharesFiles(file)) {
    try {
      await navigator.share({ files: [file], title: state.title || "Bingo card" });
      return "shared";
    } catch (error) {
      if (error?.name === "AbortError") return "cancelled";
      // Preparing the image can outlast the tap's permission. Keep it ready so
      // the next tap shares instantly from a fresh gesture.
      if (error?.name === "NotAllowedError") {
        readyImage = { blob, name, file, stamp: JSON.stringify(state) };
        return "needs-tap";
      }
    }
  }
  downloadBlob(blob, name);
  return "downloaded";
}
$("#download").addEventListener("click", async () => {
  const button = $("#download"),
    label = button.querySelector("span");
  if (readyImage && readyImage.stamp === JSON.stringify(state)) {
    const { file } = readyImage;
    readyImage = null;
    label.textContent = "Download image";
    navigator.share({ files: [file], title: state.title || "Bingo card" }).catch((error) => {
      if (error?.name !== "AbortError") downloadBlob(file, file.name);
    });
    return;
  }
  readyImage = null;
  button.disabled = true;
  label.textContent = "Preparing…";
  let outcome;
  try {
    await ensureThemeFonts();
    const { image, url } = await svgImage();
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1600;
      canvas.height = 1900;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!blob) throw new Error("Could not make the image. Try Print / PDF.");
      outcome = await deliverImage(blob, exportFilename(state.title));
      if (outcome === "downloaded") toast("Image saved. Ready for the group chat.");
      else if (outcome === "needs-tap") toast("Your image is ready. Tap Share image to save or send it.");
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch (error) {
    toast(error.message);
  } finally {
    label.textContent = outcome === "needs-tap" ? "Share image" : "Download image";
    updateMeta();
  }
});
function preparePrint() {
  // Current synchronous artwork, with IDs isolated from the editing preview.
  $("#print-target").replaceChildren(createCardNode("print", { credit: true }));
}
window.addEventListener("beforeprint", preparePrint);
$("#print").addEventListener("click", async () => {
  try {
    await ensureThemeFonts();
    preparePrint();
    window.print();
  } catch (error) {
    toast(error.message);
  }
});
window.addEventListener("beforeunload", (event) => {
  if (roomHooks?.hasPending()) { event.preventDefault(); event.returnValue = ""; }
  try {
    isolation.persist(soloEditorBackup ? soloEditorBackup.draft : state);
  } catch {}
});
window.addEventListener("keydown", (event) => {
  const active = document.activeElement;
  const typing = /^(TEXTAREA|INPUT|SELECT)$/.test(active?.tagName) || active?.isContentEditable;
  if (typing || document.querySelector('dialog[open]') || !canEdit() || event.altKey) return;
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && key === "z") {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
  } else if (event.ctrlKey && !event.metaKey && !event.shiftKey && key === "y") {
    event.preventDefault();
    redo();
  }
});
let resizeFrame;
new ResizeObserver(() => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(fitAll);
}).observe(grid);
$('#play-friends').addEventListener('click', leaveSolo, {capture:true});
$('#play-solo').addEventListener('click', () => {
  if (!state.cells.some((text,i)=>i!==center() && text.trim())) { toast('Add a prediction before playing solo.'); return; }
  const start = () => { solo=createSolo(state); enterSolo(); };
  if (soloUnreadable) { confirmAction('Replace saved solo progress?', 'Saved solo data could not be read. Replacing it may discard that data.', 'Replace progress', () => { soloUnreadable=false; start(); }); return; }
  if (solo && JSON.stringify(solo.draft) === JSON.stringify(parseDraft(state))) { enterSolo(); return; }
  if (solo && solo.marks.some((mark,i)=>mark && !(solo.draft.free && solo.draft.size%2 && i===Math.floor(solo.marks.length/2)))) {
    confirmAction('Replace solo progress?', 'Playing this card will replace the marks saved for your other card.', 'Replace progress', start); return;
  }
  start();
});
$('#resume-solo').addEventListener('click', enterSolo);
$('#solo-edit').addEventListener('click', () => { leaveSolo(); $('#play-solo').focus({preventScroll:true}); });
$('#solo-reset').addEventListener('click', () => confirmAction('Reset marks?', 'This clears solo marks on this card.', 'Reset marks', () => { solo=createSolo(state); persistSolo(); previewStamp=null; render(); $('#solo-reset').focus({preventScroll:true}); }));
const savedCards=mountSavedCards({getDraft:()=>parseDraft(state),replace:apply,inRoom:()=>!!roomHooks || soloActive,confirm:confirmAction,notify:toast});
render();
// Theme fonts stream in after first paint. Repaint artwork as each face lands
// (batched to one frame), and refit editable text when CSS faces finish.
let fontRepaint = 0;
onThemeFontsChange(() => {
  if (fontRepaint) return;
  fontRepaint = requestAnimationFrame(() => {
    fontRepaint = 0;
    previewStamp = null;
    paintPreview();
  });
});
document.fonts?.addEventListener?.("loadingdone", () => requestAnimationFrame(fitAll));
prefetchThemeFonts();
if (!storageOK)
  $("#save-status").textContent = "Storage unavailable; export before leaving";

// Room controller uses this adapter; standalone state and history stay isolated.
mountRooms({
  getDraft: () => parseDraft(state),
  enter(hooks) {
    leaveSolo();
    clearTimeout(saveTimer);
    try { isolation.persist(state); } catch {}
    isolation.enter(draft => roomHooks.onDraft(draft));roomHooks = hooks;history.reset();
    $('#cell-dialog .paste-meta span').textContent = 'Room changes wait for acknowledgement';
  },
  display(draft, hooks) {
    const previous = state;roomHooks = hooks;state = JSON.parse(JSON.stringify(draft));
    // Own acknowledgements may normalize the title without changing the draft.
    if (JSON.stringify(parseDraft(previous)) === JSON.stringify(parseDraft(state))) state = previous;
    else history.reset(state);
    const structure = previous.size !== state.size || previous.free !== state.free;
    if (structure || grid.children.length !== state.cells.length) { render();return; }
    // Patch fields in place: peer presence, saves, marks and themes do not steal focus.
    state = patchRoomFields({ previous, next: state, title, inputs: grid.querySelectorAll('textarea'), active: document.activeElement,
      cellInput: $('#cell-dialog').open ? $('#cell-input') : null, cellIndex });
    $('#card').className = `card theme-${state.theme}`;
    document.querySelectorAll('[data-theme]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.theme === state.theme)));
    $('#theme-name').textContent = getThemeOption(state.theme).name;
    $('#theme-swatch').className = `theme-trigger-swatch swatch-${state.theme}`;
    $('#theme-open').setAttribute('aria-label',`Card theme: ${getThemeOption(state.theme).name}. Choose a look.`);
    updateMeta();paintPreview();requestAnimationFrame(fitAll);
  },
  exit() {
    clearTimeout(saveTimer);for(const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    roomHooks = null;isolation.leave();previewStamp = null;render();
    $('#cell-dialog .paste-meta span').textContent = 'Saved as you type';
    $('#save-status').textContent = storageOK ? 'Saved only on this device' : 'Storage unavailable; export before leaving';
  },
  status: text => { $('#save-status').textContent = text; },
  notify: toast,
  confirm: (heading,copy,label,action) => confirmAction(heading,copy,label,action),
});
// A prefilled card link (#title=…&items=…) opens that card in the editor.
function openCardLink() {
  const link = readCardLink(location.href, { themes: themeOptions.map((t) => t.id), fallbackTheme: state.theme });
  if (!link || roomHooks) return;
  window.history.replaceState(null, "", link.cleanURL);
  const extra = link.dropped ? ` ${link.dropped} more ${link.dropped === 1 ? "square didn't" : "squares didn't"} fit.` : "";
  const run = () => {
    leaveSolo();
    apply(link.draft, `Card loaded. Make it your own.${extra}`);
  };
  if (hasContent(state) && JSON.stringify(parseDraft(state)) !== JSON.stringify(link.draft))
    confirmAction(
      "Open this card?",
      "This replaces your current title and squares with the card from the link. You can undo it.",
      "Open card",
      run,
    );
  else run();
}
openCardLink();
window.addEventListener("hashchange", openCardLink);
