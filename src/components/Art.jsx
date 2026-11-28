import { useState } from 'react';

/**
 * Decorative neon artwork from /public/art. Black backgrounds are blended away (mix-blend-mode: screen).
 * If the picture is missing, a simple icon is shown instead, so the app never shows a broken image.
 */
export default function Art({ name, fallback = null, className = '' }) {
  const [ok, setOk] = useState(true);
  if (!ok) return fallback;
  return <img className={`art ${className}`} src={`/art/${name}.webp?v=4`} alt="" aria-hidden="true" onError={() => setOk(false)} />;
}
