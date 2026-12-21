<div align="center">

# ▶ Lectern

**Turn Telegram channels and Google Drive folders into a clean, distraction‑free course player.**

Courses with modules and progress, series and movies, a book reader, and a news feed, on your desktop, in English, Spanish or Portuguese.

[English](README.md) · [Português (Brasil)](README.pt-BR.md)

![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)
![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-informational)
![Languages](https://img.shields.io/badge/UI-EN%20%7C%20ES%20%7C%20PT--BR-4865ff)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

</div>

> [!IMPORTANT]
> Lectern is a **player**. It doesn't host, share or unlock any content. It only shows videos that **your own** Telegram account or Google Drive account can already access. Use it only with content you have the right to watch, and follow the [Telegram Terms of Service](https://telegram.org/tos), the [Google Drive Terms](https://www.google.com/drive/terms-of-service/) and the creators' copyrights.

---

## Table of contents

- [Why Lectern?](#why-lectern)
- [Features](#features)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Installation](#installation)
- [Getting started with Telegram](#getting-started-with-telegram)
- [The course index message (Telegram)](#the-course-index-message-telegram)
- [Using Google Drive](#using-google-drive)
- [Using the app](#using-the-app)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Languages](#languages)
- [Privacy and security](#privacy-and-security)
- [Performance](#performance)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [Project structure](#project-structure)
- [Building installers](#building-installers)
- [Contributing](#contributing)
- [License](#license)
- [Acknowledgements](#acknowledgements)

---

## Why Lectern?

A lot of online courses end up stored as a **Telegram channel** with hundreds of videos, or as a **Google Drive folder** with dozens of subfolders. Watching them there is painful:

- there's no clear order, and you can't tell which module a video belongs to;
- you lose track of what you've already watched;
- seeking in large videos is slow, and closing the app means starting over;
- PDFs, ZIPs and other materials get lost between the videos.

Lectern reads those sources and shows them as a proper course: **modules in an accordion, a real video player, progress per lesson and per course, notes, and a materials tab.** Everything runs locally on your computer.

## Features

**Sources**
- 📨 **Telegram channels** via your own account (MTProto). Channels with a **pinned course index message** become courses automatically, and in **Choose channels** you decide what every other channel is, or hide it.
- 📁 **Google Drive folders**: browse *My Drive*, *Shared with me* and *Shared drives*, then pick exactly which folders become courses. Access is **read-only**.

**Library**
- 🎛️ **Choose channels**: one page to switch each channel on or off and pick its type (course, videos, series, movies, books, comics, news, deals, recipes, jobs, photos, audio). Filters and search help with hundreds of channels.
- 📺 **Series** and 🎬 **Movies** tabs, each with its own search.
- 📚 **Books**: EPUB books open as one continuous page you scroll from start to finish, with a table of contents, the percentage read, adjustable text size and your position saved. PDF and comics (CBZ/CBR) open page by page.
- 📰 **Explore**: the latest posts from your news, deals, recipes and jobs channels in one feed, with filters by type and by channel, and search. Photo galleries and an audio player (podcasts, audiobooks) live here too.
- ↩️ **Back** button (also <kbd>Alt</kbd>+<kbd>←</kbd> or the mouse's back button) to return to the previous screen.

**Organization**
- 🧩 **Modules from the course index.** The `=`, `==`, `===` headings of the index become modules and sub-sections, and lesson tags such as `#F013` are matched to their videos.
- 🗂️ **Modules from Drive subfolders**, with natural ordering ("Lesson 2" comes before "Lesson 10"). Large course *packs* (for example `Courses/01 - Python/…`) get **categories** with modules inside.
- 🧹 **Clean titles**: removes channel signatures such as "By @channel", trailing emojis and leading index tags.

**Player**
- ▶️ Instant seeking through a local streaming server with HTTP Range support.
- ⚡ **Fast start**: parallel read-ahead, an in-memory chunk cache, and pre-loading on hover and for the next lesson.
- ⏯️ Resumes where you stopped, has an optional autoplay of the next lesson, and plays at 0.75× to 3× speed.
- 🖼️ Mini player (picture-in-picture) and casting to a TV on your network (DLNA).
- ⌨️ Keyboard shortcuts for everything you do often.

**Study tools**
- ✅ Progress per lesson, per module and per course, plus a "Continue watching" row on the home page.
- 📊 A progress page and a weekly activity strip.
- 📝 Notes per lesson, saved automatically.
- 📎 A **Materials** tab with the course's files (ZIP, PDF, spreadsheets…). Split archives (`.zip.001`, `.002`…) are detected.
- ⬇️ Download any video or file to your computer.

**Everything else**
- 🌍 Interface in **English, Spanish and Brazilian Portuguese**, switchable at any time.
- 🎨 Light, dark or system theme.
- ☁️ An optional **Lectern account** syncs your progress and notes with other computers and the Android app.
- 🔒 Your Telegram session and Google token stay on your computer, encrypted by the operating system. No telemetry.

## Screenshots

The screenshots use fictional channels and content.

**Home**: what you were watching, courses in progress and your week.

![Home](docs/screenshots/en/home.png)

**Course page**: player, modules with progress, notes and materials.

![Course page](docs/screenshots/en/course.png)

**Series**: series and movies get their own tabs.

![Series](docs/screenshots/en/series.png)

**Book reader**: the whole book in one scroll, with a table of contents and text size.

![Book reader](docs/screenshots/en/book.png)

**Explore**: news, deals, recipes and jobs in one feed.

![Explore](docs/screenshots/en/explore.png)

**Choose channels**: turn channels on or off and pick what each one is.

![Choose channels](docs/screenshots/en/channels.png)

## How it works

```
 ┌──────────────────────┐        ┌──────────────────────────────┐
 │ Telegram (MTProto)   │        │ Google Drive API (read-only) │
 │ your own account     │        │ OAuth 2.0 + PKCE             │
 └──────────┬───────────┘        └───────────────┬──────────────┘
            │  GramJS                            │  fetch
            ▼                                    ▼
 ┌─────────────────────────────────────────────────────────────┐
 │ Electron main process                                       │
 │  • finds courses (index message / chosen Drive folders)     │
 │  • 512 KB–2 MB chunk cache, parallel read-ahead             │
 │  • local media server on 127.0.0.1 (HTTP Range, random token)│
 └──────────────────────────────┬──────────────────────────────┘
                                │  http://127.0.0.1:<port>/<token>/v/…
                                ▼
 ┌─────────────────────────────────────────────────────────────┐
 │ Renderer (sandboxed): course list, modules, <video> player  │
 └─────────────────────────────────────────────────────────────┘
```

- Videos are **never downloaded in full** just to play. The player asks for byte ranges, and Lectern fetches only those pieces from Telegram or Drive, a few chunks ahead of playback.
- The renderer is sandboxed, has `contextIsolation` turned on and a strict Content‑Security‑Policy. It talks to the main process only through a small API exposed in `preload.js`.

## Requirements

| | |
|---|---|
| Operating system | Windows 10/11, macOS 12+ or a modern Linux distribution |
| To run from source | [Node.js](https://nodejs.org/) 20 or newer and npm |
| Telegram | A Telegram account and your own **API ID / API hash** (free, see below) |
| Google Drive (optional) | A Google account and your own **OAuth client** (free, see below) |

## Installation

### From source

```bash
git clone https://github.com/bbrunabrito/Lectern.git
cd Lectern
npm install
npm start
```

### Installer (Windows)

Download `Lectern-Setup-<version>.exe` from the [latest release](https://github.com/bbrunabrito/Lectern/releases/latest) and run it. The installer isn't code-signed yet, so Windows SmartScreen may warn you: click **More info → Run anyway**.

For macOS or Linux, build an installer yourself (see [Building installers](#building-installers)). The result goes to `dist/`.

## Getting started with Telegram

Telegram requires every app that signs in with a user account to have its own API credentials. Creating them is free and takes about two minutes.

1. Open **[my.telegram.org/apps](https://my.telegram.org/apps)** and sign in with your phone number.
2. Create an application. Any name and short name will do, and the platform can be "Desktop".
3. Copy the **`api_id`** (a number) and the **`api_hash`** (32 hexadecimal characters).
4. Open Lectern, paste both values and click **Continue**.
5. Enter your phone number in international format, then the code Telegram sends you. If your account has two-step verification, enter your password too.

After you sign in, Lectern looks for courses in your channels. Then open **Choose channels** to switch on the other channels you want and pick their type. The first scan can take a few minutes if you're in hundreds of channels. Courses appear as they're found, and the result is cached, so later launches are instant.

> [!NOTE]
> Lectern signs in as **you**, like any other Telegram client. Your session is saved on this computer (encrypted), and **Sign out** ends it on Telegram's side too.

## The course index message (Telegram)

A Telegram channel is recognized as a course **automatically when one of its pinned messages is a course index**. (Without an index, you can still set its type to *Course* in **Choose channels**.) That's the "table of contents" message many course channels pin, with `=` headings and hashtags that link to each video. For example:

```text
Click here to see the navigation menu.
Use the # tags to jump to a lesson.

Documents
#Doc001

= 01 MANDATORY VIDEO (how to make the most of the course)
#F001

= 02 The GUIDE Method (introduction to the concepts)
== The fundamentals of the method
#F002 #F003 #F004 #F005

= 06 Maximum Execution
== 1. The beginning - 4 productivity myths
=== 1. Motivation (discipline)
#F013
=== 2. Effort
#F014
```

How Lectern reads it:

| In the index | In Lectern |
|---|---|
| `= Title` (level 1) | **Module**, with the number taken from the title when there is one |
| `== Title` (level 2) | **Sub-section** inside the module |
| `#F013` | The lesson whose caption starts with `#F013` |
| `#Doc001` | A downloadable document. These are ignored as lessons and listed under **Materials** |
| `🪿=>`, `🪿=>🪿=>` | Also understood as levels 1 and 2 |

Rules and tips:

- The message must be **pinned**. If an index is split across several consecutive messages, Lectern joins them.
- A message counts as an index when it has at least **three numbered tags** (`#F001`, `#A12`, …) and at least one `=` heading or a `#Doc…` tag. Ordinary pinned posts, such as ads or rules, are ignored.
- Lessons that aren't mentioned in the index are still listed, under **Other lessons**.
- Channels you join are checked as soon as they appear. Channels that were already checked are re-checked automatically every 7 days. Inside a course, **More → Refresh lessons** reloads its videos and its index right away.

## Using Google Drive

Google Drive is optional. To use it you create your own OAuth client once. It's free, and it means no third party ever has access to your account.

### 1. Create your Google credentials

1. Open the **[Google Cloud Console](https://console.cloud.google.com/projectcreate)** and create a project with any name.
2. Enable the **[Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com)** for that project.
3. Open **[Google Auth Platform](https://console.cloud.google.com/auth/overview)** and set up the app as **External**, with your email as support and contact address. Under **Audience**, add your own email as a **test user**.
4. Go to **[Clients](https://console.cloud.google.com/auth/clients)** and create an **OAuth client ID** of type **Desktop app**.
5. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`) and the **Client secret**.

> [!TIP]
> While the Google Cloud app is in **Testing**, Google expires the sign-in every **7 days**. To avoid reconnecting every week, click **Publish app** under *Audience*. Since the app isn't verified by Google, the sign-in page shows *"Google hasn't verified this app"*. Click **Advanced → Go to …** to continue, because it's your own app.

### 2. Connect and choose folders

1. In Lectern, open **Google Drive** in the sidebar, paste the Client ID and secret, and click **Save**.
2. Click **Connect with Google**. Your browser opens, you sign in, and you approve **read-only** access.
3. Browse **My Drive**, **Shared with me** or **Shared drives**, open folders, and click **+ Add** on each folder that should become a course.

Only the folders you add appear in Lectern. You can remove them at any time.

### How folders become courses

```
My Course/                     → course
├── 01 - Introduction/         → module 1
│   ├── 1 Welcome.mp4          → lesson
│   └── slides.pdf             → material
├── 02 - Basics/               → module 2
│   ├── Part A/                → sub-section
│   │   └── lesson.mp4
│   └── lesson 10.mp4
└── extras.zip                 → material
```

- Videos become lessons and every other file becomes a material. Native Google Docs, Sheets and Slides are skipped.
- Order is **natural** by name, so `2` comes before `10`.
- A wrapper folder (a single subfolder with no videos, such as `Course/Course/…`) is skipped automatically.
- **Course packs.** When almost no video sits in the first level (for example `Pack/Courses/01 - Python/…`), the first level becomes a **category** and the second level becomes the **modules**.
- **Shortcuts** to folders and files are followed.
- The first time you open a large folder, Lectern reads every subfolder. That took about 20 s for roughly 1,000 folders and 3,000 videos in our tests. After that it's cached and opens instantly, and changes are picked up in the background.

> [!WARNING]
> If the owner of a shared folder **disabled downloads** for viewers, Google won't let those videos play outside its own website. Lectern marks them with a 🔒 and *Blocked by the owner*.

## Using the app

- **Home**: a greeting, *Continue watching* (the courses you started, most recent first) and a preview of your courses.
- **My courses**: every course, with tabs for *All*, *In progress*, *Not started*, *Completed*, *Telegram* and *Google Drive*, and a search box at the top.
- **Progress**: your totals, plus a bar for each course you've started.
- **Series**, **Movies** and **Books**: one tab for each, filled by the channels you marked with that type.
- **Book reader**: scroll through the whole book, jump to a chapter with the list or the ‹ › arrows, and change the text size with **A−** / **A+**. Lectern reopens the book where you stopped.
- **Explore**: the feed of your news, deals, recipes and jobs channels. Filter by type or by channel, search, and click a post to read it in full. Explore shows posts with text or photos; a channel that only has videos belongs to another type.
- **Choose channels**: a switch to show or hide each channel and a list to set its type. Hiding a channel doesn't delete your progress or leave the channel on Telegram.
- **Back**: the ‹ button next to the page title returns to the previous screen.
- **Course page**:
  - Use the player and its controls for **Previous**, **Next**, **Mark complete**, **Autoplay next** and **Speed**.
  - The **Course content** panel lists modules as an accordion with progress for each one. Use **Pending** to hide finished lessons and **Expand all** to open every module. The search box finds lessons by title, or whole modules by name.
  - Tabs: **Overview** (caption and details), **Notes** (saved automatically), **Materials** (download files) and **More** (download the video, refresh lessons, lesson order, shortcuts).
- A lesson is marked complete automatically after you watch 92% of it. You can also toggle it by hand.
- **Right panel**: the current week (days you studied get a dot), your numbers and the courses in progress.

## Keyboard shortcuts

| Key | Action |
|---|---|
| <kbd>Space</kbd> | Play / pause |
| <kbd>←</kbd> / <kbd>→</kbd> | Back / forward 5 s |
| <kbd>J</kbd> / <kbd>L</kbd> | Back / forward 10 s |
| <kbd>P</kbd> / <kbd>N</kbd> | Previous / next lesson |
| <kbd>F</kbd> | Fullscreen |
| <kbd>[</kbd> / <kbd>]</kbd> | Slower / faster (0.25× steps) |
| <kbd>Alt</kbd>+<kbd>←</kbd> | Back to the previous screen |

## Languages

Lectern speaks **English**, **Español** and **Português (Brasil)**.

- On first launch it follows your system language, falling back to English.
- To change it, use the language selector at the top-right of the sign-in screens, or in **account menu → Language**. The change is immediate and remembered.
- Error messages from Telegram and Google Drive, and the browser page shown after connecting Google, follow the same language.

**Adding a language:** all strings live in [`renderer/i18n.js`](renderer/i18n.js). Copy the `en` block, translate it, and add the language to `LANGS` (and to `resolveLang` if you want it picked automatically). The test suite checks that every language has exactly the same keys.

## Privacy and security

- **No telemetry.** Lectern talks to Telegram and Google directly from your computer.
- **Optional Lectern account**: if you sign in to one, your progress, notes, history, channel choices, reading positions, favorites, your Telegram API ID/hash and phone number are synced through Firebase (Google Cloud), where only your account can read them. Videos, files and your Telegram session never leave your computer. Without signing in, nothing is synced.
- **Update check**: on launch, Lectern asks GitHub which release of [bbrunabrito/Lectern](https://github.com/bbrunabrito/Lectern/releases) is the latest (one request, no data sent besides the request itself) and shows a notice when there's a newer one.
- **Local storage**, in the app data folder:
  - Windows: `%APPDATA%\Lectern`
  - macOS: `~/Library/Application Support/Lectern`
  - Linux: `~/.config/Lectern`
- **What's stored**: progress, notes, settings, the course list cache, thumbnails, and (encrypted) your Telegram session, your API credentials and your Google refresh token.
- **Encryption**: secrets are protected with Electron's [`safeStorage`](https://www.electronjs.org/docs/latest/api/safe-storage) (DPAPI on Windows, Keychain on macOS, libsecret/kwallet on Linux).
- **Google access** is **read-only** (`drive.readonly`). This scope is required to browse *Shared with me*, but Lectern only lists and opens the folders you add. **Disconnect** revokes the token at Google.
- **Local media server**: it listens only on `127.0.0.1`, uses a random token per launch and accepts only local `Host` headers, which protects against DNS rebinding.
- **Renderer hardening**: `sandbox`, `contextIsolation`, no Node integration, a strict CSP, and external links always open in your browser.

## Performance

- **Telegram**: files are read in 512 KB chunks, with up to 4 chunks downloaded in parallel ahead of the player and a 128 MB in-memory cache. Hovering a lesson pre-loads its beginning and end, where the MP4 index often lives, and the next lesson is pre-loaded automatically. The connection to Telegram's file servers is opened at launch.
- **Google Drive**: the same idea, with 2 MB chunks, because each Drive request takes about a second to start. Folder trees are read with 32 parallel requests and cached.
- **Background work yields to you.** Channel scanning pauses while you're watching or opening a course, so it never competes with the video.
- Telegram limits how many requests an account can make (`FLOOD_WAIT`). Lectern waits and retries automatically. A large first scan just takes longer.

## Troubleshooting

<details>
<summary><b>A channel I joined doesn't show up</b></summary>

It needs a **pinned** course index message (see [the format](#the-course-index-message-telegram)). New channels are checked as soon as they appear, but a channel that was already checked without an index is only re-checked after 7 days. Groups are hidden by default; enable **Include groups** in the account menu.
</details>

<details>
<summary><b>"Could not play this video. Unsupported format?"</b></summary>

Chromium plays MP4/H.264, WebM and most MOV files. MKV, AVI and some codecs (HEVC without hardware support) may not play. Use **More → Download this video** and open it with VLC or another player.
</details>

<details>
<summary><b>Google Drive: "Your connection expired"</b></summary>

Your Google Cloud app is probably in **Testing**, which expires sign-ins after 7 days. Publish it (see the tip in [Using Google Drive](#1-create-your-google-credentials)) and connect again.
</details>

<details>
<summary><b>Google Drive: some lessons show 🔒 "Blocked by the owner"</b></summary>

The folder owner disabled downloads for viewers. Google doesn't allow those files to be streamed outside drive.google.com, so there's nothing Lectern can do. Ask the owner, or watch them on the Drive website.
</details>

<details>
<summary><b>Google sign-in: "Google didn't send a refresh token"</b></summary>

Remove Lectern's access at [myaccount.google.com/permissions](https://myaccount.google.com/permissions) and click **Connect with Google** again.
</details>

<details>
<summary><b>Telegram: "Too many attempts" / slow first scan</b></summary>

That's Telegram's rate limit (`FLOOD_WAIT`). Wait a few minutes. Lectern resumes by itself, and later launches use the cache.
</details>

<details>
<summary><b>Materials ending in .001, .002…</b></summary>

They're parts of a single archive. Download all of them to the same folder and open the `.001` file with 7‑Zip or WinRAR.
</details>

<details>
<summary><b>How do I reset everything?</b></summary>

Sign out in the app, then delete the app data folder listed in [Privacy and security](#privacy-and-security).
</details>

## Development

```bash
npm install     # dependencies
npm start       # run the app
npm test        # offline test suite (no Telegram/Google access needed)
```

The tests (`test/run.js`) use mocked Telegram and Google Drive responses and cover:

- course index parsing;
- HTTP Range streaming (alignment, chunk boundaries, suffix ranges, 416 errors, the chunk cache);
- expired file references;
- the local server's security checks;
- Google OAuth with PKCE (including a wrong `state`);
- Drive folder crawling (ordering, sections, wrappers, course packs, shortcuts);
- token refresh and revocation;
- blocked downloads;
- translations.

Stack: **Electron 45**, **[GramJS](https://github.com/gram-js/gramjs)** (`telegram`) for MTProto, the Google Drive REST API v3 through `fetch`, and plain HTML/CSS/JS for the UI. There's no framework and no bundler.

## Project structure

```
main.js               Electron main process: window, IPC, data-folder migration
preload.js            safe bridge between the UI and the main process
src/telegram.js       Telegram: sign-in, channel scan, lessons, chunked streaming
src/course-index.js   parser for the pinned course index message
src/drive.js          Google Drive: OAuth (PKCE), folder browsing/crawling, streaming
src/server.js         local HTTP media server (Range, token, host check)
src/store.js          progress, notes, settings, caches and encrypted secrets
src/lessons.js        lesson titles and ordering helpers
renderer/index.html   UI markup
renderer/app.js       UI logic (home, courses, course page, Drive, player)
renderer/i18n.js      translations (EN, ES, PT-BR), shared with the main process
renderer/styles.css   UI styles
renderer/fonts/       Urbanist font (SIL OFL 1.1)
test/run.js           offline tests (npm test)
```

## Building installers

```bash
npm run dist          # Windows (NSIS installer)
npm run dist:mac      # macOS (run on a Mac)
npm run dist:linux    # Linux (AppImage)
```

The installers go to `dist/`. Build each platform on that platform. Code signing isn't configured, so Windows SmartScreen and macOS Gatekeeper will warn on first launch until you sign the builds.

## Contributing

Issues and pull requests are welcome.

1. Fork the repository and create a branch.
2. Keep the UI translated: add every new string to **all three** languages in `renderer/i18n.js`.
3. Run `npm test` and check that it passes.
4. Describe what changed and how you tested it.

Please don't open issues asking where to find courses or how to bypass restrictions. Lectern only plays content your account can already access.

## License

Lectern is released under the [MIT License](LICENSE).

The bundled **Urbanist** font is licensed under the [SIL Open Font License 1.1](renderer/fonts/OFL-Urbanist.txt).

## Acknowledgements

- [Electron](https://www.electronjs.org/)
- [GramJS](https://github.com/gram-js/gramjs), the Telegram MTProto client for JavaScript
- [Urbanist](https://github.com/coreyhu/Urbanist) by Corey Hu (SIL OFL 1.1)
- UI inspired by modern course dashboards on Dribbble
