/* The kinds of place the building is made of, and what each is made from. Colours were measured off the
   reference footage. To change how a place looks start here; layout.js decides where it goes, build.js what stands in it. */
'use strict';
BR.module(function (BR) {
  // Numbers double as the zone index in the shaders
  const Z = BR.Z = { YELLOW: 0, FLOOD: 1, SEA: 2, CAVE: 3, MINT: 4, VIOLET: 5, NIGHT: 6, WHITE: 7, MEADOW: 8, WELL: 9, GARAGE: 10, BUREAU: 11, METRO: 12, TERMINAL: 13 };

  // Surface layers. The first sixteen are painted by paint.js. The rest are tilings that the surface shader draws
  // joint by joint, so they stay sharp at any distance: [width, height, half joint, row offset]
  const T = BR.T = { PAPER: 0, CARPET: 1, PANEL: 2, STUCCO: 3, PAINT: 4, STONE: 5, MARBLE: 6, TURF: 7, GRILLE: 8, METAL: 9, PLUSH: 10, SIGNS: 11, ASPHALT: 12, SHINGLE: 13, CLAP: 14, LEAF: 15, TILE: 16, POOL: 17, BIG: 18, DECK: 19, MOSAIC: 20, BATH: 21, CHECK: 22, BLOCK: 23, WOOD: 24, SKY: 30, SPACE: 31 };
  BR.TILINGS = [[0.15, 0.15, 0.0056, 0], [0.2, 0.2, 0.0052, 0], [0.3, 0.3, 0.0032, 0], [0.4, 0.4, 0.0050, 0], [0.04, 0.04, 0.0019, 0], [0.18, 0.18, 0.0036, 0], [0.15, 0.15, 0.0012, 0], [0.9, 0.45, 0.0060, 0.5]];

  const W1 = [1, 1, 1], INF = 99;
  /* ceil    ceiling height        deep   floor of the flooded part        sea    water level
     fog     haze colour at full light, haze: density     see  auto-exposure bias     dusk  how far the eyes still open in the shade (1: all the way), once they are open as wide as `full` (0.33)
     water   absorb (per metre), scatter (colour of the water itself), murk (how fast the depths go dark), swell in metres, caustic
     lamp    radiance of the fittings, as seen directly and in reflections     lift  how bright the ceiling is for its light
     wall    the colour that shiny things find around them     gloss  polish of painted surfaces     mirror, ripple  of the water: extra reflection, slow unevenness     vig  how dark the corners of the picture get     sight  how far one usually sees: shiny things mirror no lamp beyond it */
  BR.PLACES = [
    { key: 'yellow', name: 'Level 0', ceil: 2.9, deep: 0, sea: -0.1, fog: [0.50, 0.455, 0.150], haze: 0.0085, see: 1.70,
      absorb: [0.9, 0.5, 0.6], scatter: [0.03, 0.05, 0.02], murk: 0.6, swell: 0, caustic: 0.3, light: [1.0, 1.0, 0.89], lamp: 11, lift: 0.95, wall: [0.80, 0.74, 0.36], gloss: 0.6, vig: 0.55, sight: 9, mirror: 0, ripple: 1 },
    { key: 'flood', name: 'Flooded halls', ceil: 3.2, deep: -1.3, sea: -0.1, fog: [0.46, 0.535, 0.585], haze: 0.0072, see: 1.42,
      absorb: [0.225, 0.036, 0.030], scatter: [0.050, 0.118, 0.126], murk: 0.17, swell: 0.155, caustic: 0.16, light: [0.95, 0.993, 1.04], lamp: 13, lift: 0.76, wall: [0.74, 0.79, 0.83], gloss: 1, vig: 1.12, sight: 34, mirror: 0, ripple: 1 },
    { key: 'sea', name: 'The sea', ceil: 3.2, deep: -14, sea: -0.9, fog: [0.60, 0.88, 1.08], haze: 0.0046, see: 1.80,
      absorb: [0.24, 0.062, 0.052], scatter: [0.0014, 0.0078, 0.0088], murk: 0.42, swell: 0.21, caustic: 0.12, light: [0.86, 0.985, 1.10], lamp: 11, lift: 1.3, wall: [0.62, 0.68, 0.74], gloss: 1, vig: 1.15, sight: 60, mirror: 0.02, ripple: 1 },
    { key: 'cave', name: 'The cavern', ceil: 4.3, deep: -1.5, sea: -0.1, fog: [0.25, 0.47, 0.57], haze: 0.0135, see: 1.18, dusk: 0.78,
      absorb: [0.32, 0.075, 0.060], scatter: [0.010, 0.050, 0.067], murk: 0.42, swell: 0.022, caustic: 1.7, light: [0.90, 1.0, 1.05], lamp: 6, lift: 2.6, wall: [0.55, 0.68, 0.72], gloss: 1, vig: 1.1, sight: 22, mirror: 0.05, ripple: 1.6 },
    { key: 'mint', name: 'Mint baths', ceil: 3.5, deep: -1.3, sea: -0.1, fog: [0.52, 0.66, 0.60], haze: 0.0052, see: 1.98,
      absorb: [1.0, 0.42, 0.52], scatter: [0.006, 0.062, 0.047], murk: 3.2, swell: 0.020, caustic: 0.25, light: [1.0, 1.0, 0.98], lamp: 9, lift: 1.95, wall: [0.98, 0.84, 0.82], gloss: 4.5, vig: 0.95, sight: 24, mirror: 0.09, ripple: 2.0 },
    { key: 'violet', name: 'Violet baths', ceil: 4.3, deep: -0.75, sea: -0.1, fog: [0.20, 0.17, 0.46], haze: 0.0055, see: 1.15, dusk: 0.60, full: 0.72,
      absorb: [0.44, 0.42, 0.10], scatter: [0.026, 0.042, 0.084], murk: 0.8, swell: 0.012, caustic: 0.2, light: [0.92, 0.93, 1.06], lamp: 9, lift: 2.75, wall: [0.66, 0.66, 0.84], gloss: 2, vig: 1.05, sight: 14, mirror: 0.20, ripple: 1.35 },
    { key: 'night', name: 'Night pool', ceil: 3.6, deep: -1.0, sea: -0.1, fog: [0.022, 0.085, 0.165], haze: 0.0062, see: 1.60,
      absorb: [0.30, 0.10, 0.045], scatter: [0.002, 0.012, 0.044], murk: 0.1, swell: 0.012, caustic: 0.25, light: [0.80, 0.93, 1.10], lamp: 7, lift: 2.7, wall: [0.20, 0.37, 0.50], gloss: 2, vig: 1.0, sight: 22, mirror: 0.17, ripple: 1.3 },
    { key: 'white', name: 'White corridors', ceil: 4.2, deep: -0.8, sea: -0.1, fog: [0.44, 0.465, 0.415], haze: 0.0045, see: 1.72,
      absorb: [0.75, 0.70, 0.80], scatter: [0.007, 0.030, 0.031], murk: 3.2, swell: 0.014, caustic: 0.15, light: [0.975, 1.0, 0.95], lamp: 7, lift: 1.12, wall: [0.92, 0.88, 0.76], gloss: 4, vig: 0.95, sight: 14, mirror: 0.40, ripple: 1.45 },
    { key: 'meadow', name: 'The playground', ceil: 5.0, deep: 0, sea: -0.1, fog: [0.42, 0.58, 0.86], haze: 0.0022, see: 1.16,
      absorb: [0.4, 0.1, 0.1], scatter: [0.01, 0.05, 0.05], murk: 0.4, swell: 0, caustic: 0, light: [1.0, 0.97, 0.90], lamp: 0, lift: 1, wall: [0.5, 0.6, 0.5], gloss: 1, vig: 0.6, sight: 40, mirror: 0, ripple: 1 },
    { key: 'well', name: 'Stairwell', ceil: 2.9, deep: 0, sea: -0.1, fog: [0.36, 0.35, 0.31], haze: 0.0085, see: 1.5,
      absorb: [0.4, 0.1, 0.1], scatter: [0.01, 0.05, 0.05], murk: 0.4, swell: 0, caustic: 0, light: [1.0, 0.95, 0.82], lamp: 7, lift: 1, wall: [0.55, 0.52, 0.46], gloss: 0.5, vig: 0.8, sight: 5, mirror: 0, ripple: 1 },
    { key: 'garage', name: 'The parking garage', ceil: 3.2, deep: 0, sea: -0.1, fog: [0.21, 0.23, 0.222], haze: 0.0058, see: 1.42,
      absorb: [0.4, 0.1, 0.1], scatter: [0.01, 0.05, 0.05], murk: 0.4, swell: 0, caustic: 0, light: [0.94, 1.0, 0.95], lamp: 9, lift: 1.15, wall: [0.50, 0.52, 0.51], gloss: 1.5, vig: 1.0, sight: 30, mirror: 0, ripple: 1 },
    { key: 'bureau', name: 'The public offices', ceil: 3.1, deep: 0, sea: -0.1, fog: [0.50, 0.505, 0.49], haze: 0.0040, see: 1.78, dusk: 0.66,
      absorb: [0.4, 0.1, 0.1], scatter: [0.01, 0.05, 0.05], murk: 0.4, swell: 0, caustic: 0, light: [0.985, 1.0, 0.97], lamp: 9, lift: 1.5, wall: [0.86, 0.85, 0.81], gloss: 1.5, vig: 0.8, sight: 30, mirror: 0, ripple: 1 },
    { key: 'metro', name: 'The metro', ceil: 3.6, deep: 0, sea: -1.5, fog: [0.27, 0.265, 0.25], haze: 0.0040, see: 2.05, dusk: 0.70,
      absorb: [0.4, 0.1, 0.1], scatter: [0.01, 0.05, 0.05], murk: 0.4, swell: 0, caustic: 0, light: [0.97, 1.0, 1.02], lamp: 9, lift: 1.4, wall: [0.55, 0.53, 0.49], gloss: 1.5, vig: 0.95, sight: 34, mirror: 0, ripple: 1 },
    { key: 'terminal', name: 'The bus terminal', ceil: 5.3, deep: 0, sea: -1.5, fog: [0.50, 0.53, 0.56], haze: 0.0034, see: 1.55, dusk: 0.80,
      absorb: [0.4, 0.1, 0.1], scatter: [0.01, 0.05, 0.05], murk: 0.4, swell: 0, caustic: 0, light: [0.97, 1.0, 1.03], lamp: 9, lift: 1.3, wall: [0.50, 0.51, 0.52], gloss: 1.2, vig: 0.9, sight: 40, mirror: 0, ripple: 1 },
  ];
  BR.LEVELS = ['', 'bureau', 'metro', 'terminal'];       // what an address calls the levels of a maze, see layout.js

  BR.placeName = r => (r.town ? 'The neighbourhood' : BR.PLACES[r.theme].name);

  // A little of every floor is its own: the yellow drifts a shade from storey to storey, and so does how gloomy it gets
  const FLOOR = BR.FLOOR = [
    { paper: [0.95, 1.00, 0.95], rug: [0.93, 0.98, 0.95], gloom: 0.08 }, { paper: [1.03, 0.98, 0.93], rug: [1.02, 0.97, 0.94], gloom: 0.05 },
    { paper: [0.98, 1.00, 1.05], rug: [0.97, 0.98, 1.02], gloom: 0.02 }, { paper: [1.00, 1.00, 1.00], rug: [1.00, 1.00, 1.00], gloom: 0 },
    { paper: [0.97, 1.01, 0.98], rug: [0.96, 0.99, 0.98], gloom: 0.03 }, { paper: [1.03, 0.98, 0.99], rug: [1.02, 0.97, 0.97], gloom: 0 },
    { paper: [0.97, 0.98, 1.05], rug: [0.95, 0.96, 1.01], gloom: 0.06 }, { paper: [1.04, 1.03, 1.06], rug: [1.03, 1.02, 1.04], gloom: -0.15 },
  ];

  // Every floor of a parking garage has a colour of its own, on its walls and columns, so that people find their car again
  BR.BAND = [[0.78, 0.13, 0.10], [0.08, 0.27, 0.62], [0.96, 0.70, 0.06], [0.07, 0.46, 0.25], [0.92, 0.38, 0.05], [0.40, 0.18, 0.56], [0.04, 0.50, 0.56], [0.80, 0.22, 0.44]];

  // The public offices come in four kinds, one to a district, each after a photograph: ceil: height of the ceiling; wall, loud: the walls, and those of the hall where one waits;
  // floor: layer and colour; band: the colour of its signs; pale: what is written on them; way: the colour of the signs across the hall, if it is another; belt: the height up to which the walls have the colour of the signs, if they have
  BR.OFFICE = [
    { ceil: 3.1, wall: [0.90, 0.86, 0.75], loud: [0.92, 0.40, 0.14], floor: [T.DECK, [0.93, 0.91, 0.86]], band: [0.90, 0.30, 0.08], belt: 0 },          // a town hall: cream and orange, white tiles
    { ceil: 3.6, wall: [0.90, 0.91, 0.90], loud: [0.90, 0.91, 0.90], floor: [T.DECK, [0.66, 0.655, 0.63]], top: [T.PANEL, [1.0, 1.0, 0.985]], band: [0.088, 0.175, 0.50], belt: 0 },        // taxes: white and navy blue, granite
    { ceil: 4.8, wall: [0.89, 0.90, 0.90], loud: [0.89, 0.90, 0.90], floor: [T.PAINT, [0.50, 0.525, 0.54]], band: [0.088, 0.235, 0.64], way: [0.78, 0.105, 0.085], belt: 1.05 },     // everything under one roof: a hall like a station, polished grey
    { ceil: 4.2, wall: [0.80, 0.745, 0.62], loud: [0.80, 0.745, 0.62], floor: [T.DECK, [0.225, 0.215, 0.20]], top: [T.PAINT, [0.80, 0.775, 0.71]], band: [0.085, 0.215, 0.145], way: [0.80, 0.24, 0.05], belt: 0.95, dado: [0.27, 0.25, 0.22] },     // in an old terminal: stone and concrete, dark floor, bottle-green louvres under high windows
  ];

  // What a room is lined with. walls: from the bottom up, [upper height, layer, tint]; under: walls below the water;
  // floor: dry floor; basin: floor under water; top: ceiling; base: skirting [height, tint, capped]; sill: inside of openings
  BR.line = function (r, rng, storey) {
    const F = FLOOR[storey], mul = (a, b) => a.map((v, i) => v * b[i]); r.base = null;
    switch (r.theme) {
      case Z.YELLOW: {
        const paper = mul([1, 1, 1.10], F.paper), rug = mul([0.80, 0.79, 0.79], F.rug), rough = r.kind !== 'nave' && rng.chance(0.05);
        r.walls = [[INF, rough ? T.STUCCO : T.PAPER, rough ? mul([0.82, 0.775, 0.52], F.paper) : paper]]; r.floor = [T.CARPET, rug]; r.top = [T.PANEL, mul([1.02, 0.95, 0.43], F.paper)];
        r.base = rng.chance(0.62) ? [0.3, mul([0.60, 0.545, 0.085], F.paper), false] : [0.3, mul([0.92, 0.87, 0.44], F.paper), true]; r.sill = [T.PAINT, mul([0.80, 0.745, 0.34], F.paper)]; r.basin = r.floor; break;
      }
      case Z.FLOOD: r.walls = [[INF, T.TILE, [0.95, 0.965, 0.985]]]; r.floor = [T.POOL, [0.84, 0.87, 0.89]]; r.basin = [T.POOL, [0.86, 0.90, 0.92]]; r.top = [T.TILE, [0.90, 0.92, 0.945]]; r.sill = r.walls[0].slice(1); break;
      case Z.SEA: r.walls = [[INF, T.BIG, [0.80, 0.83, 0.88]]]; r.floor = [T.DECK, [0.92, 0.94, 1.0]]; r.basin = [T.DECK, [0.9, 0.92, 0.95]]; r.top = [T.PANEL, [0.74, 0.725, 0.72]]; r.sill = r.walls[0].slice(1); break;
      case Z.CAVE: r.walls = [[INF, T.TILE, [0.74, 0.805, 0.815]]]; r.floor = [T.POOL, [0.80, 0.86, 0.86]]; r.basin = [T.POOL, [0.78, 0.86, 0.86]]; r.top = [T.TILE, [0.74, 0.805, 0.815]]; r.sill = r.walls[0].slice(1); break;
      case Z.MINT: r.walls = [[INF, T.MOSAIC, rng.chance(0.8) ? [1.12, 1.03, 1.15] : [1.06, 1.08, 1.14]]]; r.floor = [T.MOSAIC, [0.78, 0.84, 0.82]]; r.basin = [T.MOSAIC, [0.40, 0.62, 0.54]]; r.top = [T.PAINT, [0.47, 0.82, 0.75]]; r.sill = r.walls[0].slice(1); break;
      case Z.VIOLET: r.walls = [[INF, T.BATH, [0.53, 0.55, 0.68]]]; r.floor = [T.BATH, [0.56, 0.60, 0.72]]; r.basin = [T.DECK, [0.31, 0.49, 0.68]]; r.top = [T.PAINT, [0.70, 0.62, 0.90]]; r.sill = r.walls[0].slice(1); break;
      case Z.NIGHT: r.walls = [[INF, T.BATH, [0.17, 0.33, 0.43]]]; r.floor = [T.BATH, [0.27, 0.43, 0.53]]; r.basin = [T.CHECK, W1]; r.top = [T.PAINT, [0.050, 0.205, 0.40]]; r.sill = r.walls[0].slice(1); break;
      case Z.WHITE: r.walls = [[INF, T.PAINT, [0.76, 0.755, 0.715]]]; r.floor = [T.DECK, [0.76, 0.75, 0.70]]; r.basin = [T.DECK, [0.25, 0.35, 0.34]]; r.top = [T.PAINT, [0.82, 0.825, 0.80]]; r.sill = r.walls[0].slice(1); break;
      case Z.MEADOW: r.walls = [[INF, T.SKY, W1]]; r.floor = [T.TURF, W1]; r.basin = r.floor; r.top = [T.SKY, W1]; r.sill = [T.PAINT, mul([0.60, 0.545, 0.175], F.paper)]; break;
      case Z.GARAGE: r.walls = [[0, T.PAINT, [0.56, 0.57, 0.555]], [0.14, T.PAINT, [0.10, 0.10, 0.105]], [1.16, T.PAINT, BR.BAND[storey]], [1.24, T.PAINT, [0.92, 0.92, 0.90]], [INF, T.PAINT, [0.66, 0.67, 0.655]]]; r.floor = [T.STONE, [0.60, 0.62, 0.62]]; r.basin = r.floor; r.top = [T.PAINT, [0.56, 0.57, 0.555]]; r.sill = [T.PAINT, [0.60, 0.61, 0.60]]; break;
      case Z.BUREAU: {
        const O = BR.OFFICE[r.style], w = r.loud ? O.loud : O.wall; r.walls = O.belt ? [[0.12, T.PAINT, [0.20, 0.21, 0.22]], [O.belt, T.PAINT, O.dado || O.band], [INF, T.PAINT, w]] : [[0.10, T.PAINT, [0.36, 0.35, 0.33]], [INF, T.PAINT, w]];
        r.floor = O.floor; r.basin = r.floor; r.top = O.top || [T.PAINT, [0.93, 0.93, 0.91]]; r.sill = [T.PAINT, [0.80, 0.80, 0.78]]; break;
      }
      case Z.METRO: BR.metro.line(r); break;
      case Z.TERMINAL: BR.terminal.line(r); break;
      default: r.walls = [[INF, T.BLOCK, [0.95, 0.92, 0.86]]]; r.floor = [T.STONE, [0.95, 0.93, 0.88]]; r.basin = r.floor; r.top = [T.STONE, [0.80, 0.78, 0.74]]; r.sill = [T.STONE, W1];
    }
    r.under = r.theme === Z.SEA ? [T.BIG, [0.74, 0.80, 0.86]] : r.theme === Z.FLOOD ? [T.TILE, [0.80, 0.85, 0.88]] : r.theme === Z.MINT ? [T.MOSAIC, [0.42, 0.62, 0.56]] : r.walls[0].slice(1);
  };

  // Stone, everywhere there are steps: the same quarry, a different bed for every place
  BR.STONE = { [Z.YELLOW]: [0.98, 0.90, 0.66], [Z.FLOOD]: [1.0, 1.0, 0.98], [Z.SEA]: [1.04, 1.06, 1.06], [Z.CAVE]: [1.26, 1.27, 1.25], [Z.MINT]: [0.98, 0.98, 0.94], [Z.VIOLET]: [1.12, 1.12, 1.18], [Z.NIGHT]: [0.92, 1.02, 1.08], [Z.WHITE]: [1.02, 0.99, 0.90], [Z.MEADOW]: [0.95, 0.94, 0.90], [Z.WELL]: [0.92, 0.88, 0.80], [Z.GARAGE]: [0.90, 0.91, 0.90], [Z.BUREAU]: [0.98, 0.97, 0.94], [Z.METRO]: [0.6, 0.6, 0.6], [Z.TERMINAL]: [0.92, 0.92, 0.92] };
}, true);
