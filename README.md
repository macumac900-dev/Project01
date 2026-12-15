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

### Mobile controls

| Gesture | Action |
| --- | --- |
| One-finger drag | Pan the camera (with momentum) |
| Pinch | Smooth zoom around your fingers |
| Tap a soldier | Select that unit |
| Tap the ground | Move the selected troops in formation |
| Tap an enemy | Attack with the selected troops |
| Double-tap a selected soldier | Focus the camera on the selection |
| Long-press a soldier | Open quick actions (select, hold, centre) |
| `BOX` button + drag | Draw a one-finger selection box |
| Unit cards | Tap to add or remove a soldier from the selection |
| Formation buttons | Re-form the selection into Line, Shield Wall, or Loose |
| `HOLD` button | Hold ground with the current selection |

The bottom command bar, unit rail, and minimap are sized and placed for thumbs,
and the layout rearranges for landscape and portrait screens.

### Screenshots

Final captures are stored in [`docs/captures/`](docs/captures) and mirrored to the local `screenshots/` output folder:

| File | Scene |
| --- | --- |
| `final-mobile-landscape.jpg` | Shield wall and selected unit cards on a phone |
| `final-mobile-quick-actions.jpg` | Long-press quick actions |
| `final-mobile-portrait.jpg` | Portrait command bar, minimap, and army |
| `final-mobile-portrait-actions.jpg` | Portrait quick actions |
| `final-desktop.jpg` | Desktop battlefield |
| `final-desktop-battle.jpg` | Mid-battle melee with 40+ units |
| `final-victory.jpg` | Victory summary and restart |

### Run

```bash
npm install
npm run dev     # http://localhost:3002
npm run build   # production bundle in dist/
```

Built with Vite, TypeScript, and the Canvas 2D API. All terrain, sprites, and sound
effects are generated procedurally at runtime — no external art assets required.

