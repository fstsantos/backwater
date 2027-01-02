# Backwater

![The start screen: the menu on the left, and behind it a flooded hall of white tiles with WAKE UP scrawled four times on a pillar](screenshot.webp)

An endless first-person walk through a liminal building, seen through an old wide-angle camcorder. Built on three.js.
The building has eight floors. Yellow wallpaper offices take turns with flooded white-tile halls, an indoor sea with a tiled walkway and a sunken marble head, a mosaic cavern under winding skylights, mint, violet and night-blue baths, white panelled corridors, and here and there a playground under a painted sky.
Now and then a whole district is a neighbourhood: streets, lawns and deserted houses you can walk into, open to the horizon. Whoever lived there has left old sofas, unmade beds, boxes and television sets that are still on and receive nothing but snow. Some houses have an upper floor, and some a cellar behind sloping storm doors at the back, each put to some use of its own: a bar with a pool table, a laundry, a workshop, a wine cellar, a shelter, a darkroom. A few cellars are joined by a tunnel that somebody has dug under the gardens, propped with timber and lit like a mine. One neighbourhood is always a floor above the place you wake up in.
Here and there stands the parking garage of a shopping centre, four to six floors of empty bays joined by ramps you can walk up. Every floor has its own colour and its number on the columns. Whole parts of it lie in the dark until somebody walks in, the barrier before a ramp goes up for anyone, and a car under its sheet may wink at you. One garage is always a few blocks from where you wake up, on the same floor.
And there is another level. Somewhere near the start, all alone against a yellow wall, stands a machine that hands out tickets. Take one, and you are in the public offices: government offices without end, on every floor and in every direction, and nobody in them. Some sectors are Brazilian and write in Portuguese, others Russian and write in Russian, but never both in one hall. Wait until the screens call your number, go to the counter, and you will be sent to another sector, where the first thing you need is a new ticket. After enough of them your request may even be granted, and then any counter lets you out, back to where you came from. The offices come in four kinds, and in some districts it is long after closing time: the lamps are off, the screens still glow, and behind the windows lie the lights of a city that has no end either.
Below all of it runs a metro. Its ways in stand in the neighbourhoods, a concrete box with a yellow band from which escalators lead straight down, and as plain doors in the parking garages, on the playgrounds and in the public offices; there is no other way to get there. The doors open by themselves for whoever comes near, and behind them already lies the station: one walks in, and out again, without a break. A few of them, with no name over them, lead to the end of some platform or other. Every maze has a line of its own: eight to twelve stations, each below one of those places, in a ring round the start, so that whoever stays on the train comes back to where they got on. Some stations lie deep, with four or five escalators side by side and glass doors along the platform, others are low and old, or have a green vault. A train comes in every half minute or so. Some are made of short cars with doors between them, others are one single room from end to end, a hundred and fifty metres long. There are lifts as well. They are on their way. Along the escalators runs a frieze of tiles that shows what lies above the station, now and then a telephone rings, and in some of the trains something has been left behind. At one stop or two along the line most of the lamps are out.
And somewhere there is a bus terminal: three halls of platforms under a roof of steel tubes, one of them in the middle of the night, along a road that comes back to where it began, with a dark yard between each and the next where more buses sleep, some of them with a door left open. On both sides one looks out on a street with parked cars, shops, flats, a church, a petrol station, and a city behind it that has no end; now and then a car goes by, and nobody sits in it. They come and go, simple ones and long ones with a joint in the middle, stop at their platforms, open their doors and wait a while for nobody; get on, and the next stop is another of the three. In each of them there is a place for whoever drives, with the lamps lit and a mug on the board, a turnstile, a bell on every other pole, and now and then something left behind on a seat. Over the lanes runs a deck with a desk where one could ask, a board of departures, and the gates to the rest of the maze; at its back are five shops, of ten trades, and most of them stand open: keys, glasses, papers, paper flowers, things that have been mended, a barber's, an arcade. Nobody serves. Each maze has four to seven of these, in some of its levels only: a pair of doors with an orange sign in a wall, steps that rise out of a pool, a round roof and a black pillar on a lawn, a door at the end of a platform of the metro. They work like those of the metro: one walks through, and is there.
Large rooms are up to three floors high and enormous ones up to five. All stairs, from the stairwells to the steps out of the pools, are stone; only those of the houses are wood, and those of the metro steel.
There are no 3D models, texture images or audio files: geometry, textures, lighting, sound effects and songs are all generated by the code. The only pictures are photographs taken inside the game: the page's icon, the screenshot above, and the fifty-six in `start/`, one of which is shown beside the menu while everything else is being made.

## Run it

Open `index.html` in a current desktop browser. No server, build step or internet connection is needed.
To play from a phone on the same network, run `python3 -m http.server` here and open the computer's address on port 8000.

The game remembers, in your browser only, where you stopped: the menu offers to go on there. Add `?seed=anything` to the address (or use the menu) to walk the same maze again. "Wake up in" in the menu, or `?place=flood`, starts you in a particular kind of place: `yellow`, `flood`, `sea`, `cave`, `mint`, `violet`, `night`, `white`, `meadow`, `garage`, `street`, `bureau` (the public offices), `metro` (before the entrance of a station) or `terminal` (the deck of the first bus terminal).

Beside the menu you see one of fifty-six pictures taken inside the game, a different one each time the page opens. You still wake up in the usual corridor.

| Key | Action |
| --- | --- |
| W A S D | run |
| Mouse | look |
| Shift | walk (with *Auto-run* switched off in the menu it is the other way round: W A S D walks, Shift runs) |
| Space / C | jump, climb over or swim up / dive |
| E | take a ticket, hand it in; sit down (any step gets you up); try a machine, ring a bell, leave a coin; open a letter box; have your picture taken; pay for parking; call a lift, answer the telephone |
| Esc | menu |
| Controller | left stick runs (press it to walk), right stick looks, right trigger walks, lower button jumps, right one dives, left one uses what the hint names, Start opens the menu |
| V | make a video |
| / | console |

Stairwells are marked EXIT and have the floor number painted on the wall. Walk against a parapet or the side of a staircase and press Space to go over it. Falling does no harm. Swim against a ledge to climb out. Whoever comes out of the water leaves wet footprints for a while, and beside a doorway to the pools somebody may have left a towel or a pair of flip-flops. Balls can be kicked, the trolleys of the parking garage and the wheelchairs of the public offices pushed, benches, chairs and counters jumped over, swings set swinging or sat upon (E; forward swings higher, Space jumps off), the slides and tubes of the playground slid down, the sofas and chairs of the houses sat upon and their television sets turned to another channel (E), and one can jump into the paddling pools behind the houses. Walk against a covered car or a wheeled bin and press Space to climb onto it.
In the metro one simply walks onto a train while its doors are open, through it while it runs, and sits down if one likes. The screens over the platforms say when the next one comes and where it goes; a map upstairs shows the whole ring, and so does a strip over every door of the train. Where there are no glass doors one can jump down onto the track and walk through the tunnels: the trains stop for you. Space against the edge of the platform gets you up again.
The buses are boarded in the same way, at any of their doors, while they stand open. Whoever gets on in front passes the turnstile. Any seat can be sat on, even the driver's, and in the buses that sleep as well (E). E also rings for the next stop for whoever looks straight at a bell, and in the shops, at the kiosks and the machines tries what there is to try. The signs at the kerb and the screens say which lines stop where and where they go. One may cross the lanes: the buses brake, and sound the horn.
In the neighbourhood the weather changes every few minutes: a clear day, rain, a starry night, or a night of rain. When it is dark the street lamps come on, and in some houses the light is on.
Every block of the public offices is a sector with a code, such as K-47: the letter changes from west to east, the number from north to south. Only letters that both alphabets have are used, so a sector is called the same in Portuguese and in Russian. Signs over the doors and the boards in the halls name the sectors next to it, the slip in the corner says what to do, in the language of the hall you stand in, and an arrow points to your counter or to the next sector, by the stairs if need be. In the halls of two storeys the code also stands high up on the wall, beside a clock that has stopped. Some of the ticket machines are robots, which look at whoever comes near. One can climb over the counters, too.
Some lamps flicker, and now and then the power or the picture fails. With reduced motion switched on in the system settings, all of that stops. If the picture makes you feel unwell, try another *Width of view* in the menu (60 to 100 degrees); *Look up and down* can be inverted there too.
If it runs slowly, lower "Graphics". "Camcorder look" sets the lens distortion, the grain and the tape faults.

## Saturn and the console

In every maze exactly one window looks out on Saturn, in a dark room of Level 0, a few blocks from where you wake up and on any floor. There are traces of it all over the building, from a ringed sign hidden in the wallpaper to scribbles, mosaics, lamps, floating balls and a pale Saturn in the painted sky. They get more frequent as you come nearer, and on its own floor the number by the stairs wears a ring.

Press `/` (or the key to the left of 1) for the console. `saturn` says where it is and puts an arrow on the screen that leads there, by the stairs if need be. `saturn go` takes you to the window. `help` lists the rest: `where`, `go sea`, `floor 6`, `seed word`, `lights off`, `rain`, `night`, `storm`, `lightning`, `day`, `weather`, `fault 10`, `film`, `report`, `record`. The commands also answer to their Portuguese names (`saturno`, `ajuda`, `onde`, `ir mar`, `ir repartição`, `chuva`). In the browser's own console, `saturn()` does the same.

## Something looks wrong?

- **P** takes a picture of what you see and asks what is wrong or what should change.
- **R** starts a recording. Do it again, then press R to stop.
- In the browser's console (F12), `report('what is wrong')` does the same as P, and `record()` the same as R.

Each makes one file in the downloads folder, `backwater-report-DATE-TIME.html`, with the pictures, the exact spot, what was around it and any script errors. Nothing is sent anywhere.
To go back to the spot, drop the file on the game, or use the address it shows (`?seed=...&at=x,y,z,storey,yaw,pitch`). A recording plays along the same path.

## Where things are

| File | What it does |
| --- | --- |
| `js/places.js` | what each kind of place looks like: colours, materials, haze, water, lamps, stone. Start here to change a look. `see` is how bright the camera sets it |
| `js/layout.js` | maze generator: districts, room sizes, halls, galleries, stairs, walls, pools. `SPACING` sets how large a district is, `WORLDS` which places appear on which floors, and `r.hum` and `r.lap` which rooms are silent |
| `js/dress.js` | what stands in the rooms: lamps, columns, drawings, windows, balls, the walkways of the sea, the playground |
| `js/streets.js` | the neighbourhoods: where streets, houses, hedges and trees go, and their shapes. `town` in `js/layout.js` decides which districts they fill |
| `js/home.js` | what stands where in the houses, so that one can still get through every door |
| `js/furniture.js` | the shapes of it, and how daylight, lamps and the light of the television sets fall on it |
| `js/cellar.js` | the cellars: what each was for, the room with its lamp, and the things one only finds there |
| `js/mine.js` | the tunnels from one cellar to another: where they run, what is in the way, timber, lamps and track |
| `js/tubes.js` | the television sets: channels, pictures, who is near one |
| `js/garage.js` | the parking garages: bays, lamps, ramps, signs, trolleys, the doors to the shops. `lotIn` in `js/layout.js` decides where they stand and how many floors they have |
| `js/lot.js` | what in the garage takes notice of you: light that comes on and goes out again, barriers, the lamp over the bay you stand in, winking cars |
| `js/bureau.js` | the public offices: sectors and their names, counters, seats, machines, screens, signs and posters, and the letters all signs are set from. `WORDS` holds everything written there in both languages, and `tongue` in `js/layout.js` decides which sector writes in which. `BR.OFFICE` in `js/places.js` holds their four styles; `level` in `js/layout.js` switches between them and the building |
| `js/metro.js`, `js/platforms.js` | the metro: which stations a maze has, where they lie and what they are called (`plot`, `NAMES`), the plan of a station, and everything that stands in it |
| `js/carriage.js`, `js/gates.js` | the trains, inside and out, and the ways between the metro and the rest of the building |
| `js/passage.js` | the ways between the metro and what lies above it: two levels at once in one picture, joined at the top of the stairs or in a pair of doors, so that one walks from one into the other without a break |
| `js/trains.js` | what moves down there: trains, glass doors, escalators, turnstiles, lifts, screens. `FAST` is how fast the trains go, `STAY` how long they wait |
| `js/terminal.js`, `js/canopy.js` | the bus terminal: which ones a maze has, what they are called and which of its levels have a way there (`plot`), the plan of a hall, and everything in it. In metres across (`PLATFORMS`, `LANES`) and along |
| `js/portals.js` | the ways between the terminal and the rest of the maze: where in a room, in a pool or on a lawn the doors stand |
| `js/shops.js` | the shops on the deck (`TRADES`: name, colours, what stands in the way, what is drawn) and the kiosks on the platforms |
| `js/concourse.js` | what else stands about in the terminal, the trees outside it, and the things in the yard |
| `js/city.js`, `js/traffic.js` | the street outside the terminal: who stands where along it (`street`), what stands on a plot (`BUILD`), its light by day and by night (`brush`); and the cars that drive past |
| `js/bus.js`, `js/cabin.js`, `js/buses.js` | the buses: their bodies (`KIND`: makes and colours), what is in them, and what they do: `STAY` is how long they wait at a stop, `TOWN` and `FAST` how fast they drive |
| `js/left.js` | things left beside the doorways to the pools |
| `js/prints.js` | wet footprints |
| `js/booth.js` | the booth for photographs in the public offices, which takes real ones |
| `js/seats.js` | sitting down, in the trains, the stations and the waiting halls |
| `js/pad.js` | the game controller |
| `js/papers.js` | newspapers on the open platforms, and the wind of the trains that carries them along |
| `js/build.js`, `js/shapes.js`, `js/geo.js` | turn a layout into polygons; stone stairs, windows, doors, lamps, the music machines |
| `js/sculpt.js` | the marble head, the face in the pillar and the teddy bear |
| `js/lightbake.js` | soft-shadowed light and occlusion for each chunk |
| `js/workers.js` | background workers that run the files above, so walking stays smooth |
| `js/paint.js` | paints wallpaper, carpet, stone, grass, signs, the drawings on the walls and the message in the sky |
| `js/shaders.js`, `js/render.js` | tiles, surfaces, water, reflections, sky, grass, bloom, the camera's lens |
| `js/sources.js` | where music plays, and how it travels through corridors |
| `js/songs.js` | the scores and instruments |
| `js/brew.js` | the sounds that are worked out beforehand, made by a helper while the menu is open |
| `js/audio.js` | hum, water, footsteps, distant events, mixing. `SONGS` is the music level, `STEPS` that of your own steps, `REACH` how far it carries |
| `js/console.js` | the console and the arrow that points to Saturn. Its window is chosen in `js/layout.js` (`BR.saturn`), its traces are scattered in `js/dress.js` (`traces`) |
| `js/film.js` | the videos made with V, picture and sound |
| `js/report.js` | pictures, recordings and notes about problems, and the way back to where they were made |
| `js/swings.js` | the seats of the swings, which move and creak |
| `js/weather.js` | rain and night over the neighbourhood: when they come, and what the shaders and the sound are told of it |
| `js/trolleys.js` | the shopping trolleys and the wheelchairs: how they roll, bump and stay where they were left |
| `js/tickets.js` | the tickets: numbers called, sectors one is sent to, reasons given, the slip in the corner. `LEAST`, `MOST` and `CHANCE` say how long it takes until something is granted |
| `js/world.js`, `js/player.js`, `js/main.js` | chunk streaming and loose things, movement, menu and frame loop |
| `js/start.js`, `start/` | the first thing to run: the picture beside the menu, and the loading bar |
| `js/util.js` | shared constants: `RISE` is the height of a floor, `START` the one you wake up on (counted from 0). `FLOORS` should stay at eight: the stairwells, `BR.FLOOR` and the light textures count on it |

three.js r185 is bundled in `js/vendor` (MIT). *Daisy Bell* (1892) and *Gymnopédie No. 1* (1888) are in the public domain; the other songs are original.
