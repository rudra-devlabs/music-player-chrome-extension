# 🎵 Pulsar Player

> A modern, glassmorphic music player browser extension with a built-in visualizer, 3-band equalizer, and offline track library.

---

## ✨ Features

| Feature | Description |
|---|---|
| 🎨 **5 Themes** | Obsidian Glass, Sunset Glow, Cyberpunk Neon, Emerald Forest, Monochrome Noir |
| 📊 **Audio Visualizer** | Real-time frequency canvas visualizer that reacts to your music |
| 🎛️ **3-Band Equalizer** | Adjustable Bass, Mid, and Treble via Web Audio API filters |
| 📂 **Offline Library** | Drag-and-drop audio files stored permanently in IndexedDB |
| ✂️ **Track Clipping** | Per-track start/end clip points with dynamic progress bar scaling |
| 🔀 **Shuffle & Repeat** | Shuffle mode + Off / Repeat Track / Repeat All cycling |
| 😴 **Sleep Timer** | Auto-pause after 15, 30, 45, or 60 minutes |
| 🎧 **Media Keys** | Full OS media session integration — headphone buttons, lock screen metadata |
| ✏️ **Track Renaming** | Edit title and artist from both the player and library list |
| 💾 **Persistence** | All tracks, preferences, EQ settings, and theme saved across sessions |

---

## 🖥️ Requirements

- **Google Chrome** (v88+) or **Microsoft Edge** (v88+)
- No internet connection required for playback (fully offline)

---

## 🚀 Installation

### Step 1 — Download the extension files

Clone or download this repository to your computer. You should have a folder containing:

```
music-player-ext/
├── manifest.json
├── background.js
├── player.html
├── player.css
├── player.js
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

### Step 2 — Load the extension in your browser

#### Microsoft Edge
1. Open Edge and navigate to `edge://extensions/`
2. Enable **Developer mode** (toggle in the bottom-left sidebar)
3. Click **Load unpacked**
4. Select the `music-player-ext` folder
5. The **Pulsar Player** icon will appear in your toolbar

#### Google Chrome
1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** (toggle in the top-right corner)
3. Click **Load unpacked**
4. Select the `music-player-ext` folder
5. The **Pulsar Player** icon will appear in your toolbar

> **Tip:** Pin the extension to your toolbar for quick access by clicking the puzzle piece icon → Pin next to Pulsar Player.

---

## 🎮 How to Use

### Launching the Player
Click the **Pulsar Player** icon in your browser toolbar. A standalone floating window (410×700 px) will open and stay on top while you browse.

### Adding Music
- **Drag and drop** audio files directly onto the dotted drop zone
- Or **click the drop zone** to open a file picker
- Supports MP3, WAV, FLAC, OGG, M4A, and other browser-native audio formats
- Files are stored in your browser's IndexedDB and **persist across sessions**

> **Tip:** Files named `Artist - Title.mp3` are automatically parsed into separate artist and title fields.

### Playback Controls

| Button | Action |
|---|---|
| ▶ / ⏸ | Play / Pause |
| ⏮ | Previous track |
| ⏭ | Next track |
| 🔀 | Toggle shuffle mode |
| 🔁 | Cycle repeat: Off → Repeat Track → Repeat All |
| 🔇 | Mute / Unmute |

### Clipping a Track
1. Find the track in the library list below the player
2. Click the **✂️ scissors** icon on the track card
3. A clip panel expands — drag the **Start** and **End** sliders to set clip boundaries
4. The main progress bar and timestamps update in real time to reflect the clipped window

### Renaming a Track
- **From the player:** Hover over the song title/artist block → click the **✏️ pencil** icon
- **From the library list:** Click the **✏️ pencil** icon on any track card
- Edit the title and/or artist, then click **Save**

### Equalizer
1. Click **Equalizer & FX** to expand the panel
2. Drag the **Bass**, **Mid**, and **Treble** sliders (range: −12 dB to +12 dB)
3. Changes apply instantly to the currently playing audio

### Sleep Timer
1. Click the **🕐 clock** icon in the top-right header
2. Select a duration: **15 Min**, **30 Min**, **45 Min**, or **60 Min**
3. A countdown badge appears on the icon (e.g. `15m`)
4. Music pauses automatically when the timer expires

### Themes
1. Click the **🌙 moon** icon in the top-right header
2. Choose from 5 themes:
   - **Obsidian Glass** — deep violet/neon dark (default)
   - **Sunset Glow** — warm pink/orange
   - **Cyberpunk Neon** — high-contrast cyan
   - **Emerald Forest** — soft mint green
   - **Monochrome Noir** — pure black and white

### Media Keys & Lock Screen
The player registers with the **Media Session API**, so your OS media controls work automatically:
- Headphone/Bluetooth buttons (Play, Pause, Next, Previous)
- Keyboard media keys
- Windows lock screen / notification center — shows track title, artist, and album art

---

## 📁 File Structure

```
music-player-ext/
├── manifest.json        # Chrome/Edge extension manifest (MV3)
├── background.js        # Service worker — opens player in a popup window
├── player.html          # Main player UI structure
├── player.css           # All styles — glassmorphism, themes, animations
├── player.js            # Full application logic (audio, DB, visualizer, EQ)
└── icons/
    ├── icon16.png       # Toolbar icon (16×16)
    ├── icon48.png       # Extension management icon (48×48)
    └── icon128.png      # Chrome Web Store / Edge Add-ons icon (128×128)
```

---

## 🔧 Technical Details

| Detail | Value |
|---|---|
| Manifest Version | MV3 |
| Storage Backend | IndexedDB (`PulsarPlayerDB`) |
| Preference Storage | `localStorage` (keys prefixed `pulsar-`) |
| Audio Pipeline | Web Audio API → AnalyserNode → BiquadFilterNode (×3) → destination |
| Visualizer | Canvas 2D frequency bar chart, theme-aware color |
| Album Art | Extracted from ID3v2 APIC frames (first 2 MB of file read client-side) |

---

## 🤝 Companion Tool

Looking to download music directly to your library? Check out the companion CLI downloader:

👉 **[Pulsar Downloader](../pulsar-downloader/README.md)** — Download from YouTube and other platforms with a beautiful interactive TUI.

---

## 📄 License

MIT — free to use, modify, and distribute.
