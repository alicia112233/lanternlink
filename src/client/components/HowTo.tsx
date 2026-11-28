import { useMemo, useState } from 'react';
import { buildBoard, type Puzzle } from '../../shared/engine';
import { Board } from './Board';

// A tiny hand-made example: anchors on the left and right of the middle row.
const EXAMPLE: Puzzle = {
  v: 1,
  day: 0,
  theme: 'garden',
  w: 3,
  h: 3,
  a: 4,
  b: 7,
  fireflies: [3, 4],
  thorns: [1],
  golden: [],
  stones: [],
  cracks: [],
  budget: 5,
};
const HALF_ME = [4, 8, 9, 10, 11, 7];
const HALF_STRANGER = [4, 5, 6, 7];
const HALF_BAD = [4, 0, 1, 2, 3, 7];

const STEPS = [
  {
    title: 'Draw half a lantern',
    body: 'Drag a glowing string from anchor A to anchor B. You only have a limited number of moves.',
    path: HALF_ME,
    partner: null as number[] | null,
    bad: false,
    lit: false,
  },
  {
    title: 'A stranger draws the other half',
    body: 'Somewhere on Reddit, someone draws their own string. If the two halves only touch at the anchors, they close into a lantern.',
    path: HALF_ME,
    partner: HALF_STRANGER,
    bad: false,
    lit: true,
  },
  {
    title: 'Trap every firefly, keep thorns out',
    body: 'A lantern only lights if every firefly ✦ is inside and every thorn is outside. This stranger’s half would trap the nettle, so it does not match.',
    path: HALF_ME,
    partner: HALF_BAD,
    bad: true,
    lit: false,
  },
  {
    title: 'Versatile or rare?',
    body: 'The more strangers your half fits, the brighter you shine. Fit exactly one for a Rare Connection. Then rescue lonely strangers by drawing the half they are missing.',
    path: HALF_ME,
    partner: HALF_STRANGER,
    bad: false,
    lit: true,
  },
];

export const HowTo = ({ onClose }: { onClose: () => void }) => {
  const [i, setI] = useState(0);
  const board = useMemo(() => buildBoard(EXAMPLE), []);
  const step = STEPS[i]!;
  const last = i === STEPS.length - 1;
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="howto-title"
    >
      <div className="ll-card ll-pop w-full max-w-sm p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="ll-chip">How to play · {i + 1}/{STEPS.length}</span>
          <button className="text-[var(--muted)] text-sm px-2" onClick={onClose} aria-label="Close tutorial">
            Skip
          </button>
        </div>
        <div className="mx-auto w-44">
          <Board
            board={board}
            path={step.path}
            partner={step.partner}
            lit={step.lit}
            bad={step.bad}
            revealKey={i}
            compact
          />
        </div>
        <h2 id="howto-title" className="ll-title text-xl font-bold text-center">
          {step.title}
        </h2>
        <p className="text-sm text-[var(--muted)] text-center leading-relaxed min-h-[4.5rem]">{step.body}</p>
        <div className="flex gap-2 justify-center" aria-hidden="true">
          {STEPS.map((_, k) => (
            <span
              key={k}
              className="h-1.5 rounded-full transition-all"
              style={{ width: k === i ? 20 : 6, background: k === i ? 'var(--glow)' : 'rgba(255,255,255,0.25)' }}
            />
          ))}
        </div>
        <div className="flex gap-2">
          {i > 0 && (
            <button className="ll-btn ll-btn-ghost flex-1 py-2.5" onClick={() => setI(i - 1)}>
              Back
            </button>
          )}
          <button
            className="ll-btn ll-btn-primary flex-1 py-2.5"
            onClick={() => (last ? onClose() : setI(i + 1))}
          >
            {last ? 'Start drawing' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
};
