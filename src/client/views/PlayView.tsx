import { useMemo, useState } from 'react';
import { showLoginPrompt, showToast } from '@devvit/web/client';
import {
  RARITY_LABEL,
  solveCompletions,
  validateHalf,
  type Board as BoardT,
  type Path,
  type SolveResult,
} from '../../shared/engine';
import { THEMES } from '../../shared/themes';
import { visibleLantern } from '../../shared/lantern';
import type { LanternView, StateResponse } from '../../shared/api';
import { Board } from '../components/Board';
import { BoardLegend } from '../components/BoardLegend';
import { Lantern } from '../components/Lantern';
import { RescueView } from './RescueView';
import { fetchState, shareResult, submitPath } from '../lib/api';
import { buzz, chime } from '../lib/sound';

type Props = {
  state: StateResponse;
  board: BoardT;
  onState: (s: StateResponse) => void;
  onFestival: () => void;
};

export const PlayView = ({ state, board, onState, onFestival }: Props) => {
  const { puzzle, me } = state;
  const theme = THEMES[puzzle.theme];
  const [path, setPathState] = useState<Path>([puzzle.a]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealKey, setRevealKey] = useState<number>(0);
  const [matchedNow, setMatchedNow] = useState<number | null>(null);
  const [selected, setSelected] = useState<LanternView | null>(null);
  const [sharing, setSharing] = useState(false);
  const [sharedNow, setSharedNow] = useState(false);
  const shared = me.shared || sharedNow;
  const [rescuing, setRescuing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const setPath = (next: Path | ((p: Path) => Path)) => {
    setPathState(next);
    setError(null);
  };

  const finished = path[path.length - 1] === puzzle.b;
  const used = path.length - 1;
  const savedPathInvalid = me.submitted && (!me.path || validateHalf(board, me.path) !== null);

  // Live analysis: how many partner shapes could complete this half?
  // The solver is bounded (typically a few milliseconds), so it runs inline.
  const analysis = useMemo<SolveResult | null>(
    () => (finished && !me.submitted ? solveCompletions(board, path, { cap: 999, nodeLimit: 1_200_000 }) : null),
    [finished, path, board, me.submitted]
  );

  const impossible = !!analysis && analysis.exhaustive && analysis.count === 0;

  // After locking in, reveal how many partner shapes the half actually had.
  const mine = useMemo<SolveResult | null>(
    () => (me.submitted && me.path && !savedPathInvalid ? solveCompletions(board, me.path, { cap: 999, nodeLimit: 1_200_000 }) : null),
    [me.submitted, me.path, board, savedPathInvalid]
  );

  const submit = async () => {
    if (!state.username) {
      showLoginPrompt();
      return;
    }
    if (impossible) {
      buzz();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await submitPath(path);
      setMatchedNow(res.matchedNow);
      setRevealKey(Date.now());
      onState(res.state);
      const match = visibleLantern(board, res.state.me.featured);
      if (match) setTimeout(() => chime(match.golden), 1150);
    } catch (e) {
      buzz();
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      onState(await fetchState());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check for new players.');
    } finally {
      setRefreshing(false);
    }
  };

  const share = async () => {
    setSharing(true);
    try {
      const r = await shareResult();
      setSharedNow(true);
      showToast(r.message);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not share.';
      // the server only allows one share per puzzle; keep the button in step with it
      if (message.startsWith('You already shared')) setSharedNow(true);
      showToast(message);
    } finally {
      setSharing(false);
    }
  };

  // ------------------------------------------------------------ after submitting

  if (savedPathInvalid) {
    return (
      <div className="flex flex-col gap-3">
        <div className="ll-card p-4 text-center" role="alert">
          <h2 className="ll-title text-lg font-bold">Saved half does not fit this board</h2>
          <p className="text-sm text-(--muted) mt-2">
            Each half must be a continuous line from A to B. We could not display your saved half
            on this board, so it is hidden. Your saved data has been kept.
          </p>
          <button className="ll-btn ll-btn-primary px-4 py-2 mt-3 text-sm" onClick={refresh} disabled={refreshing}>
            {refreshing ? 'Reloading…' : 'Reload puzzle'}
          </button>
          {error && <p className="text-sm text-[#ffb3a1] mt-2">{error}</p>}
        </div>
        <div className="mx-auto w-full max-w-105"><Board board={board} path={[puzzle.a]} /></div>
        <BoardLegend theme={theme} golden={puzzle.golden.length > 0} />
      </div>
    );
  }

  if (me.submitted && me.path && rescuing) {
    return <RescueView state={state} board={board} onState={onState} onBack={() => { setRescuing(false); void refresh(); }} />;
  }

  if (me.submitted && me.path) {
    const featured = visibleLantern(board, me.featured);
    const shown = visibleLantern(board, selected) ?? featured;
    const others = me.lanterns.filter((l) => l.id !== featured?.id && visibleLantern(board, l));
    const possible = mine?.count ?? 0;
    return (
      <div className="flex flex-col gap-3">
        {me.newSince > 0 && (
          <div className="ll-card ll-pop px-4 py-2.5 text-center text-sm">
            ✨ <b>{me.newSince}</b> new stranger{me.newSince === 1 ? '' : 's'} completed your lantern while you were away!
          </div>
        )}
        {selected && (
          <button className="ll-btn ll-btn-ghost self-start px-3 py-1.5 text-xs" onClick={() => setSelected(null)}>
            ← Back to my submitted half
          </button>
        )}
        <div className={`ll-board-wrap mx-auto w-full max-w-105 ${shown ? 'll-lifted' : ''}`}>
          <Board
            board={board}
            path={shown?.a.path ?? me.path}
            partner={shown?.b.path ?? null}
            lit={!!shown}
            golden={shown?.golden ?? false}
            revealKey={`${revealKey}-${shown?.id ?? ''}`}
          />
        </div>

        <BoardLegend theme={theme} golden={puzzle.golden.length > 0} />
        <div className="ll-card p-4 flex flex-col gap-3 ll-fade-in" style={{ animationDelay: revealKey && shown ? '1.6s' : '0s' }}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-wider text-(--muted)">
                {shown ? (shown.golden ? '✨ Golden lantern' : 'Lantern completed') : 'Half submitted'}
              </div>
              <div className="ll-title text-lg font-bold leading-snug">
                {shown?.a.rescue ? (
                  <>
                    You rescued <span className="text-(--glow)">u/{shown.b.name}</span>
                  </>
                ) : shown?.b.rescue ? (
                  <>
                    Rescued by <span className="text-(--glow)">u/{shown.b.name}</span>
                  </>
                ) : shown ? (
                  <>
                    Completed with <span className="text-(--glow)">u/{shown.b.name}</span>
                  </>
                ) : (
                  'Waiting for a stranger…'
                )}
              </div>
              {!shown && (
                <p className="text-xs text-(--muted) mt-1 leading-relaxed">
                  Your half is saved. The other half stays hidden until a player matches you.
                  Check for new matches below, or help someone waiting.
                </p>
              )}
              {matchedNow !== null && matchedNow > 0 && (
                <p className="text-xs text-(--glow) mt-1">
                  You connected with {matchedNow} stranger{matchedNow === 1 ? '' : 's'} instantly!
                </p>
              )}
            </div>
            <div className="text-right shrink-0">
              <div className="text-3xl font-black leading-none">{me.compat}</div>
              <div className="text-[0.68rem] text-(--muted)">match{me.compat === 1 ? '' : 'es'} for your half</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="ll-chip" style={{ color: 'var(--ink)' }}>
              {me.rarity === 'rare' ? '💎' : me.rarity === 'master' ? '🌟' : me.rarity === 'bright' ? '🔆' : me.rarity === 'kindred' ? '🤝' : '🌙'}{' '}
              {RARITY_LABEL[me.rarity]}
            </span>
            {me.streak > 0 && <span className="ll-chip">🔥 {me.streak} day streak</span>}
          </div>
          {mine && (
            <p className="text-xs text-(--muted)">
              Puzzle analysis: <b className="text-(--ink)">{possible}{mine.exhaustive ? '' : '+'}</b> possible matching
              shape{possible === 1 ? '' : 's'}. This counts shapes, not players.
            </p>
          )}
          <div className="flex gap-2">
            <button className="ll-btn ll-btn-primary flex-1 py-2.5 text-sm" onClick={share} disabled={sharing || shared}>
              {shared ? '✅ Shared to comments' : sharing ? 'Sharing…' : '💬 Share to comments'}
            </button>
            <button className="ll-btn ll-btn-ghost flex-1 py-2.5 text-sm" onClick={onFestival}>
              🎆 See the festival
            </button>
          </div>
        </div>

        <div className="ll-card p-4 flex flex-wrap items-center gap-3">
          <div className="text-3xl shrink-0" aria-hidden="true">
            🛟
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-bold text-sm">Help an unmatched player</div>
            <p className="text-xs text-(--muted) leading-snug">
              {me.rescuesLeft === 0 ? 'You have used your rescue allowance for this puzzle.' : me.rescuesAvailable > 0
                ? `${me.rescuesAvailable} player${me.rescuesAvailable === 1 ? '' : 's'} you can help now.`
                : 'No players need your help right now. Check again as more people play.'}
            </p>
            <p className="text-xs text-(--muted) mt-1">
              Your allowance: {me.rescuesLeft} rescue{me.rescuesLeft === 1 ? '' : 's'} remaining for this puzzle.
            </p>
          </div>
          <button
            className="ll-btn ll-btn-primary px-4 py-2 text-sm shrink-0"
            onClick={() => setRescuing(true)}
            disabled={me.rescuesLeft === 0 || me.rescuesAvailable === 0}
          >
            {me.rescuesLeft === 0 ? 'Limit reached' : me.rescuesAvailable === 0 ? 'None available' : 'Rescue a player'}
          </button>
          <button className="ll-btn ll-btn-ghost w-full py-2 text-xs" onClick={refresh} disabled={refreshing}>
            {refreshing ? 'Checking…' : 'Check for new matches & rescues'}
          </button>
          {error && <p className="w-full text-xs text-[#ffb3a1]" role="alert">{error}</p>}
        </div>

        {(others.length > 0 || selected) && (
          <div className="ll-card p-3">
            <div className="text-xs uppercase tracking-wider text-(--muted) mb-2 px-1">
              Your lanterns: tap to view
            </div>
            <div className="flex gap-3 overflow-x-auto pb-1 ll-scroll">
              {[...(featured ? [featured] : []), ...others].map((l) => (
                <button
                  key={l.id}
                  className={`flex flex-col items-center gap-1 shrink-0 rounded-xl px-2 py-1 ${
                    shown?.id === l.id ? 'bg-white/10' : ''
                  }`}
                  onClick={() => {
                    setSelected(l);
                    setRevealKey(Date.now());
                  }}
                >
                  <Lantern cols={board.cols} a={l.a.path} b={l.b.path} golden={l.golden} seed={l.id} size={40} />
                  <span className="text-[0.65rem] text-(--muted) max-w-18 truncate">
                    {l.b.keeper ? 'Keeper' : `${l.a.rescue || l.b.rescue ? '🛟 ' : ''}u/${l.b.name}`}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------ drawing

  const warn = used > puzzle.budget - 2;
  return (
    <div className="flex flex-col gap-3">
      <div className="text-center text-sm text-(--muted) px-2">
        Draw one continuous line starting at <b className="text-(--ink)">A</b> and ending at <b className="text-(--ink)">B</b>.
        A stranger draws the other side independently. Together, the two lines must enclose every firefly
        and keep every {theme.thornName} outside.
      </div>
      <div className="mx-auto w-full max-w-105">
        <Board
          board={board}
          path={path}
          onPathChange={setPath}
        />
      </div>
      <BoardLegend theme={theme} golden={puzzle.golden.length > 0} />

      <div className="ll-card p-3 flex flex-col gap-2.5">
        <div className="flex items-center gap-3">
          <div className="text-xs text-(--muted) w-24 shrink-0">
            Moves <b className="text-(--ink)">{used}</b>/{puzzle.budget}
          </div>
          <div className={`ll-meter flex-1 ${warn ? 'll-meter-warn' : ''}`}>
            <span style={{ width: `${(used / puzzle.budget) * 100}%` }} />
          </div>
        </div>

        <div className="min-h-[2.6rem] text-sm text-center flex items-center justify-center" aria-live="polite">
          {!finished ? (
            <span className="text-(--muted)">
              {used === 0 ? 'Start at A. Tap or drag between the dots.' : 'Keep going until you reach B.'}
            </span>
          ) : impossible ? (
            <span className="text-[#ffb3a1]">
              No stranger could ever complete this half. Fireflies would escape or a {theme.thornName} would be trapped.
            </span>
          ) : analysis && analysis.count > 0 ? (
            <span>
              ✓ This half can be completed.{' '}
              <span className="text-(--muted)">Submit it to look for a player match. The other side stays hidden.</span>
            </span>
          ) : <span className="text-(--muted)">This shape needs a deeper check when you submit.</span>}
        </div>

        {error && <div className="text-sm text-center text-[#ffb3a1]">{error}</div>}

        <div className="flex gap-2">
          <button
            className="ll-btn ll-btn-ghost px-4 py-2.5 text-sm"
            onClick={() => setPath((p) => (p.length > 1 ? p.slice(0, -1) : p))}
            disabled={path.length <= 1 || busy}
            aria-label="Undo last move"
          >
            ↶ Undo
          </button>
          <button
            className="ll-btn ll-btn-ghost px-4 py-2.5 text-sm"
            onClick={() => setPath([puzzle.a])}
            disabled={path.length <= 1 || busy}
          >
            Clear
          </button>
          <button
            className="ll-btn ll-btn-primary flex-1 py-2.5 text-sm"
            onClick={submit}
            disabled={!finished || busy || impossible}
          >
            {busy ? 'Submitting…' : state.username ? 'Submit my half 🏮' : 'Log in to submit'}
          </button>
        </div>
      </div>
      <p className="text-center text-xs text-(--muted) px-4">
        {theme.weekday}: <b className="text-(--ink)">{theme.name}</b>. {theme.rule}. You get one half per puzzle.
      </p>
    </div>
  );
};
