// 「织星佣兵镇 (Vega Mercenary Town)」 — Canonical 40×26 Tile Town Map & Unified 64-Color Palette
// Pure browser + server shared module (zero Node/DOM dependencies).
// Logical tile size: 16×16 px → 640×416 logical world pixels.
// All Day-1 landmarks open for exploration, pathfinding, lighting, and semantic Utility AI slots.

export const TOWN_TILE_SIZE = 16 as const;
export const TOWN_COLS = 40 as const;
export const TOWN_ROWS = 26 as const;
export const TOWN_WIDTH = 640 as const;
export const TOWN_HEIGHT = 416 as const;

/**
 * Unified 64-color Stardew Valley / Kairosoft warm cozy pixel-art palette.
 * Top-left warm golden sunlight; unified deep warm plum-brown outline (#2a1d28).
 */
export const TOWN_PALETTE = Object.freeze({
  // Lineart & Deep Warm Shadows (4)
  outline: "#2a1d28",
  inkDark: "#1e141f",
  shadowWarm: "#442e3c",
  shadowSoft: "#634552",

  // Lush Meadow Greens & Foliage (6)
  grassHi: "#9fd262",
  grass: "#7ab84d",
  grassMid: "#5e9941",
  grassShade: "#437a3b",
  foliageDark: "#2f5a36",
  moss: "#87a84a",

  // Sakura & Wildflower Blooms (6)
  sakuraHi: "#ffe3ec",
  sakura: "#f6b4c8",
  sakuraShade: "#d682a0",
  petalRed: "#e35d6a",
  flowerGold: "#f8d558",
  flowerSky: "#8bc8f0",

  // Warm Terracotta & Workshop Slate-Teal Roofs (7)
  roofRedHi: "#e87a58",
  roofRed: "#c9543e",
  roofRedShade: "#9a3730",
  roofRedDark: "#6b252a",
  roofTealHi: "#6ba8a2",
  roofTeal: "#467c7e",
  roofTealDark: "#2e525c",

  // Library Starlight Indigo & Cottage Sage Roofs (5)
  roofBlueHi: "#6e8cc2",
  roofBlue: "#476296",
  roofBlueDark: "#2f3f6b",
  roofSageHi: "#9bc27c",
  roofSage: "#6b965c",

  // Honey Wood, Timber, Bark & Cork (7)
  woodHi: "#e6b97a",
  wood: "#c78f52",
  woodMid: "#a46a3a",
  woodDark: "#78472b",
  woodDeep: "#522f24",
  cork: "#d9a96c",
  corkDark: "#b07d47",

  // Cream Stucco, Stone & Cobblestone (8)
  creamHi: "#fff7e6",
  cream: "#f3e3c6",
  creamShade: "#d9c2a0",
  stoneHi: "#e5d7c3",
  stone: "#c8b7a2",
  stoneMid: "#a59282",
  stoneDark: "#7c6a64",
  stoneDeep: "#594a4c",

  // Sparkling Water & Starlight Crystal (6)
  waterFoam: "#e8fbff",
  waterHi: "#94e2f0",
  water: "#56b8d4",
  waterMid: "#3b8fb3",
  waterDeep: "#2b648a",
  crystalGlow: "#7ef5e8",

  // Amber Lantern Glow, Hearth & Brass (6)
  glowCore: "#fff9d6",
  glowWarm: "#ffd972",
  glowAmber: "#f0a341",
  glowOrange: "#d4732f",
  brassHi: "#f4d06f",
  brassDark: "#a67432",

  // Wrought Iron, Velvet, Banner & Soil Accents (9 → 64 total)
  ironHi: "#78788a",
  iron: "#4a495c",
  velvetRed: "#b83244",
  velvetDark: "#7d2034",
  parchment: "#faecd0",
  soilHi: "#9c6d49",
  soil: "#784f36",
  soilDark: "#543528",
  pineDark: "#274d3b",
} as const);

export type TownZoneId =
  | "guild_board"
  | "tavern"
  | "plaza"
  | "workshop"
  | "library"
  | "gate"
  | "altar"
  | "residence"
  | "trophy_shelf";

export type TrophyIconId =
  | "all_nighter_lamp"
  | "bug_jar"
  | "web_frame"
  | "golden_scroll"
  | "coffee_crown"
  | "star_compass"
  | "cat_plush"
  | "firework_box";

export const TROPHY_ICON_IDS: readonly TrophyIconId[] = Object.freeze([
  "all_nighter_lamp",
  "bug_jar",
  "web_frame",
  "golden_scroll",
  "coffee_crown",
  "star_compass",
  "cat_plush",
  "firework_box",
]);

export type TownFacing = "up" | "down" | "left" | "right";

export type TownActivityHint =
  | "idle"
  | "sit_coffee"
  | "work_desk"
  | "nap"
  | "inspect_board"
  | "read_memory"
  | "chat_pair"
  | "carry_depart"
  | "cheer_deliver";

export interface TownSlotAnchor {
  id: string;
  zone: TownZoneId;
  tx: number;
  ty: number;
  facing: TownFacing;
  activityHint: TownActivityHint;
  indoor?: boolean;
  capacity?: number;
  seatOffsetY?: number;
}

export interface TownLightSource {
  id: string;
  x: number;
  y: number;
  radius: number;
  color: string;
  intensity: number;
  kind: "window" | "lantern" | "crystal" | "hearth";
}

export interface TownBuildingPlacement {
  id: string;
  label: string;
  zone: TownZoneId;
  sprite: string;
  tileX: number;
  tileY: number;
  tileW: number;
  tileH: number;
  footprint: { x: number; y: number; w: number; h: number };
  footY: number;
  roofSplitY: number;
  doorTile: { tx: number; ty: number };
  interactive: boolean;
  action?:
    | "open_board"
    | "open_tavern"
    | "open_trophies"
    | "open_summon"
    | "open_workshop"
    | "open_library"
    | "open_expedition"
    | "inspect_zone";
  lights: Array<Omit<TownLightSource, "id">>;
}

export interface TownPropPlacement {
  id: string;
  sprite: string;
  x: number;
  y: number;
  footY: number;
  solidTiles?: Array<{ tx: number; ty: number }>;
  light?: Omit<TownLightSource, "id">;
}

export interface TownTrophyPedestal {
  index: number;
  x: number;
  y: number;
  zone: "trophy_shelf";
}

export interface TownResidentAnchor {
  residentId: "resident:tavern_keeper" | "resident:guild_maid" | "resident:postman";
  zone: TownZoneId;
  homeSlotId: string;
  tx: number;
  ty: number;
  facing: TownFacing;
  patrolSlots: string[];
}

export interface TownZoneInfo {
  id: TownZoneId;
  label: string;
  centerX: number;
  centerY: number;
  bounds: { x: number; y: number; w: number; h: number };
  slotIds: string[];
}

export interface TownMapSpec {
  version: 1;
  tileSize: 16;
  cols: 40;
  rows: 26;
  width: 640;
  height: 416;
  ground: string[];
  overlay: string[];
  water: string[];
  collision: number[];
  moveCost: number[];
  zoneGrid: Array<TownZoneId | null>;
  zones: Record<TownZoneId, TownZoneInfo>;
  slots: Record<string, TownSlotAnchor>;
  buildings: TownBuildingPlacement[];
  props: TownPropPlacement[];
  trophyPedestals: TownTrophyPedestal[];
  lights: TownLightSource[];
  residentAnchors: TownResidentAnchor[];
  defaultCamera: { x: number; y: number; scale: number };
  stripCamera: { y: number; minX: number; maxX: number };
}

// Deterministic spatial hash for rich, non-repeating meadow & cobble variation
function tileHash(x: number, y: number, salt = 0): number {
  let n = ((x * 374761393) ^ (y * 668265263) ^ (salt * 1442695041)) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  return (n ^ (n >>> 16)) >>> 0;
}

function buildTownMap(): TownMapSpec {
  const cols = TOWN_COLS;
  const rows = TOWN_ROWS;
  const size = cols * rows;
  const T = TOWN_TILE_SIZE;

  const ground = new Array<string>(size);
  const overlay = new Array<string>(size).fill("");
  const water = new Array<string>(size).fill("");
  const collision = new Array<number>(size).fill(0);
  const moveCost = new Array<number>(size).fill(1.8);
  const zoneGrid = new Array<TownZoneId | null>(size).fill(null);

  const idx = (tx: number, ty: number): number => ty * cols + tx;
  const inBounds = (tx: number, ty: number): boolean =>
    tx >= 0 && tx < cols && ty >= 0 && ty < rows;

  const setGround = (tx: number, ty: number, tile: string, cost?: number) => {
    if (!inBounds(tx, ty)) return;
    const i = idx(tx, ty);
    ground[i] = tile;
    if (cost !== undefined) moveCost[i] = cost;
  };

  const setOverlay = (tx: number, ty: number, tile: string) => {
    if (!inBounds(tx, ty)) return;
    overlay[idx(tx, ty)] = tile;
  };

  const setSolid = (tx: number, ty: number) => {
    if (!inBounds(tx, ty)) return;
    const i = idx(tx, ty);
    collision[i] = 1;
    moveCost[i] = 0;
  };

  const fillRectGround = (
    x0: number,
    y0: number,
    w: number,
    h: number,
    pickTile: (tx: number, ty: number) => string,
    cost: number,
  ) => {
    for (let ty = y0; ty < y0 + h; ty++) {
      for (let tx = x0; tx < x0 + w; tx++) {
        setGround(tx, ty, pickTile(tx, ty), cost);
      }
    }
  };

  const fillZone = (x0: number, y0: number, w: number, h: number, zone: TownZoneId) => {
    for (let ty = y0; ty < y0 + h; ty++) {
      for (let tx = x0; tx < x0 + w; tx++) {
        if (inBounds(tx, ty)) zoneGrid[idx(tx, ty)] = zone;
      }
    }
  };

  const pickCobble = (tx: number, ty: number): string => {
    const h = tileHash(tx, ty, 7) % 10;
    if (h < 5) return "cobble_0";
    if (h < 8) return "cobble_1";
    return "cobble_2";
  };

  const pickPlaza = (tx: number, ty: number): string =>
    (tx + ty) % 2 === 0 ? "plaza_0" : "plaza_1";

  const pickWoodDeck = (tx: number, ty: number): string =>
    (tx + ty * 3) % 2 === 0 ? "wood_deck_0" : "wood_deck_1";

  // 1. Base lush sunlit Stardew meadow grass across all 40×26 tiles (organic dithered valley edge)
  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      const h = tileHash(tx, ty, 1) % 100;
      const edgeDist = Math.min(tx, ty, cols - 1 - tx, rows - 1 - ty);
      let tile = "grass_0";
      if (edgeDist === 0 || (edgeDist === 1 && h < 55) || (edgeDist === 2 && h < 22)) {
        tile = h < 55 ? "grass_moss" : h < 82 ? "grass_2" : "grass_1";
      } else if (h < 34) {
        tile = "grass_0";
      } else if (h < 62) {
        tile = "grass_1";
      } else if (h < 78) {
        tile = "grass_2";
      } else if (h < 88) {
        tile = "grass_3";
      } else if (h < 94) {
        tile = "grass_clover";
      } else if (h < 97) {
        tile = "grass_flower_y";
      } else {
        tile = "grass_flower_p";
      }
      ground[idx(tx, ty)] = tile;
      moveCost[idx(tx, ty)] = 1.8;
    }
  }

  // 2. Perimeter outer boundary solid (1-tile forest/cove edge except southern town gate)
  for (let tx = 0; tx < cols; tx++) {
    setSolid(tx, 0);
    if (tx < 18 || tx > 20) setSolid(tx, rows - 1);
  }
  for (let ty = 0; ty < rows; ty++) {
    setSolid(0, ty);
    setSolid(cols - 1, ty);
  }

  // 3. Scenic Starlight Cove Water (Southwest waterfront beneath Airship Dock: x=0..13, y=22..25)
  for (let ty = 21; ty <= 25; ty++) {
    for (let tx = 0; tx <= 13; tx++) {
      // Gentle curved bay corner at (12..13, 21)
      if (ty === 21 && tx >= 12) continue;
      if (ty === 22 && tx === 13) continue;
      const i = idx(tx, ty);
      ground[i] = "water_deep";
      if (ty === 21) {
        water[i] = tx === 11 ? "water_edge_ne" : "water_edge_n";
      } else if (tx === 13 || (ty === 22 && tx === 12)) {
        water[i] = ty === 22 && tx === 12 ? "water_edge_ne" : "water_edge_e";
      } else {
        water[i] = "water_cove";
      }
      setSolid(tx, ty);
    }
  }

  // 4. Road & Plaza Network (cost 1.0 = preferred fast cobble paths)
  // 4a. Upper East-West Avenue (connects Workshop ↔ Corkboard ↔ Guild Hall ↔ Library)
  fillRectGround(5, 7, 27, 2, pickCobble, 1.0);
  // Guild Hall grand entrance apron
  fillRectGround(17, 6, 5, 2, pickPlaza, 1.0);
  // Corkboard viewing apron
  fillRectGround(12, 7, 5, 3, pickCobble, 1.0);
  // Workshop front yard apron
  fillRectGround(5, 7, 5, 2, pickCobble, 1.0);
  // Library courtyard apron
  fillRectGround(26, 7, 6, 2, pickCobble, 1.0);

  // 4b. West Connector Lane (Workshop ↔ Tavern ↔ Outdoor Cafe ↔ Airship Dock)
  fillRectGround(11, 8, 2, 3, pickCobble, 1.0);
  fillRectGround(6, 15, 10, 2, pickCobble, 1.0); // Tavern front road to Plaza
  fillRectGround(10, 15, 2, 5, pickCobble, 1.0); // Down to Airship Dock

  // 4c. Central Fountain Plaza (x=15..24, y=9..16) — sunlit octagonal cream flagstone square
  fillRectGround(15, 9, 10, 8, pickPlaza, 1.0);
  // Soft rounded corners for octagonal charm
  setGround(15, 9, "grass_clover", 1.8);
  setGround(24, 9, "grass_clover", 1.8);
  setGround(15, 16, "grass_clover", 1.8);
  setGround(24, 16, "grass_clover", 1.8);
  // Plaza border mosaic around central fountain (x=17..21, y=10..14)
  for (let tx = 17; tx <= 21; tx++) {
    setOverlay(tx, 10, "plaza_mosaic");
    setOverlay(tx, 14, "plaza_mosaic");
  }
  for (let ty = 11; ty <= 13; ty++) {
    setOverlay(17, ty, "plaza_mosaic");
    setOverlay(21, ty, "plaza_mosaic");
  }

  // 4d. East Avenue from Plaza to Starfall Summon Altar (y=12..13, x=25..32)
  fillRectGround(25, 12, 8, 2, pickCobble, 1.0);
  // Summon Altar sacred stone terrace (x=32..38, y=9..14)
  fillRectGround(32, 9, 7, 6, () => "altar_stone", 1.15);
  // Soften altar terrace corners
  setGround(32, 9, "grass_flower_p", 1.8);
  setGround(38, 9, "grass_flower_p", 1.8);
  setGround(32, 14, "grass_flower_p", 1.8);
  setGround(38, 14, "grass_flower_p", 1.8);

  // 4e. North-East Link from Library down to East Avenue / Altar
  fillRectGround(29, 8, 2, 5, pickCobble, 1.0);

  // 4f. South Welcome Promenade (Plaza → Trophy Pavilion → Town Gate Arch → South Entry)
  fillRectGround(18, 17, 3, 9, pickCobble, 1.0);
  // South Plaza Boulevard (connects Airship Dock ↔ South Promenade ↔ Trophy Pavilion ↔ Cottages)
  fillRectGround(10, 19, 17, 2, pickCobble, 1.0);
  // Vertical lane between Trophy Pavilion (x=21..25) & Cottages (x=28..38)
  fillRectGround(26, 14, 2, 7, pickCobble, 1.0);
  // Residence Lane (in front of both Cozy Cottages: x=26..37, y=20..21)
  fillRectGround(26, 20, 12, 2, pickCobble, 1.0);

  // 4g. Warm Honey-Wood Decks (Outdoor Cafe Terrace + Airship Pier Boardwalk)
  // Outdoor Cafe Terrace right next to Starlight Tavern (x=10..14, y=11..14)
  fillRectGround(10, 11, 5, 4, pickWoodDeck, 1.25);
  // Airship Dock Boarding Pier (x=8..11, y=18..21 — pier extends right over cove water!)
  fillRectGround(8, 18, 4, 3, pickWoodDeck, 1.25);
  // Pier boardwalk deck under dock approach (re-open walkway at x=9..11, y=18..20)
  for (let ty = 18; ty <= 20; ty++) {
    for (let tx = 9; tx <= 11; tx++) {
      collision[idx(tx, ty)] = 0;
      water[idx(tx, ty)] = "";
      setGround(tx, ty, pickWoodDeck(tx, ty), 1.25);
    }
  }
  // Trophy Pavilion open sunlit viewing apron (x=21..25, y=19)
  fillRectGround(21, 19, 5, 1, pickPlaza, 1.0);

  // 5. Organic Grass-Over-Cobble Edge Overlays (soft rounded Stardew road transitions!)
  const isStoneRoad = (tx: number, ty: number): boolean => {
    if (!inBounds(tx, ty)) return false;
    const g = ground[idx(tx, ty)];
    return g.startsWith("cobble_") || g.startsWith("plaza_");
  };
  const isGrassTile = (tx: number, ty: number): boolean => {
    if (!inBounds(tx, ty)) return false;
    return ground[idx(tx, ty)].startsWith("grass_");
  };
  for (let ty = 1; ty < rows - 1; ty++) {
    for (let tx = 1; tx < cols - 1; tx++) {
      if (!isStoneRoad(tx, ty) || overlay[idx(tx, ty)]) continue;
      // Add subtle grass fringe when bordered on north or south by meadow grass
      if (isGrassTile(tx, ty - 1)) {
        setOverlay(tx, ty, "edge_grass_n");
      } else if (isGrassTile(tx, ty + 1)) {
        setOverlay(tx, ty, "edge_grass_s");
      } else if (isGrassTile(tx - 1, ty)) {
        setOverlay(tx, ty, "edge_grass_w");
      } else if (isGrassTile(tx + 1, ty)) {
        setOverlay(tx, ty, "edge_grass_e");
      }
    }
  }

  // 6. Charming Garden Flowerbeds, Deck Trims, Lily Pads, Stepping Stones & Fallen Sakura Petals
  const flowerSpots: Array<[number, number, string]> = [
    [14, 9, "flowerbed_red"],
    [25, 9, "flowerbed_gold"],
    [14, 17, "flowerbed_red"],
    [15, 17, "flowerbed_gold"],
    [16, 17, "flowerbed_red"],
    [22, 22, "flowerbed_gold"],
    [23, 22, "flowerbed_red"],
    [29, 22, "flowerbed_red"],
    [30, 22, "flowerbed_gold"],
    [34, 22, "flowerbed_gold"],
    [35, 22, "flowerbed_red"],
    [3, 15, "flowerbed_gold"],
  ];
  for (const [tx, ty, tile] of flowerSpots) {
    setGround(tx, ty, "garden_soil", 1.8);
    setOverlay(tx, ty, tile);
  }

  // Warm honey-wood deck railing trims framing Cafe Terrace (all 5 cols) & Airship Pier (top & bottom!)
  for (let tx = 10; tx <= 14; tx++) {
    setOverlay(tx, 11, "wood_deck_trim_n");
    setOverlay(tx, 14, "wood_deck_trim_s");
  }
  for (let tx = 9; tx <= 11; tx++) {
    setOverlay(tx, 18, "wood_deck_trim_n");
    setOverlay(tx, 20, "wood_deck_trim_s");
  }

  // Serene Starlight Cove floating lily pads
  for (const [tx, ty] of [[2, 23], [6, 24], [10, 23], [4, 25]]) {
    setOverlay(tx, ty, "water_lily");
  }

  // Sakura fallen petals around Library, Altar & Sakura Grove
  const petalCoords: Array<[number, number]> = [
    [25, 6], [32, 6], [33, 7], [34, 7], [31, 8], [32, 8],
    [32, 9], [31, 10], [32, 14], [34, 14], [36, 14], [37, 13],
    [25, 10], [26, 10], [38, 12], [33, 15],
  ];
  for (const [tx, ty] of petalCoords) {
    if (!overlay[idx(tx, ty)]) setOverlay(tx, ty, "fallen_petals");
  }

  // Garden stepping stones leading to hammock & meadow
  for (const [tx, ty] of [
    [33, 16], [33, 17], [33, 18], [33, 19],
    [22, 23], [23, 23], [24, 23],
    [13, 18], [14, 18],
  ]) {
    setOverlay(tx, ty, "stepping_stones");
  }

  // Cozy cottage wooden fences framing south residential garden (clean gap around trees & garden path!)
  for (const tx of [28, 29, 30, 32, 33, 34, 35]) {
    setOverlay(tx, 23, "fence_h");
    setSolid(tx, 23);
  }
  // Low decorative boxwood hedges along Guild Hall & Library northern lawn
  for (const tx of [23, 24, 25]) {
    setOverlay(tx, 6, "hedge_h");
    setSolid(tx, 6);
  }

  // 7. Landmark Buildings & Major Structures (ALL Day-1 Open!)
  const buildings: TownBuildingPlacement[] = [
    {
      id: "guild_hall",
      label: "织星公会大厅",
      zone: "guild_board",
      sprite: "guild_hall",
      tileX: 16,
      tileY: 2,
      tileW: 7,
      tileH: 5,
      footprint: { x: 16, y: 4, w: 7, h: 3 },
      footY: 7 * T,
      roofSplitY: 42,
      doorTile: { tx: 19, ty: 7 },
      interactive: true,
      action: "open_board",
      lights: [
        { x: 16 * T + 22, y: 2 * T + 54, radius: 34, color: TOWN_PALETTE.glowWarm, intensity: 0.9, kind: "window" },
        { x: 16 * T + 90, y: 2 * T + 54, radius: 34, color: TOWN_PALETTE.glowWarm, intensity: 0.9, kind: "window" },
        { x: 16 * T + 56, y: 2 * T + 66, radius: 42, color: TOWN_PALETTE.glowAmber, intensity: 0.85, kind: "lantern" },
      ],
    },
    {
      id: "cork_board",
      label: "公会软木公告板",
      zone: "guild_board",
      sprite: "cork_board",
      tileX: 13,
      tileY: 5,
      tileW: 2,
      tileH: 2,
      footprint: { x: 13, y: 6, w: 2, h: 1 },
      footY: 7 * T - 1,
      roofSplitY: 10,
      doorTile: { tx: 14, ty: 7 },
      interactive: true,
      action: "open_board",
      lights: [
        { x: 13 * T + 16, y: 5 * T + 12, radius: 28, color: TOWN_PALETTE.glowWarm, intensity: 0.85, kind: "lantern" },
      ],
    },
    {
      id: "workshop",
      label: "匠心工坊",
      zone: "workshop",
      sprite: "workshop",
      tileX: 4,
      tileY: 2,
      tileW: 6,
      tileH: 5,
      footprint: { x: 4, y: 4, w: 6, h: 3 },
      footY: 7 * T,
      roofSplitY: 38,
      doorTile: { tx: 7, ty: 7 },
      interactive: true,
      action: "open_workshop",
      lights: [
        { x: 4 * T + 24, y: 2 * T + 54, radius: 36, color: TOWN_PALETTE.crystalGlow, intensity: 0.75, kind: "window" },
        { x: 4 * T + 74, y: 2 * T + 54, radius: 34, color: TOWN_PALETTE.glowAmber, intensity: 0.9, kind: "hearth" },
      ],
    },
    {
      id: "library",
      label: "星忆图书馆",
      zone: "library",
      sprite: "library",
      tileX: 26,
      tileY: 2,
      tileW: 6,
      tileH: 5,
      footprint: { x: 26, y: 4, w: 6, h: 3 },
      footY: 7 * T,
      roofSplitY: 42,
      doorTile: { tx: 29, ty: 7 },
      interactive: true,
      action: "open_library",
      lights: [
        { x: 26 * T + 48, y: 2 * T + 18, radius: 32, color: TOWN_PALETTE.crystalGlow, intensity: 0.7, kind: "crystal" },
        { x: 26 * T + 22, y: 2 * T + 54, radius: 32, color: TOWN_PALETTE.glowWarm, intensity: 0.85, kind: "window" },
        { x: 26 * T + 74, y: 2 * T + 54, radius: 32, color: TOWN_PALETTE.glowWarm, intensity: 0.85, kind: "window" },
      ],
    },
    {
      id: "tavern",
      label: "星辉酒馆",
      zone: "tavern",
      sprite: "tavern",
      tileX: 4,
      tileY: 10,
      tileW: 6,
      tileH: 5,
      footprint: { x: 4, y: 12, w: 6, h: 3 },
      footY: 15 * T,
      roofSplitY: 40,
      doorTile: { tx: 7, ty: 15 },
      interactive: true,
      action: "open_tavern",
      lights: [
        { x: 4 * T + 22, y: 10 * T + 56, radius: 38, color: TOWN_PALETTE.glowAmber, intensity: 0.95, kind: "window" },
        { x: 4 * T + 74, y: 10 * T + 56, radius: 38, color: TOWN_PALETTE.glowAmber, intensity: 0.95, kind: "window" },
        { x: 4 * T + 88, y: 10 * T + 48, radius: 32, color: TOWN_PALETTE.glowWarm, intensity: 0.9, kind: "lantern" },
      ],
    },
    {
      id: "fountain",
      label: "中心喷泉广场",
      zone: "plaza",
      sprite: "fountain",
      tileX: 18,
      tileY: 11,
      tileW: 3,
      tileH: 3,
      footprint: { x: 18, y: 12, w: 3, h: 2 },
      footY: 14 * T - 2,
      roofSplitY: 16,
      doorTile: { tx: 19, ty: 14 },
      interactive: true,
      action: "inspect_zone",
      lights: [
        { x: 18 * T + 24, y: 11 * T + 22, radius: 38, color: TOWN_PALETTE.waterHi, intensity: 0.5, kind: "crystal" },
      ],
    },
    {
      id: "summon_altar",
      label: "星陨召唤祭坛",
      zone: "altar",
      sprite: "summon_altar",
      tileX: 33,
      tileY: 9,
      tileW: 5,
      tileH: 4,
      footprint: { x: 34, y: 10, w: 3, h: 2 },
      footY: 13 * T - 4,
      roofSplitY: 20,
      doorTile: { tx: 35, ty: 13 },
      interactive: true,
      action: "open_summon",
      lights: [
        { x: 33 * T + 40, y: 9 * T + 32, radius: 54, color: TOWN_PALETTE.crystalGlow, intensity: 0.9, kind: "crystal" },
      ],
    },
    {
      id: "trophy_pavilion",
      label: "镇史纪念陈列亭",
      zone: "trophy_shelf",
      sprite: "trophy_pavilion",
      tileX: 21,
      tileY: 16,
      tileW: 5,
      tileH: 3,
      footprint: { x: 21, y: 17, w: 5, h: 2 },
      footY: 19 * T - 1,
      roofSplitY: 16,
      doorTile: { tx: 23, ty: 19 },
      interactive: true,
      action: "open_trophies",
      lights: [
        { x: 21 * T + 20, y: 16 * T + 24, radius: 32, color: TOWN_PALETTE.glowWarm, intensity: 0.85, kind: "lantern" },
        { x: 21 * T + 60, y: 16 * T + 24, radius: 32, color: TOWN_PALETTE.glowWarm, intensity: 0.85, kind: "lantern" },
      ],
    },
    {
      id: "airship_dock",
      label: "远征飞艇港",
      zone: "gate",
      sprite: "airship_dock",
      tileX: 2,
      tileY: 17,
      tileW: 7,
      tileH: 5,
      footprint: { x: 2, y: 18, w: 7, h: 4 },
      footY: 22 * T - 2,
      roofSplitY: 36,
      doorTile: { tx: 9, ty: 19 },
      interactive: true,
      action: "open_expedition",
      lights: [
        { x: 2 * T + 98, y: 17 * T + 32, radius: 44, color: TOWN_PALETTE.glowWarm, intensity: 0.95, kind: "lantern" },
        { x: 2 * T + 48, y: 17 * T + 52, radius: 30, color: TOWN_PALETTE.glowAmber, intensity: 0.8, kind: "window" },
      ],
    },
    {
      id: "cottage_warm",
      label: "暖瓦民居",
      zone: "residence",
      sprite: "cottage_warm",
      tileX: 28,
      tileY: 16,
      tileW: 5,
      tileH: 4,
      footprint: { x: 28, y: 18, w: 5, h: 2 },
      footY: 20 * T,
      roofSplitY: 32,
      doorTile: { tx: 30, ty: 20 },
      interactive: true,
      action: "inspect_zone",
      lights: [
        { x: 28 * T + 20, y: 16 * T + 46, radius: 30, color: TOWN_PALETTE.glowWarm, intensity: 0.85, kind: "window" },
        { x: 28 * T + 60, y: 16 * T + 46, radius: 30, color: TOWN_PALETTE.glowWarm, intensity: 0.85, kind: "window" },
      ],
    },
    {
      id: "cottage_sage",
      label: "青苔小屋",
      zone: "residence",
      sprite: "cottage_sage",
      tileX: 34,
      tileY: 16,
      tileW: 5,
      tileH: 4,
      footprint: { x: 34, y: 18, w: 5, h: 2 },
      footY: 20 * T,
      roofSplitY: 32,
      doorTile: { tx: 36, ty: 20 },
      interactive: true,
      action: "inspect_zone",
      lights: [
        { x: 34 * T + 20, y: 16 * T + 46, radius: 30, color: TOWN_PALETTE.glowWarm, intensity: 0.85, kind: "window" },
        { x: 34 * T + 60, y: 16 * T + 46, radius: 30, color: TOWN_PALETTE.glowWarm, intensity: 0.85, kind: "window" },
      ],
    },
  ];

  // Apply building solid footprints
  for (const b of buildings) {
    for (let ty = b.footprint.y; ty < b.footprint.y + b.footprint.h; ty++) {
      for (let tx = b.footprint.x; tx < b.footprint.x + b.footprint.w; tx++) {
        setSolid(tx, ty);
      }
    }
  }

  // 8. Y-Sorted Props: Trees, Streetlamps, Outdoor Cafe Tables, Benches, Town Arch, Workshop Gear
  const props: TownPropPlacement[] = [
    // Northern Forest & Sakura Ridge (framing the top of the valley)
    { id: "tree_n1", sprite: "oak_tree", x: 1 * T, y: 0 * T, footY: 3 * T - 2, solidTiles: [{ tx: 2, ty: 2 }] },
    { id: "tree_n2", sprite: "pine_tree", x: 10 * T, y: 0 * T + 2, footY: 3 * T - 2, solidTiles: [{ tx: 11, ty: 2 }] },
    { id: "tree_n3", sprite: "oak_tree", x: 13 * T - 4, y: 0 * T, footY: 3 * T - 2, solidTiles: [{ tx: 14, ty: 2 }] },
    { id: "tree_n4", sprite: "sakura_tree", x: 23 * T, y: 0 * T, footY: 3 * T - 2, solidTiles: [{ tx: 24, ty: 2 }] },
    { id: "tree_n5", sprite: "sakura_tree", x: 32 * T + 4, y: 0 * T + 4, footY: 3 * T + 2, solidTiles: [{ tx: 33, ty: 2 }] },
    { id: "tree_n6", sprite: "oak_tree", x: 36 * T, y: 0 * T + 2, footY: 3 * T, solidTiles: [{ tx: 37, ty: 2 }] },
    { id: "tree_w1", sprite: "oak_tree", x: 1 * T, y: 4 * T, footY: 7 * T - 2, solidTiles: [{ tx: 2, ty: 6 }] },
    { id: "tree_w2", sprite: "pine_tree", x: 1 * T + 2, y: 9 * T, footY: 12 * T - 2, solidTiles: [{ tx: 2, ty: 11 }] },
    { id: "tree_w3", sprite: "oak_tree", x: 1 * T, y: 13 * T, footY: 16 * T - 2, solidTiles: [{ tx: 2, ty: 15 }] },

    // Eastern Sakura Sanctuary framing Starfall Summon Altar
    { id: "sakura_e1", sprite: "sakura_tree", x: 32 * T, y: 5 * T, footY: 8 * T - 2, solidTiles: [{ tx: 33, ty: 7 }] },
    { id: "sakura_e2", sprite: "sakura_tree", x: 36 * T + 4, y: 5 * T + 2, footY: 8 * T, solidTiles: [{ tx: 37, ty: 7 }] },
    { id: "sakura_e3", sprite: "sakura_tree", x: 36 * T + 4, y: 12 * T + 4, footY: 15 * T + 2, solidTiles: [{ tx: 37, ty: 14 }] },
    { id: "sakura_e4", sprite: "sakura_tree", x: 29 * T + 8, y: 12 * T + 8, footY: 15 * T + 6, solidTiles: [{ tx: 30, ty: 15 }] },

    // Southern Meadow & Cove Framing Trees (zero fence overlap!)
    { id: "tree_s1", sprite: "oak_tree", x: 14 * T, y: 21 * T + 4, footY: 24 * T + 2, solidTiles: [{ tx: 15, ty: 23 }] },
    { id: "tree_s2", sprite: "sakura_tree", x: 21 * T + 8, y: 22 * T, footY: 25 * T - 2, solidTiles: [{ tx: 22, ty: 24 }] },
    { id: "tree_s3", sprite: "oak_tree", x: 25 * T, y: 21 * T + 6, footY: 24 * T + 4, solidTiles: [{ tx: 26, ty: 24 }] },
    { id: "tree_s4", sprite: "oak_tree", x: 36 * T + 6, y: 21 * T + 4, footY: 24 * T + 2, solidTiles: [{ tx: 37, ty: 23 }] },

    // Warm Wrought-Iron Streetlamps (illuminating every major intersection at dusk/night!)
    {
      id: "lamp_plaza_nw", sprite: "streetlamp", x: 15 * T, y: 8 * T, footY: 10 * T - 2,
      solidTiles: [{ tx: 15, ty: 9 }],
      light: { x: 15 * T + 8, y: 8 * T + 8, radius: 46, color: TOWN_PALETTE.glowWarm, intensity: 0.95, kind: "lantern" },
    },
    {
      id: "lamp_plaza_ne", sprite: "streetlamp", x: 24 * T, y: 8 * T, footY: 10 * T - 2,
      solidTiles: [{ tx: 24, ty: 9 }],
      light: { x: 24 * T + 8, y: 8 * T + 8, radius: 46, color: TOWN_PALETTE.glowWarm, intensity: 0.95, kind: "lantern" },
    },
    {
      id: "lamp_plaza_sw", sprite: "streetlamp", x: 15 * T, y: 15 * T, footY: 17 * T - 2,
      solidTiles: [{ tx: 15, ty: 16 }],
      light: { x: 15 * T + 8, y: 15 * T + 8, radius: 46, color: TOWN_PALETTE.glowWarm, intensity: 0.95, kind: "lantern" },
    },
    {
      id: "lamp_plaza_se", sprite: "streetlamp", x: 25 * T, y: 13 * T, footY: 15 * T - 2,
      solidTiles: [{ tx: 25, ty: 14 }],
      light: { x: 25 * T + 8, y: 13 * T + 8, radius: 46, color: TOWN_PALETTE.glowWarm, intensity: 0.95, kind: "lantern" },
    },
    {
      id: "lamp_cafe", sprite: "streetlamp", x: 14 * T, y: 10 * T, footY: 12 * T - 2,
      solidTiles: [{ tx: 14, ty: 11 }],
      light: { x: 14 * T + 8, y: 10 * T + 8, radius: 44, color: TOWN_PALETTE.glowAmber, intensity: 0.95, kind: "lantern" },
    },
    {
      id: "lamp_workshop", sprite: "streetlamp", x: 9 * T, y: 6 * T, footY: 8 * T - 2,
      light: { x: 9 * T + 8, y: 6 * T + 8, radius: 42, color: TOWN_PALETTE.glowWarm, intensity: 0.9, kind: "lantern" },
    },
    {
      id: "lamp_library", sprite: "streetlamp", x: 25 * T, y: 6 * T, footY: 8 * T - 2,
      light: { x: 25 * T + 8, y: 6 * T + 8, radius: 42, color: TOWN_PALETTE.glowWarm, intensity: 0.9, kind: "lantern" },
    },
    {
      id: "lamp_altar", sprite: "streetlamp", x: 31 * T, y: 11 * T, footY: 13 * T - 2,
      solidTiles: [{ tx: 31, ty: 12 }],
      light: { x: 31 * T + 8, y: 11 * T + 8, radius: 42, color: TOWN_PALETTE.crystalGlow, intensity: 0.85, kind: "crystal" },
    },
    {
      id: "lamp_dock", sprite: "streetlamp", x: 12 * T, y: 17 * T, footY: 19 * T - 2,
      solidTiles: [{ tx: 12, ty: 18 }],
      light: { x: 12 * T + 8, y: 17 * T + 8, radius: 46, color: TOWN_PALETTE.glowWarm, intensity: 0.95, kind: "lantern" },
    },
    {
      id: "lamp_residence", sprite: "streetlamp", x: 33 * T, y: 19 * T, footY: 21 * T - 2,
      solidTiles: [{ tx: 33, ty: 20 }],
      light: { x: 33 * T + 8, y: 19 * T + 8, radius: 44, color: TOWN_PALETTE.glowWarm, intensity: 0.9, kind: "lantern" },
    },

    // Outdoor Cafe Patio Tables (Starlight Tavern Terrace: x=10..14, y=11..14)
    { id: "cafe_table_1", sprite: "cafe_table", x: 10 * T + 4, y: 11 * T + 2, footY: 12 * T + 9, solidTiles: [{ tx: 11, ty: 11 }] },
    { id: "cafe_table_2", sprite: "cafe_table", x: 12 * T + 4, y: 12 * T + 6, footY: 13 * T + 13, solidTiles: [{ tx: 13, ty: 13 }] },
    { id: "cafe_table_3", sprite: "cafe_table", x: 10 * T + 4, y: 13 * T + 4, footY: 14 * T + 11, solidTiles: [{ tx: 11, ty: 13 }] },
    { id: "tavern_barrels", sprite: "barrel_pair", x: 3 * T + 12, y: 13 * T + 6, footY: 14 * T + 14, solidTiles: [{ tx: 3, ty: 14 }] },

    // Central Plaza Park Benches & Stone Planters (both side benches face inward toward Fountain!)
    { id: "bench_plaza_n", sprite: "bench_h", x: 18 * T + 8, y: 9 * T + 4, footY: 10 * T + 3 },
    { id: "bench_plaza_s", sprite: "bench_h", x: 18 * T + 8, y: 15 * T + 2, footY: 16 * T + 1 },
    { id: "bench_plaza_w", sprite: "bench_v_r", x: 16 * T + 2, y: 11 * T + 8, footY: 13 * T + 2 },
    { id: "bench_plaza_e", sprite: "bench_v", x: 22 * T + 12, y: 11 * T + 8, footY: 13 * T + 2 },
    { id: "planter_plaza_nw", sprite: "flower_planter", x: 16 * T, y: 9 * T + 4, footY: 10 * T + 2 },
    { id: "planter_plaza_ne", sprite: "flower_planter", x: 22 * T, y: 9 * T + 4, footY: 10 * T + 2 },

    // Library Quiet Reading Bench
    { id: "bench_library", sprite: "bench_h", x: 26 * T + 4, y: 8 * T + 4, footY: 9 * T + 3 },

    // Workshop Outdoor Maker Yard
    { id: "workshop_bench", sprite: "workbench", x: 10 * T + 4, y: 5 * T + 4, footY: 6 * T + 8, solidTiles: [{ tx: 10, ty: 5 }, { tx: 11, ty: 5 }] },
    { id: "workshop_crates", sprite: "crates", x: 3 * T + 4, y: 5 * T + 6, footY: 6 * T + 10, solidTiles: [{ tx: 3, ty: 6 }] },

    // Airship Dock Expedition Cargo & Signpost
    { id: "dock_crates", sprite: "crates", x: 9 * T + 4, y: 16 * T + 12, footY: 18 * T - 2, solidTiles: [{ tx: 9, ty: 17 }] },
    { id: "signpost_south", sprite: "signpost", x: 17 * T, y: 17 * T + 6, footY: 18 * T + 12, solidTiles: [{ tx: 17, ty: 18 }] },

    // Postman Mailbox on Plaza South Promenade & Cottage Mailboxes
    { id: "mailbox_plaza", sprite: "mailbox", x: 16 * T + 2, y: 14 * T + 6, footY: 15 * T + 12, solidTiles: [{ tx: 16, ty: 15 }] },
    { id: "mailbox_cottage1", sprite: "mailbox", x: 28 * T + 2, y: 19 * T + 4, footY: 20 * T + 10 },
    { id: "mailbox_cottage2", sprite: "mailbox", x: 34 * T + 2, y: 19 * T + 4, footY: 20 * T + 10 },

    // Residence Cozy Garden Hammock & Bench (cleanly clear of flowerbeds)
    { id: "hammock_res", sprite: "hammock", x: 31 * T + 4, y: 21 * T + 4, footY: 22 * T + 8 },
    { id: "bench_res", sprite: "bench_h", x: 27 * T + 6, y: 20 * T + 10, footY: 21 * T + 9 },

    // Southern Town Gate Welcome Arch (walkable underneath at x=18..20!)
    {
      id: "town_welcome_arch", sprite: "town_arch", x: 17 * T + 8, y: 21 * T + 4, footY: 23 * T + 6,
      solidTiles: [{ tx: 17, ty: 23 }, { tx: 21, ty: 23 }],
      light: { x: 19 * T + 8, y: 22 * T, radius: 48, color: TOWN_PALETTE.glowWarm, intensity: 0.9, kind: "lantern" },
    },

    // Scattered Blooming Bushes for Rich Stardew Lushness
    { id: "bush_1", sprite: "bush_flower", x: 12 * T, y: 5 * T + 4, footY: 6 * T + 2 },
    { id: "bush_2", sprite: "bush_flower", x: 23 * T + 4, y: 5 * T + 4, footY: 6 * T + 2 },
    { id: "bush_3", sprite: "bush_flower", x: 32 * T + 4, y: 14 * T + 2, footY: 15 * T },
    { id: "bush_4", sprite: "bush_flower", x: 27 * T, y: 17 * T + 4, footY: 18 * T + 2 },
    { id: "bush_5", sprite: "bush_flower", x: 13 * T + 2, y: 16 * T + 4, footY: 17 * T + 2 },
    { id: "bush_6", sprite: "bush_flower", x: 17 * T, y: 20 * T + 4, footY: 21 * T + 2 },
  ];

  for (const p of props) {
    if (p.solidTiles) {
      for (const st of p.solidTiles) setSolid(st.tx, st.ty);
    }
  }

  // 9. Eight Exact Work-to-Town Trophy Pedestals on the Trophy Display Pavilion (x=21..25, y=16..18)
  // Pavilion world top-left: (21*16 = 336, 16*16 = 256), size 80×48 px.
  // Two sunlit red-velvet display tiers: 4 pedestals on upper tier (y+28), 4 on lower tier (y+43) — zero overlap!
  const pavX = 21 * T;
  const pavY = 16 * T;
  const trophyPedestals: TownTrophyPedestal[] = [
    { index: 0, x: pavX + 13, y: pavY + 28, zone: "trophy_shelf" },
    { index: 1, x: pavX + 31, y: pavY + 28, zone: "trophy_shelf" },
    { index: 2, x: pavX + 49, y: pavY + 28, zone: "trophy_shelf" },
    { index: 3, x: pavX + 67, y: pavY + 28, zone: "trophy_shelf" },
    { index: 4, x: pavX + 13, y: pavY + 43, zone: "trophy_shelf" },
    { index: 5, x: pavX + 31, y: pavY + 43, zone: "trophy_shelf" },
    { index: 6, x: pavX + 49, y: pavY + 43, zone: "trophy_shelf" },
    { index: 7, x: pavX + 67, y: pavY + 43, zone: "trophy_shelf" },
  ];

  // 10. Semantic Zone Regions
  fillZone(12, 2, 12, 7, "guild_board");
  fillZone(3, 2, 9, 7, "workshop");
  fillZone(25, 2, 8, 7, "library");
  fillZone(3, 10, 12, 6, "tavern");
  fillZone(15, 9, 10, 8, "plaza");
  fillZone(32, 8, 7, 7, "altar");
  fillZone(21, 16, 5, 4, "trophy_shelf");
  fillZone(2, 16, 11, 6, "gate");
  fillZone(27, 16, 12, 7, "residence");

  // 11. Semantic Activity Slots (ALL guaranteed walkable for A* & AnchorReservationRegistry!)
  const slotList: TownSlotAnchor[] = [
    // Guild Hall & Cork Notice Board (`guild_board`)
    { id: "board_host_1", zone: "guild_board", tx: 15, ty: 7, facing: "down", activityHint: "inspect_board" },
    { id: "board_watch_1", zone: "guild_board", tx: 13, ty: 7, facing: "up", activityHint: "inspect_board" },
    { id: "board_watch_2", zone: "guild_board", tx: 14, ty: 7, facing: "up", activityHint: "inspect_board" },
    { id: "board_watch_3", zone: "guild_board", tx: 13, ty: 8, facing: "up", activityHint: "inspect_board" },
    { id: "board_watch_4", zone: "guild_board", tx: 14, ty: 8, facing: "up", activityHint: "inspect_board" },
    { id: "board_watch_5", zone: "guild_board", tx: 12, ty: 8, facing: "right", activityHint: "inspect_board" },
    { id: "guild_door_1", zone: "guild_board", tx: 19, ty: 7, facing: "down", activityHint: "idle", indoor: true },
    { id: "guild_chat_1", zone: "guild_board", tx: 18, ty: 8, facing: "right", activityHint: "chat_pair" },
    { id: "guild_chat_2", zone: "guild_board", tx: 20, ty: 8, facing: "left", activityHint: "chat_pair" },

    // Starlight Tavern & Outdoor Cafe Terrace (`tavern`)
    { id: "tavern_bar_1", zone: "tavern", tx: 9, ty: 15, facing: "right", activityHint: "idle" },
    { id: "tavern_door_1", zone: "tavern", tx: 7, ty: 15, facing: "down", activityHint: "sit_coffee", indoor: true },
    { id: "tavern_seat_1", zone: "tavern", tx: 10, ty: 11, facing: "right", activityHint: "sit_coffee", seatOffsetY: -2 },
    { id: "tavern_seat_2", zone: "tavern", tx: 12, ty: 11, facing: "left", activityHint: "sit_coffee", seatOffsetY: -2 },
    { id: "tavern_seat_3", zone: "tavern", tx: 12, ty: 13, facing: "right", activityHint: "sit_coffee", seatOffsetY: -2 },
    { id: "tavern_seat_4", zone: "tavern", tx: 14, ty: 13, facing: "left", activityHint: "sit_coffee", seatOffsetY: -2 },
    { id: "tavern_seat_5", zone: "tavern", tx: 10, ty: 13, facing: "right", activityHint: "sit_coffee", seatOffsetY: -2 },
    { id: "tavern_chat_1", zone: "tavern", tx: 12, ty: 15, facing: "right", activityHint: "chat_pair" },
    { id: "tavern_chat_2", zone: "tavern", tx: 13, ty: 15, facing: "left", activityHint: "chat_pair" },

    // Central Fountain Plaza (`plaza`)
    { id: "plaza_post_1", zone: "plaza", tx: 17, ty: 15, facing: "down", activityHint: "idle" },
    { id: "plaza_bench_n", zone: "plaza", tx: 19, ty: 10, facing: "down", activityHint: "sit_coffee", seatOffsetY: -3 },
    { id: "plaza_bench_s", zone: "plaza", tx: 19, ty: 15, facing: "up", activityHint: "sit_coffee", seatOffsetY: -2 },
    { id: "plaza_bench_w", zone: "plaza", tx: 17, ty: 12, facing: "right", activityHint: "idle" },
    { id: "plaza_bench_e", zone: "plaza", tx: 22, ty: 12, facing: "left", activityHint: "idle" },
    { id: "plaza_stroll_1", zone: "plaza", tx: 17, ty: 11, facing: "down", activityHint: "chat_pair" },
    { id: "plaza_stroll_2", zone: "plaza", tx: 21, ty: 11, facing: "left", activityHint: "chat_pair" },
    { id: "plaza_stroll_3", zone: "plaza", tx: 18, ty: 14, facing: "right", activityHint: "cheer_deliver" },
    { id: "plaza_stroll_4", zone: "plaza", tx: 20, ty: 14, facing: "left", activityHint: "cheer_deliver" },
    { id: "plaza_stroll_5", zone: "plaza", tx: 23, ty: 13, facing: "left", activityHint: "idle" },
    { id: "plaza_stroll_6", zone: "plaza", tx: 16, ty: 13, facing: "right", activityHint: "idle" },

    // Artisan Workshop (`workshop`)
    { id: "workshop_door_1", zone: "workshop", tx: 7, ty: 7, facing: "down", activityHint: "work_desk", indoor: true },
    { id: "workshop_desk_1", zone: "workshop", tx: 6, ty: 7, facing: "up", activityHint: "work_desk" },
    { id: "workshop_desk_2", zone: "workshop", tx: 8, ty: 7, facing: "up", activityHint: "work_desk" },
    { id: "workshop_bench_1", zone: "workshop", tx: 10, ty: 7, facing: "up", activityHint: "work_desk" },
    { id: "workshop_bench_2", zone: "workshop", tx: 11, ty: 7, facing: "up", activityHint: "work_desk" },
    { id: "workshop_yard_1", zone: "workshop", tx: 5, ty: 8, facing: "right", activityHint: "work_desk" },

    // Starfall Memory Library (`library`)
    { id: "library_door_1", zone: "library", tx: 29, ty: 7, facing: "down", activityHint: "read_memory", indoor: true },
    { id: "library_read_1", zone: "library", tx: 27, ty: 8, facing: "down", activityHint: "read_memory", seatOffsetY: -2 },
    { id: "library_read_2", zone: "library", tx: 28, ty: 7, facing: "up", activityHint: "read_memory" },
    { id: "library_read_3", zone: "library", tx: 30, ty: 7, facing: "up", activityHint: "read_memory" },
    { id: "library_read_4", zone: "library", tx: 31, ty: 8, facing: "left", activityHint: "read_memory" },

    // Expedition Airship Dock (`gate`)
    { id: "gate_pier_1", zone: "gate", tx: 9, ty: 19, facing: "left", activityHint: "carry_depart" },
    { id: "gate_pier_2", zone: "gate", tx: 10, ty: 19, facing: "left", activityHint: "carry_depart" },
    { id: "gate_pier_3", zone: "gate", tx: 11, ty: 19, facing: "left", activityHint: "carry_depart" },
    { id: "gate_pier_4", zone: "gate", tx: 10, ty: 20, facing: "up", activityHint: "idle" },
    { id: "gate_south_1", zone: "gate", tx: 19, ty: 22, facing: "up", activityHint: "carry_depart" },

    // Starfall Summon Altar (`altar`)
    { id: "altar_center_1", zone: "altar", tx: 35, ty: 13, facing: "up", activityHint: "cheer_deliver" },
    { id: "altar_watch_1", zone: "altar", tx: 33, ty: 12, facing: "right", activityHint: "idle" },
    { id: "altar_watch_2", zone: "altar", tx: 34, ty: 13, facing: "up", activityHint: "idle" },
    { id: "altar_watch_3", zone: "altar", tx: 36, ty: 13, facing: "up", activityHint: "idle" },
    { id: "altar_watch_4", zone: "altar", tx: 32, ty: 13, facing: "right", activityHint: "chat_pair" },

    // Trophy Display Pavilion (`trophy_shelf`)
    { id: "trophy_view_1", zone: "trophy_shelf", tx: 22, ty: 19, facing: "up", activityHint: "inspect_board" },
    { id: "trophy_view_2", zone: "trophy_shelf", tx: 23, ty: 19, facing: "up", activityHint: "cheer_deliver" },
    { id: "trophy_view_3", zone: "trophy_shelf", tx: 24, ty: 19, facing: "up", activityHint: "inspect_board" },
    { id: "trophy_view_4", zone: "trophy_shelf", tx: 25, ty: 19, facing: "up", activityHint: "idle" },

    // Cozy Cottages / Residence Quarter (`residence`)
    { id: "residence_home_1", zone: "residence", tx: 30, ty: 20, facing: "down", activityHint: "nap", indoor: true },
    { id: "residence_home_2", zone: "residence", tx: 36, ty: 20, facing: "down", activityHint: "nap", indoor: true },
    { id: "residence_nap_1", zone: "residence", tx: 32, ty: 21, facing: "down", activityHint: "nap", seatOffsetY: -2 },
    { id: "residence_bench_1", zone: "residence", tx: 29, ty: 21, facing: "down", activityHint: "nap", seatOffsetY: -2 },
    { id: "residence_stroll_1", zone: "residence", tx: 27, ty: 20, facing: "right", activityHint: "chat_pair" },
    { id: "residence_stroll_2", zone: "residence", tx: 35, ty: 21, facing: "left", activityHint: "idle" },
  ];

  const slots: Record<string, TownSlotAnchor> = {};
  for (const s of slotList) {
    // Guarantee every semantic slot is walkable
    if (collision[idx(s.tx, s.ty)] !== 0) {
      collision[idx(s.tx, s.ty)] = 0;
      if (moveCost[idx(s.tx, s.ty)] === 0) moveCost[idx(s.tx, s.ty)] = 1.2;
    }
    slots[s.id] = s;
  }

  // 12. Zone Metadata Summaries
  const zoneMeta: Array<{
    id: TownZoneId;
    label: string;
    cx: number;
    cy: number;
    bounds: { x: number; y: number; w: number; h: number };
  }> = [
    { id: "guild_board", label: "公会公告板", cx: 17.5 * T, cy: 6.5 * T, bounds: { x: 12 * T, y: 2 * T, w: 12 * T, h: 7 * T } },
    { id: "tavern", label: "星辉酒馆", cx: 9.5 * T, cy: 13.5 * T, bounds: { x: 3 * T, y: 10 * T, w: 12 * T, h: 6 * T } },
    { id: "plaza", label: "中心喷泉广场", cx: 19.5 * T, cy: 12.5 * T, bounds: { x: 15 * T, y: 9 * T, w: 10 * T, h: 8 * T } },
    { id: "workshop", label: "匠心工坊", cx: 7.5 * T, cy: 5.5 * T, bounds: { x: 3 * T, y: 2 * T, w: 9 * T, h: 7 * T } },
    { id: "library", label: "星忆图书馆", cx: 29 * T, cy: 5.5 * T, bounds: { x: 25 * T, y: 2 * T, w: 8 * T, h: 7 * T } },
    { id: "gate", label: "远征飞艇港", cx: 7.5 * T, cy: 19.5 * T, bounds: { x: 2 * T, y: 16 * T, w: 11 * T, h: 6 * T } },
    { id: "altar", label: "星陨召唤祭坛", cx: 35.5 * T, cy: 11.5 * T, bounds: { x: 32 * T, y: 8 * T, w: 7 * T, h: 7 * T } },
    { id: "trophy_shelf", label: "镇史纪念陈列亭", cx: 23.5 * T, cy: 17.8 * T, bounds: { x: 21 * T, y: 16 * T, w: 5 * T, h: 4 * T } },
    { id: "residence", label: "温馨民居区", cx: 33 * T, cy: 19 * T, bounds: { x: 27 * T, y: 16 * T, w: 12 * T, h: 7 * T } },
  ];

  const zones = {} as Record<TownZoneId, TownZoneInfo>;
  for (const zm of zoneMeta) {
    zones[zm.id] = {
      id: zm.id,
      label: zm.label,
      centerX: zm.cx,
      centerY: zm.cy,
      bounds: zm.bounds,
      slotIds: slotList.filter((s) => s.zone === zm.id).map((s) => s.id),
    };
  }

  // 13. Pre-flattened World Light Sources (for L3 5-phase day/night warm glow cutouts)
  const lights: TownLightSource[] = [];
  for (const b of buildings) {
    b.lights.forEach((l, i) => {
      lights.push({ id: `${b.id}_light_${i}`, ...l });
    });
  }
  for (const p of props) {
    if (p.light) {
      lights.push({ id: `${p.id}_light`, ...p.light });
    }
  }

  // 14. 3 Zero-Token Resident NPC Home & Patrol Anchors
  const residentAnchors: TownResidentAnchor[] = [
    {
      residentId: "resident:tavern_keeper",
      zone: "tavern",
      homeSlotId: "tavern_bar_1",
      tx: 9,
      ty: 15,
      facing: "right",
      patrolSlots: ["tavern_bar_1", "tavern_chat_1", "tavern_door_1", "tavern_chat_2"],
    },
    {
      residentId: "resident:guild_maid",
      zone: "guild_board",
      homeSlotId: "board_host_1",
      tx: 15,
      ty: 7,
      facing: "down",
      patrolSlots: ["board_host_1", "board_watch_2", "guild_door_1", "guild_chat_1"],
    },
    {
      residentId: "resident:postman",
      zone: "plaza",
      homeSlotId: "plaza_post_1",
      tx: 17,
      ty: 15,
      facing: "down",
      patrolSlots: ["plaza_post_1", "board_watch_4", "tavern_chat_2", "residence_stroll_1", "plaza_stroll_3"],
    },
  ];

  return {
    version: 1,
    tileSize: TOWN_TILE_SIZE,
    cols: TOWN_COLS,
    rows: TOWN_ROWS,
    width: TOWN_WIDTH,
    height: TOWN_HEIGHT,
    ground,
    overlay,
    water,
    collision,
    moveCost,
    zoneGrid,
    zones,
    slots,
    buildings,
    props,
    trophyPedestals,
    lights,
    residentAnchors,
    defaultCamera: { x: 18.5 * T, y: 12 * T, scale: 2.0 },
    stripCamera: { y: 12.5 * T, minX: 6 * T, maxX: 33 * T },
  };
}

export const TOWN_MAP: TownMapSpec = buildTownMap();

export function getTownZoneSlots(zone: TownZoneId): TownSlotAnchor[] {
  const info = TOWN_MAP.zones[zone];
  if (!info) return [];
  return info.slotIds.map((id) => TOWN_MAP.slots[id]).filter(Boolean);
}

export function getTownSlot(slotId: string): TownSlotAnchor | undefined {
  return TOWN_MAP.slots[slotId];
}

export function isTileWalkable(tx: number, ty: number): boolean {
  if (tx < 0 || tx >= TOWN_COLS || ty < 0 || ty >= TOWN_ROWS) return false;
  return TOWN_MAP.collision[ty * TOWN_COLS + tx] === 0;
}

export function getTileCost(tx: number, ty: number): number {
  if (tx < 0 || tx >= TOWN_COLS || ty < 0 || ty >= TOWN_ROWS) return 0;
  return TOWN_MAP.moveCost[ty * TOWN_COLS + tx];
}

export function getZoneAtTile(tx: number, ty: number): TownZoneId | null {
  if (tx < 0 || tx >= TOWN_COLS || ty < 0 || ty >= TOWN_ROWS) return null;
  return TOWN_MAP.zoneGrid[ty * TOWN_COLS + tx];
}
