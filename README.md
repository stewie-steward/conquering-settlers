# Conquering Settlers

A real-time settlement and conquest game for the browser, built for phones (iPhone home-screen web app too) and desktop. Build a village on a random map, keep your carriers busy, train soldier groups, hold off the enemy village's attack waves and then destroy its town center.

**Play:** https://stewie-steward.github.io/conquering-settlers/

## How to play
- Drag the map to scroll, pinch or use the **+ / -** buttons (mouse wheel, WASD / arrow keys on a desktop) to zoom. The **minimap** (bottom left) shows the whole map, your buildings (blue), the enemy (red) and the screen section; tap or drag on it to jump.
- Every map is random. Your town center is bottom left, the enemy's top right. A forest, a rock with ore and a few herds lie near each start.
- Pick a building in the bottom bar, tap the map to move the ghost (green = you may build, red = not), tap it again or press **Build**. Buildings take a few seconds to be built. You may build within 17 tiles of your own buildings, not within 14 tiles of the enemy's.
- Tap a building to see its stock and to demolish it (half the cost comes back). Tap a soldier group (or its chip in the bar), then tap the map: the group walks there and fights what it meets on the way.
- The game is saved on your device every few seconds: close the app, come back, and **Continue saved game**.

## The economy
Resources: **Timber, Food, Stone, Ore**. Goods only count once they have been **delivered to a storage**: a producer makes goods into its own small stock (8) and stops when it is full. Carriers fetch them.

| Building | Cost | What it does |
|---|---|---|
| Town center | (you start with it) | Your storage. 2 carriers fetch from producers within 12 tiles. Shoots enemies in range 6.5. 2500 HP. If it falls, you lose. |
| Timber camp | 25 timber | A woodcutter fells trees within 9 tiles (3 timber per trip). Trees are used up. Needs trees nearby to be placed. |
| Forester | 30 timber | Plants saplings within 6 tiles (at most 12 at a time). A sapling is a tree after 50 s. Keeps woods alive. |
| Hunter | 25 timber | Hunts herds within 11 tiles (4 food per trip). A herd regrows by 1 per 4 s and always keeps 2 animals, so one hunter needs about 3 herds. |
| Miner | 30 timber, 10 stone | Mines stone or ore within 7 tiles (tap the miner to switch). Rock and ore are finite. |
| Storage house | 30 timber, 15 stone | 2 carriers fetch from producers within 10 tiles and bring the goods in. Put one in the middle of a cluster of producers, or where the town center is too far away. |
| Barracks | 50 timber, 30 stone | Trains swordsmen (10 food, 6 ore, 9 s each). |
| Archery | 50 timber, 20 stone | Trains archers (8 timber, 8 food, 10 s each). |
| Tower | 20 timber, 40 stone | Shoots enemies within 7.5 tiles (9 damage per 1.2 s). 450 HP. |

If a producer is full, a **FULL** tag shows over it: more carriers (a storage house) or a closer storage are needed. A worker or carrier who is killed is replaced after 15 s. Start: 100 timber, 40 food, 40 stone, 12 ore.

## Soldiers
| Unit | HP | Damage | Range | Speed |
|---|---|---|---|---|
| Swordsman | 70 | 8 / 0.9 s | melee | 2.3 |
| Archer | 40 | 6 / 1.1 s | 5.5 | 2.3 |
| Knight (enemy only, strong waves) | 150 | 14 / 1.1 s | melee | 2.0 |

Barracks and archery train on their own as long as you can pay and the army is below **60**. Every **5** soldiers of a building form a **group**. A group that is not full yet can be sent early (**Send group now**). Training can be paused to save resources. Groups attack-move: they fight everything near them on the way (soldiers first, then workers, then buildings) and keep fighting at the destination.

## The enemy
The enemy builds a small village (camps, miner, barracks, towers, archery, more of them over time) and trains soldiers from it. It places its buildings by the same rules as you (grass, free tiles). Its economy is **abstract**: an income of points (a small base income plus a bonus for each of its producer buildings, scaled by the difficulty) that pays for its buildings and soldiers; it has no woodcutters or carriers to kill. Its town center and towers shoot like yours. It sends **waves**: the first at 3:30 (Normal), then every 1:40 to 2:20. The first three waves are always normal. After that, a wave is a **strong wave** (about twice the size, with knights) one time in three. A wave marches on your nearest building (every second wave later on on your town center) and keeps going until it is dead. You see a message when a wave sets out; the clock in the top right counts down to the next one. If you destroy the enemy barracks or archery, its army stops growing; destroyed buildings are rebuilt after a minute.

**You win** by destroying the enemy town center (2500 HP). **You lose** if yours is destroyed.

## Settings (gear button)
- **Difficulty**: Easy / Normal / Hard = enemy income and wave size x0.75 / x1 / x1.3 (Easy waves start later, Hard earlier). Your score is multiplied by the same number.
- **Map size**: Small 56, Normal 72, Large 96 tiles wide.
- **Name** for the leaderboard and replay codes (letters and digits).
- **Replay**: paste a replay code to watch a game. **Restart now** starts a fresh game. **Device info** helps with bug reports.
The settings, the leaderboard and a hidden tab pause the game.

## Score and leaderboard
Score = 1 per second + 5 per enemy killed + 25 per enemy building destroyed, and for a win 1500 + 2 per second under 40 minutes; all times the difficulty. Every finished game goes on the leaderboard (trophy button, best 20, kept in `localStorage` on the device; Safari and the home-screen app each have their own board). Ranks: 1st Emperor, 2nd and 3rd Duke, the rest Settler.

## Replays
Every game is reproducible from its **replay code** (`CS1.<seed>.<name>.<end tick>.<difficulty>.<size>.<moves>`) shown on the end screen and in the leaderboard (copy button, play button). The replay player has 1x / 2x / 4x and pause; scroll and zoom work in it too. Codes only work with the same rules version: a balance change makes old codes invalid.

## Run and test locally
Plain files, no build step: serve the folder (`python3 -m http.server`) and open `index.html`.
- `node test/rules.js`: rule checks (maps, placement, economy chain, carriers, forester, hunter, miner, groups, combat, AI village and waves, win and lose, replay determinism). Takes about 2 minutes.
- `node test/balance.js`: bot games against the enemy (`SEEDS=4 DIFF=normal,hard MODES=econ,defend,attack node test/balance.js`).
