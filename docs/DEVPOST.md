# LanternLink

---

## 1. Project Story → "About the project"

---

## Inspiration

Most daily puzzles are solitary: you solve, you post your score, you compare. We wanted a daily puzzle where **other Redditors are part of your solution**, not just your leaderboard.

Paper-lantern festivals gave us the picture: thousands of strangers each light one lantern, and together they fill the sky. So in **LanternLink** you only ever draw *half* a lantern. Someone you've never met has to draw the other half.

## What it does

Every day the app posts a new map with fireflies ✦, thorns, and two glowing anchors, **A** and **B**.

1. **Draw half a lantern.** Drag one string from A to B along the grid, within a move budget.
2. **Commit blind.** While drawing, the game only tells you whether a stranger *could* complete your half. Once you lock it in, it reveals how many partner shapes you left room for. Three? Thirty? Every half is a small gamble.
3. **Strangers complete you.** Your half is matched against every half already submitted. Two halves fit when they touch only at the anchors and, together, hold **every firefly and no thorns**. Each fitting pair lights a lantern that floats into the subreddit's daily **Lantern Festival**.
4. **🛟 Rescue a lonely lantern.** After lighting your own, you get a real stranger's half that nobody has matched yet, fixed on the board. You must draw the *exact* missing half. Wrong shapes tell you why ("1 wasp is trapped"). The right one glows, and the stranger finds out next time they visit that someone lit their lantern.

Your score isn't speed, it's **compatibility**. Draw a versatile half that fits dozens of strangers (🌟 Master Connector), or a daring one that fits exactly one (💎 Rare Connection).

Around that core:

- **Automatic daily content.** A scheduler posts a freshly generated puzzle at midnight UTC and comments yesterday's festival recap.
- **Seven weekday themes**, each bending the rules: cracked ice you can't draw on, dense forests, tight budgets, far-apart anchors, an optional ✨ golden firefly, and a Sunday mega-map.
- **Streaks, a lantern album, rescues**, and a one-tap **share to comments** that posts a text-art picture of your half to start strategy talk in the thread.
- **No lonely first play.** If nobody fits you yet, the Lantern Keeper completes your lantern so you always get the reveal, until a real Redditor matches or rescues you.

## How we built it

LanternLink runs entirely inside a Reddit post on **Devvit Web**:

- **Client:** React 19 + Tailwind, with everything drawn in **SVG**: the grid, the glowing strings, the lantern fill, and the festival sky. Animations are pure CSS, and sounds are synthesized with WebAudio, so there are no image or audio assets to load.
- **Server:** Hono on Devvit's serverless Node runtime, with **Devvit Redis** for storage, the **Scheduler** for daily posts and recaps, an **install trigger**, **moderator menu actions**, and the **Reddit API** for custom posts and comments.
- **A shared puzzle engine** runs identically on the client (for instant feedback) and the server (for authority).

**Generating puzzles.** Each day's map comes from a seeded generator. It grows a random region of cells, traces its boundary as a loop, and splits that loop exactly in half at two anchors. Fireflies go inside, thorns hug the outside, and stones and cracked ice are scattered nearby. Every puzzle is therefore solvable by construction, and the same day always produces the same map.

**Deciding what's inside a lantern.** We use ray-casting parity. From the centre of each special cell \\(c\\), cast a ray to the right; every vertical string segment it crosses flips a bit. A half \\(h\\) gets a bitmask \\(m(h)\\), and because parity is just XOR, a lantern built from halves \\(h_1\\) and \\(h_2\\) has

$$
m(h_1 \cup h_2) = m(h_1) \oplus m(h_2).
$$

The lantern is valid exactly when \\(m(h_1) \oplus m(h_2) = F\\), where \\(F\\) has a 1 for every firefly and a 0 for every thorn. So for any half, its only possible partners are the ones whose mask equals \\(m(h_1) \oplus F\\).

**Matching at scale.** That identity turns matching into a lookup. Each submitted half is stored in a Redis sorted-set bucket keyed by its mask, and a new half reads the single complementary bucket. Then a cheap check confirms the two strings share no vertices except the anchors. Pairs are claimed with `hSetNX`, so two people submitting at the same moment never double-count.

**Counting partners.** A bounded depth-first search with a breadth-first distance-to-B lower bound (it prunes any path that can't reach B within the remaining budget) counts every possible complementary half, typically in a few milliseconds.

## Challenges we ran into

- **The cold start.** A two-player game feels empty when you're the first player of the day. The Lantern Keeper guarantees a reveal, and Rescue lets the next players turn lonely halves into real connections.
- **Making "rare" mean something.** Our first puzzles allowed hundreds of partner shapes per half, so the "rare" label meant nothing. We wrote a script that samples hundreds of random strings per day and measures how many are completable and how many partners the valid ones have. Splitting the loop exactly in half, tightening move budgets, and placing thorns against the lantern brought typical days down to a few dozen.
- **Making the golden firefly a real choice.** At first most lanterns caught it by accident. We moved it one ring further out and verify during generation that a golden lantern is reachable but not the default.
- **Fitting the feed.** Reddit's inline view can't scroll, so the launch screen had to show the map, live festival stats and a call to action in a single post-sized screen on both mobile and desktop.

## What we learned

Designing for *"can someone else complete this?"* changes how people think. Instead of optimising their own move, players start reasoning about what strangers will draw. That's exactly the kind of question Reddit comment threads love to argue about.

We also learned to treat game balance as an empirical question: measuring difficulty beat guessing it every time.

## What's next

Community-voted themes, weekly lantern albums, special collectibles for rare lantern shapes, and a "duet" mode where two friends in the same thread draw halves for each other.

---

## 2. Built with (tags)

Add these one at a time (Devpost allows up to 25):

```
devvit
devvit-web
reddit
reddit-api
typescript
react
tailwindcss
vite
hono
node.js
redis
svg
css-animations
web-audio-api
procedural-generation
```

---

## 3. "Try it out" links

| Link                         | Where to get it                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Playable demo post** | Run `npm run dev`, open the playtest URL it prints (`https://www.reddit.com/r/lanternlink_dev/?playtest=lanternlink`), open the LanternLink post, and copy that post's URL. Reddit only lets an unpublished app run on small subreddits (under 200 members), so this is the right place for judges to play. Make sure the subreddit is **public**. |
| **App page**           | `https://developers.reddit.com/apps/lanternlink` (exists after `npm run deploy` uploads the app)                                                                                                                                                                                                                                                         |
| **Source code**        | [github.com/alicia112233/lanternlink](https://github.com/alicia112233/lanternlink)                                                                                                                                                                                                                                                                            |

Before sharing the demo post, use the post's **⋯ menu → "LanternLink: add demo wanderers"**.

---

## 4. Project Media → Image gallery

Upload these six files from `docs/gallery/`, in this order (each is 1500×1000, a 3:2 ratio). Suggested captions:

| File                       | Caption                                                            |
| -------------------------- | ------------------------------------------------------------------ |
| `1-hero.png`             | LanternLink: a daily puzzle that takes two strangers to complete   |
| `2-how-it-plays.png`     | Draw half a lantern, commit blind, and a stranger's half closes it |
| `3-rescue.png`           | Rescue a lonely lantern: draw the exact half a stranger is missing |
| `4-festival.png`         | Every lantern floats into the subreddit's daily festival           |
| `5-daily-themes.png`     | Seven weekday themes, each with its own twist                      |
| `6-built-for-reddit.png` | Lives in the feed, with an automatic daily post and recap comment  |

The screenshots come from the local preview with demo players, which are labelled "(demo)" in the game. The recap comment in image 6 is an example of the comment format.

---

## 5. Video demo link

Devpost embeds a YouTube, Vimeo or Youku link. Record your phone screen (or desktop with the browser at phone width) while playing on your playtest subreddit. Aim for **60–90 seconds**:

| Time       | Show                                                                                   | Say / caption                                                                                  |
| ---------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 0:00–0:08 | The post in the subreddit feed (launch screen)                                         | "LanternLink: a daily puzzle that takes two strangers to complete."                            |
| 0:08–0:20 | Tap **Light a lantern**, flick through the tutorial                              | "You draw half a lantern. Somewhere on Reddit, a stranger draws the other half."               |
| 0:20–0:35 | Drag a string from A to B; show "✓ could complete"                                    | "Trap every firefly, keep thorns out. You don't learn how rare your half is until you commit." |
| 0:35–0:45 | **Lock in**: stranger's half draws in, lantern lights, counts appear             | "Every stranger whose half fits yours lights a lantern with you."                              |
| 0:45–1:00 | **Rescue**: wrong attempt ("1 wasp is trapped"), then the right one glowing      | "Then rescue a lonely stranger by drawing exactly the half they're missing."                   |
| 1:00–1:10 | **Festival** tab, then **Share to comments** and the comment in the thread | "Every lantern joins the subreddit's festival."                                                |
| 1:10–1:20 | **My lanterns** tab (streak, weekly themes)                                      | "A new sky every day, posted automatically, with a recap every night."                         |

Upload it as **Public** or **Unlisted** on YouTube, then paste the link into the form.
