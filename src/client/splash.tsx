import './index.css';

import { StrictMode, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { context, requestExpandedMode } from '@devvit/web/client';
import { buildBoard, generatePuzzle, RARITY_LABEL, validateHalf } from '../shared/engine';
import { THEMES, todayNumber } from '../shared/themes';
import { visibleLantern } from '../shared/lantern';
import type { StateResponse } from '../shared/api';
import { Board } from './components/Board';
import { BoardLegend } from './components/BoardLegend';
import { Lantern } from './components/Lantern';
import { Sky } from './components/Sky';
import { fetchState } from './lib/api';

const postDay = (): number => {
  const d = (context.postData as { day?: unknown } | undefined)?.day;
  return typeof d === 'number' && Number.isInteger(d) ? d : todayNumber();
};

export const Splash = () => {
  const day = postDay();
  const [state, setState] = useState<StateResponse | null>(null);
  const puzzle = useMemo(() => state?.puzzle ?? generatePuzzle(day), [state?.puzzle, day]);
  const board = useMemo(() => buildBoard(puzzle), [puzzle]);
  const theme = THEMES[puzzle.theme];

  useEffect(() => {
    fetchState()
      .then(setState)
      .catch(() => setState(null));
    const onFocus = () => {
      fetchState()
        .then(setState)
        .catch(() => undefined);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  const me = state?.me;
  const savedPathInvalid = me?.submitted && (!me.path || validateHalf(board, me.path) !== null);
  const featured = visibleLantern(board, me?.featured ?? null);
  const floaters = (state?.festival ?? []).filter((lantern) => visibleLantern(board, lantern)).slice(0, 6);
  const isToday = day === todayNumber();

  const style = {
    '--sky-a': theme.sky[0],
    '--sky-b': theme.sky[1],
    '--glow': theme.glow,
  } as CSSProperties;

  return (
    <div className="ll-root h-full flex flex-col select-none" style={style}>
      <Sky seed={day} stars={50} motes={10} />

      {/* floating community lanterns */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        {floaters.map((l, i) => (
          <div
            key={l.id}
            className="absolute ll-float"
            style={{
              left: `${[4, 84, 10, 78, 2, 88][i]}%`,
              top: `${[18, 14, 52, 50, 78, 76][i]}%`,
              animationDuration: `${5 + (i % 3)}s`,
              animationDelay: `${i * 0.6}s`,
            }}
          >
            <Lantern cols={puzzle.w + 1} a={l.a.path} b={l.b.path} golden={l.golden} seed={l.id} size={30} dim />
          </div>
        ))}
      </div>

      <div className="relative z-10 flex flex-col h-full px-4 pt-3 pb-4 gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="ll-chip">
            🏮 #{day} · {theme.name}
          </span>
          {me && me.streak > 1 && <span className="ll-chip">🔥 {me.streak} day streak</span>}
          {!isToday && <span className="ll-chip">past puzzle</span>}
        </div>

        <div className="text-center">
          <h1 className="ll-title text-[1.7rem] leading-tight font-bold">
            Lantern<span className="ll-shimmer">Link</span>
          </h1>
          <p className="text-[0.8rem] text-(--muted)">A puzzle that takes two strangers to complete.</p>
        </div>

        <div className="flex-1 min-h-0 flex items-center justify-center">
          <div className="h-full max-h-65 aspect-square max-w-full">
            <Board
              board={board}
              path={featured?.a.path ?? (me?.submitted && me.path && !savedPathInvalid ? me.path : [puzzle.a])}
              partner={featured?.b.path ?? null}
              lit={!!featured}
              golden={featured?.golden ?? false}
              compact
            />
          </div>
        </div>

        <BoardLegend theme={theme} golden={puzzle.golden.length > 0} />

        <div className="text-center text-[0.8rem] text-(--muted) min-h-[1.2rem]">
          {savedPathInvalid ? (
            <span>Saved half does not fit this board · Open to reload</span>
          ) : me?.submitted ? (
            <span>
              {me.compat === 0 ? 'Half submitted · Waiting for a player to match' : (
                <>{me.compat} player match{me.compat === 1 ? '' : 'es'} · {RARITY_LABEL[me.rarity]}</>
              )}
              {me.newSince > 0 && <b className="text-(--glow)"> · +{me.newSince} new!</b>}
            </span>
          ) : state ? (
            <span>
              🏮 <b className="text-(--ink)">{state.stats.lanterns}</b> lanterns lit by{' '}
              <b className="text-(--ink)">{state.stats.players}</b> Redditors today
            </span>
          ) : (
            <span>{theme.blurb}</span>
          )}
        </div>

        <button
          className="ll-btn ll-btn-primary w-full py-3 text-base"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
        >
          {me?.submitted ? 'View my half & matches' : 'Draw my half ✨'}
        </button>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
