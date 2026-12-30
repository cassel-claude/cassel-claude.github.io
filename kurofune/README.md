# Kurofune

A browser game: open-world stealth, sailing and language in Japan, autumn 1600. No build step, no accounts, no network calls.

Play locally: `python3 -m http.server` from the repository root, then open `/kurofune/`. It needs WebGL 2 and must be served over HTTP, because it uses ES modules.

## How it plays

1. **Landfall.** Sail a half-wrecked Dutch ship through a storm to a fire on the shore.
2. **Words.** 44 Japanese words, learned by listening, by being shown, or from loose dictionary leaves. Lines you hear redraw as you learn, including old ones in the journal.
3. **The interpreter.** Shino translates for you, and not always truthfully. You can only catch her by learning enough to read the original.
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
| `js/terrain.js`, `js/world.js` | The bay, buildings, sky, sea, collision |
| `js/people.js`, `js/ships.js` | Characters, watchmen, sailing, patrol boats |
| `js/main.js` | Main loop, input, camera, the print-style render pass |
| `js/ui.js`, `js/audio.js`, `js/battle.js` | Interface, synthesised sound, battle view |

`{word}` in a Japanese line marks a learnable word; `{kuru:kita}` shows an inflected form of one.

Tests: `node --test kurofune/tests/*.mjs`. Add `?debug` to the address to get the running game as `window.game`.

Three.js r170 is vendored under the MIT licence. Font credits are in `fonts/credits.txt`.
