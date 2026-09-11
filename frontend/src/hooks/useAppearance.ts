import { useLayoutEffect, useState } from 'react';

export type Appearance = 'system' | 'light' | 'dark';
const key = 'midiscout-appearance';

function readAppearance(): Appearance {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (saved?.version === 1 && ['system', 'light', 'dark'].includes(saved.mode)) return saved.mode;
  } catch { /* Unavailable or malformed storage must not prevent launch. */ }
  return 'system';
}

// One owner at the App boundary; OS subscriptions are removed on mode change/unmount.
export function useAppearance() {
  const [appearance, setAppearance] = useState<Appearance>(readAppearance);
  const [appearanceError, setAppearanceError] = useState('');
  useLayoutEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = appearance === 'system' ? (media?.matches ? 'dark' : 'light') : appearance;
      document.documentElement.dataset.theme = `scout-${resolved}`;
      document.documentElement.style.colorScheme = resolved;
    };
    apply();
    if (appearance !== 'system') return;
    if (media?.addEventListener) {
      media.addEventListener('change', apply);
      return () => media.removeEventListener('change', apply);
    }
    // Older supported WebViews expose only the original MediaQueryList API.
    media?.addListener(apply);
    return () => media?.removeListener(apply);
  }, [appearance]);

  const changeAppearance = (mode: Appearance) => {
    setAppearance(mode);
    try {
      localStorage.setItem(key, JSON.stringify({ version: 1, mode }));
      setAppearanceError('');
    } catch {
      setAppearanceError('Appearance changed for this session but could not be saved.');
    }
  };
  return { appearance, changeAppearance, appearanceError };
}
