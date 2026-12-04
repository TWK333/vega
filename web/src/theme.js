import { ref } from "vue";

const THEME_KEY = "vega:theme";

function readTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === "ink-dark" ? "ink-dark" : "ink-light";
  } catch {
    return "ink-light";
  }
}

export const theme = ref(readTheme());

function applyThemeToDom(mode) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", mode === "ink-light" ? "#ffffff" : "#0e1220");
  try {
    window.chrome?.webview?.postMessage?.(mode === "ink-dark" ? "vega-window:theme-dark" : "vega-window:theme-light");
  } catch {}
}

export function initTheme() {
  const mode = readTheme();
  theme.value = mode;
  applyThemeToDom(mode);
}

export function setTheme(mode) {
  const next = mode === "ink-dark" ? "ink-dark" : "ink-light";
  theme.value = next;
  applyThemeToDom(next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {}
}

export function toggleTheme() {
  setTheme(theme.value === "ink-dark" ? "ink-light" : "ink-dark");
}
