<p align="center"><img src="resources/icon.png" width="112" alt="Nota breve icon: an n under a breve made from its own arch, its right leg crumbling into dust"></p>

# Nota breve

**The notes app for notes that are meant to be deleted.**

Most of what you write down only matters for an hour or a day: a plan for an agent to follow, a checklist, a to-do list, a phone number, the steps you are halfway through. Those notes pile up in Notepad windows and Apple Notes until the notes you actually keep get lost among them.

Nota breve is where the short-lived notes go. It replaces Notepad on Windows and Apple Notes on Mac for everything temporary, so your documentation and your long-running notes stay clean.

- **Speak instead of typing.** Press ⌘Space (Ctrl+Space on Windows) and talk. Your words appear in the note as you speak, transcribed on your own computer.
- **Let a local model tidy it up.** Press ⌘K (Ctrl+K) and pick a skill to turn a rambling transcript into a checklist, action items, meeting notes or a clean paragraph, using a small language model that runs on your machine.
- **Vaporize when you're done.** Delete one note, a whole folder, or every note at once, instantly. The text bursts into dust and the files are gone from disk, leaving your workspace clean.

Everything runs locally. No account, no cloud, and your audio never leaves the machine.

## Features

- **Live transcription** with your choice of on-device speech model: Moonshine, NVIDIA Parakeet or SenseVoice.
- **Skills** that rewrite a note with a local LLM: Clean up, Action items, Meeting notes and Summarize ship with the app, and you can write your own in plain Markdown.
- **Vaporize** a note, a folder or everything. Ordinary deletes go to the Trash; Vaporize deletes for good.
- **Plain files.** Notes are `.md` or `.txt` files in a folder you choose (`~/Documents/Nota breve` by default), so any editor, sync tool or backup works with them.
- **Folders** to group notes. They are real folders on disk.
- **A Markdown editor** with a `/` menu for headings, lists, checklists, quotes, code, links and dates.
- **One-click copy** of any note from the notes list, to paste into a chat, a terminal or an agent.
- **A quiet interface**: one square window, light and dark themes, notes sorted by when you last touched them.
- **macOS and Windows** (Linux builds too, but it is untested).

## Models

You choose models in Settings → Models. Nota breve downloads them on first use and stores them in the app's data folder.

### Speech to text

These run through [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx). Silero VAD splits speech at pauses: Nota breve shows partial text while you talk and a final transcript for each phrase.

| Model | Size | Languages | Notes |
| --- | --- | --- | --- |
| Moonshine v2 Tiny | 29 MB | English | The smallest download. |
| Parakeet TDT 110M | 108 MB | English | Default. As fast as Tiny and twice as accurate. |
| Moonshine v2 Base | 111 MB | English | More accurate than Tiny. |
| SenseVoice Small | 155 MB | Chinese, Cantonese, Japanese, Korean, English | For East Asian languages. |
| Parakeet TDT 0.6B v3 | 488 MB | 25 European languages | Multilingual. |
| Parakeet TDT 0.6B v2 | 460 MB | English | The most accurate English model. |

Settings lists them from fastest to most accurate, with a speed and accuracy rating for each.

### Language models (for skills)

These run through [node-llama-cpp](https://github.com/withcatai/node-llama-cpp), using Metal on Apple Silicon and the CPU or Vulkan elsewhere.

| Model | Size | Notes |
| --- | --- | --- |
| [LFM2.5 1.2B Instruct](https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct) | 730 MB | Default. Fastest, and the best fit for Clean up. |
| [Qwen3.5 0.8B](https://huggingface.co/Qwen) | 532 MB | Smallest. Follows strict templates (checklists, meeting notes) more reliably. |
| [Llama 3.2 1B Instruct](https://huggingface.co/meta-llama/Llama-3.2-1B-Instruct) | 807 MB | A solid all-rounder. |

You can also point Nota breve at any other `.gguf` file under "Your own model".

On an M-series Mac, a skill takes 1 to 3 seconds for a short note.

## Skills

A skill is a Markdown file: a short front matter block, then the instructions for the model.

```markdown
---
name: Clean up
description: Fix grammar and filler words, then give the note a simple structure.
---
Rewrite the transcript as clean prose, the way the speaker would have written it.

Format:
# <title of at most six words>
<paragraph of full sentences>

Rules:
1. Write full sentences in paragraphs. ...
```

The built-in skills are in [`skills/`](skills). Your own skills go in the app's data folder (Settings → Skills → Open folder), or you can create them from Settings. A skill you edit there that shares a name with a built-in replaces it, and "Restore original" brings the built-in back.

Some tips for writing skills for 1B-sized models:

- Show the output format with `<placeholder>` slots, and say "Replace each <...> with real content." A concrete example tends to get copied word for word.
- Number the rules and keep them short. Say what to do, not only what to avoid.
- Ask for one kind of structure. "Leave out empty sections" works better than optional sections.

Run a skill from **Skills** in the header (⌘K / Ctrl+K). It rewrites the selected text, or the whole note if nothing is selected. Output streams into the note, and **Undo** in the toast puts the original back.

## Keyboard

| Action | macOS | Windows |
| --- | --- | --- |
| Record / stop (tap) | ⌘Space | Ctrl+Space |
| Record while held | Hold ⌘Space | Hold Ctrl+Space |
| New note | ⌘N | Ctrl+N |
| Toggle notes list | ⌘\\ | Ctrl+\\ |
| Formatted / Markdown view | ⌘E | Ctrl+E |
| Skills | ⌘K | Ctrl+K |
| Settings | ⌘, | Ctrl+, |
| Delete note (to Trash) | ⌘⇧⌫ | Ctrl+Shift+Backspace |
| Formatting menu | `/` in the editor | `/` in the editor |

A tap of ⌘Space starts a recording that runs until you tap it again. Hold it instead and it records only until you let go. On macOS, ⌘Space opens Spotlight by default: to use it here, give Spotlight a different shortcut in System Settings → Keyboard → Keyboard Shortcuts → Spotlight. The record button in the header works either way.

## Development

You need Node.js 22 or newer.

```bash
npm install
npm run dev
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Starts the app with hot reload. |
| `npm run typecheck` | Type-checks the main, preload and renderer code. |
| `npm test` | Runs the unit tests (Vitest). |
| `npm run dist:mac` / `npm run dist:win` | Builds installers into `dist/` (DMG on macOS, NSIS on Windows). |

Development builds read a few environment variables that make testing easier. Packaged builds ignore them.

| Variable | Effect |
| --- | --- |
| `NOTA_USER_DATA=/path` | Use a separate profile (settings, skills, models), so tests never touch your real notes. |
| `NOTA_FAKE_MIC=/path/to/16k.wav` | Use a WAV file as the microphone. |
| `NOTA_DEBUG_PORT=9333` | Open a Chrome DevTools Protocol port, for scripted UI tests. |

### How it fits together

```
src/
  main/            Electron main process
    index.ts         window, menus, IPC, permissions
    notes.ts         notes and folders on disk (atomic saves, safe paths)
    models.ts        model catalog downloads (resumable), extraction
    stt-worker.ts    speech recognition in a utility process (sherpa-onnx + VAD)
    llm.ts           skill runs with node-llama-cpp
    skill-prompt.ts  prompt layout and output cleanup for small models
    skills.ts        built-in and user skills
  preload/         the window.vote API exposed to the page
  renderer/        React UI
    public/recorder-worklet.js  microphone capture at 16 kHz
  shared/          types, model catalog, title helpers
skills/            built-in skills (Markdown)
```

The page captures audio with an AudioWorklet and sends 100 ms chunks to the main process. The main process passes them to a utility process that runs the VAD and the recognizer, so the window stays smooth while it decodes. Partial results arrive several times a second, and final text is appended to the note at each pause.

### Releasing

`npm run dist:mac` builds a DMG and `npm run dist:win` an NSIS installer, each for the CPU of the machine that runs it. npm installs only that CPU's prebuilt binaries for sherpa-onnx and llama.cpp, so an installer built for another arch would not run. To sign and notarize it, set the usual electron-builder variables (`CSC_LINK`, `APPLE_ID`, and so on). [`build/entitlements.mac.plist`](build/entitlements.mac.plist) already grants microphone access and allows the native libraries to load under the hardened runtime.

Pushing a `v*` tag runs [`.github/workflows/release.yml`](.github/workflows/release.yml): it builds unsigned installers on four GitHub runners (macOS arm64 and x64, Windows x64 and arm64), checks that each package loads its native modules, and attaches the DMGs and installers to a draft GitHub Release to review and publish. Every push and pull request also runs the type check and tests on macOS and Windows ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

The Windows build is packaged and checked in CI, but the app has not yet been tested on real Windows hardware, so reports are welcome.

The app icon, an n under a breve made from its own arch turned over, its right leg crumbling into dust, is generated by [`scripts/make-icon.py`](scripts/make-icon.py) (it needs Pillow). Run `python3 scripts/make-icon.py` for macOS and `python3 scripts/make-icon.py --win` for Windows.

## Privacy

Nota breve makes network requests only to download models you choose, from GitHub (speech models) and Hugging Face (language models). Recording, transcription and skills all run on your computer.

## License

[MIT](LICENSE). The speech and language models have their own licenses; check each model's page before you redistribute one.
