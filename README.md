# Project01

<!-- omgithub:readme:start -->
## 🚀 Build, play, and remix with OMGithub

**Remixed using [OMGithub.com](https://go.ondev.store/).**

[![OMGithub](https://img.shields.io/badge/OMGithub-Open%20project-orange?style=for-the-badge)](https://go.ondev.store/macumac900-dev/Project01)
[![GitHub](https://img.shields.io/badge/GitHub-Source-181717?logo=github&style=for-the-badge)](https://github.com/macumac900-dev/Project01)

- 🎮 [Open the project](https://go.ondev.store/macumac900-dev/Project01).
- ✨ [Remix this project](https://go.ondev.store/macumac900-dev/Project01?remix=1).
- 💻 [Explore the source](https://github.com/macumac900-dev/Project01).
- 🛠️ [Check build runs](https://github.com/macumac900-dev/Project01/actions).
- 🐛 [Report an issue](https://github.com/macumac900-dev/Project01/issues).
- 👤 [Explore the creator's projects](https://go.ondev.store/macumac900-dev).
- 🌍 [Create with OMGithub](https://go.ondev.store/).
- 🧬 [Explore the remix source](https://github.com/macumac900-dev/Project01).
<!-- omgithub:readme:end -->

## Ironfield — a pixel-art skirmish RTS

Command the Blue Company against three Red Banner squads in the meadow of Greenford.
Select with the mouse, march in formation, and wipe out every enemy to take the field.

### Controls

| Input | Action |
| --- | --- |
| Left click / drag | Select a soldier or box-select a group |
| Right click | Move selected troops or focus an enemy |
| `F` | Select the whole army |
| `H` | Hold position |
| `Space` | Centre the camera on your army |
| `WASD` / arrow keys | Pan the camera |
| Mouse wheel / `+` `-` | Zoom |
| `Ctrl` + `1`–`5` | Store a control group |
| `1`–`5` | Recall a control group |
| `R` | Restart after victory or defeat |

### Touch controls

| Input | Action |
| --- | --- |
| Tap a soldier | Select it |
| Double-tap a soldier or empty ground | Centre the camera on your selection |
| Drag one finger | Pan the camera (with momentum) |
| Pinch | Zoom in and out around your fingers |
| Tap empty ground | March the selected troops there |
| Tap an enemy | Attack it with the selected troops |
| Long-press a soldier | Open its quick action menu |
| `BOX` then drag | Draw a selection box; auto-disables after use |
| Unit cards | Tap to add or remove a soldier from the selection |
| `ALL` | Select the whole army |
| `LINE` / `SHIELD WALL` / `LOOSE` | Change the movement formation |
| `HOLD` / `FOCUS` | Hold position / centre on the selection |

The bottom command bar and side rail are sized for thumbs, and haptics fire on
supported devices when you select troops or issue orders.

### Run

```bash
npm install
npm run dev     # http://localhost:3002
npm run build   # production bundle in dist/
```

Built with Vite, TypeScript, and the Canvas 2D API. All terrain, sprites, and sound
effects are generated procedurally at runtime — no external art assets required.

