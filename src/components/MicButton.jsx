import { Mic, Square } from 'lucide-react';
import Art from './Art.jsx';

const BARS = [0.35, 0.6, 0.9, 0.55, 1, 0.7, 0.45, 0.8, 0.5, 0.3];

/** Simple CSS rings + bars, used only if the neon artwork cannot load. */
function CssFallback() {
  const wave = (side) => (
    <div className={`waves ${side}`} aria-hidden="true">
      {BARS.map((b, i) => (
        <i key={i} style={{ height: `${Math.round(14 + b * 50)}px` }} />
      ))}
    </div>
  );
  return (
    <div className="mic-fallback">
      {wave('left')}
      <span className="ring-css" />
      {wave('right')}
    </div>
  );
}

/** Big round tap-to-talk button over the glowing ring artwork. Tap to start; it stops by itself after a pause. */
export default function MicButton({ listening, hearing, disabled, onToggle }) {
  return (
    <div className={`mic-stage ${listening ? 'on' : ''} ${hearing ? 'hearing' : ''}`}>
      <Art name="mic" className="mic-art" fallback={<CssFallback />} />
      <button type="button" className={`mic-btn ${listening ? 'on' : ''}`} disabled={disabled} onClick={onToggle}
        aria-label={listening ? 'Turn hands-free off' : 'Turn hands-free on'}>
        {listening ? <Square size={34} fill="currentColor" /> : <Mic size={40} strokeWidth={2.2} />}
        <strong>{listening ? (hearing ? 'Listening…' : 'Hands-free ON') : 'Tap to Speak'}</strong>
        <small>{listening ? 'just talk · tap to turn off' : 'one tap = hands-free'}</small>
      </button>
    </div>
  );
}
