import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';

type Theme = 'light' | 'dark';
const storageKey = 'hs-theme';
const systemScheme = window.matchMedia('(prefers-color-scheme: dark)');
const ThemeContext = createContext<{ theme: Theme; toggleTheme: () => void } | null>(null);

function parseTheme(value: string | null | undefined): Theme | null {
  return value === 'light' || value === 'dark' ? value : null;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState(() => parseTheme(document.documentElement.dataset.theme));
  const [systemDark, setSystemDark] = useState(systemScheme.matches);
  const theme: Theme = preference ?? (systemDark ? 'dark' : 'light');

  useEffect(() => {
    function updateSystem(event: MediaQueryListEvent) { setSystemDark(event.matches); }
    function updatePreference(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) setPreference(parseTheme(event.newValue));
    }
    systemScheme.addEventListener('change', updateSystem);
    window.addEventListener('storage', updatePreference);
    return () => {
      systemScheme.removeEventListener('change', updateSystem);
      window.removeEventListener('storage', updatePreference);
    };
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (preference) root.dataset.theme = preference;
    else delete root.dataset.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).backgroundColor);
  }, [preference, theme]);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setPreference(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // The theme can still be used for this visit if storage is unavailable.
    }
  }

  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>;
}

export function ThemeToggle() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('Falta ThemeProvider.');
  const showLight = context.theme === 'dark';
  const label = showLight ? 'Modo claro' : 'Modo oscuro';
  return <button type="button" className="theme-toggle" aria-label={`Activar ${label.toLowerCase()}`} onClick={context.toggleTheme}>
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" width="19" height="19">
      {showLight
        ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></>
        : <path d="M20.6 15.3A8.9 8.9 0 0 1 8.7 3.4a8.9 8.9 0 1 0 11.9 11.9Z" />}
    </svg>
    <span>{label}</span>
  </button>;
}
