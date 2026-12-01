import type { Theme } from '../../shared/themes';

export const BoardLegend = ({ theme, golden = false }: { theme: Theme; golden?: boolean }) => (
  <p className="text-center text-xs text-(--muted) leading-relaxed px-2">
    <span className="text-[#fff27a]">●</span> Fireflies inside · {theme.thornEmoji} {theme.thornName}s outside
    {golden && <> · ⭐ Optional bonus inside</>}
  </p>
);
