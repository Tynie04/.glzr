# GlazeWM Config

This folder contains the GlazeWM setup used in this repo.

- Main config: `config.yaml`
- Workspaces: `1` through `9`
- Startup behavior: raises GlazeWM process priority and starts Zebar

## Program launcher shortcuts

These keybinds launch apps/services directly:

- `Alt+B` -> Google Chrome (`shell-exec chrome`)
- `Alt+Enter` -> Windows Terminal (`shell-exec wt`)
- `Alt+C` -> VS Code (`shell-exec code`)
- `Alt+M` -> Spotify (`shell-exec cmd /c start spotify:`)
- `Alt+N` -> Discord (`shell-exec cmd /c start discord:`)
- `Alt+G` -> Recycle Bin (`shell-exec explorer.exe shell:RecycleBinFolder`)

## Core navigation and management shortcuts

- `Alt+H/J/K/L` -> focus left/down/up/right
- `Alt+Shift+H/J/K/L` -> move window left/down/up/right
- `Alt+P/U` -> shrink/grow window width
- `Alt+I/O` -> grow/shrink window height
- `Alt+F` -> toggle fullscreen
- `Alt+Shift+Space` -> toggle floating (centered)
- `Alt+E` -> toggle tiling
- `Alt+Shift+Q` -> close focused window

## Workspaces

- `Alt+1..9` -> focus workspace 1..9
- `Alt+Shift+1..9` -> move window to workspace and follow it
- `Alt+D` -> focus recent workspace

## WM control shortcuts

- `Alt+R` -> enter resize mode
- `Escape`, `Enter`, or `Alt+R` (in resize mode) -> exit resize mode
- `Alt+Shift+R` -> reload config and restart Zebar
- `Alt+Shift+E` -> exit GlazeWM

## Notes

If you update `config.yaml`, reload GlazeWM with `Alt+Shift+R` to apply changes quickly.
