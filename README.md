# LanternLink

**A puzzle that takes two strangers to complete.**

LanternLink is a daily puzzle game that runs inside a Reddit post. Every day there is a new map with fireflies, thorns and two glowing anchor points. Each player draws **half** of a lantern: one string from anchor A to anchor B. Then, without seeing each other's work, other Redditors draw their halves. Whenever two halves fit together into a lantern that holds every firefly and keeps every thorn out, that pair of strangers lights a lantern together, and it floats up into the community's daily Lantern Festival.

You don't win by beating anyone. You win by drawing something a stranger can complete.

## Who it is for

- **Players:** anyone who likes a quick daily puzzle (1–3 minutes). It works on mobile and desktop.
- **Moderators:** communities that want a daily ritual their members do together. The app posts a new puzzle every day and comments a festival recap, with no ongoing work needed.

## How to play

1. Open today's LanternLink post and tap **Draw my half**. The legend shows what belongs inside (glowing fireflies) and outside (the day's hazards, including wasps 🐝 on Saturdays).
2. Drag a string from **A** to **B** along the dotted grid. You have a limited number of moves (the string meter shows how many are left). Drag back over your string to undo, or use **Undo** / **Clear**.
3. When you reach B, the game checks whether any stranger could ever complete your half:
   - **✓ Completable**: you can lock it in. How *rare* it is stays secret until you do.
   - **✗ Impossible**: a firefly would always escape or a hazard would always be trapped, so you can't submit it. Try another shape.
4. Tap **Submit my half**. You get one half per puzzle. The game then reports how many possible matching shapes your half has. This is a puzzle analysis, not a count of players. There is no partner-path hint while drawing.
5. The game matches your half against every half already submitted:
   - Two halves fit if they only touch at the anchors and, together, enclose **all fireflies** and **no thorns**.
   - If someone already fits, your lanterns light up with them right away.
   - If nobody fits yet, only your submitted half is shown with a waiting message. Both halves reveal after a real player match. Use **Check for new matches & rescues** to refresh, or return later.
6. **Help an unmatched player** (up to 3 rescues per puzzle). The game separately shows how many players you can help and your remaining allowance. **Rescue a player** is disabled when none are available. Rescue mode shows an unmatched stranger's half in blue. Draw the missing half from A to B without crossing their line. It only glows when every firefly is inside and every hazard is outside. **Complete their lantern** submits the rescue. **Skip** costs nothing; skipped players can be revisited.
7. Tap **Share to comments** to post a text picture of your half and your result in the comments, then visit the **Festival** tab to see every lantern lit today.

### Daily themes

| Day | Theme | Twist |
|---|---|---|
| Monday | Firefly Garden | Classic rules |
| Tuesday | Frozen Lake | Cracked-ice edges can't be drawn on |
| Wednesday | Enchanted Forest | Dense trees block more paths |
| Thursday | Underwater Lanterns | Tighter string budget |
| Friday | Twin Shores | Anchors far apart, larger map |
| Saturday | Golden Fireflies | An optional golden firefly: catch it together for a ✨ golden lantern |
| Sunday | Mega Lantern Festival | Bigger map, longer strings |

### Scores and collections

- **Strangers fit:** how many other players' halves (and rescues) complete yours. This keeps growing all day as more people play.
- **Rescued:** how many lonely lanterns you have lit for strangers.
- **Rarity:** 💎 Rare Connection (exactly 1), 🤝 Kindred Spirit (2–5), 🔆 Bright Lantern (6–20), 🌟 Master Connector (21+).
- **My lanterns tab:** your daily streak, best streak, total lanterns lit, and an album of your recent lanterns.
- **Festival tab:** today's lanterns floating in the night sky (tap one to see who made it), total lanterns, players, stranger links, rescues, golden lanterns, the top "master connectors" and the rare connections.

## Setting it up (moderators)

1. Install the app on your subreddit.
2. On install, the app automatically creates today's LanternLink post.
3. Every day at **00:01 UTC** the app automatically:
   - posts the new daily puzzle, and
   - comments a **Lantern Festival recap** of yesterday's puzzle (lanterns lit, players, stranger connections, golden lanterns, master connector, rarest lantern) on yesterday's post and on today's post.
4. There is nothing to configure. Optional moderator menu actions:
   - **Subreddit menu → "LanternLink: post today's puzzle"**: creates today's post if it doesn't exist yet (otherwise takes you to it).
   - **Subreddit menu → "LanternLink: post another copy of today's puzzle"**: an extra post for today's puzzle (it shares the same festival).
   - **Post menu → "LanternLink: post festival recap"**: comments the current recap on demand.
   - **Post menu → "LanternLink: add demo wanderers"**: adds 8 sample halves, clearly labelled "(demo)", so a brand-new install can show matching straight away. Intended for testing and demos.

Older puzzle posts stay playable. Playing them doesn't count toward streaks.

## Important notes

- **Data and privacy.** For each puzzle the app stores your Reddit username, the half you drew, and your match counts, plus your streak and album. Everything expires automatically **30 days** after it was last updated. Nothing leaves Reddit: the app makes no external network requests.
- **Comments.** "Share to comments" posts only when you tap it. It posts on your behalf where Reddit allows it, otherwise from the app account with your username in the text. Daily recaps are posted by the app account.
- **Logged-out visitors** can look at the puzzle and the festival. Locking in a half requires logging in.
- **Waiting for a match.** The game no longer generates a Keeper partner. Older Keeper paths are hidden from puzzle and album displays; previously recorded historical totals are retained.

## For developers

Built with Devvit Web: React 19 + SVG on the client, a Hono server, and Devvit Redis, Scheduler and Reddit API.

```
src/shared/engine.ts   puzzle generator, path validation, compatibility test, completion solver
src/shared/themes.ts   the seven daily themes and day numbering (day 1 = 2026-01-01 UTC)
src/server/core/       Redis storage, matching, daily posts, recap and share text
src/server/routes/     /api/* (state, submit, share) and /internal/* (scheduler, trigger, menu)
src/client/            splash.html (inline feed view) and game.html (expanded view)
tools/local-preview/   runs the real server routes against in-memory mocks for offline testing
```

**How matching works.** Inside/outside is decided by ray-casting parity: each firefly or thorn cell flips a bit every time the loop crosses the ray to its right. A loop's bitmask is the XOR of its two halves' masks. So each submission is stored in a Redis bucket keyed by its mask, and a new half only needs to scan the single bucket of masks that complement it. Then a cheap "touch only at anchors" check runs on those candidates. Pairs are recorded with `hSetNX`, so simultaneous submitters never double-count. The client and server share the same solver, which counts possible partner shapes with a bounded depth-first search, typically in a few milliseconds.

```bash
npm install
npm run login          # once
npm run dev            # playtest on your dev subreddit
npm run preview:local  # offline preview at http://localhost:5174/splash.html?u=alice
npm run test:integration # regression checks using in-memory Redis
npm run deploy         # type-check, lint, upload a private version (no review)
npm run publish:after-hackathon   # submit for Reddit app review; only after the hackathon ends
node tools/make-icon.mjs   # regenerate assets/icon.png
```
