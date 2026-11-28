import type { StateResponse } from '../../shared/api';
import { RARITY_LABEL, rarityOf } from '../../shared/engine';
import { THEMES, dateOfDay, themeForDay, type ThemeId } from '../../shared/themes';
import { Lantern } from '../components/Lantern';

const WEEK: ThemeId[] = ['garden', 'frozen', 'forest', 'underwater', 'shores', 'golden', 'festival'];

export const MeView = ({ state }: { state: StateResponse }) => {
  const { me } = state;
  const todayTheme = themeForDay(state.today).id;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-4 gap-2">
        <div className="ll-card p-3 text-center">
          <div className="text-2xl">🔥</div>
          <div className="text-2xl font-black">{me.streak}</div>
          <div className="text-[0.65rem] text-[var(--muted)]">day streak</div>
        </div>
        <div className="ll-card p-3 text-center">
          <div className="text-2xl">🏆</div>
          <div className="text-2xl font-black">{me.bestStreak}</div>
          <div className="text-[0.65rem] text-[var(--muted)]">best streak</div>
        </div>
        <div className="ll-card p-3 text-center">
          <div className="text-2xl">🏮</div>
          <div className="text-2xl font-black">{me.totalLanterns}</div>
          <div className="text-[0.65rem] text-[var(--muted)]">lanterns lit</div>
        </div>
        <div className="ll-card p-3 text-center">
          <div className="text-2xl">🛟</div>
          <div className="text-2xl font-black">{me.rescuesTotal}</div>
          <div className="text-[0.65rem] text-[var(--muted)]">rescued</div>
        </div>
      </div>

      <div className="ll-card p-3">
        <div className="text-xs uppercase tracking-wider text-[var(--muted)] mb-2">Lantern album</div>
        {me.album.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            {state.username
              ? 'Your lanterns will be collected here, one per day.'
              : 'Log in and light a lantern to start your album.'}
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {me.album.map((e) => {
              const t = THEMES[e.theme];
              return (
                <div key={e.day} className="flex flex-col items-center gap-1 rounded-xl bg-white/5 p-2 text-center">
                  {e.partner ? (
                    <Lantern cols={e.puzzle.w + 1} a={e.path} b={e.partner} golden={e.golden} seed={`${e.day}`} size={44} />
                  ) : (
                    <div className="h-[50px] flex items-center text-2xl">🌙</div>
                  )}
                  <div className="text-[0.7rem] font-bold leading-tight">#{e.day}</div>
                  <div className="text-[0.62rem] text-[var(--muted)] leading-tight">{t.name}</div>
                  <div className="text-[0.62rem] leading-tight">
                    {e.compat} fit · {RARITY_LABEL[rarityOf(e.compat)]}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="ll-card p-3">
        <div className="text-xs uppercase tracking-wider text-[var(--muted)] mb-2">This week’s skies</div>
        <ul className="flex flex-col gap-1.5">
          {WEEK.map((id) => {
            const t = THEMES[id];
            const isToday = id === todayTheme;
            return (
              <li
                key={id}
                className={`flex items-center gap-3 rounded-lg px-2 py-1.5 ${isToday ? 'bg-white/10' : ''}`}
              >
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ background: t.glow, boxShadow: `0 0 8px ${t.glow}` }}
                />
                <span className="w-9 shrink-0 text-[var(--muted)] text-xs">{t.weekday.slice(0, 3)}</span>
                <span className="min-w-0 flex flex-col">
                  <span className="text-sm font-semibold leading-tight">
                    {t.name}
                    {isToday && <span className="ml-2 text-[0.65rem] text-[var(--glow)]">TODAY</span>}
                  </span>
                  <span className="text-[0.7rem] text-[var(--muted)] leading-tight">{t.rule}</span>
                </span>
              </li>
            );
          })}
        </ul>
        <p className="text-[0.65rem] text-[var(--muted)] mt-2">
          A new puzzle is posted every day at midnight UTC ({dateOfDay(state.today + 1).toUTCString().slice(0, 11)}{' '}
          is next).
        </p>
      </div>
    </div>
  );
};
