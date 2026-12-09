// Desktop owns the embedded theme. Standalone preferences stay on this origin.
(() => {
  const embedded = window.parent !== window;
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const key = "jabfy-simulation-theme";
  let preference;
  if (!embedded) {
    try { preference = localStorage.getItem(key); } catch { /* Storage is optional. */ }
  }

  function apply() {
    const dark = preference === "dark" || (preference !== "light" && system.matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.getElementById("interface-theme")?.setAttribute("aria-pressed", String(dark));
  }

  apply();
  system.addEventListener("change", apply);
  if (embedded) {
    window.addEventListener("message", ({ source, data }) => {
      if (source !== window.parent || data?.type !== "jabfy:theme") return;
      if (data.theme !== "light" && data.theme !== "dark") return;
      preference = data.theme;
      apply();
    });
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      const button = document.getElementById("interface-theme");
      button.hidden = false;
      button.addEventListener("click", () => {
        preference = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        try { localStorage.setItem(key, preference); } catch { /* Keep the session choice. */ }
        apply();
      });
      apply();
    });
  }
})();
