// # Theme

// The script in index.html sets data-theme before the first paint: the saved choice,
// or the system preference when nothing is saved or storage is blocked.
// This module reads it, follows later system changes while nothing is chosen,
// and saves the key when the visitor flips the switch.
// A flip also paints the browser chrome (theme-color) in the new page ground.

export type Theme = "paper" | "void";

const KEY = "wordgenerator-theme";

// A flip in this visit: with storage blocked nothing is saved, and the choice must still hold.
let chosen = false;

const saved = () => {
  try {
    const theme = localStorage.getItem(KEY);
    return theme === "paper" || theme === "void";
  } catch {
    return false;
  }
};

// ## While nothing is saved or chosen, a system theme change repaints the page and tells `apply`.
//    The browser chrome needs nothing: its theme-color metas still follow the system by media query.
export function followSystem(apply: (theme: Theme) => void) {
  const media = matchMedia("(prefers-color-scheme: dark)");
  const change = () => {
    if (chosen || saved()) return;
    const theme: Theme = media.matches ? "void" : "paper";
    document.documentElement.dataset.theme = theme;
    apply(theme);
  };
  media.addEventListener?.("change", change);
  return () => media.removeEventListener?.("change", change);
}

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "void" ? "void" : "paper";
}

export function setTheme(theme: Theme) {
  chosen = true;
  document.documentElement.dataset.theme = theme;
  const ground = getComputedStyle(document.documentElement).getPropertyValue("--ds-paper").trim();
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.setAttribute("content", ground);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Blocked storage: the choice lasts until the page reloads.
  }
}
