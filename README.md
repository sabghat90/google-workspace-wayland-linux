# google-workspace-wayland

Unofficial Google Workspace (Gmail, Calendar, Drive, Docs, Sheets, Meet) desktop client for Linux with native Wayland + PipeWire screen sharing and zero DOM injection.

## Run from Source

```bash
npm install
./launch.sh
```

## Build & Publish Snap

```bash
~/wayland-snaps/build-in-warm-lxd.sh .
snapcraft register google-workspace-wayland
snapcraft upload --release=edge ~/wayland-snaps/builds/google-workspace-wayland_1.0.0_amd64.snap
```

MIT License. Not affiliated with Google LLC.
