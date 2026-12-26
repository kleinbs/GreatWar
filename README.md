# Empire of the Infantry

> "We were in the battle-tossed empire of the infantry."
>
> Ernst Jünger, *The Storm of Steel* on the fighting at Les Éparges, April 1915

A real-time strategy game of trench warfare on the Western Front, played in the browser against a computer opponent or a friend.

![Two trench lines face each other across hills, woods and a railway, under fog of war](docs/screenshots/4-the-trench-line.jpg)

## Play

**[Play it in your browser](https://kleinbs.github.io/GreatWar/)**: no install, nothing to download. The live page updates on its own whenever a change is merged to `main`.

Or open `index.html` from this repository in a browser. It is one self-contained page with no dependencies. Every battle starts paused so you can look over the field; choose a map on the new-battle screen, then press `Space` to begin and `?` for every key. You win by destroying the enemy's armies.

### Maps and seeds

Every map grows from a **seed**, a whole number from 1 to 999,999,999. The same seed always makes the same hills, rivers, roads, towns and forests, so a seed is a map you can come back to or share.

The game opens on the **new-battle screen**, with the map you are about to fight on showing behind it:

- **Fight on this map** starts the battle (or press `Space`). The first battle after the page opens shows the quick start first.
- **Random map** rolls a new map. Roll as often as you like.
- **Type a seed** and press **Show map** (or `Enter`) to load that map.
- **Save this map**, with a name if you like, adds it to **Saved maps**. Tap a saved map to load it, or its ✕ to delete it. Saved maps are kept in your browser's storage (`localStorage`) on this device, so they are still there next time but do not follow you to another browser or device.

In a battle, the current map's seed is shown at the bottom of the map and on the **Map** button in the header (under **More** on a phone). That button opens a card to save the map, rename or delete it, or copy a link to it. **New battle** in the header and on the end card goes back to the new-battle screen; **Same map again** on the end card replays the map you just fought on. A link with `?seed=123` opens the new-battle screen on map 123, and starting a battle puts its seed in the address, so the address is always a link to the map.

![The new-battle screen with three saved maps, the chosen map showing behind it](docs/screenshots/30-new-battle-screen.jpg)

![The Map card in a battle: save the map with a name, or copy a link to it](docs/screenshots/31-save-this-map.jpg)

<img src="docs/screenshots/phone-new-battle.png" alt="The new-battle screen on a phone" width="300">

### Fronts, time of year and nations

A new battle is set up in order, top to bottom on the new-battle screen:

1. **Front.** Each front grows its own kind of ground from the seed:
   - **Western Front** (France and Flanders): flat farmland in a patchwork of fields and hedges, low hills, two or three roads, many villages (extra towns in both halves) and a better chance of a city, and few woods.
   - **Eastern Front** (Poland and Galicia): wide, empty country. Big forests, marshes, only one or two roads, few towns, and cities are rare.
   - **Italian Front** (the Isonzo): a river valley between two long ridges, crossed only at passes, with bare rock and cliffs up high. See [Mountains](#mountains-the-italian-front) below.
2. **Time of year.** Pick the month the battle is fought in. It is kept with the battle and shown with the front ("Eastern Front, January"). From November to March it can bring [snow](#snow).
3. **Nations.** Only the nations that fought on that front are offered, and you pick your enemy from those across the line from yours. Each nation starts on the side of the map it held there:
   - **Western Front**: Britain or France in the west, Germany in the east.
   - **Eastern Front**: Germany or Austria-Hungary in the west, Russia in the east.
   - **Italian Front**: Italy (or the British and French divisions sent there in 1917-18) in the west, Austria-Hungary or Germany in the east.

   So if you pick Germany on the Western Front you fight from the east edge of the map, and the computer brings the British or French in from the west.
4. **Map.** Then roll or type a seed and fight. A seed makes a different map on each front, so a saved map keeps its front and a map link carries it (`?seed=123&front=eastern`).

**Marshes** (Eastern Front) lie in the low ground. Marching through one is very slow (full marsh is about a quarter of normal speed), and a trench dug in one floods: its defenders take up to half again the losses. Roads cross them on causeways, and the computer avoids digging in them. Woods do not grow in a marsh.

**Nations and colours.** Each side fights under its flag as it flew in 1914-18 (in the header, on every army's label, above your roster and on the end card) and in its nation's colour on the map: Britain red, France blue, Italy light blue, Russia teal, Germany field grey, Austria-Hungary black. Each nation also has an alternate colour (Britain orange, France pale blue, Italy sky blue, Russia pale teal, Germany light grey, Austria-Hungary gold): when a side has more than one commander, your own armies are drawn in the primary colour and your teammates' in the alternate, so you can tell them apart. The game remembers your front, month and nations in this browser.

**Nation lettering.** The headings, titles and big numbers (the game's name in the top bar, the new-battle card, the store, your points) are set in a typeface of your own nation: an old English face for Britain, Fraktur blackletter for Germany, a Didot-style face for France, Vienna Secession lettering for Austria-Hungary, old Russian poster lettering for Russia and Bodoni for Italy. Ordinary text and the map labels keep their plain face. When you watch a network battle, the headings stay in the typewriter face.

![The heading face for each nation: Britain, Germany, France (top), Austria-Hungary, Russia, Italy (bottom)](docs/screenshots/56-nation-fonts.jpg)

When you play a friend, the host picks the front, the month and both nations in the room (**Front**, **Month**, **West fights for**, **East fights for**), and everyone sees them.

![Setting up a battle on the Eastern Front: front, month, nations, then the map](docs/screenshots/44-pick-a-front.jpg)

![The Western Front: farm fields and hedges, British (red) against German (field grey) trenches](docs/screenshots/45-western-front.jpg)

![The Eastern Front: big forests and marshes, Russian (teal) against German (field grey) armies](docs/screenshots/46-eastern-front.jpg)

![Picking Italy against Austria-Hungary on the new-battle screen: the Italian Front](docs/screenshots/42-pick-a-nation.jpg)

![Italian armies on the march, each label carrying the Italian flag](docs/screenshots/43-flags-on-the-map.jpg)

### Watch the computers

**Watch the computers** on the new-battle card starts the map behind the card with the computer playing both sides, using the nations you picked, and you just watch. Each side's computer still plays under its own fog and gives its orders the same way it does against you. A card at the top of the map picks what you see: **Whole map** lifts the fog so every unit of both sides shows, while **West's view** and **East's view** show the battle as that side sees it, through its fog, with its forces, points and log. Pause and the speed buttons work as usual, and you can click any unit to see what it is doing. You can't give orders, buy anything or plan offensives. At the end the card says which nation won, with **Watch again** for another go on the same map. Opening **New battle** takes you back to playing.

![Watching the computers fight with the whole map shown: both sides' armies, a barrage under way and the view card at the top](docs/screenshots/59-watch-the-computers.jpg)

### Play a friend

Two people can fight each other, each on their own computer or phone, through the game's server on the internet. Each of you commands one side and sees only what your own troops, aircraft and roads can see, exactly as against the computer.

- On the new-battle screen, press **Play a friend**, type your name and press **Make a room**. You get an **invite link**: press **Copy link** and send it to your friend (by message, mail, anything).
- Your friend opens the link, types their name and presses **Join the battle**. It works on a phone too: open the link in the phone's browser and play with the phone controls (tap to select, tap the map to march). You both see the room: who fights for the west (blue) and the east (red), and whether each of you is ready. The map behind the card is the one you will fight on.
- The one who made the room (the host) picks the map (**Random map**, or a seed), the speed (1× unless the host picks another), and who takes which side (**Swap sides**). With **Computer opponent** ticked, the host can fight the computer through the server instead.
- When both of you press **Ready**, a 3-2-1 countdown starts and the battle begins. The host sits in the west unless you swap.
- The first time in a while that anyone plays, the server is asleep: the card says **Waking the game server…** for a few seconds. If the game was just updated, the page may say the server is still updating (try again in a minute) or that you should refresh the page.

The rules of a match between two people (playing the computer on your own keeps its free pause and four speeds):

- **Speed.** The battle runs at the speed picked in the room. To change it mid-battle, press a speed button: the other player is asked, and it changes only if they accept within 20 seconds. If the game server can't keep up (a 4× battle is heavy for it, more so with other battles running), it slows the battle down one speed at a time, never below 1×, and tells everyone; while it is that busy, asking for a faster speed is refused.
- **Quiet battles stay open.** A battle stays open for as long as anyone is in it, playing or watching, however long nobody gives an order (a dug-in stalemate, or waiting out a claim). It closes once everyone has left it for 2 minutes, or after 3 hours in any case.
- **Pauses.** Each of you has **3 pauses** a battle, of up to **60 seconds** each. The banner shows who paused, how long is left and how many pauses each of you has left. Whoever paused can carry on at any time; the other player can end the pause after 15 seconds; after 60 seconds it ends by itself. Orders wait until the battle goes on.
- **A lost connection.** If one of you drops out (the connection fails, the page is closed or reloaded), the battle pauses for everyone with a banner saying who is missing. This doesn't use up anyone's pauses. Come back by reloading the page or opening the invite link again in the same browser: you get your seat back and the battle carries on from where it is now. After **60 seconds** without you, the computer takes over your army and the battle goes on; when you come back, it hands your army back.
- **Gone for good.** If a player has been gone for **5 minutes**, the other can press **Claim the win** to end the battle as their victory, or keep playing against the computer.
- **The end.** When the battle ends, the fog lifts for both players: the whole field and the battle's statistics. If the game server is restarted (for an update), battles on it are lost: the page says so on its end card.

#### Co-op, 2v2 and watching

A side can have more than one commander: two friends against the computer (co-op), two against two, three against three, or two against one. Up to 6 commanders fit in a battle.

- **Seats.** The room lists the seats under **West (blue)** and **East (red)**, with each commander's name and whether they are ready. The host presses **+ seat** to add a seat to a side, **×** to take one away (each side keeps at least one), and **Computer** to let the computer command an empty seat (**Free** gives it back for a friend). Anyone can press **Sit here** on an empty seat. A friend who opens the invite link sits in the first empty seat.
- **Your own armies.** Each side's four starting armies are dealt out between its commanders in turn (with two on a side, two armies each). Whatever you buy is yours. You can select and order only your own units: your teammate's are on your map (you share your side's sight), drawn a shade lighter, labelled with their name, and listed in the units panel under **Allies**. Clicking one tells you who commands it. The log names whose army it is ("Anna's 4th Army is under heavy fire"), and what happens to the whole side is "ours" ("Our reinforcements: +600 troops"). Planned offensives belong to the side: you can put only your own units in a plan, but any commander of the side can hold it, start it early or call it off.
- **Points.** The host picks **Shared** (the default: the side has one purse and anyone on it spends it) or **Separate** (what the side earns is split evenly between its commanders, and each spends only their own; the points box shows yours).
- **Watching.** Anyone in the room without a seat watches: press **West** or **East** under "Or watch" to give up your seat and watch that side. A spectator sees exactly what that side's commanders see, with a banner **Watching — west side**, and the log, units panel and town labels name the sides ("the west's 2nd Army", "the east's 3rd Army"), not "your" and "enemy"; they cannot give orders, buy, pause or vote on the speed. **Watch the east** (or west) switches side during the battle. After the battle, everyone sees everything. Up to 4 people can watch.
- **The match rules** above count per commander: each has their own 3 pauses, a speed change needs every commander at their screen (not spectators) to accept, and if one teammate drops, the battle waits for them and then the computer commands their armies until they come back. The win can be claimed only when every person on the other side has been gone 5 minutes.

![Co-op against the computer: Brian's own armies in the roster, Anna's listed under Allies and labelled with her name on the map](docs/screenshots/36-co-op-allies.jpg)

To play on your own computer without the internet, run the server yourself (`cd server && npm install && node index.js`, see [server/README.md](server/README.md)) and open the game with `?server=localhost:8080` at the end of its address. The invite link keeps the `?server=` part.

![A dropped player: the battle waits, and the banner says who is missing and when the computer takes their army](docs/screenshots/35-player-dropped.jpg)

![The room after making it: the invite link with a Copy button, the west and east sides with each player's name and whether they are ready, and the host's map, speed and side controls](docs/screenshots/34-play-a-friend-lobby.jpg)

### Version

The game is in **alpha**. Every build shows its version at the bottom of the map, for example `v0.1.0-alpha · build 83b0062 2026-12-08`, and again on the opening card and in the Keys card (`?`). It is also in the page as `window.GAME_VERSION` and `window.GAME_BUILD`.

- The version number lives in `src/VERSION`. Bump the minor number (`0.1.0` to `0.2.0`) for a round of new gameplay and the patch number (`0.1.0` to `0.1.1`) for a round of fixes only. It keeps the `-alpha` suffix until the game leaves alpha.
- The build id is stamped by `src/build.sh`: the short commit hash and that commit's date (UTC). `+dev` means the source had uncommitted changes when it was built; `dev` means it was built outside a git checkout. The live page is built from `main` by the Pages workflow, so its hash is the deployed commit. Set `GAME_BUILD` to override the build id.
- Every pull request bumps `src/VERSION` and starts its title with the new version, like `[0.1.1-alpha] Fix guns firing out of range`, so you can see which features came in which version. The full rule is in `AGENTS.md`.

When you report a bug, say which version and build you were playing.

## How the game works

### Armies are dots

Each army is drawn as many small dots, and every dot is 10 men. You read an army's strength by how many dots it has and how thickly they stand. The enemy's numbers are hidden unless you tick Enemy numbers. Each side starts with four armies of 3,000 men, which march onto the map along the roads in columns. A big army hits harder; a column is fast on a road and slow uphill, through woods or wading a stream, and armies pick the quickest route on their own, crossing rivers by the bridges.

![Columns marching along a road past a town](docs/screenshots/1-columns-on-the-march.jpg)

### Contact, lines and trenches

When columns meet the enemy, both sides shake out into firing lines and start shooting. Dashed arrows show who is firing on whom. Press `E` to dig in. A new trench fronts the enemy line the army can see, not an enemy column marching past or an enemy it cannot see (behind a hill, say); with no enemy near, it fronts the enemy's side of the map. An army that has just marched up judges which enemy is nearest from the head of its column, where it digs, not from the tail still strung out along the road behind it. A dug-in army cannot move, but it is very hard to shift from the front. Hit from the flank or rear it takes far heavier losses.

![Armies deploying into lines and digging in on first contact](docs/screenshots/2-first-contact.jpg)

Trenches join up into one line that can run the width of the map. You can drag a trench's handles or draw a new shape (`R`). Drag or draw an end of a trench close to the open end of another of your trenches (a dug-in army, or an empty old or reserve trench) and it snaps onto it, so the two join end to end; a green ring and "Joins 2nd Army's trench" show the join before you let go. A reshaped trench can go anywhere except within about 70 paces of the enemy's troops; a trench the enemy is still marching to dig doesn't block you (their trench gives way when they get there). An army that storms a trench moves in and spreads along it: if the beaten defenders are still in the way when it arrives, it takes a short stretch first and spreads out to its full frontage as they clear off. A trench is only as strong as the men holding it: spread an army thin and it shelters them less. Hills give height, range and cover; woods give cover and hide troops. A trench curves forward or back by at most about 60% of its width, so a short trench can't stretch into a long spike. A trench stops at a river bank, and a line or trench dug across a stream is weaker where it stands in the water (its label says "in a stream").

![Dragging 1st Army's trench end down to 2nd Army's: the gold line shows the new trench and a green ring with "Joins 2nd Army's trench" marks where the end will snap on](docs/screenshots/32-trench-snaps-to-trench.jpg)

**Trenches improve themselves.** Nothing is bought for a trench: the men work on the one they hold, in four stages. First the **trench** itself. After a minute dug in they string **barbed wire** along the front. After two and a half minutes the trench is **reinforced**: sandbags along its lip, a fifth less rifle fire on the men, a fifth fewer losses hand to hand, and shells and charges wreck it more slowly. After four and a half minutes they build **bunkers** against shells, which also help the men hold out when chargers get in: a fifth fewer losses hand to hand again, and it takes a quarter more losses to throw them out. Chargers caught in the wire are cut down as well as slowed: whole wire adds more than half again to their losses crossing it. While the trench is being shelled or charged the work goes on at a quarter of the pace, and wire that shells and charges cut is restrung at the same pace. Select a dug-in army and its panel says what its trench has and how long until the next stage. The computer's trenches improve the same way.

![A trench held for five minutes: sandbags along the lip, wire in front, bunkers along it, and the panel reading "reinforced trench with bunkers"](docs/screenshots/49-trench-works.jpg)

Trenches stay on the map after an army leaves, with everything built in them. An army that moves into an old trench keeps its wire, reinforcement and bunkers; one that takes an enemy trench keeps all but the wire, which faced the other way, and strings its own. Reshaping a trench or turning it round leaves its wire behind. With an army selected, hover an old trench: it lights up and the cursor turns into a spade. Right click to march in and take it over, most of the digging already done.

![Hovering an old trench with an army selected: the trench lights up and the cursor changes](docs/screenshots/13-occupy-old-trench.jpg)

### Snow

Snow lies only from late fall to early spring (November to March). Each winter battle has its own snow line, a height on the map: the ground above it is white, the ground below it bare, with a patchy band of drifts between. The higher the ground, the more likely it is to be under snow:

- **December, January and February**: the snow line comes down low. In the depth of winter the whole plain is often white; in a milder one only the slopes and hilltops are.
- **November and March**: snow on the hilltops at most, and some battles have none.
- On the Isonzo the high ridges are nearly always white in winter, and the valley floor only in deep cold.

Roads, the railway and towns are trodden almost clear, and the rivers run dark through it.

**Moving through snow is a morale hit.** An army marching, advancing or charging through snow tires: deep snow takes a fresh army to exhausted in about four minutes of moving, shallower snow more slowly, and it gets no rest while it is doing it. Tired men fight worse (see the stamina bar on each army card, and **Marching through snow: tiring** under its name). An army standing still or dug in, even in snow, is not hurt by it, and recovers as usual. Snow does not slow armies down. So in winter, march on the roads where you can, and think twice before sending a tired army over the top through a snowfield. The computer plays under the same snow.

![A January battle on the Western Front: the plain under snow, the roads and towns trodden clear](docs/screenshots/51-winter-western.jpg)

![December on the Isonzo: snow on the ridges, the valley floor bare](docs/screenshots/52-snow-on-the-heights.jpg)

![An army marching up through the snow on a hillside: its card warns that it is tiring](docs/screenshots/53-marching-through-snow.jpg)

### Rivers, streams and bridges

Most battles have water, and no two have the same. Some maps are dry, some have only streams, some only rivers and some both. A river either winds from the north edge through the middle of the map to the south edge, so the front forms along it, or each side has one in its own half, in front of its starting ground. Rivers wind round the hills, never over them (a hill sitting on the middle of the map gives that battle a river in each half instead), cross the roads rather than run along them, and run through woods, fields and towns. A town on a river is built on both banks and has at least one **footbridge** across it, besides any road or railway bridge; a city has two. A footbridge carries troops like any bridge and engineers can blow and repair it, but no road crosses it, so it carries no supply. Streams flow in from off the north or south edge, run downhill round the hills, and either meet a river (or another stream that does) or leave the map by the far edge: no stream starts or stops in the middle of a field.

- **Streams** can be waded, but at 30% of the pace. A line or trench across a stream takes 40% more losses where it is in the water.
- **Rivers** cannot be waded. Every road and the railway crosses on a bridge, and troops can march over any of them, the railway bridge included. Lines and trenches stop at the bank: a trench dug up to a river is laid short of the bank where it will be dug, so the men keep its full length on the walk there, and it is always dug on the army's own bank: an army standing on a narrow strip of land between two channels digs a short trench on the strip rather than wandering off toward a spot across the water. An army that would be left with only a stub of a trench (cut short by a bank, or crowded by a friendly trench) first tries the trench slid a little along its line or a step or two back, on its own side of the water, and digs the longest one it finds. A charge cannot cross open water, but it can go over a standing bridge when each end of the bridge is close to its own side of the fight: the men file across the deck in a narrow column and take half as many losses again as a charge in the open, then spread out and storm the far end. If the enemy's trench is dug right at the end of the bridge, they fight for it from the deck, and if beaten they go straight back over.
- **Bridges** belong to whoever has troops at them while the enemy has none, shown by a small flag in the holder's colour. Zoom in to see each bridge's name and whether it is yours, the enemy's or blown. Taking or losing one goes in the battle log. The computer fights for the crossings all battle long, not only while marching: every 15 seconds it looks at each bridge it knows of, sends a free army to dig in at its own end of any bridge it doesn't hold, and, once its end is held and it sees no enemy near the far end, sends another army over to dig in on the far bank as a bridgehead (at most a quarter of its armies at once). A far end the enemy is dug in at is stormed: once it has a quarter more men about its end than it knows the enemy has about the far end, it plans an offensive over the bridge (barrage, countdown and warning as usual), and short of that it brings one more army up behind its end. It only sends armies to a bridge with the enemy near it, and it only plans an assault with armies close enough to the bridge to charge over it.
- **Supply crosses a river only on a standing bridge.** An army whose roads home all cross a blown bridge, or that sits across a river from every road that could supply it, is cut off and wastes away. Any supplied road point on the army's own bank within 400 serves, so a bend in the river doesn't cut off an army standing beside its own open bridge.
- **Railway bridges** carry trains and troops. Blow one and no train passes it: supply trains come in from the other end of the line, armoured trains stop short of it, and a rail depot with blown bridges on both ways in from the map edges stops paying.
- **Engineers** blow bridges, repair blown ones and float pontoon bridges (see Engineers below). You see a bridge as you last saw it, so one blown out of your sight still looks whole.

![A city on both banks of a river: two footbridges, road bridges and the railway bridge, with the river winding between the hills](docs/screenshots/50-river-city-footbridges.jpg)

![A river winding across the front: a blown bridge, a railway bridge, a stream joining the river, and the engineers' Roads and bridges orders](docs/screenshots/23-river-battle.jpg)

![Close up: a held road bridge with its owner's pennant, the railway bridge by a town, and armies dug in on the far bank](docs/screenshots/24-bridges.jpg)

### Mountains (the Italian Front)

The Italian Front is fought on the Isonzo: a river valley running north to south between two ridges, one on each side's own bank. Neither side starts with the high ground. The fight is for the valley, the bridges, and then the far ridge.

- **Ridges and passes.** Each ridge is a chain of summits, 600 to 1,100 m on the map, joined by a crest that never drops low enough to walk over easily. It is crossed at one to three **passes** (about 320 m), marked on the map with two facing arcs and their height. There is a pass for every road, and the roads come in from each side's edge through them. Spurs run off the ridges into the valley. The river always runs down the valley, with the railway, the towns and the bridges beside it. Woods are fewer and smaller, and grow only below the rock.
- **Cliffs.** The steepest faces (about a tenth of the mountain ground) are cliffs, drawn as dark hachures. Nothing crosses a cliff: not an army, a battery, a convoy, a trench or a charge. Routes go round, a trench stops at a cliff the way it stops at a river bank, and a cliff guards a flank the way a river does. Every slope and summit can still be reached on foot somewhere. An army ordered onto a cliff or out into a river stops at its foot or the bank and digs in there if it was told to. A column whose bridge is blown in front of it does the same after a few seconds rather than wait at the water's edge.
- **Climbing.** Slopes slow a march as hills always have, and the high-ground bonus to range and cover is the same, capped at one full hill.
- **Rock.** Above about 650 m the ground is bare rock, shaded grey. Digging in there takes three times as long (42 seconds, not 14). Once dug, a rock trench is cut into the stone: shells kill half as many men in it and wear it down half as fast. Men out in the open on rock lose half as many again to each shell burst, from flying splinters. An army on rock shows "▲ rock" on its card.
- **Guns keep to roads.** Off the valley floor a battery moves only along a road, a side road or an engineer's mule track. Send one up a bare slope and it goes as near as the roads allow, and you are told so. A battery hauled up onto a ridge road keeps the high ground's extra range, so getting guns up is worth the engineering.
- **Mule tracks.** Engineers' roads work in the mountains too, but up a slope or on rock they are mule tracks, cut at a third of the pace (3 paces a second instead of 9). A track can't cross a cliff. It carries supply and guns like any road and can be broken like one.
- **Ridges block sight.** Troops and batteries can't see past a crest that stands higher than both them and the ground beyond, so the far side of a ridge is hidden until you are up on it. Aircraft see over the ridges, so a scout over the mountains matters more here than anywhere.
- **Supply thins with height.** On the valley floor an army is supplied as anywhere else. Up a slope it must be within 200 paces of an open road, and on rock within 120. A ridge garrison with no road or mule track near it runs short and wears down. If its valley road is taken, it starves.
- **Summits.** The two highest tops of each ridge are named after the real Isonzo heights (Monte Santo, Monte Sabotino, Monte San Michele, Monte Hermada and others), mirrored so both sides get the same ground. Nobody holds a summit at the start: each has to be climbed and taken, and either side can take any of them. A summit is held like a town: keep men within about 170 paces of the top with no enemy there, and it is yours; an enemy who gets there alone takes it. Holding one pays three things. It is an **observation post**: your batteries shoot at anything within about 600 paces of it (its own slope and the near valley) as if a scout plane were spotting for them. It gives a **long view**: 900 paces all round, over the crests. And it pays **15 points** with every supply convoy. The map shows each summit with a flag and its name, and the top bar counts how many you hold. Let the enemy take the summit above your line and their guns can see down onto it.
- **The computer** goes for the valley mouth of every pass the way it goes for bridges, and digs in across it (with the bridges, at most half its armies are tied down at choke points). Its engineers cut a mule track up to any army of its own stranded on a slope without supply before any other job. It keeps its batteries on roads, picking the highest road spot with the enemy in reach. It wants up to twice the numbers before it charges uphill, and it doesn't send reserves to fill a stretch of front that a cliff already closes. It guards its own summits when the enemy comes near them, sends a free army up to take any summit it can reach that no enemy is sitting on (from the start, it races you for them), and prefers offensives aimed at ground below a summit. It plays under the same fog as you, ridges included.

![The Isonzo: two ridges with their passes, cliffs and bare rock, the river, railway and towns down the valley between them](docs/screenshots/47-isonzo-valley.jpg)

![Fighting in the valley below the ridges: batteries on the roads through the passes, trenches dug along the valley floor](docs/screenshots/48-mountain-battle.jpg)

![The start of an Isonzo battle: all four summits flying white flags, held by nobody, and the top bar reading summits 0 of 4](docs/screenshots/58-summits-unheld.jpg)

![Named summits on both ridges: Monte Kuk and Monte Nero taken by the Italians, with their flags and hold rings](docs/screenshots/54-isonzo-summits.jpg)

![Monte Kuk taken by the enemy: its guns now see down into the valley](docs/screenshots/55-summit-taken.jpg)

### Supply: roads, railway and trains

Every 30 seconds an off-map base sends reinforcements to each army, up to its cap of 4,200 men. They march up the roads, and so do the wagons carrying shells to your guns. An army is supplied if a route along open roads leads home to it and the men can get from the road to the army without running into the enemy. An enemy army or trench lying across a road closes it, anywhere along its length, a blown bridge closes the road over it, a broken stretch halves the supply that comes over it, reinforcements that run into the enemy are destroyed, and an army cut off from supply slowly wastes away. Your roads that supply can no longer reach glow a soft, pulsing red, so you can see where you have been cut off; only you see your own red roads, never the enemy's (a road behind the enemy's lines is theirs, not cut).

![An enemy army has got across the road behind 1st and 2nd Army: the road beyond it, on their side, glows red and both armies are marked cut off](docs/screenshots/33-cut-off-roads-glow-red.jpg)

![The whole map with main roads, a side road joining them, and roads to the rail depots](docs/screenshots/8-road-network.jpg)

On about seven maps in ten a railway runs north to south with one, two or three rail depots on it (each as likely); the rest have no railway, no depots and no trains. Each depot adds a third to its holder's reinforcements and shells. A supply train runs in to each paying depot before every reinforcement, and rifles and shells can destroy it: a train lost on the way in costs its depot's share. Every five to nine minutes each side also gets an armoured train, which runs fully onto the map, stops to fire a short-range cannon at troops it can see from its gun wagons, and pulls back when it has fought long enough. Towns on the map pay points to whoever holds them.

About one battle in three has a large city where the railway crosses a road near the middle of the map (or where it would, on a map without one): a grid of streets and blocks several times the size of a town, with boulevards, a square, a cathedral, a town hall, a prefecture round its courtyard, domed law courts, barracks, a market hall, a park, a big station and works beside the track. Four to six side roads fan out of the city to the roads and towns around it, so it is the hub of the map: they are real roads, quick to march on, they carry supply and engineers can break them. Rivers and streams can run straight through it. The city is held like a town, but an army only has to be within 330 of its centre, it sees further (440), and it pays 36 points a convoy, three towns' worth. A town, the city or a rail depot with armies of both sides inside its ring is **contested**: it belongs to neither side, pays no points, a depot there pays no supplies, and it gives no sight. The map shows it with a flag in both colours, a pulsing gold ring and "contested" on its label. When only one side is left inside, it is theirs; if both leave, it goes back to whoever held it before, 10 seconds later. Shells bring its buildings down one by one like any other.

![A battle round a large city on a river: trenches along its edge and roads fanning out in every direction](docs/screenshots/27-large-city.jpg)

![A contested city: both sides dug in inside its ring, the gold ring and split flag show it belongs to neither](docs/screenshots/29-contested-city.jpg)

![Close up of a city under fire: the cathedral, town hall, prefecture, law courts and park, with trenches dug through the streets and blocks shelled to rubble](docs/screenshots/28-city-landmarks.jpg)

![An enemy armoured train shelling a dug-in army beside the railway](docs/screenshots/15-armoured-train.jpg)

![The burnt-out wreck of a supply train shot up by riflemen beside the track](docs/screenshots/16-supply-train-wrecked.jpg)

### Attacking

**Over the top.** Press `T` with a dug-in army and half of it charges across no man's land while the other half holds the trench. The chargers take heavy losses crossing open ground. Every charge wears the trench down, win or lose. If the defenders lose about a fifth of their men while chargers are in their trench, they are driven out and run for the rear, and your army moves up to hold the trench. At 30% losses the chargers fall back. A trench is a wall: chargers cannot go over one enemy trench to reach another, so they fight the first trench in their way. Where the trench they are charging meets the next one at an angle, the chargers bunch up rather than spill across the neighbour's trench, and chargers who come round the end of a trench turn to face its tip. Advancing or falling back, a charging party never cuts through an enemy line it is not fighting in: it closes up into a knot to get past. When they reach it they jump in among the defenders, and the two sides fight it out hand to hand, with grenades going off along the trench. A bar over the fight, blue from one end and red from the other, shows who is winning: it fills toward the side that is winning, and when one colour fills it the other side has lost the trench fight. Barbed wire badly slows men in no man's land: whole wire slows chargers to about a seventh of their pace for the last 200 paces before the trench.

![An assault going over the top under fire](docs/screenshots/3-over-the-top.jpg)

![Chargers in the enemy trench, fighting hand to hand among the defenders, with the blue and red bar showing who is winning](docs/screenshots/37-trench-fight.jpg)

**Machine guns.** Select an army and press `C` (120 points, about what a scout plane costs) to give it machine gun crews. The crews belong to the army, not the trench: they march with it, but only fire once it is dug in, and they are lost if the army breaks. A dug-in army with machine guns shows gun pits along its trench and a small gun on its badge. When both sides just sit in their trenches, a gun now and then fires a short burst across no man's land; when the enemy comes over the top, every gun fires long bursts into the men crossing. A burst looks like rifle fire packed into one tight stream of tracers from the gun, raking only a few degrees either way. Their army brings 60% more fire on chargers (10% more otherwise), and its trench takes a fifth less rifle fire. The computer buys them too, for its armies facing yours, once it has a full line and a couple of batteries.

![Machine gun pits along both trench lines; a gun sweeps a burst across no man's land](docs/screenshots/39-machine-guns-sweep.jpg)

![An assault crossing into machine gun fire: every pit along the trench fires long bursts at the chargers](docs/screenshots/40-machine-guns-charge.jpg)

**Charging in the open.** An army that is not dug in charges with all its men. It closes fast and fights hand to hand: the two armies' men mash together in one scrum instead of fighting in lines. It breaks off if it loses about a quarter. Lines also rush any enemy battery in rifle range that has no troops guarding it, and a battery under rifle fire shoots at half pace, so guns left unguarded are overrun. No charge crosses open river, only a standing bridge (see Rivers, streams and bridges).

![An army charging across open ground into an enemy line](docs/screenshots/18-charge-in-the-open.jpg)

![A charge in the open: both armies' men mashed together in one scrum](docs/screenshots/38-open-field-scrum.jpg)

**Planned offensives.** Press `O`, click a stretch of enemy trench, and the game proposes a force: assault armies, every battery for the barrage, a scout to spot and a follow-up army. Pick a barrage length and confirm. The guns move up and stock shells, the barrage opens, the batteries fire a storm of steel in its last 30 seconds, and at zero hour every assault army goes over the top at once. Preparation is rewarded: guns fire faster in the barrage, a surprise barrage pins harder, and armies that waited out the countdown hold on longer.

When an offensive ends, a report card says whether it succeeded and what it cost: men lost in the attack and along the whole front on both sides, armies broken, batteries and aircraft lost, and the exchange rate. Enemy offensives against your line get a card too.

![The report card after an offensive](docs/screenshots/20-offensive-report.jpg)

### Artillery

Batteries are bought in the store. They must deploy (`E`) before they fire and limber up before they move. They range in over time, so a battery left in one place gets steadily more accurate. A burst is devastating to men in the open or in column and light against men in a trench, but every burst pins the men it lands among, knocks a little off a trench, cuts wire and strips woods. A long bombardment softens a trench for a charge, and the shell holes it leaves churn no man's land into brown mud for the rest of the battle.

![Batteries behind the line and shell craters around a rail depot](docs/screenshots/5-artillery-and-craters.jpg)

Shells knock down buildings. A shell landing on a building brings it down at once, and three landing close by do the same. A fallen building becomes a heap of rubble in the same shape and size, and stays that way for the rest of the battle. You see a building fall only if you can see it; until then it stands as you last saw it. Ruins are a strongpoint. Standing buildings give no cover, but men in a line among the rubble take about a third less rifle fire, or half as much if they dig in there (on top of the trench's own cover), and shells kill about a third fewer of them. The cover grows with how much of the line stands in rubble, so a big army stretched past the edge of a village gets only part of it. An army in the ruins says "in ruins" on its label and its card.

![A town on a road before shelling](docs/screenshots/25-town-before-shelling.jpg)

![The same town after two minutes of shelling: the middle is rubble, the outlying houses still stand](docs/screenshots/26-town-shelled-to-rubble.jpg)

![An army dug in among the ruins of a shelled town; its card and label say "in ruins"](docs/screenshots/30-ruins-strongpoint.jpg)

A battery fires every 3 seconds and holds 80 shells, which come up by wagon along the roads. The gold meter beside each of your batteries shows its stock. The wagons are quick on a road but slow over open ground, so a battery standing far from any road gets its shells slowly: the longer the stretch of open ground, the longer the gap between convoys (up to about four times as long). Where convoys keep passing they wear a dirt track, which the wagons use a good deal faster than open ground but still slower than a road; an engineer road right up to the battery is best of all. The battery's panel says when its shells are coming up slowly and how much of the road rate it is getting. A convoy crawling over open ground is easy prey from the air: aircraft spot it from farther away and shoot it up twice as fast as one on a road or a track. The computer has its engineers lay a road up to any battery that has stood in one place well off the roads for a minute and a half. **Storm of steel** (`M`) makes a battery fire four times as fast for 30 seconds, a little less accurately, burning through its stock. After a storm the crews need 90 seconds before they can do it again, so stockpile shells before an attack.

![A battery firing a storm of steel, its shell meter glowing, over a cratered no man's land](docs/screenshots/21-storm-of-steel.jpg)

A battery on a hill reaches further at targets below it, up to 30% more from a full hill up, and fire coming up from below hurts it less, so the computer puts its guns on high ground when it can. Batteries take damage from shells and from rifles in range, and a damaged battery fires slower and scatters wider. Batteries keep out of reach of enemy infantry: when enemy men come within about 500 with no friendly line in between, a battery limbers up and pulls back, and a battery on the march halts short of them. A limbered battery is slower than any infantry, so men charging across open ground still catch guns that wait too long. Storm of steel needs at least 10 shells and something in reach to fire at. Once a battery has gone 30 seconds without being hit, its crew mends it. A full repair takes about five minutes, and it goes three times faster with engineers standing by.

### Aircraft

Scouts see far and spot for the guns: shells land far closer to the mark while a scout circles over the target. Fighters hunt enemy planes. Both strafe supply columns near where they are sent, so shell convoys lose shells, marching reinforcements lose men and supply trains are shot up. Fighters strafe hard enough that a few passes destroy a shell convoy. Planes fly off the map to be repaired and launch again from the tiles at the top right, or from the Aircraft list in the roster. The computer flies fighters in pairs: it sends up a pair soon after it spots your planes, and once it has three batteries it keeps a pair up anyway, strafing your supply columns while the sky is clear.

![Scout planes circling over the trenches](docs/screenshots/6-aircraft-over-the-front.jpg)

![A fighter strafing a column of enemy reinforcements on the road](docs/screenshots/17-strafing.jpg)

### Engineers

An engineering company is 500 men. It fights and can hold a short trench, but never charges. Its jobs:
- build roads, which wind round hills and can supply an army out on a wide flank. While you drag, the map shows the road's route; let go near a bridge, a pontoon or another road and the new road snaps onto it, with a green ring and "Joins the pontoon bridge" (or the bridge's name, or "Joins the road") so you know it will connect. A road laid straight across another road meets it where they cross. A road dragged onto open river with no bridge near stops at the bank;
- break enemy roads, and repair broken ones. Supply that has to come over a broken stretch arrives at half until engineers of either side repair it;
- dig empty reserve trenches;
- wreck a rail depot before the enemy takes it, or repair one;
- blow a bridge (30 seconds) before the enemy can cross it, or repair a blown one (60 seconds). A bridge repair goes on under fire, at a quarter of the pace;
- float a pontoon bridge anywhere along a river (150 seconds), with a track from each bank to the nearest road, so troops and supply can cross where there was no bridge.

![On a phone: dragging a new road from the main road to a pontoon bridge; the dashed route bends round the hill and the end snaps onto the pontoon with a green ring and "Joins the pontoon bridge"](docs/screenshots/29-road-snaps-to-pontoon.jpg)

Bridge jobs are on the same key as roads: press `J`, then click a bridge to blow or repair it, or click open river to float a pontoon. The map shows what a click would do before you make it.

Hold `Shift` to queue jobs.

**Engineers in a trench.** A company can go into one of your armies' trenches and hold it alongside the infantry: select the engineers and right click the army (or press `K`, then click it). They march up behind the line and step in; their men fight in the army's line but never go over the top. While they are in, the trench's works (barbed wire, then reinforcing, then bunkers) go up **four times faster**, so a fresh trench has its bunkers in a little over a minute instead of four and a half. Select the army and press **Engineers out** (`K`) to bring them back out; they form up just behind the line with the men they have left. They also come out by themselves when the army leaves its trench or breaks, and they are lost with it if it is wiped out. A company dug in on its own trench upgrades it four times faster too. The computer does the same: a company with nothing else to do goes into a front-line trench whose works are unfinished, and comes out when the bunkers are in.

![Engineers selected and the mouse over an army's trench: the trench lights up with "Right click: engineers join this trench"](docs/screenshots/60-engineers-join.jpg)

![The army's panel with the engineers in its trench: works going up four times faster, and the Engineers out button](docs/screenshots/61-engineers-in-trench.jpg)

![Engineers laying a road toward a cut-off army on the flank](docs/screenshots/9-road-to-a-flank.jpg)

![A wrecked depot, a broken road and a reserve trench being dug](docs/screenshots/11-depot-wrecked-road-broken.jpg)

![An engineering company with a reserve trench under way and three numbered jobs queued](docs/screenshots/14-engineer-job-queue.jpg)

### Falling back

Losing ground does not have to lose the battle. Set a fall-back line (`Z`) or order a general retreat (`V`): the army falls back in good order. An army that leaves a depot it held alone, whether it retreats or is driven out of its trench, wrecks it, and a wrecked depot pays nobody until engineers repair it.

### Points and the store

Every 10 enemy men killed earns a point, and towns and armoured trains earn more (a supply train is worth nothing, so shooting them up stops the enemy's supply but cannot be farmed for points). Spend points in the store (`B`) on batteries, scout and fighter planes, replacement armies and engineering companies, and on machine gun crews. Wire and bunkers are not bought: trenches build their own over time.

![The store with the engineering company](docs/screenshots/12-store.jpg)

### Fog of war and the computer

You see only near your own units, along roads your armies touch, and what your aircraft fly over. **Hills block sight** on every map: troops and batteries can't see past a hilltop that stands higher than both them and the ground beyond, so an enemy behind a hill stays hidden until one of your units is up on it, round its side, or flying over it. Enemies you have lost sight of show as fading ghosts. Damage done out of sight (shell craters, shot-up woods, ruined buildings) shows only once you can see the spot again; till then the ground looks as you last saw it. The computer plays by the same rules and under the same fog. It digs in, shells, charges, plans offensives, fires storms of steel, sends engineers and aircraft, and shops. On a river map it goes for the bridges first: it marches armies to every crossing it does not hold and digs in at the end of the bridge, keeps them there while the enemy is about, prefers to attack a trench that holds a bridge, plans assaults over a bridge onto an enemy bridgehead (never across open river), digs in facing a bridge the enemy holds in strength, blows a bridge it is about to lose (a railway bridge only when it has no paying rail depot), waits until the enemy has gone and a few minutes have passed before repairing a bridge it blew, repairs the ones it needs and floats a pontoon to an army cut off behind a river.

The computer keeps its own line closed. Wherever a stretch of its front 400 or more wide is left empty with the enemy about, between two of its trenches or between the end of its line and the map edge, it sends a reserve to dig in there, whether or not there is a town, hill or bridge to hold. A reserve is an army out of the line, or one from a stretch held twice over. It also stops climbing out of a trench that would leave such a gap behind it. It looks for the open ends of your trench line too: the end of a trench with none of your other lines near it, at a gap in your line or short of the map edge. Then it sends an army it can spare, or the army at the end of its own line facing that end, round wide of your fire to stand beside and behind it and fire into it. From there your trench gives your men little or no cover, so it attacks with as few as 8 men for every 10 of yours, and charges once it has as many men as you. Close your line, or keep a reserve behind its ends.

It does not sit still when you get round its own flank either. A computer army in a trench that has been shot from the side or from behind for a few seconds first tries to swing its trench round to face you, the same reshape you make by dragging a trench, hinging on the end away from you so it stays joined to its neighbours. If no new line takes the danger off its flank, as when it is caught between your fire in front and behind, it gives up the ground: it picks a spot out of reach of every enemy it can see, back towards its own side (better still on a hill, in a wood, in one of its old trenches or beside its own line) and digs in there. Caught only from the side it climbs out and marches back in good order; caught from in front and behind at once it retreats at a run, which costs it little on the way but leaves it shaken for a while. Either way it does not do it again for 45 seconds, and it never moves while you are storming its trench. A gap it leaves behind is filled by a reserve, as above.

![A low hill on the Western Front casts a shadow of fog behind it: the enemy beyond it can't be seen from the French side](docs/screenshots/57-hill-hides-enemy.jpg)

![A town shelled while out of sight: no craters show in the fog](docs/screenshots/27-craters-hidden-in-fog.jpg)
![The same town once your troops can see it: the craters appear](docs/screenshots/28-craters-seen.jpg)

### Stats

Press `I` at any time to see the battle so far:
- losses on each side, by cause and by unit type;
- reinforcements received and points earned;
- charges and offensives won;
- your most effective units.

The end-of-battle card shows the same with the enemy's numbers, and names each side's best unit.

![The end-of-battle stats](docs/screenshots/19-end-of-battle-stats.jpg)

### Heat maps

When a battle ends, the end card shows the whole battlefield as it finished, glowing red where the fighting was: where men fell, where shells burst and where charges went in, brighter where there was more. **Download image** saves it as a picture. It works the same in single player and in a battle against a friend (there the game server sends the heat map with the result).

![The end card's heat map: the battlefield glowing red where the fighting was](docs/screenshots/23-end-card-heat-map.jpg)

Every finished match also sends its heat map with its statistics (see below), so heat maps can be added up over many matches. The heat-map viewer, [heat-maps.html](https://kleinbs.github.io/GreatWar/heat-maps.html), does that: pick a front and a map seed (or list the maps played), filter by mode, winner, game version and dates, and it makes the map again from its seed with the game's own code and draws every matching match's heat over it. It can also open a JSON file of exported "match ended" events instead of asking PostHog.

![The heat-map viewer adding up two matches on map 4242](docs/screenshots/24-heat-map-viewer.jpg)

The viewer reads PostHog with a **personal API key**, which it asks for the first time and keeps only in that browser's localStorage (the **Forget the key** button removes it). It is never written into the page or the repository. To make one: in PostHog, open your account settings (your avatar, bottom left), **Personal API keys**, **Create personal API key**; name it "heat maps", choose your project, and give it only the **Query Read** scope. Copy the key (it starts with `phx_`) and the project ID (the number after `/project/` in PostHog's address) into the viewer.

### Play statistics

The game sends anonymous play statistics to [PostHog](https://posthog.com) so we can see how it is played: how long matches last, which maps are played, who wins on which side and in which mode, how far players get from the new-battle screen to a friend's room, and what errors happen. A one-line notice at the bottom of the new-battle card says so, with a **Turn off** button.

- **Anonymous.** Each browser makes a random ID; no names (not even the name typed in the lobby), no accounts, and PostHog is set to throw away IP addresses. PostHog adds the country, browser, system, screen size and language.
- **Single player:** the page sends `game opened`, `new battle screen opened`, `random map rolled`, `seed typed`, `saved map picked`, `map saved`, `map link copied`, `match started`, `match ended` (or abandoned), `play a friend opened`, `invite opened`, `invite link copied`, `lobby abandoned`, `game server unreachable`, `heat map downloaded` and `game error`.
- **Online matches:** the game server is the trusted source and sends `room created`, `room joined`, `match started`, `match ended` (one for the match) and `player match ended` (one for each player, under their browser's ID), and the match's health: `player dropped`, `player rejoined`, `computer took over`, `match paused`, `match speed changed`, `lobby left`, `server lag` and `server load`. The page sends no results of its own in an online match.
- **What a match-ended event carries:** the seed, the front and month (from 0.17.0), the mode (`single player`, `vs computer`, `co-op vs computer`, `1v1`, `2v2`, ...), the winner side, the end reason (`wipe-out`, `mutual ruin`, `claim win`, `abandoned`, `server restart`, `server error`), game and real minutes, and each side's men lost and standing, charges and charges won, offensives, armies broken, guns and planes bought and lost, armies bought, points spent and earned, times dug in, and share of time holding the railway, plus the heat map.
- **It never gets in the way.** Nothing is sent from a local copy, a test or an automated browser, events go in one small request every few seconds, and events that could not be sent (offline) wait in the browser and go next time. The headless checks and `fingerprint.js` are unchanged.

[docs/posthog-dashboard.md](docs/posthog-dashboard.md) is a starter dashboard: match length, maps, win rates by side and mode, countries, browsers and the funnels.

The PostHog project key is public by design. The page's is in `src/analytics.json`; the server's is `POSTHOG_KEY` (and `POSTHOG_HOST`) in `fly.toml`. Empty them to stop sending.

### The screen

The roster on the left lists your armies, batteries and engineers with warnings. Below it is a battle log you can click to jump to an event. The command bar along the bottom shows what the selected unit can do.

![The full game screen with the army roster and battle log](docs/screenshots/7-the-interface.jpg)

Every unit on the map carries a badge beside its label, in the style of an old staff map: a box with a cross from corner to corner is **infantry**, a box with a three-legged bridge is **engineers**, and a box with a solid ball is **artillery**. Your badges are blue and the enemy's red. Enemy badges only show where you can see the unit (or, faded, where you last saw it). The Keys card (`?`) shows the three badges.

![Red badges on enemy infantry and an enemy battery](docs/screenshots/22-unit-badges.jpg)

### Sound

The battle has quiet sound effects: a few scattered rifle shots while lines only trade fire and heavy massed rifle fire wherever an attack goes in, the boom of guns firing, the crump of shells landing, the rattle of machine guns (from the gun pits of a trench with machine gun crews, in short sweeps when it is quiet and long bursts when the enemy comes over the top, and from aircraft firing at each other or strafing), a low propeller hum while aircraft fly, an officer's whistle when men go over the top from a trench, and a bugle when an army charges across open ground. You only hear what you can see: units in sight, on the screen or just beyond it. The further a sound is from the middle of the screen, or the further you zoom out, the quieter and more muffled it gets, so close fighting sounds sharp and a distant front is a dull rumble. Every shot's pitch and loudness vary a little, so repeats never sound the same.

Sound starts after your first click or key press (browsers allow nothing before that) and stops while the battle is paused. The **Sound** button in the header (or `L`) turns it on and off, and the slider beside it sets the volume; both are remembered. On a phone they are under **More**. On an iPhone the game asks to be heard like a media player, so sound plays even with the ring switch on silent (Safari 17 or later; with Sound off it lets your own music play on). The recordings were made with ElevenLabs sound effects and live in `src/sounds/`; the build puts them inside the page, so the game is still one file.

### On a phone

The game plays on a phone or tablet. Tap one of your units to select it; with units selected, a tap on the map is an order: on open ground it marches there, on an enemy it attacks (or shells it, with guns deployed), on an old trench it occupies it. Pinch to zoom and drag to pan. The **Units** button opens your forces and aircraft over the map: tap one to select it and jump to it, or tap a plane that is off the map to launch it. The **Queue** button does what `Shift` does with a mouse: while it is on, taps add stops to a march, queue engineer jobs, and add units to the selection. **More** holds game speed, stats, the rules, the map's seed (tap it to save the map) and a new battle.

<img src="docs/screenshots/phone-units.png" alt="The Units drawer on a phone, listing armies, batteries and aircraft" width="300"> <img src="docs/screenshots/phone-queue.png" alt="A march with numbered stops queued on a phone using the Queue button" width="300">

## Build

The game is plain JavaScript with no dependencies. The source is split into one file per system:

- `src/sim/`: the rules and simulation (no DOM). `tuning.js` holds every tuning number, `step.js` runs one tick.
- `src/ai/`: the computer opponent. It uses the same commands as the player, under the same fog.
- `src/ui/`: drawing and input.
- `src/shell.html`: page markup and CSS.
- `src/files.json`: the order the files are joined in.

`src/build.sh` joins them into `src/sim.js`, `src/ai.js`, `src/ui.js` (generated, read by the headless checks), `src/index.html` and `src/heat-maps.html` (the heat-map viewer, from `src/heat-maps-shell.html`). Edit the files in the folders, never the generated ones.

```sh
sh src/build.sh && mv src/index.html index.html && mv src/heat-maps.html heat-maps.html
```

This needs `python3`. The build also stamps the version from `src/VERSION` and the commit (see [Version](#version)). See `src/README.md` for where each system lives and how to add a new one.

## Checks

- `src/test.js`: headless matches.
- `src/charge.js`, `src/cross.js`, `src/review-checks.js`, `src/checks5/`: headless checks for charges, for lines never crossing, for earlier bug fixes, and for offensives and convoys.
- `src/checks20/artillery-supply.js`: how slow shell convoys are off the roads and on worn tracks, and how often the computer lays roads to its batteries.
- `src/checks20/column-tail-front.js [dir] [seeds]`: a column stops 420 short of an enemy line with its tail strung out 500 back beside a second enemy line; when it digs in, the trench must front the line in front of its head.
- `src/checks20/side-hit.js [ai.js] [seeds]`: a computer army dug in opposite a player line is fired on from beside its end, from behind its flank or from straight behind; counts its losses, how long it was hit from the side or rear, and whether it swung its trench, fell back or retreated.
- `src/checks6/`: engineers and roads. `flank.js` cuts off a flanking army, builds an engineer road to it and breaks the road again; `eng.js` runs computer-against-computer matches and logs every engineer job; `bal.js src aivai|turtle <seed> <seconds>` plays one match for balance counts.
- `src/checks10/`: rivers, streams and bridges. `rivers.js` checks the map mix, bridges on every road, marching over a bridge, stopping at a river with the bridges down, supply cut by a blown bridge, engineers blowing, repairing and floating a pontoon, wading pace and lines stopping at the bank; `bridges.js src aivai|idle <seconds> <seeds...>` plays river matches and counts who holds the bridges. Add `?seed=123` to the game's address, or type the seed on the new-battle screen, to play a given map.
- `src/checks11/`: engineer roads joining bridges. `road-snap.js . <seeds...>` drags roads to beside road bridges and pontoons and checks they snap on and join the network across, and that a road dragged onto open river stops at the bank; `road-snap-shot.js <abs path to index.html> <out dir> [seed]` takes the phone screenshots.
- `src/checks12/`: snapping. `trench-snap.js . <seeds...>` digs two armies in with a gap and drags one trench's end near the other's, checking it lands on the other's end, neither trench is cut back and dragging the middle never moves a joined end; `road-cross.js . <seeds...>` checks roads dropped near a road snap onto it and roads laid across a road join it; `empty-contest.js . <seeds...>` checks a contested place that both sides leave goes back to its last holder. `cut-roads.js . <seeds...>` checks no road is cut at the start, a road blocked behind your army is marked cut, and roads behind the enemy's lines are not; `cut-roads-shot.js` takes the red-road screenshot.
- `src/checks14/front.js <west> <east> <seed> [seconds]`: plays one battle between two computers (each a path to an `ai.js`, or `turtle` for a side that digs in where it starts and never moves) and prints how much of each side's front was left open and how long its armies were hit from the flank or rear.
- `src/checks16/fronts-map.js . [seeds]`: what each front's maps hold (roads, towns, hills, forest and marsh), that a battle made with no front is the standard map and the Italian Front grows mountains, and that every nation stands on its own side of each front. `test.js` and `cross.js` take a front as their last argument (`node test.js aivai eastern`, `node cross.js western`).
- `src/checks17/mountains.js . [seeds]`: the Italian Front's mountains. For each seed: a river down the valley, a pass for every road, cliffs 7 to 16% of the mountain ground and never on a road, the railway, a town or a depot, roads only over passes, and no open ground walled in by cliffs; then that a battery's route keeps to the roads off the valley floor, supply reach shrinks with height, and a ridge hides the ground behind it. `checks17/mountain-shots.js` takes the screenshots.
- `src/checks18/blocked-orders.js . [orders]`: march-and-dig orders to a spot on a cliff or out in a river end at the cliff's foot or the bank, never with a column stuck at the edge.
- `src/checks19/engineers-in-trench.js`: engineers sharing an army's trench. Joining, the men in the line, the store limit, works going up 4x faster, release, the army leaving its trench, the army wiped out with them, and engineers in their own trench; `node checks19/engineers-in-trench.js ai` plays two computer-against-computer matches, hands each side a company once the lines meet, and checks the computer puts it into a trench.
- `src/fingerprint.js`: hashes the battle state for fixed seeds. Run it before and after a refactor; the output must not change.

```sh
node src/test.js aivai    # also: turtle, rush, idle
node src/cross.js
node src/review-checks.js # every line should say ok
node src/fingerprint.js src 3 600
node src/checks6/flank.js
```

## Controls

| Input | Action |
| --- | --- |
| Left click / drag box | Select (`Shift` adds, `Tab` cycles) |
| Right click | March there, or attack an enemy |
| Right click an old trench | March there and occupy it (the cursor changes over one) |
| `Shift` + right click | Add a stop to the march |
| `Alt` + right click | March there and dig in |
| `E` | Entrench / leave trench (guns: deploy / limber up) |
| `G`, then click | March and dig in (guns: march and deploy) |
| `R`, then draw | Draw a new trench shape |
| `T` | Charge (over the top from a trench) / call the charge off |
| `X`, then click | Guns: pick a target |
| `M` | Guns: storm of steel |
| `I` | Battle stats |
| `N`, then drag from a road | Engineers: build a road |
| `Shift` + any engineer job | Add the job to the company's queue (the job mode stays on) |
| `J`, then click | Engineers: break a road or repair a broken stretch, blow a bridge or repair a blown one, or (on open river) float a pontoon bridge |
| `U`, then click or drag | Engineers: dig a reserve trench |
| `C` | Machine gun crews for the selected army (120 points; they fire from its trench) |
| `Y`, then click a depot | Engineers: wreck it, or repair it if wrecked |
| `K`, then click one of your armies (or right click it) | Engineers: go into that army's trench (its works go up 4x faster); with that army selected, `K` brings them out |
| `V` | General retreat (wrecks a depot the army was holding alone; so does being driven out) |
| `Z`, then click | Set a fall-back line |
| `Q` | Aircraft: leave the map for repairs |
| `B` | Store |
| `H` | Halt |
| `Shift` + `1`-`9` | Save the selection as a group |
| `1`-`9` | Select a group (twice to find it) |
| `Space`, `-`, `+` | Pause, slower, faster |
| Wheel / `WASD` | Zoom / pan |
| Magic Mouse or trackpad: swipe / pinch or `Cmd` + swipe | Pan / zoom |
| `F` | Fit the map |
| `L` | Sound on / off |
| `Esc` | Cancel / deselect |
| Phone: tap, **Units**, **Queue** | Tap selects; with units selected a tap is an order; Units lists your forces and aircraft; Queue acts as `Shift` |

Win by destroying the enemy army.

## License

MIT. See [LICENSE](LICENSE).
