# Meeting Notes

**English** | [简体中文](README.zh-CN.md)

> A local **macOS** meeting recorder, dual-track speaker timeline generator, and structured Markdown meeting notes plugin (MCP App + Skill + Native Swift Recorder) for **Google Antigravity**.

> [!IMPORTANT]
> **macOS 14.2+ Required for Audio Recording**
> Dual-track system audio and microphone capture relies directly on **macOS Core Audio Process Tap**, **AVFoundation**, and **Swift** (`MeetingRecorder.app`). Windows and Linux can still run the MCP server safely to browse, search, edit, and organize existing meeting notes and transcripts (showing a clear macOS-only banner for recording), while **audio capture requires macOS 14.2+ and Xcode Command Line Tools**.

---

## UI Preview

> Sample screenshots below use synthetic placeholder data to illustrate the live recorder and structured meeting notes views.

| Live Recorder & Device Monitor | Structured Notes, Participants & Editor |
| :---: | :---: |
| <img src="docs/preview-live.png" alt="Meeting Notes Live Recorder UI" width="380" /> | <img src="docs/preview-notes.png" alt="Meeting Notes Detail & Notes UI" width="380" /> |

---

## Requirements

- **Operating System (Recording)**: macOS 14.2 (Sonoma) or later
- **Build Toolchain**: Xcode Command Line Tools (`xcode-select --install`, including Swift, `cc`, and `codesign`)
- **Runtime**: Node.js 22+
- **Host Client**: Google Antigravity (supporting plugins, MCP Apps side pane / global view, and Skills)

---

## Key Features

- **Zero Unsigned Binaries in Plugin Bundles (Marketplace-Ready / Option B)**:
  - `npm run build:plugin` packages only the single-file UI (`plugin/ui/app.html`), executable MCP server (`plugin/scripts/meeting-mcp-server.mjs`), `meeting-notes` skill, and inspectable Swift/C sources (`plugin/sources/`). **No unsigned `.app` or `.node` binaries are distributed inside the plugin bundle.**
  - On first launch on macOS, clicking **Initialize Local Recorder** in the side pane compiles and locally signs `MeetingRecorder.app` (plus optional native helper `safe_openat.node`) directly into `${PLUGIN_DATA}/bin/`, keeping `${PLUGIN_ROOT}` read-only and avoiding cross-machine Gatekeeper quarantine issues.
  - Built-in pure-Node.js fallback keeps symlink-safe file operations working even without compiled native addons or on non-macOS hosts.
- **Dual-Track & Mic-Only Capture with Soft Mic Mute & Device-Switch Recovery**:
  - **Dual-track (`dual`)**: Captures global macOS system audio (remote participants) plus your microphone (local speaker) for Zoom, Google Meet, Microsoft Teams, Feishu/Lark, Tencent Meeting, and browser calls, producing mixed (`mix_*.m4a`), mic (`mic_*.m4a`), remote (`remote_*.m4a`) audio and speaker timelines (`timelines/chunk_*.json`).
  - **Pre-start & live Mic Mute**: Smooth ~10 ms click-free microphone mute toggle in Dual-Track mode while keeping system audio recording uninterrupted and speaker timelines intact.
  - **Headphone & Bluetooth Switch Hardening**: Monitors default input/output devices, `kAudioTapPropertyFormat`, and sample-rate transitions with coalesced ~4.5–4.8 s progressive retry backoff across wired headphones and Bluetooth A2DP/HFP switches.
  - **Mic-only (`mic`)**: Lightweight capture for in-person discussions or voice memos.
- **Participant Roster, Auto-Memory & Fast Text-Only Refinement**:
  - Add participant names before starting a recording or edit them anytime afterward (stored per meeting in `participants.json`, with local input autocomplete memory in `settings.json`).
  - Newly added/updated participants act as an authoritative name-correction lexicon during initial generation, or trigger **Refine by Participants** for rapid text-only transcript & notes alignment without re-reading `.m4a` audio (even after raw audio cleanup).
- **Inline Notes & Transcript Editor with Find & Replace**:
  - Edit saved Markdown notes or transcripts directly inside the History detail view with Write/Preview tabs and built-in **Find & Replace All**, including optional sync replacement into `transcript.md` when fixing names or terminology in notes.
- **Bilingual UI (EN / 中文) & Honest Global-View Fallback**:
  - Top-bar **EN / 中** toggle (defaults to **English**), **Recent Recordings** quick actions (**View Details**, **Delete** with inline confirmation), and automatic **Copy Prompt** guidance when opened from Antigravity's left-sidebar global view without direct session messaging.
- **XSS-Safe GFM Markdown Viewer & Local Retention Policies**:
  - Renders alerts/callouts, Action Items tables, fenced code blocks, nested/task lists, and adapts automatically to light/dark themes.
  - Raw audio retention modes (`manual`, `after_notes`, `days_7`) never delete untranscribed audio automatically.

---

## Quick Start

> Run in a **macOS 14.2+** terminal to install locally (default plugin dir `~/.gemini/config/plugins/meeting-notes`, manifest `name: "meeting-notes"`, `displayName: "Meeting Notes"`):

```bash
git clone https://github.com/nolinsun/meeting-notes.git
cd meeting-notes
npm install

# Optional (recommended): create local codesign cert "Local Meeting Recorder"
# to help macOS TCC retain Microphone / System Audio permissions across rebuilds
bash recorder-macos/scripts/setup-local-cert.sh

# Option A (Dev full build): compile UI, MCP server, native addon, and MeetingRecorder.app,
# then install atomically to ~/.gemini/config/plugins/meeting-notes
npm run install:plugin

# Option B (Marketplace-style local setup): install without prebuilt binaries under plugin/bin/;
# compile MeetingRecorder.app on demand via "Initialize Local Recorder" in the side pane
bash scripts/install-plugin.sh --option-b
```

Open **Meeting Notes** from Google Antigravity's conversation side pane **"+"** menu (or left-sidebar global view), or prompt the agent directly:

- `Open the Meeting Notes side pane and start recording a meeting`
- `Transcribe my most recent meeting and generate structured notes with action items`
- `Search past meeting notes and transcripts for budget or architecture decisions`

---

## macOS Permissions

Before recording for the first time, grant access to `MeetingRecorder` in **System Settings → Privacy & Security**:

1. **Microphone** (required for both Dual-Track and Mic-Only modes).
2. **Screen & System Audio Recording → System Audio Recording Only** (required for Dual-Track mode).

> [!TIP]
> Use the **Audio Permissions & Devices** strip in the side pane (**Check Permissions**, **Privacy Settings**, **Restart & Recheck**) to diagnose audio permissions at any time.

---

## Project Structure

```text
meeting-notes/
├── docs/                      # Synthetic English UI preview screenshots for README
│   ├── preview-live.png
│   └── preview-notes.png
├── recorder-macos/            # macOS Swift audio capture daemon sources (macOS 14.2+)
│   ├── Package.swift          # Swift Package manifest (.macOS("14.2"))
│   ├── Sources/MeetingRecorder/
│   └── scripts/               # "Local Meeting Recorder" cert setup & .app bundler scripts
├── mcp-server/                # MCP Server & macOS safe file I/O (with pure-Node fallback)
│   ├── native/                # safe_openat.c + swift_u64.swift
│   ├── scripts/               # test-native-fallback.mjs tests
│   └── src/                   # config / native / runtimeSetup / daemon / store / index
├── ui/                        # MCP App frontend (bundled to plugin/ui/app.html)
│   ├── src/                   # app.ts, i18n.ts (EN/中), markdown.ts, styles.css
│   └── scripts/               # build-ui.mjs & test-markdown.mjs
├── plugin/                    # Antigravity plugin manifest, skill, executable server & bundled sources
│   ├── plugin.json            # name: "meeting-notes", displayName: "Meeting Notes", v0.5.0
│   ├── mcp_config.json        # Launches ${PLUGIN_ROOT}/scripts/meeting-mcp-server.mjs
│   ├── README.md              # Marketplace documentation
│   ├── assets/logo.svg        # Plugin icon
│   ├── skills/meeting-notes/  # Transcription, participant refinement & structured notes workflow skill
│   ├── scripts/               # (build output) meeting-mcp-server.mjs
│   ├── sources/               # (build output) synced recorder-macos/ & native/ sources
│   └── ui/app.html            # (build output) single-file UI bundle
├── scripts/
│   ├── sync-plugin-sources.mjs# Sync buildable Swift/C sources into plugin/sources/
│   └── install-plugin.sh      # Atomic install to ~/.gemini/config/plugins/meeting-notes (--dest / --option-b)
└── package.json
```

---

## Development & Verification

```bash
# TypeScript typecheck
npm run typecheck

# Run Markdown renderer & pure-Node safe file I/O / store tests
npm test

# Build binary-free Marketplace/Option-B plugin bundle (UI + scripts/ + sources/)
npm run build:plugin

# Full local build (including native safe_openat.node + MeetingRecorder.app)
npm run build

# Validate plugin structure with the Antigravity CLI
agy plugin validate ./plugin --strict
```

---

## Privacy & License

- **Local Data Directory**: Inside Antigravity, recordings, timelines, participants, transcripts, and notes are stored strictly locally under `${PLUGIN_DATA}` (default `~/.gemini/antigravity/plugin_data/meeting-notes/`, or `~/Library/Application Support/MeetingNotes/` when running standalone without `--data-dir`). No recording data is uploaded to any third-party cloud.
- **License**: Released under the [MIT License](LICENSE).
