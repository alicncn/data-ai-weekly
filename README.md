# Data & AI Weekly

Automation for a weekly English-language YouTube show that summarizes the most
important Data & AI papers, blog posts and news of the week, with transparent
references and short explanations of the terms that come up.

## Pipeline

| Phase | Step | Status |
|---|---|---|
| 0 | Project skeleton, data schema, config | ✅ |
| 1 | Collect and rank the week's sources | ✅ |
| 2a | Editorial: Claude adds missed stories (web search), screens every candidate, picks the episode | ✅ |
| 2b | Write a 9–10 min script with references and term notes | ✅ |
| 3 | Narration with a cloned voice (Fish Audio), subtitles | ✅ |
| 4 | Video rendering (Remotion, 1080p) | ✅ |
| 5 | YouTube upload (private first, published after review) | ⏳ |
| 6 | Weekly schedule with a human approval step | ⏳ |

## Phase 1: collecting sources

Sources live in [`config/sources.yaml`](config/sources.yaml): papers
(Hugging Face Daily Papers, arXiv), newsletters and independent blogs, AI lab
blogs, data engineering blogs, and community signal (Hacker News, r/MachineLearning).

```bash
npm install
npm run check-sources          # is every source reachable and fresh?
npm run collect                # last 7 days → data/weeks/<YYYY-Www>/
npm run collect -- --until 2026-12-07 --only openai,anthropic --no-verify
```

Output per week:

- `sources.json`: every item found in the window, ranked, validated with zod
  (`src/lib/schema.ts`). Items marked `shortlisted` go to the script step.
- `report.md`: readable top list, per-category shortlist, source health, dropped items.

How it works:

1. **Fetch.** Each source has a `kind`: `rss`, `html-index` (sites without a
   feed: open the newest article pages and read their date), `arxiv`,
   `hf-papers`, `hackernews`, `reddit`. A failing source is reported, never fatal.
2. **Window.** Only items published in the last 7 days are kept.
3. **Merge.** Duplicates are merged by canonical URL (tracking params removed;
   arXiv / HF Papers / alphaXiv links collapse to the arXiv id) or identical title.
   HN and Reddit posts mostly contribute their points to the original article.
4. **Score.** Source weight + HF upvotes + HN points/comments + Reddit score +
   number of sources that picked the item up (`src/collect/rank.ts`).
5. **Shortlist + link check.** Best 60 overall plus best 12 per category; each
   link is checked. Broken links are dropped; links that block bots are flagged.

The editorial call (importance and practical value over hype) is made in Phase 2.

## Phase 2a: editorial (Claude)

`npm run editorial` reads the week's `sources.json` and runs three Claude steps
(`src/editorial/`):

1. **Discover.** Claude uses web search to find important stories of the week
   that the feeds missed (cloud keynotes, model releases, papers). Each find
   must be inside the window; its link is checked; duplicates are dropped.
2. **Screen.** Every candidate (feeds + web search, ~1,500 a week) is scored
   in batches for relevance to data/AI engineers, practical value and
   importance, with a hype flag. Popularity only adds up to one point.
3. **Select.** The best 40 go to Claude, which picks 8–10 stories in sections
   (top stories, papers, models & products, data engineering, worth reading),
   a deep-dive pick, and short explanations of the terms that need them.
   Stories can only reference real candidates, so every link is traceable.

Output: `editorial.json` and `editorial.md` next to the week's sources.

Claude runs through **Claude Code in print mode**, so it uses your Claude
subscription, not an API key:

1. On your computer: `claude setup-token` (log in with your Claude account).
2. Save the token it prints as the repository secret `CLAUDE_CODE_OAUTH_TOKEN`
   (Settings → Secrets and variables → Actions).

Locally, a logged-in `claude` CLI is enough. `CLAUDE_MODEL` (default `opus`)
picks the model.

## Phase 2b: script (Claude)

`npm run script` turns the week's `editorial.json` into `script.json` and
`script.md` (format v2). An episode is a cold open, the channel intro, three
main stories, 3–4 briefs, one quick-hits round, one paper explained (question,
method, findings, what it means; the link comes last), and an outro. The word
budget comes from the narrator's pace (default 120 wpm, measured on the cloned
voice): 1,020–1,124 words, so the episode stays under 10 minutes.

The voice is conversational: it talks to the viewer, opens each story with a
hook, keeps sentences short, and the narrator may add a clearly framed
opinion. Terms are not defined in the narration; they go to on-screen cards.
Claude opens each story's primary link with WebFetch before writing and
attributes claims ("AWS says…"). Segments may only cite URLs from the
editorial; the description's numbered reference list is built without Claude.

Each segment also carries a visual plan: beats (`source-page`, `headline`,
`quote`, `graph`, `stat`, `compare`, `terminal`, `term`), each starting at a
cue phrase from the narration so the video can time it to the voice.

`src/script/tone.ts` checks the draft locally, without Claude: average and
maximum sentence length, dictionary-style definitions, hype words, stock
phrases, repeated openers, talking to the viewer, and that every cue is in the
narration. One call, plus one revision only if a hard rule (length, coverage,
episode shape) breaks or the tone check finds real problems. Beats that can't
be rendered are dropped with a warning.

GitHub Actions: `Write script` takes the run ID of a `Weekly sources and
editorial` run and reuses its output, so nothing is collected or selected again.

## Phase 3: narration (Fish Audio)

`npm run narrate` voices every script segment with your cloned voice on
[Fish Audio](https://fish.audio), using the timestamped TTS endpoint so
subtitles follow the real word timings. Segments are joined with 0.6 s
pauses into `audio/narration.mp3`, with `narration.srt` (≤2 lines of 42
characters, ≤6 s per cue) and `timing.json` (each segment's start and end,
used for the video and YouTube chapters).

The joined narration is brought to YouTube's loudness target (**-14 LUFS
integrated, -1 dBTP true peak**) in two `loudnorm` passes, after a gentle
70 Hz high-pass; the result is logged and stored in `timing.json`.

**Turkish subtitles.** `npm run subtitles` translates `narration.srt` into
`narration.tr.srt` with Claude (one call, plus one short call only for cues
that read too fast; `CLAUDE_SUBTITLE_MODEL`, default `sonnet`). Cues and
times stay the same as the English master; each cue gets a character budget
from its duration (20 characters a second), names stay in English with
Turkish suffixes. The `Narrate` workflow runs it after the voice; a failure
there is only a warning, so a Fish Audio run is never lost.

Setup: create an API key at fish.audio and save it as the repository secret
`FISH_API_KEY`. The voice is looked up by title (`data-ai-weekly` by
default). GitHub Actions: `Narrate` takes the run ID of a `Write script` run.

## Phase 4: video (Remotion)

`npm run render` turns `script.json`, `audio/narration.mp3` and
`audio/timing.json` into `video/<week>.mp4` (1920×1080, 30 fps, H.264 + AAC)
with [Remotion](https://www.remotion.dev). Each scene follows the narration
timing: an intro with the episode title and date range, one scene per story
(section chip, headline, numbered sources, bullets revealed as the story
plays, term cards), a deep-dive scene and an outro. A chapter bar runs along
the bottom. It also writes `video/chapters.txt` for the YouTube description.
Subtitles are not burned in: `narration.srt` is uploaded to YouTube instead.

`npm run render -- --stills` renders one PNG per scene for a quick preview.
Locally, point `REMOTION_BROWSER` at a Chrome/Chromium binary; otherwise
Remotion downloads its own headless browser. GitHub Actions: `Render video`
takes the run ID of a `Narrate` run and needs no secrets.

Remotion is free for individuals and companies with up to three people;
larger companies need a [company license](https://www.remotion.pro/license).

## YouTube package

`npm run package` makes the upload package for a week without rendering the
episode (only one still), in `video/`:

- `title.txt`: the script writes five title options in the same Claude call,
  scored 1–5 for curiosity, clarity and honesty; the chosen one must be honest
  (4+), under 100 characters (70 to avoid cutting), without hype words or
  all-caps.
- `description.txt`: a short intro, chapters (from 0:00, each ≥ 10 s), every
  numbered source with its link, the terms explained on screen, and an AI
  voice disclosure (`--disclosure` to change it). Terms are dropped first if it
  would pass YouTube's 5,000 characters.
- `thumbnail.jpg` (1280×720) and `thumbnail-small.png` (320 px, how it looks
  in a phone feed): the channel nameplate, 1–3 lines (≤ 6 words) with one on
  the yellow marker, and 1–2 logos, from the script's `packaging.thumbnail`.
  Older scripts get text made from the title.
- `package.md`: the title options and every check.

The `Render video` workflow runs it after the render.

**Pronunciation.** `config/pronunciations.yaml` lists how the voice should say
names it gets wrong (arXiv → "archive"). Only the voice gets the spoken form:
Fish Audio's word times are mapped back to the real spelling, so subtitles and
visual cues do not change. `npm run narrate` writes `audio/names.txt`, the
names not on the sheet with the time they are first said, to listen to.

## Quality check

`npm run qc` checks a rendered episode before it goes to YouTube and writes
`video/qc.md`:

- **Loudness** of the final audio against -14 LUFS / -1 dBTP.
- **Photosensitive flashing** (WCAG 2.3.1): more than three flashes, or more
  than three saturated-red flashes, in any second over a quarter of the frame
  or of any half-size window fails the run.
- **Subtitles**, English and Turkish: at most 2 lines of 42 characters,
  20 characters a second, 0.7–7 s on screen, no overlaps; the Turkish file
  must keep the master's cues and times.
- **Contact sheets** (`video/sheet-NN.jpg`): one frame every 5 seconds, for a
  look by eye before publishing.

The `Render video` workflow runs it after the render and uploads the report
and sheets with the video.

## Development

```bash
npm test         # vitest, offline fixtures
npm run typecheck
```

GitHub Actions: `CI` runs tests on every push; `Collect sources` can be run
manually and publishes the report in the job summary plus the JSON as an artifact.
