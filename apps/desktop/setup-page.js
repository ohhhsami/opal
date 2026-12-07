// The setup window's page: one bar, its percent, and on a failure the reason and a way to try again.
const $ = (id) => document.getElementById(id);
let shown = 0;

window.opal.onProgress((f) => {
  // Never backwards: a piece that restarts keeps the bar where it was.
  shown = Math.max(shown, Math.min(1, f));
  $("pct").textContent = `${Math.floor(shown * 100)}%`;
  $("fill").style.width = `${shown * 100}%`;
});

window.opal.onFail((why) => {
  $("label").textContent = "Not set up";
  $("pct").textContent = "";
  $("why").textContent = why;
  $("again").hidden = false;
});

$("again").addEventListener("click", () => {
  $("label").textContent = "Setting up";
  $("why").textContent = "";
  $("again").hidden = true;
  $("pct").textContent = `${Math.floor(shown * 100)}%`;
  window.opal.retry();
});
