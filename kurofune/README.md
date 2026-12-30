# Kurofune

A browser game: open-world stealth, sailing and language in Japan, autumn 1600. No build step, no accounts, no network calls.

Play locally: `python3 -m http.server` from the repository root, then open `/kurofune/`. It needs WebGL 2 and must be served over HTTP, because it uses ES modules.

## How it plays

1. **Landfall.** Sail a half-wrecked Dutch ship through a storm to a fire on the shore.
2. **Words.** 44 Japanese words, learned by listening, by being shown, or from loose dictionary leaves. Lines you hear redraw as you learn, including old ones in the journal.
3. **The interpreter.** Everyone speaks aloud, the Japanese in Japanese. Shino translates for you, and not always truthfully. You can only catch her by learning enough to read the original.
4. **Secrets.** A castle, a mission island and a watch camp each hold one. Hide in tall grass, go at night, wear the straw hat, and answer when a watchman hails you.
5. **Sekigahara.** Each secret you hand over becomes one order in the battle. Without them the east loses.

The setting follows the history of William Adams, the English pilot who reached Japan in 1600. The people you meet are invented. Lords and generals who are only named, or seen on the battlefield, are real. No characters, scenes or text come from any novel or series.

## Files

| File | Holds |
| --- | --- |
| `js/language.js` | Words, overheard lines, watchman questions, and what the player understands |
| `js/story.js` | Cast, stages, scenes, endings |
| `js/battle-core.js` | The battle simulation, no rendering |
| `js/stealth.js` | What a watchman can see and hear |
| `js/gfx.js` | Textures, materials, and the picture: ambient shadow, haze, sun shafts, bloom, film response |
| `js/sky.js`, `js/sea.js` | Hour of day, clouds and sky light; waves, reflections, foam and wakes |
| `js/terrain.js`, `js/land.js` | The bay's shape; its ground, grass, trees and rocks |
| `js/mesher.js`, `js/world.js`, `js/ships.js` | Building models from code; the buildings and collision; ships, sailing, patrol boats |
| `js/people.js` | Characters, gestures, watchmen |
| `js/walk.js`, `js/gait.js` | How people walk and run: blending recorded strides by speed, planting feet, following slopes and steps; the seven recorded strides |
| `js/fx.js` | Smoke, spray, dust and fire |
| `js/main.js` | Main loop, input, camera |
| `js/ui.js`, `js/audio.js`, `js/battle.js` | Interface, synthesised sound, battle view |
| `js/voice.js`, `voice/` | Playing the spoken lines; the 300 recordings, five MP3 files and an index of where each line starts |
| `tools/record.py`, `tests/script.mjs` | Making the recordings; the list of every spoken line, found by playing all branches of the story |
| `tools/gait.py` | Cutting the strides out of the motion capture library |
| `tex/` | Surfaces, leaves and skins, and `folk.js`: every character's mesh and skeleton |

`{word}` in a Japanese line marks a learnable word; `{kuru:kita}` shows an inflected form of one.

A recording is filed under who speaks and the exact words. After changing a spoken line, the tests name the ones to record again with `tools/record.py`.

If frames take too long, the game gives up sharpness, reflections, shadow detail and grass in steps (`ease()` in `js/main.js`).

Tests: `node --test kurofune/tests/*.mjs`. Add `?debug` to the address to get the running game as `window.game`, and `?touch` to force the touch controls and the lighter picture phones get.

Three.js r170 is vendored under the MIT licence. Sources and licences for everything borrowed are in [`CREDITS.md`](CREDITS.md).
