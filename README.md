# google-workspace-wayland

> A lightweight, unofficial Google Workspace desktop client for Linux built for **native Wayland + PipeWire screen sharing** out of the box.

![Platform](https://img.shields.io/badge/platform-Linux%20(Wayland%20%7C%20X11)-informational)
![Electron](https://img.shields.io/badge/electron-37-47848F)
![Snap](https://img.shields.io/badge/snap-core24%20%7C%20strict-82BEA0)
![License](https://img.shields.io/badge/license-MIT-blue)

[![Get it from the Snap Store](https://snapcraft.io/en/light/install.svg)](https://snapcraft.io/google-workspace-wayland)

[![google-workspace-wayland](https://snapcraft.io/google-workspace-wayland/badge.svg)](https://snapcraft.io/google-workspace-wayland)
[![google-workspace-wayland](https://snapcraft.io/google-workspace-wayland/trending.svg?name=0)](https://snapcraft.io/google-workspace-wayland)

![Google Workspace Wayland screenshot](assets/screenshot.png)

## Why `google-workspace-wayland`?

Many unofficial Linux Electron wrappers default to XWayland (causing blurry text on fractional scaling), break screen sharing on Wayland, stay on older bases (`core18`/`core20`/`core22`), or burn CPU in the background. `google-workspace-wayland` is built differently:

- **Native Wayland + PipeWire screen sharing:** Launches with `--ozone-platform=wayland` and `WebRTCPipeWireCapturer` on `core24` + `extensions: [gnome]` for crisp fractional scaling and working Google Meet screen sharing.
- **Zero DOM injection:** Uses Electron 37's `BaseWindow` + separate `WebContentsView`s — **0** calls to `executeJavaScript` or `insertCSS` — so Gmail, Calendar, Drive, Docs, Sheets, or Meet updates won't break the app.
- **Hardened & strictly confined:** Snap `confinement: strict` on Ubuntu 24.04 (`core24`), plus renderer hardening (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`), explicit host allowlist (`ALLOWED_HOST_SUFFIXES`), and explicit permission allowlist (`ALLOWED_PERMISSIONS`). External links open safely in your default browser.
- **Low background CPU & smart RAM:** `backgroundThrottling: true` cuts idle CPU when hidden in the tray, and inactive Workspace tabs automatically hibernate after 10 minutes while keeping `gmail` pinned for your unread badge.
- **Lean, modern package:** Trimmed Electron 37.10.3 build (~**102 MB** `.snap`) sharing the host `gnome-46-2404` and `mesa-2404` runtimes.

## Features

- **Built-in Workspace tabs** in the title bar: **Gmail · Calendar · Drive · Docs · Sheets · Meet**
- **Native Wayland & PipeWire screen sharing** via `xdg-desktop-portal` for **Google Meet**
- **Zero DOM injection** — uses Electron `BaseWindow` with separate `WebContentsView`s for the custom title bar and Google Workspace
- **GNOME-matching custom title bar** — right-side **Minimize / Maximize / Close** and **Always-on-top pin**, left-side **Back / Forward / Reload**
- **Unread count & tray badge** — parses `(N)` from Gmail's page title and renders a red dot on the tray icon
- **Persistent session** (`persist:google-workspace`) — stays signed in across restarts
- **Keep screen awake** (`powerSaveBlocker`) toggle
- **Persistent zoom** (`Ctrl+=` / `Ctrl+-` / `Ctrl+0`, clamped `50%–250%`)
- **Clear Cache & Sign Out** — confirmation dialog that resets cookies, local storage, service workers, IndexedDB, and HTTP cache

## Installation

### From the Snap Store

```bash
sudo snap install google-workspace-wayland
snap connect google-workspace-wayland:camera
snap connect google-workspace-wayland:audio-record
snap connect google-workspace-wayland:screen-inhibit-control
```

### Run from Source

```bash
git clone https://github.com/sabghat90/google-workspace-wayland-linux.git
cd google-workspace-wayland-linux
npm install
./launch.sh
```

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+=` / `Ctrl++` | Zoom in |
| `Ctrl+-` | Zoom out |
| `Ctrl+0` | Reset zoom |
| `Ctrl+R` | Reload |
| `Ctrl+Q` | Quit completely (instead of minimizing to tray) |

## Building & Publishing the Snap

```bash
~/wayland-snaps/build-in-warm-lxd.sh .
snapcraft login
snapcraft register google-workspace-wayland
snapcraft upload --release=edge ~/wayland-snaps/builds/google-workspace-wayland_1.0.0_amd64.snap
```

## Resource Usage (Measured)

Measured on a 4-core Linux Wayland system (real RAM from cgroup v2 `memory.stat` `anon` + `shmem`; CPU from a 2s `/proc` sample on a 400% max 4-core scale) with `backgroundThrottling: true` and 10-minute idle tab hibernation enabled (`gmail` pinned for tray badge):

| State | Processes | Real RAM | Live CPU% |
| :--- | ---: | ---: | ---: |
| **Open (active window)** | 11 | 629.3 MiB | 1.0% |
| **Closed to tray (background)** | 11 | 615.3 MiB | **1.0%** |

> Across all 6 `*-wayland` snaps running simultaneously, closing them to the tray dropped combined live CPU from **51.3% → 2.6%** (~95% reduction, <0.7% of total 4-core capacity). Inactive tabs hibernate automatically after 10 minutes hidden.

## Disclaimer

`google-workspace-wayland` is an **unofficial** community wrapper around Google Workspace on the web. It is not affiliated with, endorsed by, or sponsored by Google LLC. Google, Gmail, Google Drive, Google Docs, Google Sheets, Google Calendar, and Google Meet are trademarks of Google LLC.

## License

[MIT](LICENSE)
