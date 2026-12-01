import './index.css';

import { StrictMode, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { buildBoard } from '../shared/engine';
import { THEMES, formatDay } from '../shared/themes';
import type { StateResponse } from '../shared/api';
import { HowTo } from './components/HowTo';
import { Sky } from './components/Sky';
import { fetchState } from './lib/api';
import { isMuted, setMuted } from './lib/sound';
import { FestivalView } from './views/FestivalView';
import { MeView } from './views/MeView';
import { PlayView } from './views/PlayView';

type Tab = 'play' | 'festival' | 'me';

const seenHowTo = () => {
  try {
    return localStorage.getItem('ll-howto') === '1';
  } catch {
    return false;
  }
};

export const App = () => {
  const [state, setState] = useState<StateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('play');
  const [howto, setHowto] = useState(false);
  const [muted, setMutedState] = useState(isMuted());

  const load = () =>
    fetchState()
      .then((s) => {
        setError(null);
        setState(s);
        if (!s.me.submitted && !seenHowTo()) setHowto(true);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load the puzzle.'));
  useEffect(() => {
    void load();
  }, []);

  const puzzle = state?.puzzle;
  const board = useMemo(() => (puzzle ? buildBoard(puzzle) : null), [puzzle]);
  const theme = state ? THEMES[state.puzzle.theme] : THEMES.garden;
  const style = {
    '--sky-a': theme.sky[0],
    '--sky-b': theme.sky[1],
    '--glow': theme.glow,
  } as CSSProperties;

  const closeHowTo = () => {
    setHowto(false);
    try {
      localStorage.setItem('ll-howto', '1');
    } catch {
      // ignore
    }
  };

  return (
    <div className="ll-root h-full" style={style}>
      <Sky seed={state?.day ?? 3} />
      <div className="relative z-10 h-full flex flex-col max-w-130 mx-auto">
        <header className="px-4 pt-3 pb-2 flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="ll-title text-xl font-bold leading-none">
              🏮 Lantern<span className="ll-shimmer">Link</span>
            </h1>
            {state && (
              <div className="text-[0.7rem] text-(--muted) mt-1 truncate">
                #{state.day} · {theme.name} · {formatDay(state.day)}
                {state.day !== state.today && ' · past puzzle'}
              </div>
            )}
          </div>
          <button
            className="ll-btn ll-btn-ghost w-9 h-9 text-sm"
            onClick={() => {
              setMuted(!muted);
              setMutedState(!muted);
            }}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button className="ll-btn ll-btn-ghost w-9 h-9 text-sm" onClick={() => setHowto(true)} aria-label="How to play">
            ?
          </button>
        </header>

        <nav className="px-4 pb-2" role="tablist" aria-label="Sections">
          <div className="flex gap-1 p-1 rounded-full bg-white/5 border border-white/10">
            {(
              [
                ['play', 'Puzzle'],
                ['festival', 'Festival'],
                ['me', 'My lanterns'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} className="ll-tab" onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
        </nav>

        <main className="flex-1 min-h-0 ll-scroll px-4 pb-6">
          {error ? (
            <div className="ll-card p-6 text-center flex flex-col gap-3 mt-8">
              <div className="text-3xl">🌫️</div>
              <p className="text-sm text-(--muted)">{error}</p>
              <button className="ll-btn ll-btn-primary py-2 px-4 mx-auto" onClick={load}>
                Try again
              </button>
            </div>
          ) : !state || !board ? (
            <div className="flex flex-col items-center justify-center gap-3 mt-24 text-(--muted) text-sm">
              <div className="text-4xl ll-float">🏮</div>
              Lighting the lanterns…
            </div>
          ) : tab === 'play' ? (
            <PlayView key={JSON.stringify(puzzle)} state={state} board={board} onState={setState} onFestival={() => setTab('festival')} />
          ) : tab === 'festival' ? (
            <FestivalView state={state} onPlay={() => setTab('play')} />
          ) : (
            <MeView state={state} />
          )}
        </main>
      </div>
      {howto && <HowTo onClose={closeHowTo} />}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
