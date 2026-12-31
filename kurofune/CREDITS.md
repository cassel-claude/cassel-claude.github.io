# Credits

Everything borrowed here is in the public domain (CC0 1.0), open source, or under the Open Font License. The voices are synthetic: no actor recorded them, and they are not meant to sound like anyone.

| What | Source | Licence |
| --- | --- | --- |
| Human body shape, skins, eyes, brows, lashes and the pilot's hair | [MakeHuman](http://www.makehumancommunity.org), released by Data Collection AB, Joel Palmius and Jonas Hauquier | CC0 |
| Ground, rock, bark and plank photographs | [Poly Haven](https://polyhaven.com) (formerly Texture Haven) | CC0 |
| Voices | Generated with [Kokoro-82M v1.0](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad. Its training speech includes [Koniwa](https://github.com/koniwa/koniwa) (Japanese, CC BY 3.0) and SIWIS (French, CC BY 4.0) | Apache 2.0 |
| Walking, running, striking, falling, sitting | Recordings of real people from the [Carnegie Mellon University Motion Capture Database](http://mocap.cs.cmu.edu), created with funding from NSF EIA-0196217, in the version Google DeepMind fitted to a jointed figure for [dm_control](https://github.com/google-deepmind/dm_control). Seven strides were cut out, evened up and refitted to this game's skeleton, and eight moves: fighting stance, strikes and lunge from recordings 056_08 and 056_05, falls and sitting from 140_08 and 140_02 | Free to copy, modify and redistribute; dm_control is Apache 2.0 |
| three.js r170 | [three.js authors](https://threejs.org) | MIT |
| Fonts | See `fonts/credits.txt` | Open Font License |

Made for this game: every costume, suit of armour, hat and hairstyle except the pilot's, the buildings, ships, plants, leaves, sea, sky, smoke and fire, the roof, thatch, plaster, stone, cloth and paper surfaces, the weapons and how arms carry and swing them, all other animation not listed above, and all sound except the voices.

The clothes were cut round the body as distance fields, draped with Blender's cloth solver, then reduced to meshes the browser can draw. `tex/folk.js` holds them all, with their skeletons.
