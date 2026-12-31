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

## Disclaimer

`google-workspace-wayland` is an **unofficial** community wrapper around Google Workspace on the web. It is not affiliated with, endorsed by, or sponsored by Google LLC. Google, Gmail, Google Drive, Google Docs, Google Sheets, Google Calendar, and Google Meet are trademarks of Google LLC.

## License

[MIT](LICENSE)
