# .glzr

Personal Windows desktop config for GlazeWM + Zebar. Clone to `%USERPROFILE%/.glzr` so paths match expected locations.

## Clone on a new system

```powershell
git clone https://github.com/Tynie04/.glzr $env:USERPROFILE/.glzr
```

## Contents

| Path | Description |
|---|---|
| `glazewm/config.yaml` | GlazeWM window manager config |
| `glazewm/README.md` | Keybind reference |
| `zebar/settings.json` | Zebar global settings |
| `zebar/my-bar/` | Custom taskbar — see `my-bar/README.md` |

## Requirements

- **Node.js** — needed to rebuild the bar after edits (`zebar/my-bar/README.md`)
- **Symbols Nerd Font Mono** — needed for bar icons (`zebar/my-bar/README.md`)
