import { createContext, useContext, useEffect, useState } from "react";

const ThemeContext = createContext(null);

const THEME_KEY = "transferx_theme";
const PALETTE_KEY = "transferx_palette";

export const PALETTES = [
  { id: "mono", name: "Monochrome", swatch: "#121212" },
  { id: "pastel", name: "Pastel", swatch: "#8ec3ea" },
  { id: "ocean", name: "Ocean", swatch: "#173f5f" },
  { id: "sage", name: "Sage", swatch: "#2f6b4f" },
];

// Provide theme ("light" | "dark") and palette ("mono" | "pastel" | "ocean" | "sage") across all pages
export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || "light");
  const [palette, setPalette] = useState(() => localStorage.getItem(PALETTE_KEY) || "mono");

  useEffect(() => {
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(PALETTE_KEY, palette);
  }, [palette]);

  // Toggle light/dark mode with a smooth circular ViewTransition wipe when supported
  const toggleTheme = (originEl) => {
    const next = theme === "dark" ? "light" : "dark";
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    if (!document.startViewTransition || reduce || !originEl) {
      setTheme(next);
      return;
    }

    const r = originEl.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const maxR = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = document.startViewTransition(() => setTheme(next));
    transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${maxR}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 500,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          pseudoElement: "::view-transition-new(root)",
        }
      );
    }).catch(() => {});
  };

  return (
    <ThemeContext.Provider
      value={{ theme, setTheme, palette, setPalette, toggleTheme }}
    >
      <div
        className="cb relative min-h-screen overflow-x-hidden"
        data-theme={theme}
        data-palette={palette}
      >
        <div className="cb-mesh pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className="relative z-[1] min-h-screen">{children}</div>
      </div>
    </ThemeContext.Provider>
  );
}

// Hook to read or change the active TransferX theme & palette
export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}
