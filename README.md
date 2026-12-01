<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="88" alt="Studybell logo" />
</p>

<h1 align="center">Studybell</h1>

<p align="center">
  A small, offline desktop app for Windows, macOS and Linux that turns "I'll learn this someday" into a few minutes of learning every day.
</p>

<p align="center">
  Tauri v2 · React · TypeScript · Rust · SQLite · Apache-2.0
</p>

---

## Why this app exists

I wanted to learn new things: AI, LLMs, the fundamentals underneath them. But I was distracted, my days filled up, and "learning" kept getting pushed to tomorrow. I'd tell myself *"I'll dedicate an hour every evening"*, and it never happened. Good intentions didn't help. I needed a **system**.

So I ([@rakcode](https://github.com/rakcode)) built Studybell: something that taps me on the shoulder every day and says *this is what to learn today, and this is what needs your attention*.

**About the name:** at school, the period bell rang and everyone simply went to class. Nobody had to find the motivation; the bell decided. Studybell is that bell for grown-up learning.

What we found while building it:

- **Willpower doesn't scale, defaults do.** A reminder that turns up at the same time every day works better than a plan in your head. Studybell sits in the system tray and shows up on schedule, whether you remembered or not.
- **"What should I study?" is a hidden tax.** Deciding what to do next takes the energy you meant to spend on learning. Studybell always shows one **next chapter**, so you can start in one click.
- **Long plans fail quietly.** A 47-week plan is exciting on day one and forgotten by week five. Splitting it into phases, weeks and small tasks makes progress visible. Overdue items surface on their own, so nothing gets dropped without you noticing.
- **Watching isn't learning.** The plan's own ground rule is *"if you can't explain it, rewatch it"*. Per-chapter notes and a daily learning log make you put things in your own words. That's where understanding comes from.
- **Streaks and small wins matter.** Seeing "Week 12 of 47", a progress bar and a day streak is a small, honest motivator.
- **Your learning data is yours.** No accounts, no cloud, no tracking. Everything lives in one SQLite file on your PC.
- **Any plan, from any source.** Plans are plain JSON. Write your own, or paste the built-in prompt into any AI chat assistant and get a plan for any subject in minutes.

If you've ever said "I really should learn X" and then didn't, this app is for you.

## Features

- **Meet Missy** 📚: Studybell's study buddy. She cheers when you finish, giggles when you tick something off, gets curious, worried when you slip and cross when the backlog piles up, and she's on reminders, the home screen and your desktop. Helpful, never in the way.
- **The bell rings daily**: a desktop notification plus a small popup with your next chapter, and **OK, I started learning / Snooze / Skip today**. Missed reminders fire once when your computer wakes up.
- **Bring your own buddy** 🎨: swap Missy for your own animated character in Settings → Buddy. Upload one PNG strip per action (idle, wave, cheer, focus, …) or import a whole sprite sheet with a `buddy.json`. You can also choose where the buddy lives: in a corner of the desktop while you study, only inside the app, or **roaming**: every so often it pops out for a little show on top of the taskbar (or Dock): peeking in, walking about, jumping, giggling, and leaving a different way each time. Grab it and it dangles; let go and it drops back onto the bar. Settings → Buddy → **Download buddy kit** has the prompts and a script to make your own character.
- **Study sessions + desktop buddy**: accept the reminder and your buddy sits in the corner of your screen with a session timer. Click it to jot today's notes; when you're done, pick what you finished (single chapters, or "finished the whole course") and it's all recorded.
- **Remember what you learn** 🧠: finish a chapter and Missy asks for a quick recall check: write what you remember, compare with your notes, rate yourself (Got it / Partly / Missed it). The chapter then comes back for short reviews after 1, 3, 7, 21, 60 and 150 days, with each "Got it" pushing it further out and a miss bringing it back tomorrow. Self-testing and spacing are the two study techniques research rates most effective. Due reviews show on Today and in the daily reminder.
- **Exams & quizzes** 📅: keep your exam, quiz and assignment dates in one place. Studybell reminds you a week before, the day before and on the morning of (you choose), shows a countdown on Today, and lets you note how it went afterwards.
- **"You're falling behind" alerts**: once a day, if past weeks still have open chapters or tasks, Studybell tells you how many and what they are.
- **Timeline home**: your dashboard is a timeline of every day you showed up, with sessions and their length, what you completed, and your notes, newest first.
- **Plan builder**: build a plan without touching JSON. Add courses, paste chapter lists (durations like `45m` or `1h20m` are understood), and Studybell spreads them across a calendar of weeks by your hours per week. Drag chapters between weeks, add tasks, start new phases. You can edit your active plan any time and your progress is kept.
- **Plan import**: or bring a JSON plan (from the built-in AI prompt, a friend, or your own). It's validated with clear errors such as `phases[2].weeks[0].chapters[1]: chapterId "z2h-9" not found in course "z2h"`.
- **Local profile with a PIN lock**: a simple 4–6 digit PIN, asked whenever you open Studybell or bring it back from the tray.
- **Weekly review**: a reminder (Sunday 18:00 by default) to tick off the week and carry over leftovers
- **Plan, Courses & Journal**: phases → weeks with overdue badges, per-chapter markdown notes, certificate tracking, and a searchable learning log with course/phase filters
- **Runs in the tray**: start at login, single instance, closing the window hides it to the tray
- **Your data is safe**: JSON backup/restore, automatic daily database copies (last 7 kept), Markdown progress report export
- Light/dark theme (follows the system), `Ctrl+K` search, `Ctrl+1…6` navigation

## Getting started

### Install

Grab the latest version from the [Releases page](https://github.com/rakcode/Studybell/releases/latest):

| Platform | File | Notes |
|---|---|---|
| **Windows 10/11** | `Studybell_x.y.z_x64-setup.exe` | Installs for your user; no admin needed. |
| **macOS 10.15+** (Apple Silicon and Intel) | `Studybell_x.y.z_universal.dmg` | Open the DMG and drag Studybell to Applications. |
| **Linux** (beta) | `.AppImage` or `.deb` | The tray icon needs a desktop with AppIndicator support. |

Studybell is built with [Tauri](https://tauri.app), so one codebase runs natively on all three. Windows is the most tested so far; macOS and Linux reports are very welcome.

> Until code-signing certificates are set up, your OS may warn about an unknown publisher. On Windows choose *More info → Run anyway*; on macOS right-click the app and choose *Open* the first time.

### Your first plan

1. Open Studybell, tell Missy your name and choose a PIN.
2. **Build a plan**: add your courses and chapters and let Studybell lay out the weeks. Or **Import plan JSON**: click **Copy LLM prompt**, paste it into any AI chat assistant, describe what you want to learn, and import the JSON it gives you.
3. Choose your reminder time. When the bell rings, click **OK, I started learning**. That's it.

**Forgot your PIN?** Quit Studybell from the tray, then run the Studybell executable once from a terminal with `--reset-pin` (it lives in the folder you installed it to). The PIN keeps people at your PC out of the app window; it doesn't encrypt your data.

The plan format is defined in [`examples/plan.schema.json`](examples/plan.schema.json). [`examples/sample-plan.json`](examples/sample-plan.json) is a small 2-week example, and [`examples/llm-learning-plan.json`](examples/llm-learning-plan.json) is a real 47-week plan.

## Development

**Requirements:** [Node.js](https://nodejs.org) 20.19+, [Rust](https://rustup.rs) (stable), and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS (Windows: WebView2 + VS C++ build tools; macOS: Xcode command line tools; Linux: webkit2gtk 4.1 and friends).

```powershell
npm install
npm run tauri dev       # run the app with hot reload
npm run typecheck       # TypeScript
cd src-tauri; cargo test   # Rust unit tests
npm run tauri build     # installer for your OS → src-tauri/target/release/bundle/
```

App data (`tracker.db`, `backups/`) lives in:

- Windows: `%APPDATA%\com.rakcode.studybell`
- macOS: `~/Library/Application Support/com.rakcode.studybell`
- Linux: `~/.local/share/com.rakcode.studybell`

> Desktop notifications often don't appear in `tauri dev` on Windows. Test them with the installed build. Start-at-login turns on automatically only in release builds.

### Project layout

```
examples/                 plan schema, sample, real plan, broken/ fixtures for tests
src/                      React frontend
  views/                  Today (timeline), Plan, Builder, Courses, Journal, Settings,
                          FirstRun, ReminderPopup, Buddy (desktop buddy window)
  components/             Mascot (Missy and custom buddies), lock/PIN, sessions, timeline, notes editor, palette
  lib/                    typed API (invoke wrappers), app state, helpers
src-tauri/src/
  plan.rs                 plan model + JSON Schema & referential validation
  reminder.rs             pure should_fire() reminder logic (daily, behind, weekly) + tests
  profile.rs              local profile + argon2-hashed PIN
  scheduler.rs            30 s background loop, toast/popup, snooze/skip, daily backup
  service.rs              all database logic (progress, sessions, timeline, search, backup, report)
  commands.rs             Tauri commands exposed to the frontend
  lib.rs                  tray, windows, plugins, startup
```

Principles we stick to:

- **Offline only.** No network calls, telemetry or accounts. Opening course links in your browser is the only exception.
- **Logic lives in Rust and is tested.** The frontend talks to Rust only through `invoke`. Decision logic such as `should_fire` stays as pure functions with unit tests.
- **Calm UI.** Quiet colours, no clutter, no dark patterns. A feature has to earn its place on screen.

## Ideas on the roadmap

- **Focus mode**: optionally block distracting websites (for example for one hour) while a study session runs. Likely approaches are a hosts-file entry managed through a one-time elevated helper, or a small browser extension. Not built yet; ideas and PRs welcome.
- More example plans for different subjects.
- Code-signing certificates for Windows and macOS (the pipeline is ready; see *Releases* below) and auto-update.

## Branches, commits and releases

We use a simple Git flow:

| Branch | Purpose |
|---|---|
| `main` | Released code only. Every merge into `main` publishes a new release. |
| `dev` | Integration branch. All work branches start here and merge back here. |
| `feat/<short-name>` | A new feature, e.g. `feat/focus-mode` |
| `fix/<short-name>` | A bug fix, e.g. `fix/snooze-midnight` |
| `docs/…`, `chore/…`, `refactor/…`, `ci/…` | Docs, maintenance, refactors, pipeline changes |

**Day-to-day flow**

```powershell
git switch dev; git pull                 # always start from the latest dev
git switch -c feat/my-change             # one branch per change
# ...work, commit with Conventional Commits...
git fetch origin; git merge origin/dev   # bring in the latest dev before pushing
git push -u origin feat/my-change
gh pr create --base dev --fill           # open the pull request into dev
```

- Pull requests into `dev` are **squash-merged**, so the PR title becomes the commit on `dev`. The title must follow [Conventional Commits](https://www.conventionalcommits.org): `feat: …`, `fix: …`, `docs: …`, `refactor: …`, `perf: …`, `test: …`, `chore: …`, `ci: …`. Add `!` (e.g. `feat!: …`) for breaking changes. CI checks this.
- A release is a pull request from `dev` into `main`, merged with a **merge commit** (not squashed) so each change keeps its own line in the release notes.
- Don't push directly to `main` or `dev`; protect both branches on GitHub (*Settings → Branches*: require a pull request and the **CI** check).

**How releases work** ([`.github/workflows/release.yml`](.github/workflows/release.yml))

On every push to `main` the pipeline:

1. Works out the next version from the commits since the last `v*` tag ([`scripts/release.mjs`](scripts/release.mjs)): `feat` → minor, `fix`/others → patch, breaking → major (minor while we're on 0.x). The first release uses the version in `package.json`.
2. Writes release notes grouped into **New features**, **Bug fixes**, **Performance** and **Other changes**.
3. Builds Windows (`.exe`), macOS (universal `.dmg`) and Linux (`.AppImage`, `.deb`) in parallel, signing them when certificates are configured.
4. Publishes the GitHub release with the notes and installers, and tags it `vX.Y.Z`.

Signing secrets (*Settings → Secrets and variables → Actions*); without them, builds are published unsigned:

| Secret | What it is |
|---|---|
| `WINDOWS_CERTIFICATE`, `WINDOWS_CERTIFICATE_PASSWORD` | Your Windows code-signing certificate as a base64-encoded `.pfx`, and its password |
| `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD` | Your "Developer ID Application" certificate as a base64-encoded `.p12`, and its password |
| `APPLE_SIGNING_IDENTITY` | e.g. `Developer ID Application: Your Name (TEAMID)` |
| `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID` | For notarization: your Apple ID, an app-specific password, and your team ID |

To base64-encode a certificate on Windows: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("cert.pfx")) | Set-Clipboard`.

[`ci.yml`](.github/workflows/ci.yml) runs on every push to `dev` and every pull request: TypeScript typecheck and build, `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test`, and the PR title check.

## Contributing

Contributions are welcome: code, docs, bug reports, design feedback, and **example plans** for other subjects.

1. **Talk first for anything big.** Open an issue (or comment on an existing one) before starting a large feature or refactor, so we can agree on the approach. Small fixes can go straight to a pull request.
2. **Fork and branch from `dev`** (never `main`) with a short descriptive name, such as `fix/snooze-midnight` or `feat/plan-export`. See *Branches, commits and releases* above. Open your pull request **into `dev`**.
3. **Keep changes focused.** One problem per pull request. Avoid unrelated reformatting.
4. **Add or update tests.** Anything touching validation, reminders, progress or backups needs a Rust test in the matching module. Add a fixture to `examples/broken/` for new validation errors.
5. **Check before you push.**
   ```powershell
   npm run typecheck
   cd src-tauri; cargo test; cargo fmt --check; cargo clippy --all-targets -- -D warnings
   ```
   Then merge the latest `dev` into your branch before pushing.
6. **Write a clear PR description.** Say what changed and why, how you tested it, and add screenshots for UI changes (light **and** dark theme).
7. **Use Conventional Commits** for commit messages and the PR title, e.g. `fix(reminders): weekly reminder fired twice after snooze`. They drive the version number and the release notes.

**Good first contributions:** example plans for new subjects, translations of UI text, accessibility improvements, documentation, and more test cases for `should_fire`.

**Out of scope for now:** cloud sync, accounts, mobile apps, AI features inside the app, and scraping course websites. Studybell is deliberately small and offline.

By contributing, you agree that your contributions are licensed under the project's [Apache License 2.0](LICENSE).

## Raising issues

Before opening an issue, **search existing issues** to avoid duplicates. Then pick the right template:

### 🐞 Bug reports

Please include:

- **What happened** and **what you expected** to happen
- **Steps to reproduce**, as precisely as possible
- **Studybell version** (installer name or release) and your **OS and version** (e.g. Windows 11 23H2, macOS 14.5, Ubuntu 24.04)
- **Plan import errors:** the exact error message, and the plan JSON if you can share it (remove anything private)
- **Reminder problems:** your reminder settings (time, days, snooze, skip-if-done) and whether the PC was asleep or off
- **Screenshots** for visual problems

**Never attach your `tracker.db` or a backup file publicly.** They contain your personal notes and logs.

### 💡 Feature requests

Describe the **problem first**, then your idea. For example: "I study on my commute and miss reminders" is more useful than "add mobile notifications". Explain who it helps and how often it comes up.

### 🔒 Security issues

Please **don't** open a public issue. Report it privately through GitHub's *Security → Report a vulnerability* on the repository.

### ❓ Questions

For "how do I…" questions (writing a plan JSON, for example), use GitHub Discussions if it's enabled, or open an issue with the `question` label.

## License

[Apache License 2.0](LICENSE) © 2026 rakcode

Made by someone who kept saying "I'll learn it tomorrow", for everyone else who does too.
