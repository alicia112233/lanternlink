import type { Theme } from '../../shared/themes';
import { CrackedIceMark } from './CrackedIceMark';

export const BoardLegend = ({ theme, golden = false }: { theme: Theme; golden?: boolean }) => (
  <div className="text-center text-xs text-(--muted) leading-relaxed px-2">
    <p>
      <span className="text-[#fff27a]">●</span> Fireflies inside · {theme.thornEmoji} {theme.thornName}s outside
      {golden && <> · ⭐ Optional bonus inside</>}
    </p>
    {theme.id === 'frozen' && (
      <p className="mt-1">
        <svg viewBox="-0.55 -0.2 1.1 0.4" width="28" height="12" className="inline-block align-middle mr-1" aria-hidden="true">
          <CrackedIceMark />
        </svg>
        <b className="text-[#ffb3a1]">Cracked ice</b> blocks a connection between dots. Draw around it.
        <span className="block">Cracked ice can be inside the lantern; 🧊 ice spikes must stay outside.</span>
      </p>
    )}
  </div>
);
