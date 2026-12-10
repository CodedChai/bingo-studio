// Runs before first paint so a saved app color scheme does not flash.
(function () {
  try {
    var id = localStorage.getItem("bingo-studio:ui-theme");
    if (id && /^[a-z-]+$/.test(id) && id !== "default") document.documentElement.setAttribute("data-ui", id);
  } catch (e) {}
})();
