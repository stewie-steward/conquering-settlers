# Conquering Settlers

A real-time settlement and conquest game for the browser, built for phones (iPhone home-screen web app too) and desktop. Build a village on a random map, keep your carriers busy, train squads, hold off the enemy village's attack waves and then destroy its town center.

**Play:** https://stewie-steward.github.io/conquering-settlers/

**Theme:** Settings > Video: Future samurai (default), Medieval landscape (forests, cliffs, shorelines and drifting clouds), Samurai (feudal Japan in autumn light: castle keep, thatched huts, maples, cherry trees and bamboo, red-lacquered enemy), Future samurai (neon-lit Japan at twilight: white and cyan against black and crimson, plasma bolts, drones) or Retro (flat drawings). The three painted looks share one renderer (`painted.js`); each is a picture set in `assets/<style>/` plus its colours.

## How to play
- Drag the map to scroll, pinch or use the **+ / -** buttons (mouse wheel, WASD / arrow keys on a desktop) to zoom. The **minimap** (bottom left) shows the whole map, your buildings (blue), the enemy (red) and the screen section; tap or drag on it to jump.
- Every map is random. Your town center is bottom left, the enemy's top right. Woods, a rock with ore and more lie near each start. Your units walk through woods, but not over mountains or water (only the miners walk through mountains); if a river and mountains would cut the two villages off from each other, the map is generated again. Mountains and lakes almost never touch (a gap of at least 2 tiles, except in rare spots), so the map stays open.
- Pick a building in the bottom bar, tap the map to move the ghost (green = you may build, red = not), tap it again or press **Build**. Buildings take a few seconds to be built. You may build within 17 tiles of your own buildings, not within 14 tiles of the enemy's.
- Tap a building to see its stock, upgrade it, repair it or demolish it (in that order, demolish is always last) (half the cost comes back). Costs are shown with the colour of their resource and turn red when you cannot pay them.
- **Squads**: swordsmen and archers come as squads of 5 figures that stay together in formation. A squad is one unit with the hit points of five soldiers; it shows one figure per fifth of its health, so a hurt squad looks smaller (and hits weaker, in proportion to its figures). New squads walk to the rally point of the building that made them. Tap a squad to select it, then tap the map to send it there. Tapping another squad selects that one instead. **Center** (in the squad and group panels) scrolls the map to the selected squad, or to the middle of the group or army.
- **Groups**: there are 5 groups (chips **1-5**) and **All** (every squad). With one squad selected, tap a group number to put the squad into that group, tap it again to take it out (a squad is in at most one group, or none). With nothing or a group selected, tapping a chip selects the whole group (tap again to deselect), e.g. to move several squads as one bigger formation. While a group or All is selected **every tap on the map is a move order**, even on top of your own squads or buildings, so a big army is never blocked by selecting; use **Deselect** to select something else. A group has two actions only: **Deselect** and **Disband group** (the squads stay). Keys 1-5 and 6 (All) act like the chips. A moving group keeps its order (squads that stood left arrive left) and every squad gets its own spot. There is no army limit; with a very large army the game simply runs slower (the clock shows the speed in %).
- **Standing squads help**: a squad that stands still walks to the attackers when a building within 14 tiles is hit, and back to its place afterwards. A squad on its way keeps its order. The enemy's squads do the same.
- **Under attack**: a red arrow at the edge of the map points to a building that is being hit outside your view; tap it to jump there. The small map shows a ring at the place and a bell rings. During an attack a tap on the clock leads to the attackers.
- **Speed**: the button **1x** on the map plays the quiet parts at 2x or 4x. It goes back to 1x when a wave sets out or a building is hit. The replay code is not affected.
- **Sound**: the loudspeaker at the top switches it off and on; the volume is in Settings > Audio.
- The game is saved on your device every few seconds: close the app, come back, and **Continue saved game**.

## The economy
Resources: **Timber, Food, Stone, Ore**. Goods only count once they have been **delivered to a storage**: a producer makes goods into its own small stock (8) and stops when it is full. Carriers fetch them. The enemy plays the same economy (see below).

| Building | Cost | What it does |
|---|---|---|
| Town center | (you start with it) | Your storage. 2 carriers fetch from producers within 12 tiles. Shoots enemies within 8 tiles (19 damage per 1.2 s): alone it beats two swordsman squads and keeps about 10% of its health. 2500 HP. If it falls, you lose. Each upgrade level: +10% damage, carriers 10% faster, and one more carrier every 2 levels (levels 3, 5, 7, 9). |
| Timber camp | 25 timber | A woodcutter fells trees within 9 tiles (3 timber per trip). Trees are used up. Needs trees nearby to be placed. |
| Forester | 30 timber | Plants saplings within 6 tiles (at most 12 at a time), always next to existing trees or saplings, so woods are filled and extended; only with no tree in reach does it start a new wood. A sapling is a tree after 50 s. |
| Hunter | 25 timber | Hunts in a **wood** within 9 tiles: a wood is a group of 6 or more trees that touch each other (4 food per trip). The wood is not used up, but if timber camps fell it below 6 trees the hunting stops; a forester keeps woods alive. |
| Miner | 30 timber, 10 stone | Mines stone or ore within 7 tiles (choose stone or ore when you place it, tap the miner to switch later, also while it is being built; a grey rock or a gold nugget badge on the building shows what it digs) and walks straight through mountains. Rock and ore are finite. |
| Storage house | 30 timber, 15 stone | 2 carriers fetch from producers within 10 tiles and bring the goods in. Put one in the middle of a cluster of producers, or where the town center is too far away. |
| Barracks | 50 timber, 30 stone | Soldiers: recruits one squad of 5 swordsmen (50 food, 30 ore, 37 s). |
| Archery | 50 timber, 20 stone | Archers: recruits one squad of 5 archers (40 timber, 40 food, 42 s). |
| Armory | 50 timber, 30 stone, 15 ore | Research for swordsmen and archers, each up to level 9: +10% damage and 6% less damage taken per level (level 9: +90% damage, 35% less damage taken). A level costs more than the one before (swordsmen: level 1 = 10 stone + 8 ore, level 9 = 162 stone + 130 ore; archers: level 1 = 12 timber + 6 stone + 6 ore). Researched levels stay with you, even if the armory falls. |
| Tower | 20 timber, 40 stone | A tall tower, one tile wide and two tall. Shoots enemies within 7.5 tiles (24 damage per 1.2 s): alone it beats one swordsman squad and keeps about 10% of its health (a knight squad still wins). 450 HP. May be built over trees; they are cleared. |

If a producer is full, a **FULL** tag shows over it: more carriers (a storage house) or a closer storage are needed. Carriers go by the way they have to **walk**, not the straight line: a producer that is near a storage but behind a hill or lake (a walk longer than 18 tiles from a storage house, 22 from the town center) is never collected from, and the building panel and the build ghost say so. Carriers pick the producer with the most goods per step of the way. A worker or carrier who is killed is replaced after 15 s. Start: 100 timber, 40 food, 40 stone, 12 ore.

### Trade
Your town center exchanges **20 of one good for 10 of another**, at once and as often as you like: tap one of the goods at the top, or the town center and then **Trade**. The button **x1** changes to 5 or 20 lots. It is a bad price: one more camp is cheaper in the long run, trade closes a gap. The enemy may trade at the same price.

### Upgrades and repairs
- Every finished building (except the armory, which has research instead) can be **upgraded to level 9**. Each level costs more than the one before (the next level of a timber camp costs 10 timber and 5 stone, level 9 costs 136 timber and 68 stone; the other buildings cost a similar order). A level gives: producers and foresters **+12%** work speed, barracks and archery **+12%** recruiting speed, storage house and town center **+10%** carrier speed, towers and the town center's arrows **+10%** damage. The level is shown as a gold number on the building.
- **Repair** restores a damaged building to full health and costs 80% of the building's cost for a building at 0 HP, in proportion to the missing health (half the health missing: 40% of the cost). The town center counts as 200 timber and 150 stone. A building that was hit in the last 5 seconds cannot be repaired.

## Soldiers
| Squad (5 figures) | HP | Damage | Range | Speed |
|---|---|---|---|---|
| Swordsmen | 350 | 5 x 8 / 0.9 s | melee | 2.3 |
| Archers | 200 | 5 x 6 / 1.1 s | 5.5 | 2.3 |
| Knights (enemy only, strong waves) | 750 | 5 x 14 / 1.1 s | melee | 2.0 |

Damage is per living figure, so a squad with 2 figures left hits for 2 x 8. A kill counts per figure lost (a squad is worth 5 kills for the score).

Tap **Soldiers** (barracks) or **Archers** (archery) to train **one squad** (paid at once; cancel to get the money back); it comes out in no group. **Auto** (off by default) makes the building start the next squad by itself as soon as the last one is out and you can pay; cancelling a squad turns it off again. Set a **rally point** on the building to choose where new squads go (also while it is still being built); every new squad gets a spot of its own there. Squads attack-move: they fight enemy soldiers they see, then buildings near them, and keep fighting at the destination. They do **not** chase workers or carriers; an enemy worker is only hit when it is within the squad's weapon range.

## The enemy
The enemy builds a small village (camps, hunter, miner, barracks, archery, more of them over time, and a wide ring of guard towers around its town center: a front arc of seven about 19 tiles out on the side facing you, and three more at the sides and back) and trains soldiers from it. It plays **by the same rules as you**: it has woodcutters, hunters and miners with a stock, carriers who deliver to its own stock, it places its buildings by the same placement rules, pays the real costs of buildings, upgrades and soldiers from its own stock, and upgrades its buildings over time. Difficulty makes its workers faster or slower and its waves bigger or smaller. Its town center and towers shoot like yours. It sends **waves**: the first at 4:30 (Normal), then every 1:40 to 2:20. The first three waves are always normal. After that, a wave is a **strong wave** (about twice the size, with knights) one time in three. A wave marches on your town center, mostly on the direct path. Now and then a wave does not take the direct road, so do not rely on one approach alone. A wave keeps going until it is dead. You see a message when a wave sets out; the clock in the top right counts down to the next one, and 90 seconds before a wave it also shows about how many soldiers will come (red when they are more than you have; the enemy keeps to it within a fifth, unless you kill the squads before they leave). If you destroy its economy or its barracks and archery, its army stops growing; destroyed buildings are rebuilt after a minute. After its first wave has left, it keeps **two squads at home as defenders**: when you attack a guard tower or its town center, they walk out to meet your soldiers and return afterwards. From rules 8 it also **keeps growing and thinks about its moves, without any bonus** (same costs, same speeds, same placement rules, on Normal): when it is short of a resource it builds the producer for it (and switches a miner from stone to ore only when the stock is empty), adds storage houses, upgrades every kind of building and not only the timber camps, repairs damaged buildings (towers and its town center first, at the price you would pay), puts ore it has no other use for into knights, researches the track of the bigger part of its army, and its army grows with its economy instead of stopping at a fixed size. From wave 4 on it **judges a wave by what it would meet**: your soldiers, your towers and your town center. With less than 90% of that it waits (up to a minute, it keeps building), with more than 180% it leaves up to half a minute early, and a strong army sends nearly all its soldiers (the two defenders stay). From rules 10 it uses its goods better, still at your prices: it **trades 20 for 10** whenever a good runs short, keeps up to five squads at home as the game goes on, and holds back a wave while your army stands at its village. On Hard it trades more at once, builds more foresters, hunters, barracks and archeries, and sends 90% of its army when it is clearly stronger than your defence (60% on Easy and Normal).

**You win** by destroying the enemy town center (2500 HP). **You lose** if yours is destroyed.

## Settings
- **Game**: leaderboard **name** (letters and digits), **difficulty** (Easy / Normal / Hard = enemy work speed and wave size x0.75 / x1 / x1.3; Easy waves start later, Hard earlier; your score is multiplied by the same number) and **map size** (Small 72, Normal 96, Large 128 tiles wide). Both apply to the next game.
- **Replay**: paste a replay code, check it and watch the game.
The menu, the leaderboard and a hidden tab pause the game.

## Main menu
The game opens on the main menu: **Play** (new singleplayer game), **Continue** (the running game, or the game saved on this device after you closed the app), **Join** and **Host** (multiplayer, greyed out for now), **Leaderboard**, **Settings** and **Quit** (back to the hub when played from there; otherwise it closes the tab where the browser allows it and shows a goodbye screen when not). The menu button in the game opens it again and pauses the game. Settings has five tabs (Game, Replay, General, Audio, Video); changes are applied with **Save**, **Reset** restores the defaults, the back arrow discards. Video has **Show FPS**, **Fewer effects** (no pulsing warnings) and **Battery saver** (draws at most 30 frames per second and at lower pixel density; the game rules are not affected). Settings > General: **Restart game** reloads the app, **Device info** helps with bug reports, **Delete save data** removes this game's data from the device after a confirmation.

## Pictures without playing
Add `?demo` to the address for the asset sheet (every unit, building, terrain tile, effect and picture file, per theme) and `?demo=scene` for one frozen moment of a village under attack; `&theme=future|samurai|painted|classic` picks the theme. Nothing is saved in either.

## Score and leaderboard
Score = 1 per second + 5 per enemy killed + 25 per enemy building destroyed, and for a win 1500 + 2 per second under 40 minutes; all times the difficulty. Every finished game goes on the leaderboard (main menu, best 20, kept in `localStorage` on the device; Safari and the home-screen app each have their own board). Ranks: 1st Emperor, 2nd and 3rd Duke, the rest Settler.

## Replays
Every game is reproducible from its **replay code** (`CS10.<seed>.<name>.<end tick>.<difficulty>.<size>.<moves>`) shown on the end screen and in the leaderboard (copy button, play button). The replay player has 1x / 2x / 4x and pause; scroll and zoom work in it too. A game keeps the rules it was started with: codes of rules 8 (`CS8`) and games saved under them go on with rules 8, without trade and helping squads. Codes of rules 9 (`CS9`) play with the enemy of rules 9. Codes of rules 7 play in the previous version in `v7/`.

## Run and test locally
Plain files, no build step: serve the folder (`python3 -m http.server`) and open `index.html`.
- `node test/rules.js`: rule checks (maps, walking, placement, economy chain, carriers, forester, hunter and woods, miner, recruiting, squads, groups, rally, upgrades, repair, combat, the AI's economy, village and waves, win and lose, replay determinism). Takes about 2 minutes.
- `node test/rules9.js`: what rules 9 added (trade, helping squads, announced waves) and that recorded games of rules 8 end exactly as they did.
- `node test/rules10.js`: how the enemy plays since rules 10, and that recorded games of rules 9 end exactly as they did.
- `node test/goods.js`: how scarce goods are, how long games last and who wins (`DIFF=easy,normal,hard AT=40,120 RULES=8 node test/goods.js`).
- `node test/measure.js` (carrier trips measured on foot, soldiers that make no progress for 3 s, path budget) and `node test/ring.js` (where the enemy's guard towers stand at 12, 18, 25 minutes).
- `node test/balance.js`: bot games against the enemy (`SEEDS=4 DIFF=normal,hard MODES=econ,defend,attack node test/balance.js`).
