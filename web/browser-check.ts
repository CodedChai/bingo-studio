// Shows a notice on browsers older than the supported baseline (Safari 15.4,
// Chrome 98, Firefox 94), where the app's modules fail without a word.
// Loaded as a classic deferred script and kept to ES5 syntax and APIs so that
// those old browsers can still parse and run it.
(function () {
  var supported = false;
  try {
    supported =
      "noModule" in HTMLScriptElement.prototype &&
      typeof structuredClone === "function" &&
      typeof HTMLDialogElement === "function" &&
      typeof HTMLDialogElement.prototype.showModal === "function" &&
      typeof (Array.prototype as { at?: unknown }).at === "function" &&
      typeof (Object as { hasOwn?: unknown }).hasOwn === "function";
  } catch (e) {}
  if (supported || !document.body) return;
  var note = document.createElement("div");
  note.className = "browser-warning";
  note.setAttribute("role", "alert");
  note.textContent =
    "This browser is too old for Bingo Studio. Update to Safari 15.4, Chrome 98, Firefox 94 or newer to make and play cards.";
  document.body.insertBefore(note, document.body.firstChild);
})();
