import { useEffect } from 'react';

const BASE = 'Nicha Chinnapong — Designer';

export default function useTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} — Nicha Chinnapong` : BASE;
  }, [title]);
}
