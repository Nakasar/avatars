import { buildingSprite } from './buildings';
import { cyberBuildingSprite } from './cyberbuildings';
import {
  cyberBarback,
  cyberBarcounter,
  cyberBed,
  cyberBrazier,
  cyberCauldron,
  cyberChair,
  cyberCounter,
  cyberDais,
  cyberDesk,
  cyberFloorSlabColors,
  cyberFurnace,
  cyberHearth,
  cyberInteriorWall,
  cyberLongtable,
  cyberMaptable,
  cyberOrrery,
  cyberPlant,
  cyberProp,
  cyberShelf,
  cyberStation,
  cyberStool,
  cyberTable,
  cyberVault,
} from './cyberinteriors';
import {
  anvil,
  barback,
  barcounter,
  barrel,
  bed,
  board,
  books,
  brazier,
  cauldron,
  chair,
  chest,
  counter,
  crates,
  dais,
  desk,
  floorSlabColors,
  furnace,
  hearth,
  interiorWall,
  kanban,
  lectern,
  longtable,
  maptable,
  orrery,
  plant,
  rack,
  shelf,
  stool,
  table,
  vault,
  workbench,
} from './interiors';
import { Ground, TH, TW, type TileMap, type WorldObject } from './map';
import { canvas, disc, ellipse, fillPoly, hash, line, mirror, mixHex, outline, px, rng, shade, tone, type Ctx, type Pt } from './pixel';
import { starwarsBuildingSprite } from './starwarsbuildings';
import {
  starwarsBarback,
  starwarsBarcounter,
  starwarsBed,
  starwarsBrazier,
  starwarsCauldron,
  starwarsChair,
  starwarsCounter,
  starwarsDais,
  starwarsDesk,
  starwarsFloorSlabColors,
  starwarsFurnace,
  starwarsHearth,
  starwarsInteriorWall,
  starwarsLongtable,
  starwarsMaptable,
  starwarsOrrery,
  starwarsPlant,
  starwarsProp,
  starwarsShelf,
  starwarsStation,
  starwarsStool,
  starwarsTable,
  starwarsVault,
} from './starwarsinteriors';
import { getTheme, isCyber, isStarWars } from './theme';

/**
 * Tous les visuels du village, dessinés par programme : tuiles, décor, bâtiments médiévaux-fantastiques,
 * intérieurs et personnages. Aucun fichier image externe : tout est généré au pixel près au chargement.
 */

export interface Sprite {
  img: HTMLCanvasElement;
  /** Pixel du sprite qui coïncide avec le coin haut de l'emprise au sol (`project(o.x, o.y)`). */
  ax: number;
  ay: number;
  /** Variante de nuit (fenêtres et lanternes éclairées), si différente. */
  night?: HTMLCanvasElement;
}

const OUTLINE = '#241714';
const OAK_DARK = '#4d2f1c';
const OAK_MID = '#70472a';
const IRON = '#353842';
const GOLD = '#dfb04b';
const GOLD_HI = '#fce08a';

// ------------------------------------------------------------------ Tuiles du sol

/** Parcourt les pixels d'un losange 32 × 16. */
function diamond(fn: (x: number, y: number) => void) {
  for (let r = 0; r < TH; r++) {
    const w = r < TH / 2 ? 2 * (r + 1) : 2 * (TH - r);
    for (let x = TW / 2 - w; x < TW / 2 + w; x++) fn(x, r);
  }
}

const FLOORS = ['#9e6e42', '#8d5f37', '#ae7d4e', '#94663d'];
const GRASS = ['#5f9946', '#69a34e', '#568f40'];
/** 5 palettes de tapis médiévaux tissés (0 cramoisi, 1 saphir, 2 émeraude, 3 améthyste, 4 ocre-guilde). */
const RUGS: Array<[string, string, string, string]> = [
  ['#963238', '#641e24', '#b34247', GOLD],
  ['#2b4d82', '#1c3259', '#3c68ad', GOLD],
  ['#27736a', '#184d47', '#38968b', GOLD],
  ['#683878', '#42204f', '#874c9c', '#cfd6e6'],
  ['#b56e2c', '#7a4518', '#d48d44', '#8f2e34'],
];

function cyberGroundTile(g: Ground, tint: number, seed: number) {
  const [c, ctx] = canvas(TW, TH);
  const R = rng(seed);
  const concrete = ['#1e2433', '#232a3b', '#1a202e'];
  const cyberFloors = ['#232a3b', '#1d2433', '#262f42', '#1f2533'];
  const cyberRugs: Array<[string, string, string]> = [
    ['#36142e', '#ff2e93', '#ff75b8'],
    ['#10283d', '#00e5ff', '#7af2ff'],
    ['#10332b', '#39ff88', '#8cffba'],
    ['#281845', '#a855f7', '#d4a3ff'],
    ['#382612', '#ffaa2b', '#ffd27a'],
  ];
  const base =
    g === Ground.Floor ? (tint === 4 ? '#222836' : tint === 6 ? '#141a2e' : tint === 7 ? '#d4e8ec' : tint === 8 ? '#182b2a' : tint === 5 ? '#2e2629' : cyberFloors[tint % cyberFloors.length]) :
    g === Ground.Rug ? cyberRugs[tint % cyberRugs.length][0] :
    g === Ground.Mat ? '#122c3d' :
    g === Ground.Grass ? concrete[tint % concrete.length] :
    g === Ground.Path ? '#2b3140' :
    g === Ground.Plaza ? (tint === 5 ? '#1c202b' : '#2d3548') :
    g === Ground.Sand ? '#3d4559' :
    g === Ground.Soil ? '#19242c' : '#121d38';
  diamond((x, y) => px(ctx, x, y, base));

  if (g === Ground.Grass) {
    // Dalles urbaines sombres avec joints métalliques et micro-reflets néon.
    diamond((x, y) => {
      const u = (x + 2 * y) % 16, v = (x - 2 * y + 64) % 16;
      if (u === 0 || v === 0) px(ctx, x, y, '#141824');
      else if (R() < 0.03) px(ctx, x, y, '#2f384f');
      else if (R() < 0.008) px(ctx, x, y, R() < 0.5 ? '#225566' : '#4a2346');
    });
  } else if (g === Ground.Path) {
    // Asphalte humide avec marquage au sol cyan/ambre discret.
    diamond((x, y) => {
      const r = R();
      const mid = Math.abs(x - 16) <= 1 && (y === 7 || y === 8);
      if (mid && seed % 3 === 0) px(ctx, x, y, '#2db8cc');
      else if (r < 0.06) px(ctx, x, y, '#202533');
      else if (r < 0.09) px(ctx, x, y, '#3b4357');
    });
  } else if (g === Ground.Plaza) {
    // Place centrale high-tech (circuits & plaques d'acier brossé).
    const lab = tint === 5;
    diamond((x, y) => {
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      if (u === 0 || v === 0) px(ctx, x, y, lab ? '#131620' : '#1b2233');
      else if (u === 4 && v === 4) px(ctx, x, y, lab ? '#a86420' : '#266d85');
      else if (u === 1 || v === 1) px(ctx, x, y, tone(base, 0.14));
    });
  } else if (g === Ground.Sand) {
    // Quai de béton avec bordure industrielle.
    diamond((x, y) => {
      const u = (x + 2 * y) % 8;
      if (u === 0) px(ctx, x, y, '#2b3242');
      else if (R() < 0.06) px(ctx, x, y, '#4e5870');
    });
  } else if (g === Ground.Soil) {
    // Bacs hydroponiques sombres à canaux UV.
    diamond((x, y) => {
      const s = (x - 2 * y + 64) % 6;
      if (s === 0) px(ctx, x, y, '#224f5e');
      else if (s === 3) px(ctx, x, y, '#111921');
    });
  } else if (g === Ground.Floor && tint === 4) {
    // Damier obsidienne & chrome (Tour de contrôle).
    diamond((x, y) => {
      const a = Math.floor((x + 2 * y) / 16), b = Math.floor((x - 2 * y + 64) / 16);
      const u = (x + 2 * y) % 16, v = (x - 2 * y + 64) % 16;
      const col = (a + b) % 2 === 0 ? '#1b2130' : '#4a556e';
      px(ctx, x, y, u === 0 || v === 0 ? '#0f131f' : col);
    });
  } else if (g === Ground.Floor && tint === 6) {
    // Sol circuit-board bleu nuit à pistes cyan lumineuses (Datacenter / Netrunner).
    diamond((x, y) => {
      const u = (x + 2 * y) % 16, v = (x - 2 * y + 64) % 16;
      if (u === 0 || v === 0) px(ctx, x, y, '#0b1020');
      else if (u === 8 && v === 8) px(ctx, x, y, '#00e5ff');
      else if (u === 8 || v === 8) px(ctx, x, y, '#1d3b5c');
    });
  } else if (g === Ground.Floor && tint === 7) {
    // Carrelage diner rétro-futuriste menthe & blanc (cuisine / ramen).
    diamond((x, y) => {
      const a = Math.floor((x + 2 * y) / 8), b = Math.floor((x - 2 * y + 64) / 8);
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      const col = (a + b) % 2 === 0 ? '#ccebe8' : '#58a8a8';
      px(ctx, x, y, u === 0 || v === 0 ? '#32666b' : col);
    });
  } else if (g === Ground.Floor && tint === 8) {
    // Caillebotis de serre hydroponique sur canaux néon émeraude.
    diamond((x, y) => {
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      if (u === 0 || v === 0) px(ctx, x, y, '#29b86c');
      else px(ctx, x, y, (u + v) % 2 ? '#1e3030' : '#263c3b');
    });
  } else if (g === Ground.Floor && tint === 5) {
    // Carrelage sombre à joints ambre (Cyber-bar / Stratégie).
    diamond((x, y) => {
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      if (u === 0 || v === 0) px(ctx, x, y, '#5e4028');
      else if (u === 1 || v === 1) px(ctx, x, y, '#3e3338');
    });
  } else if (g === Ground.Floor) {
    // Plaques de pont métallique / parquet synthétique sombre.
    diamond((x, y) => {
      const u = (x - 2 * y + 64) % 8, lane = Math.floor((x - 2 * y + 64) / 8);
      if (u === 0) px(ctx, x, y, tone(base, -0.32));
      else if (u === 1) px(ctx, x, y, tone(base, 0.14));
      else if (lane % 2 === 0) px(ctx, x, y, tone(base, 0.05));
    });
  } else if (g === Ground.Rug) {
    // Tapis holographique bordé de néon !
    const [, neon, hi] = cyberRugs[tint % cyberRugs.length];
    diamond((x, y) => {
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      const edge = Math.min(y, TH - 1 - y);
      if (edge < 1) px(ctx, x, y, neon);
      else if (u === 4 && v === 4) px(ctx, x, y, hi);
      else if (u === 0 || v === 0) px(ctx, x, y, tone(neon, -0.45));
    });
  } else if (g === Ground.Mat) {
    // Sas de sortie holographique cyan !
    diamond((x, y) => {
      const edge = Math.min(y, TH - 1 - y);
      if (edge < 1) px(ctx, x, y, '#00e5ff');
      else if (edge === 1) px(ctx, x, y, '#8cf8ff');
      else if ((x + 2 * y) % 4 < 2) px(ctx, x, y, '#1d4c66');
    });
  }
  return c;
}

function starwarsGroundTile(g: Ground, tint: number, seed: number) {
  const [c, ctx] = canvas(TW, TH);
  const R = rng(seed);
  const desert = ['#d6aa6e', '#dfb57a', '#cca064'];
  const swFloors = ['#7b7f87', '#6c727d', '#8c8375', '#767a82'];
  const swRugs: Array<[string, string, string]> = [
    ['#8f3828', '#e86f2c', '#f0c040'],
    ['#1d4d63', '#38d4ff', '#bff6ff'],
    ['#265c55', '#38e882', '#f0c040'],
    ['#6e4c2e', '#f0c040', '#fce6a6'],
    ['#54374f', '#e86f2c', '#f0c040'],
  ];
  const base =
    g === Ground.Floor ? (tint === 4 ? '#2c323d' : tint === 6 ? '#2a334a' : tint === 7 ? '#e6decb' : tint === 8 ? '#c7b897' : tint === 5 ? '#b37a52' : swFloors[tint % swFloors.length]) :
    g === Ground.Rug ? swRugs[tint % swRugs.length][0] :
    g === Ground.Mat ? '#323a47' :
    g === Ground.Grass ? desert[tint % desert.length] :
    g === Ground.Path ? '#b08b63' :
    g === Ground.Plaza ? (tint === 5 ? '#43464d' : '#85847e') :
    g === Ground.Sand ? '#ebd09a' :
    g === Ground.Soil ? '#7a593c' : '#268cb0';
  diamond((x, y) => px(ctx, x, y, base));

  if (g === Ground.Grass) {
    // Dunes & sable de Tatooine balafré par le vent.
    diamond((x, y) => {
      const r = R();
      const wave = (x - 2 * y + 64) % 12;
      if (wave === 0 && r < 0.45) px(ctx, x, y, tone(base, -0.1));
      else if (wave === 1 && r < 0.35) px(ctx, x, y, tone(base, 0.1));
      else if (r < 0.04) px(ctx, x, y, tone(base, -0.15));
      else if (r < 0.07) px(ctx, x, y, tone(base, 0.14));
    });
  } else if (g === Ground.Path) {
    // Piste battue du spatioport avec plaques de duracier usées.
    diamond((x, y) => {
      const r = R();
      const u = (x + 2 * y) % 16;
      if (u === 0 && r < 0.5) px(ctx, x, y, '#876d50');
      else if (r < 0.06) px(ctx, x, y, tone(base, -0.16));
      else if (r < 0.1) px(ctx, x, y, '#cbb08a');
    });
  } else if (g === Ground.Plaza) {
    // Aire d'atterrissage en duracier à dalles octogonales & repères ambre (ou sol d'atelier droïde).
    const workshop = tint === 5;
    diamond((x, y) => {
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      if (u === 0 || v === 0) px(ctx, x, y, workshop ? '#26292e' : '#575854');
      else if (u === 4 && v === 4) px(ctx, x, y, workshop ? '#d9762b' : '#d69738');
      else if (u === 1 || v === 1) px(ctx, x, y, tone(base, 0.14));
      else if (R() < 0.05) px(ctx, x, y, tone(base, -0.1));
    });
  } else if (g === Ground.Sand) {
    // Sable fin d'oasis.
    diamond((x, y) => {
      const r = R();
      if (r < 0.05) px(ctx, x, y, tone(base, -0.1));
      else if (r < 0.1) px(ctx, x, y, tone(base, 0.12));
    });
  } else if (g === Ground.Soil) {
    // Sillons de ferme d'humidité avec fins canaux de condensation bleus.
    diamond((x, y) => {
      const s = (x - 2 * y + 64) % 6;
      if (s === 0) px(ctx, x, y, '#389fc2');
      else if (s === 3) px(ctx, x, y, '#593e28');
    });
  } else if (g === Ground.Floor && tint === 4) {
    // Pont impérial brillant en damier obsidienne & gris acier (Poste de commandement).
    diamond((x, y) => {
      const a = Math.floor((x + 2 * y) / 16), b = Math.floor((x - 2 * y + 64) / 16);
      const u = (x + 2 * y) % 16, v = (x - 2 * y + 64) % 16;
      const col = (a + b) % 2 === 0 ? '#232833' : '#5f6b7d';
      px(ctx, x, y, u === 0 || v === 0 ? '#141820' : col);
    });
  } else if (g === Ground.Floor && tint === 6) {
    // Dallage bleu nuit incrusté d'or du Temple Jedi (Archives Jedi).
    diamond((x, y) => {
      const u = (x + 2 * y) % 16, v = (x - 2 * y + 64) % 16;
      if (u === 0 || v === 0) px(ctx, x, y, '#191f30');
      else if (u === 8 && v === 8) px(ctx, x, y, '#f0c040');
      else if (u === 8 || v === 8) px(ctx, x, y, '#3b4a6e');
    });
  } else if (g === Ground.Floor && tint === 7) {
    // Carrelage crème & bleu céleste de Naboo (Domaine / Cuisine).
    diamond((x, y) => {
      const a = Math.floor((x + 2 * y) / 8), b = Math.floor((x - 2 * y + 64) / 8);
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      const col = (a + b) % 2 === 0 ? '#eee6d4' : '#7ea8c4';
      px(ctx, x, y, u === 0 || v === 0 ? '#6e7f8c' : col);
    });
  } else if (g === Ground.Floor && tint === 8) {
    // Dalles grès & mousse d'oasis (Conservatoire Naboo).
    diamond((x, y) => {
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      if (u === 0 || v === 0) px(ctx, x, y, R() < 0.45 ? '#3d8f62' : '#7a705e');
      else px(ctx, x, y, (u + v) % 2 ? '#cfc0a1' : '#bfa986');
    });
  } else if (g === Ground.Floor && tint === 5) {
    // Grès terracotta de la Cantina.
    diamond((x, y) => {
      const a = Math.floor((x + 2 * y) / 8), b = Math.floor((x - 2 * y + 64) / 8);
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      const col = (a + b) % 2 === 0 ? '#c48a5c' : '#ad7247';
      px(ctx, x, y, u === 0 || v === 0 ? '#734a2d' : col);
    });
  } else if (g === Ground.Floor) {
    // Plaques de pont de vaisseau / duracier brossé.
    diamond((x, y) => {
      const u = (x - 2 * y + 64) % 8, lane = Math.floor((x - 2 * y + 64) / 8);
      if (u === 0) px(ctx, x, y, tone(base, -0.26));
      else if (u === 1) px(ctx, x, y, tone(base, 0.12));
      else if (lane % 2 === 0) px(ctx, x, y, tone(base, 0.04));
    });
  } else if (g === Ground.Rug) {
    // Tapis tissé de la Bordure Extérieure à bordure dorée / holo.
    const [, trim, hi] = swRugs[tint % swRugs.length];
    diamond((x, y) => {
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      const edge = Math.min(y, TH - 1 - y);
      if (edge < 1) px(ctx, x, y, trim);
      else if (u === 4 && v === 4) px(ctx, x, y, hi);
      else if (u === 0 || v === 0) px(ctx, x, y, tone(trim, -0.4));
    });
  } else if (g === Ground.Mat) {
    // Seuil de sas blindé à chevrons ambre & bleu holo.
    diamond((x, y) => {
      const edge = Math.min(y, TH - 1 - y);
      if (edge < 1) px(ctx, x, y, '#f0c040');
      else if (edge === 1) px(ctx, x, y, '#38d4ff');
      else if ((x + 2 * y) % 4 < 2) px(ctx, x, y, '#4a5566');
    });
  }
  return c;
}

function groundTile(g: Ground, tint: number, seed: number) {
  if (isCyber()) return cyberGroundTile(g, tint, seed);
  if (isStarWars()) return starwarsGroundTile(g, tint, seed);
  const [c, ctx] = canvas(TW, TH);
  const R = rng(seed);
  const rugPal = RUGS[tint % RUGS.length];
  const base =
    g === Ground.Floor ? (tint === 4 ? '#cfc4b0' : FLOORS[tint % FLOORS.length]) :
    g === Ground.Rug ? rugPal[0] :
    g === Ground.Mat ? '#7e5a38' :
    g === Ground.Grass ? GRASS[tint] :
    g === Ground.Path ? '#c19a63' :
    g === Ground.Plaza ? (tint === 5 ? '#58534f' : '#a9a091') :
    g === Ground.Sand ? '#dcc48b' :
    g === Ground.Soil ? '#7a4f2f' : '#2d76b8';
  diamond((x, y) => px(ctx, x, y, base));

  if (g === Ground.Grass) {
    diamond((x, y) => {
      const r = R();
      if (r < 0.055) px(ctx, x, y, tone(base, -0.15));
      else if (r < 0.095) px(ctx, x, y, tone(base, 0.13));
      else if (r < 0.105 && y > 1) {
        px(ctx, x, y, tone(base, -0.2));
        px(ctx, x, y - 1, tone(base, 0.16));
      }
    });
  } else if (g === Ground.Path) {
    diamond((x, y) => {
      const r = R();
      const rut = (x - 2 * y + 64) % 16;
      if (rut === 4 || rut === 11) {
        if (R() < 0.35) px(ctx, x, y, tone(base, -0.11));
      }
      if (r < 0.05) px(ctx, x, y, tone(base, -0.19));
      else if (r < 0.085) px(ctx, x, y, tone(base, 0.16));
      else if (r < 0.098 && x > 3 && x < TW - 4 && y > 2 && y < TH - 3) {
        px(ctx, x, y, '#d9cdb3');
        px(ctx, x + 1, y + 1, '#8c6e46');
      }
    });
  } else if (g === Ground.Sand) {
    diamond((x, y) => {
      const r = R();
      if (r < 0.06) px(ctx, x, y, tone(base, -0.14));
      else if (r < 0.11) px(ctx, x, y, tone(base, 0.16));
    });
  } else if (g === Ground.Plaza) {
    // Pavés médiévaux (ou dalles de basalte sombres pour l'intérieur de la forge, tint === 5).
    const forgeStone = tint === 5;
    diamond((x, y) => {
      const u = (x + 2 * y) % 8;
      const lane = Math.floor((x + 2 * y) / 8);
      const v = (x - 2 * y + 64 + (lane % 2) * 4) % 8;
      const cell = hash(`${lane},${Math.floor((x - 2 * y + 64 + (lane % 2) * 4) / 8)},${seed}`) % 5;
      if (u === 0 || v === 0) {
        px(ctx, x, y, forgeStone ? '#332e2b' : R() < 0.08 ? '#617a48' : '#7a7266');
      } else {
        const stone = forgeStone
          ? ['#5f5955', '#524d4a', '#68625d', '#4c4745', '#5a5551'][cell]
          : ['#b3aa99', '#a69d8d', '#beb6a5', '#9d9586', '#b8ad99'][cell];
        if (u === 1 || v === 1) px(ctx, x, y, tone(stone, 0.14));
        else if (u === 7 || v === 7) px(ctx, x, y, tone(stone, -0.14));
        else px(ctx, x, y, stone);
      }
    });
  } else if (g === Ground.Floor && tint === 4) {
    // Dallage noble en damier marbre & ardoise (mairie, vestibules bourgeois).
    diamond((x, y) => {
      const a = Math.floor((x + 2 * y) / 16);
      const b = Math.floor((x - 2 * y + 64) / 16);
      const u = (x + 2 * y) % 16, v = (x - 2 * y + 64) % 16;
      const dark = (a + b) % 2 === 0;
      const col = dark ? '#7e766b' : '#ded4bf';
      if (u === 0 || v === 0) px(ctx, x, y, '#595248');
      else if (u === 1 || v === 1) px(ctx, x, y, tone(col, 0.12));
      else px(ctx, x, y, R() < 0.05 ? tone(col, -0.07) : col);
    });
  } else if (g === Ground.Floor && tint === 5) {
    // Carrelage chaud en terre cuite & pierre crème (office, cuisine, salle de stratégie).
    diamond((x, y) => {
      const a = Math.floor((x + 2 * y) / 8);
      const b = Math.floor((x - 2 * y + 64) / 8);
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      const col = (a + b) % 2 === 0 ? '#c99768' : '#b88254';
      if (u === 0 || v === 0) px(ctx, x, y, '#7d5434');
      else if (u === 1 || v === 1) px(ctx, x, y, tone(col, 0.12));
      else px(ctx, x, y, R() < 0.05 ? tone(col, -0.08) : col);
    });
  } else if (g === Ground.Floor && tint === 6) {
    // Ardoise arcanique bleu nuit incrustée de filets dorés (observatoire, tour d'alchimiste).
    diamond((x, y) => {
      const a = Math.floor((x + 2 * y) / 16);
      const b = Math.floor((x - 2 * y + 64) / 16);
      const u = (x + 2 * y) % 16, v = (x - 2 * y + 64) % 16;
      const col = (a + b) % 2 === 0 ? '#434b6b' : '#3a415e';
      if (u === 0 || v === 0) px(ctx, x, y, '#262b40');
      else if (u === 8 && v === 8) px(ctx, x, y, '#d9b55c');
      else if (u === 1 || v === 1) px(ctx, x, y, tone(col, 0.14));
      else px(ctx, x, y, R() < 0.04 ? '#56608a' : col);
    });
  } else if (g === Ground.Floor && tint === 7) {
    // Carrelage de cuisine bleu faïence & crème en damier (maison du joueur, boulangerie).
    diamond((x, y) => {
      const a = Math.floor((x + 2 * y) / 8);
      const b = Math.floor((x - 2 * y + 64) / 8);
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      const col = (a + b) % 2 === 0 ? '#d8e4f0' : '#8fb3d6';
      if (u === 0 || v === 0) px(ctx, x, y, '#6a87a6');
      else if (u === 1 || v === 1) px(ctx, x, y, tone(col, 0.1));
      else px(ctx, x, y, col);
    });
  } else if (g === Ground.Floor && tint === 8) {
    // Dalles moussues de serre / véranda ensoleillée (herboriste).
    diamond((x, y) => {
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      if (u === 0 || v === 0) px(ctx, x, y, R() < 0.45 ? '#558742' : '#706a5c');
      else {
        const col = (x + y) % 3 === 0 ? '#bab29e' : '#aca490';
        px(ctx, x, y, u === 1 || v === 1 ? tone(col, 0.12) : col);
      }
    });
  } else if (g === Ground.Floor) {
    // Parquet ancien en chêne avec joints décalés et chevilles.
    diamond((x, y) => {
      const u = (x - 2 * y + 64) % 8, lane = Math.floor((x - 2 * y + 64) / 8);
      const plankCol = lane % 2 === 0 ? base : tone(base, -0.05);
      if (u === 0) px(ctx, x, y, tone(plankCol, -0.28));
      else if ((x + 2 * y + lane * 11) % 24 === 0) px(ctx, x, y, tone(plankCol, -0.22));
      else if (u === 1) px(ctx, x, y, tone(plankCol, 0.11));
      else if (R() < 0.04) px(ctx, x, y, tone(plankCol, -0.09));
      else px(ctx, x, y, plankCol);
    });
  } else if (g === Ground.Rug) {
    // Tapis médiéval tissé coloré selon la teinte de la tuile.
    const [, border, accent, trim] = rugPal;
    diamond((x, y) => {
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      const edge = Math.min(y, TH - 1 - y);
      if (edge < 1) px(ctx, x, y, border);
      else if (u === 0 || v === 0) px(ctx, x, y, trim);
      else if ((u === 4 && v === 4) || (u === 3 && v === 4)) px(ctx, x, y, tone(trim, 0.3));
      else if ((u + v) % 4 === 0) px(ctx, x, y, accent);
    });
  } else if (g === Ground.Mat) {
    // Paillasson tissé médiéval à bordure dorée.
    diamond((x, y) => {
      const edge = Math.min(y, TH - 1 - y);
      if (edge < 1) px(ctx, x, y, '#4f331c');
      else if (edge === 1) px(ctx, x, y, GOLD);
      else if ((x + 2 * y) % 4 < 2) px(ctx, x, y, '#a67f4d');
      else if ((x - 2 * y + 64) % 6 === 0) px(ctx, x, y, '#664628');
    });
  } else if (g === Ground.Soil) {
    diamond((x, y) => {
      const s = (x - 2 * y + 64) % 6;
      if (s < 2) px(ctx, x, y, '#5e3a20');
      else if (s === 2) px(ctx, x, y, '#8f603c');
      else if (R() < 0.06) px(ctx, x, y, '#9b6c46');
    });
  }
  return c;
}

/** Fleurs sauvages (médiéval), micro-détails néon (cyberpunk) ou cailloux/touffes du désert (Star Wars). */
function drawDecor(ctx: Ctx, cx: number, cy: number, kind: number, R: () => number) {
  if (isCyber()) {
    if (kind === 5) {
      // Petite grille d'aération au sol.
      px(ctx, cx - 2, cy - 1, '#121622', 5, 3);
      px(ctx, cx - 1, cy, '#354059', 3, 1);
      return;
    }
    const cols = ['#00e5ff', '#ff2e93', '#39ff88', '#ffaa2b'];
    const col = cols[(kind - 1) % cols.length];
    px(ctx, cx - 2, cy, '#161c2b', 4, 2);
    px(ctx, cx - 1, cy - 1, col, 2, 1);
    return;
  }
  if (isStarWars()) {
    if (kind === 5) {
      // Touffe sèche du désert.
      px(ctx, cx - 2, cy, '#8c7648', 1, 1);
      px(ctx, cx - 1, cy - 1, '#a68c56', 1, 2);
      px(ctx, cx, cy - 2, '#bfa56b', 1, 2);
      px(ctx, cx + 1, cy - 1, '#9c8350', 1, 1);
      return;
    }
    // Petits galets de grès ou débris métalliques ensablés.
    const cols = ['#b58555', '#9e7248', '#6d7580', '#cfa26d'];
    const col = cols[(kind - 1) % cols.length];
    px(ctx, cx - 2, cy, '#8c653e', 3, 2);
    px(ctx, cx - 2, cy - 1, col, 2, 1);
    if (R() < 0.35) px(ctx, cx + 2, cy + 1, '#e6c592', 2, 1);
    return;
  }
  if (kind === 5) {
    const d = '#3c7530', m = '#4e8f3b', hi = '#78b853';
    px(ctx, cx - 2, cy, d); px(ctx, cx - 1, cy - 1, m); px(ctx, cx, cy - 2, hi);
    px(ctx, cx + 1, cy - 1, m); px(ctx, cx + 2, cy, d); px(ctx, cx, cy, d);
    return;
  }
  if (kind === 4 && R() < 0.35) {
    px(ctx, cx, cy, '#ede3cc', 1, 2);
    px(ctx, cx - 1, cy - 1, '#c93838', 3, 1);
    px(ctx, cx, cy - 2, '#e34f4f', 1, 1);
    px(ctx, cx - 1, cy - 1, '#fff5dc', 1, 1);
    return;
  }
  const colors = ['#f7f3e6', '#f5ce48', '#e65b78', '#a37ee6'];
  for (let i = 0; i < 3; i++) {
    const x = cx + Math.round((R() - 0.5) * 12), y = cy + Math.round((R() - 0.5) * 5);
    px(ctx, x, y + 1, '#366f2b');
    px(ctx, x + 1, y + 1, '#488836');
    px(ctx, x, y, colors[kind - 1]);
    px(ctx, x - 1, y, colors[kind - 1]);
    px(ctx, x, y - 1, tone(colors[kind - 1], 0.32));
  }
}

/**
 * Sol complet du village ou d'une pièce dans un seul canevas (dessiné une fois). En intérieur,
 * gère les plans non rectangulaires (`Ground.Void`) et ajoute une tranche 3D le long de chaque
 * bord avant exposé (effet diorama).
 */
export function bakeGround(map: TileMap) {
  const width = (map.w + map.h) * (TW / 2);
  const height = (map.w + map.h) * (TH / 2) + (map.outdoor ? 4 : 12);
  const [c, ctx] = canvas(width, height);
  const ox = map.h * (TW / 2);
  const cache = new Map<string, HTMLCanvasElement>();
  const R = rng(99);
  const cyber = isCyber();
  const sw = isStarWars();
  const [slabL, slabR] = map.outdoor
    ? ['', '']
    : cyber
      ? cyberFloorSlabColors()
      : sw
        ? starwarsFloorSlabColors()
        : floorSlabColors(wallTone);
  const thick = 6;
  const isFloor = (x: number, y: number) => map.inside(x, y) && map.ground[map.idx(x, y)] !== Ground.Void;

  for (let y = 0; y < map.h; y++)
    for (let x = 0; x < map.w; x++) {
      const i = map.idx(x, y);
      const g = map.ground[i];
      if (g === Ground.Void) continue;
      const variant = hash(`${x},${y}`) % 4;
      const key = `${getTheme()}:${g}:${map.tint[i]}:${variant}`;
      let t = cache.get(key);
      if (!t) cache.set(key, (t = groundTile(g, map.tint[i], hash(key))));
      const sx = ox + ((x - y) * TW) / 2 - TW / 2, sy = ((x + y) * TH) / 2;
      ctx.drawImage(t, sx, sy);
      if (map.decor[i]) drawDecor(ctx, sx + TW / 2, sy + TH / 2, map.decor[i], R);
      if (!cyber && (g === Ground.Path || g === Ground.Sand || g === Ground.Plaza) && map.outdoor && R() < 0.6) {
        const edgeCol = sw ? '#d6aa6e' : GRASS[map.tint[i]];
        if (map.g(x, y - 1) === Ground.Grass) for (let k = 0; k < 3; k++) px(ctx, sx + 18 + k * 4, sy + 1 + k * 2, edgeCol);
        if (map.g(x - 1, y) === Ground.Grass) for (let k = 0; k < 3; k++) px(ctx, sx + 13 - k * 4, sy + 1 + k * 2, edgeCol);
      }
      if (!map.outdoor) {
        // Tranche 3D du plancher sur chaque bord avant qui donne sur le vide (épouse les formes en L/T/croix).
        const pL: Pt = [sx, sy + TH / 2];
        const pB: Pt = [sx + TW / 2, sy + TH];
        const pR: Pt = [sx + TW, sy + TH / 2];
        if (!isFloor(x, y + 1)) {
          fillPoly(ctx, [pL, pB, [pB[0], pB[1] + thick], [pL[0], pL[1] + thick]], slabL);
          line(ctx, pL[0], pL[1], pB[0], pB[1], cyber ? '#00a8c7' : sw ? '#d4a644' : tone(slabL, 0.25));
          line(ctx, pL[0], pL[1] + thick, pB[0], pB[1] + thick, '#080b12');
        }
        if (!isFloor(x + 1, y)) {
          fillPoly(ctx, [pB, pR, [pR[0], pR[1] + thick], [pB[0], pB[1] + thick]], slabR);
          line(ctx, pB[0], pB[1], pR[0], pR[1], cyber ? '#007a96' : sw ? '#9e782c' : tone(slabR, 0.2));
          line(ctx, pB[0], pB[1] + thick, pR[0], pR[1] + thick, '#080b12');
        }
      }
    }
  return { img: c, ox };
}

/** Tuile d'eau animée : étang médiéval, bassin néon cyberpunk ou oasis/réservoir d'humidité Star Wars. */
export function drawWater(ctx: Ctx, sx: number, sy: number, x: number, y: number, t: number, map: TileMap) {
  const landN = map.g(x, y - 1) !== Ground.Water, landW = map.g(x - 1, y) !== Ground.Water;
  const deep = !landN && !landW && map.g(x + 1, y) === Ground.Water && map.g(x, y + 1) === Ground.Water;
  const cyber = isCyber();
  const sw = isStarWars();
  diamond((u, v) => {
    let c = cyber ? (deep ? '#0e1730' : '#152242') : sw ? (deep ? '#1b7394' : '#2591b5') : deep ? '#276da8' : '#327fc0';
    if ((landN && u >= 16 && v <= (u - 16) / 2 + 2) || (landW && u < 16 && v <= (15 - u) / 2 + 2)) {
      c = cyber ? '#090f22' : sw ? '#15546e' : '#1d5285';
    } else if ((landN && u >= 16 && v <= (u - 16) / 2 + 3) || (landW && u < 16 && v <= (15 - u) / 2 + 3)) {
      c = cyber ? '#279db8' : sw ? '#62cbe0' : '#5ea5db';
    }
    px(ctx, sx + u, sy + v, c);
  });
  const h = hash(`${x}:${y}`);
  const k = Math.floor(t * 2 + (h % 7));
  const R = rng(hash(`${x},${y},${k % 6}`));
  for (let i = 0; i < 2; i++) {
    const u = 8 + Math.floor(R() * 16), v = 4 + Math.floor(R() * 8);
    const col = cyber
      ? (i === 0 ? '#00e5ff' : '#ff2e93')
      : sw
        ? (i === 0 ? '#a8f2ff' : '#58c9e0')
        : i === 0 ? '#93d1f7' : '#6cb4e8';
    px(ctx, sx + u, sy + v, col, 3, 1);
  }
  if (h % 13 === 0 && !landN && !landW) {
    const lx = sx + 14 + (h % 5), ly = sy + 7 + (h % 3);
    if (cyber) {
      // Balise flottante lumineuse sur le bassin.
      ellipse(ctx, lx, ly, 3, 1, '#2a3347');
      px(ctx, lx - 1, ly - 1, h % 26 === 0 ? '#ff2e93' : '#00e5ff', 2, 1);
    } else if (sw) {
      // Sonde collectrice d'humidité flottante sur l'oasis !
      ellipse(ctx, lx, ly, 3, 1, '#586270');
      px(ctx, lx - 1, ly - 1, h % 26 === 0 ? '#f0c040' : '#38d4ff', 2, 1);
    } else {
      ellipse(ctx, lx, ly, 3, 1, '#3f8a42');
      px(ctx, lx - 1, ly, '#67b553', 2, 1);
      if (h % 26 === 0) px(ctx, lx, ly - 1, '#f7b5d0', 2, 1);
    }
  }
}

// ------------------------------------------------------------------ Objets du décor

const sprites = new Map<string, Sprite>();
let wallTone = 0;

/** Teinte des murs de l'intérieur affiché (chaque maison ou salle a son ambiance). */
export function setWallTone(v: number) {
  wallTone = v;
}

/** Vide le cache de sprites (invoqué lors d'un changement de skin). */
export function clearSpriteCache() {
  sprites.clear();
}

export function objectSprite(o: WorldObject, map: TileMap): Sprite {
  const theme = getTheme();
  let key = `${theme}:${o.kind}:${o.variant}:${o.door ?? ''}:${o.side ?? ''}`;
  if (o.kind === 'wall') key += `:${wallTone}`;
  if (o.kind === 'fence') {
    const m = (map.isFence(o.x + 1, o.y) ? 1 : 0) | (map.isFence(o.x - 1, o.y) ? 2 : 0) | (map.isFence(o.x, o.y + 1) ? 4 : 0) | (map.isFence(o.x, o.y - 1) ? 8 : 0);
    key += `:${m}`;
    if (!sprites.has(key)) {
      sprites.set(key, theme === 'cyberpunk' ? cyberFence(m) : theme === 'starwars' ? starwarsFence(m) : fence(m));
    }
    return sprites.get(key)!;
  }
  let s = sprites.get(key);
  if (s) return s;

  if (theme === 'starwars') {
    switch (o.kind) {
      case 'tree': s = starwarsTree(o.variant, false); break;
      case 'apple': s = starwarsTree(o.variant, true); break;
      case 'pine': s = starwarsPine(o.variant); break;
      case 'bush': s = starwarsBush(o.variant); break;
      case 'rock': s = starwarsRock(o.variant); break;
      case 'house': s = starwarsBuildingSprite('house', o.variant, o.door ?? 'y'); break;
      case 'forge': s = starwarsBuildingSprite('forge', o.variant, o.door ?? 'x'); break;
      case 'library': s = starwarsBuildingSprite('library', o.variant, o.door ?? 'y'); break;
      case 'townhall': s = starwarsBuildingSprite('townhall', o.variant, o.door ?? 'x'); break;
      case 'warehouse': s = starwarsBuildingSprite('warehouse', o.variant, o.door ?? 'x'); break;
      case 'workspace': s = starwarsBuildingSprite('workspace', o.variant, o.door ?? 'x'); break;
      case 'home': s = starwarsBuildingSprite('home', o.variant, o.door ?? 'y'); break;
      case 'mailbox': s = starwarsMailbox(o.variant); break;
      case 'well': s = starwarsFountain(); break;
      case 'stall': s = starwarsStall(o.variant); break;
      case 'lamp': s = starwarsLamp(); break;
      case 'crop': s = starwarsCrop(o.variant); break;
      case 'bench': s = starwarsBench(); break;
      case 'sign': s = starwarsSign(); break;
      case 'wall': s = starwarsInteriorWall(o.side ?? 'x', o.variant, wallTone); break;
      case 'shelf': s = starwarsShelf(o.variant); break;
      case 'hearth': s = starwarsHearth(); break;
      case 'counter': s = starwarsCounter(); break;
      case 'desk': s = starwarsDesk(o.variant); break;
      case 'bed': s = starwarsBed(o.variant); break;
      case 'table': s = starwarsTable(o.variant); break;
      case 'plant': s = starwarsPlant(o.variant); break;
      case 'furnace': s = starwarsFurnace(o.variant); break;
      case 'anvil': s = starwarsProp('anvil', o.variant); break;
      case 'rack': s = starwarsProp('rack', o.variant); break;
      case 'orrery': s = starwarsOrrery(); break;
      case 'maptable': s = starwarsMaptable(); break;
      case 'dais': s = starwarsDais(); break;
      case 'barrel': s = starwarsProp('barrel', o.variant); break;
      case 'chest': s = starwarsProp('chest', o.variant); break;
      case 'chair': s = starwarsChair(o.variant); break;
      case 'brazier': s = starwarsBrazier(o.variant); break;
      case 'cauldron': s = starwarsCauldron(o.variant); break;
      case 'books': s = starwarsProp('books', o.variant); break;
      case 'barback': s = starwarsBarback(o.variant); break;
      case 'vault': s = starwarsVault(); break;
      case 'stool': s = starwarsStool(o.variant); break;
      case 'longtable': s = starwarsLongtable(o.variant); break;
      case 'barcounter': s = starwarsBarcounter(o.variant); break;
      case 'board': s = starwarsStation('board', o.variant); break;
      case 'crates': s = starwarsStation('crates', o.variant); break;
      case 'kanban': s = starwarsStation('kanban', o.variant); break;
      case 'workbench': s = starwarsStation('workbench', o.variant); break;
      case 'lectern': s = starwarsStation('lectern', o.variant); break;
    }
    sprites.set(key, s!);
    return s!;
  }

  if (theme === 'cyberpunk') {
    switch (o.kind) {
      case 'tree': s = cyberTree(o.variant, false); break;
      case 'apple': s = cyberTree(o.variant, true); break;
      case 'pine': s = cyberPine(o.variant); break;
      case 'bush': s = cyberBush(o.variant); break;
      case 'rock': s = cyberRock(o.variant); break;
      case 'house': s = cyberBuildingSprite('house', o.variant, o.door ?? 'y'); break;
      case 'forge': s = cyberBuildingSprite('forge', o.variant, o.door ?? 'x'); break;
      case 'library': s = cyberBuildingSprite('library', o.variant, o.door ?? 'y'); break;
      case 'townhall': s = cyberBuildingSprite('townhall', o.variant, o.door ?? 'x'); break;
      case 'warehouse': s = cyberBuildingSprite('warehouse', o.variant, o.door ?? 'x'); break;
      case 'workspace': s = cyberBuildingSprite('workspace', o.variant, o.door ?? 'x'); break;
      case 'home': s = cyberBuildingSprite('home', o.variant, o.door ?? 'y'); break;
      case 'mailbox': s = cyberMailbox(o.variant); break;
      case 'well': s = cyberFountain(); break;
      case 'stall': s = cyberStall(o.variant); break;
      case 'lamp': s = cyberLamp(); break;
      case 'crop': s = cyberCrop(o.variant); break;
      case 'bench': s = cyberBench(); break;
      case 'sign': s = cyberSign(); break;
      case 'wall': s = cyberInteriorWall(o.side ?? 'x', o.variant, wallTone); break;
      case 'shelf': s = cyberShelf(o.variant); break;
      case 'hearth': s = cyberHearth(); break;
      case 'counter': s = cyberCounter(); break;
      case 'desk': s = cyberDesk(o.variant); break;
      case 'bed': s = cyberBed(o.variant); break;
      case 'table': s = cyberTable(o.variant); break;
      case 'plant': s = cyberPlant(o.variant); break;
      case 'furnace': s = cyberFurnace(o.variant); break;
      case 'anvil': s = cyberProp('anvil', o.variant); break;
      case 'rack': s = cyberProp('rack', o.variant); break;
      case 'orrery': s = cyberOrrery(); break;
      case 'maptable': s = cyberMaptable(); break;
      case 'dais': s = cyberDais(); break;
      case 'barrel': s = cyberProp('barrel', o.variant); break;
      case 'chest': s = cyberProp('chest', o.variant); break;
      case 'chair': s = cyberChair(o.variant); break;
      case 'brazier': s = cyberBrazier(o.variant); break;
      case 'cauldron': s = cyberCauldron(o.variant); break;
      case 'books': s = cyberProp('books', o.variant); break;
      case 'barback': s = cyberBarback(o.variant); break;
      case 'vault': s = cyberVault(); break;
      case 'stool': s = cyberStool(o.variant); break;
      case 'longtable': s = cyberLongtable(o.variant); break;
      case 'barcounter': s = cyberBarcounter(o.variant); break;
      case 'board': s = cyberStation('board', o.variant); break;
      case 'crates': s = cyberStation('crates', o.variant); break;
      case 'kanban': s = cyberStation('kanban', o.variant); break;
      case 'workbench': s = cyberStation('workbench', o.variant); break;
      case 'lectern': s = cyberStation('lectern', o.variant); break;
    }
    sprites.set(key, s!);
    return s!;
  }

  switch (o.kind) {
    case 'tree': s = tree(o.variant, false); break;
    case 'apple': s = tree(o.variant, true); break;
    case 'pine': s = pine(o.variant); break;
    case 'bush': s = bush(o.variant); break;
    case 'rock': s = rock(o.variant); break;
    case 'house': s = buildingSprite('house', o.variant, o.door ?? 'y'); break;
    case 'forge': s = buildingSprite('forge', o.variant, o.door ?? 'x'); break;
    case 'library': s = buildingSprite('library', o.variant, o.door ?? 'y'); break;
    case 'townhall': s = buildingSprite('townhall', o.variant, o.door ?? 'x'); break;
    case 'warehouse': s = buildingSprite('warehouse', o.variant, o.door ?? 'x'); break;
    case 'workspace': s = buildingSprite('workspace', o.variant, o.door ?? 'x'); break;
    case 'home': s = buildingSprite('home', o.variant, o.door ?? 'y'); break;
    case 'mailbox': s = mailbox(o.variant); break;
    case 'well': s = well(); break;
    case 'stall': s = stall(o.variant); break;
    case 'lamp': s = lamp(); break;
    case 'crop': s = crop(o.variant); break;
    case 'bench': s = bench(); break;
    case 'sign': s = sign(); break;
    // Intérieurs et postes de ressources
    case 'wall': s = interiorWall(o.side ?? 'x', o.variant, wallTone); break;
    case 'shelf': s = shelf(o.variant); break;
    case 'hearth': s = hearth(); break;
    case 'counter': s = counter(); break;
    case 'desk': s = desk(o.variant); break;
    case 'bed': s = bed(o.variant); break;
    case 'table': s = table(o.variant); break;
    case 'plant': s = plant(o.variant); break;
    case 'furnace': s = furnace(o.variant); break;
    case 'anvil': s = anvil(); break;
    case 'rack': s = rack(o.variant); break;
    case 'orrery': s = orrery(); break;
    case 'maptable': s = maptable(); break;
    case 'dais': s = dais(); break;
    case 'barrel': s = barrel(o.variant); break;
    case 'chest': s = chest(o.variant); break;
    case 'chair': s = chair(o.variant); break;
    case 'brazier': s = brazier(o.variant); break;
    case 'cauldron': s = cauldron(o.variant); break;
    case 'books': s = books(o.variant); break;
    case 'barback': s = barback(o.variant); break;
    case 'vault': s = vault(); break;
    case 'stool': s = stool(o.variant); break;
    case 'longtable': s = longtable(o.variant); break;
    case 'barcounter': s = barcounter(o.variant); break;
    case 'board': s = board(o.variant); break;
    case 'crates': s = crates(o.variant); break;
    case 'kanban': s = kanban(o.variant); break;
    case 'workbench': s = workbench(o.variant); break;
    case 'lectern': s = lectern(o.variant); break;
  }
  sprites.set(key, s!);
  return s!;
}

// ------------------------------------------------------------------ Accessoires extérieurs Cyberpunk

function cyberTree(variant: number, fruits: boolean): Sprite {
  const [c, ctx] = canvas(38, 52);
  const cx = 19, base = 44;
  shadowAt(ctx, cx, base, 11, 5);
  // Jardinière hexagonale métallique + liseré néon.
  px(ctx, cx - 7, base - 6, '#2a3347', 14, 6);
  px(ctx, cx - 7, base - 5, fruits ? '#39ff88' : variant % 2 ? '#ff2e93' : '#00e5ff', 14, 1);
  px(ctx, cx - 2, base - 20, '#3a4257', 4, 14);
  px(ctx, cx, base - 20, '#222838', 2, 14);
  // Feuillage cyber-sakura (rose néon, cyan bio ou émeraude lumineux).
  const pals = [
    ['#155e63', '#1ea3a3', '#6df2eb'],
    ['#6e1c52', '#c7388a', '#ff85cb'],
    ['#1d5e48', '#2eb872', '#7ef5b4'],
  ];
  const [dark, mid, hi] = fruits ? pals[2] : pals[variant % pals.length];
  disc(ctx, cx, base - 27, 12, dark);
  disc(ctx, cx - 6, base - 24, 8, dark);
  disc(ctx, cx + 6, base - 24, 8, dark);
  disc(ctx, cx - 2, base - 29, 10, mid);
  disc(ctx, cx + 4, base - 27, 7, mid);
  disc(ctx, cx - 3, base - 33, 6, hi);
  if (fruits) {
    for (const [dx, dy] of [[-5, -24], [3, -29], [6, -22], [-1, -21]] as const) {
      px(ctx, cx + dx, base + dy, '#ffaa2b', 2, 2);
      px(ctx, cx + dx, base + dy, '#fff099', 1, 1);
    }
  }
  outline(c, '#0a0d16');
  return { img: c, ax: cx, ay: base };
}

function cyberPine(variant: number): Sprite {
  const [c, ctx] = canvas(32, 54);
  const cx = 16, base = 46;
  const neon = variant % 2 ? '#00e5ff' : '#a855f7';
  shadowAt(ctx, cx, base, 9, 4);
  px(ctx, cx - 5, base - 6, '#2a3347', 10, 6);
  px(ctx, cx - 2, base - 42, '#3d4863', 4, 36);
  // Anneaux / ailettes holographiques en cône.
  for (let i = 0; i < 4; i++) {
    const w = 11 - i * 2, y = base - 12 - i * 8;
    fillPoly(ctx, [[cx - w, y], [cx + w, y], [cx, y - 9]], '#1d2d42');
    line(ctx, cx - w, y, cx + w, y, neon);
  }
  px(ctx, cx - 1, base - 46, '#ff2e93', 2, 3);
  outline(c, '#0a0d16');
  return { img: c, ax: cx, ay: base };
}

function cyberBush(variant: number): Sprite {
  const [c, ctx] = canvas(26, 24);
  const cx = 13, base = 18;
  shadowAt(ctx, cx, base, 8, 3);
  px(ctx, cx - 7, base - 5, '#2a3347', 14, 5);
  px(ctx, cx - 7, base - 4, variant % 2 ? '#ff2e93' : '#00e5ff', 14, 1);
  disc(ctx, cx, base - 8, 6, '#1c6e59');
  disc(ctx, cx - 3, base - 9, 4, '#39ff88');
  px(ctx, cx + 2, base - 10, variant % 2 ? '#ff85cb' : '#7af2ff', 2, 2);
  outline(c, '#0a0d16');
  return { img: c, ax: cx, ay: base };
}

function cyberRock(variant: number): Sprite {
  const [c, ctx] = canvas(26, 24);
  const cx = 13, base = 18;
  shadowAt(ctx, cx, base, 8, 3);
  // Boîtier transformateur électrique urbain avec voyants LED.
  px(ctx, cx - 7, base - 11, '#323c52', 14, 11);
  px(ctx, cx - 6, base - 10, '#465470', 12, 3);
  px(ctx, cx - 5, base - 5, '#181d2b', 10, 4);
  px(ctx, cx - 4, base - 4, variant % 2 ? '#ffaa2b' : '#00e5ff', 2, 2);
  px(ctx, cx, base - 4, '#39ff88', 2, 2);
  outline(c, '#0a0d16');
  return { img: c, ax: cx, ay: base };
}

function cyberFountain(): Sprite {
  // Monolithe & fontaine holographique au centre de la place !
  const [c, ctx] = canvas(60, 62);
  const cx = 30, base = 52;
  shadowAt(ctx, cx, base, 22, 10);
  ellipse(ctx, cx, base - 2, 21, 10, '#2a3347');
  ellipse(ctx, cx, base - 5, 19, 9, '#3e4c69');
  ellipse(ctx, cx, base - 6, 15, 7, '#0f2842');
  ellipse(ctx, cx, base - 6, 11, 5, '#00e5ff');
  // Pilier central + hologramme flottant cyan/rose.
  px(ctx, cx - 5, base - 22, '#222b3d', 10, 16);
  px(ctx, cx - 4, base - 20, '#00e5ff', 8, 2);
  fillPoly(ctx, [[cx, base - 48], [cx + 9, base - 34], [cx, base - 22], [cx - 9, base - 34]], '#00e5ff');
  fillPoly(ctx, [[cx, base - 44], [cx + 5, base - 34], [cx, base - 26], [cx - 5, base - 34]], '#b8fbff');
  ellipse(ctx, cx, base - 34, 14, 4, '#ff2e93');
  outline(c, '#0a0d16');
  return { img: c, ax: cx, ay: base };
}

function cyberStall(variant: number): Sprite {
  // Kiosque street-food ramen / cyber-tech néon !
  const [c, ctx] = canvas(58, 48);
  const ox = 20, oy = 30;
  const neon = ['#ff2e93', '#00e5ff', '#ffaa2b', '#39ff88'][variant % 4];
  shadowAt(ctx, ox + 9, oy + 10, 22, 9);
  fillPoly(ctx, [[ox - 12, oy + 4], [ox + 20, oy + 20], [ox + 34, oy + 12], [ox + 2, oy - 4]], '#262f42');
  fillPoly(ctx, [[ox - 12, oy - 4], [ox + 20, oy + 12], [ox + 20, oy + 20], [ox - 12, oy + 4]], '#1e2536');
  line(ctx, ox - 10, oy + 1, ox + 18, oy + 15, neon);
  // Poteaux & auvent lumineux.
  px(ctx, ox - 11, oy - 22, '#5a6885', 2, 20);
  px(ctx, ox + 19, oy - 6, '#5a6885', 2, 20);
  px(ctx, ox + 32, oy - 13, '#46526b', 2, 20);
  fillPoly(ctx, [[ox - 14, oy - 22], [ox + 22, oy - 4], [ox + 35, oy - 12], [ox - 1, oy - 29]], '#161b29');
  line(ctx, ox - 14, oy - 22, ox + 22, oy - 4, neon);
  line(ctx, ox - 13, oy - 23, ox + 23, oy - 5, '#ffffff');
  // Bols / gadgets lumineux sur le comptoir.
  for (let k = 0; k < 4; k++) {
    px(ctx, ox - 4 + k * 7, oy + k * 3, k % 2 ? '#00e5ff' : '#ffaa2b', 4, 3);
  }
  outline(c, '#0a0d16');
  return { img: c, ax: ox, ay: oy };
}

function cyberLamp(): Sprite {
  const [c, ctx] = canvas(22, 46);
  const cx = 11, base = 39;
  shadowAt(ctx, cx, base, 6, 3);
  px(ctx, cx - 2, base - 4, '#2a3347', 4, 4);
  px(ctx, cx - 1, base - 34, '#4e5d7a', 2, 30);
  px(ctx, cx - 1, base - 34, '#7082a3', 8, 2);
  px(ctx, cx + 4, base - 32, '#00e5ff', 4, 7);
  px(ctx, cx + 5, base - 31, '#ffffff', 2, 5);
  outline(c, '#0a0d16');
  return { img: c, ax: cx, ay: base };
}

function cyberFence(mask: number): Sprite {
  const [c, ctx] = canvas(34, 28);
  const cx = 17, base = 21;
  px(ctx, cx - 2, base - 12, '#3a4661', 4, 12);
  px(ctx, cx - 1, base - 13, '#00e5ff', 2, 2);
  const rail = (dx: number, dy: number) => {
    line(ctx, cx, base - 9, cx + dx, base - 9 + dy, '#00e5ff');
    line(ctx, cx, base - 5, cx + dx, base - 5 + dy, '#ffaa2b');
  };
  if (mask & 1) rail(16, 8);
  if (mask & 2) rail(-16, -8);
  if (mask & 4) rail(-16, 8);
  if (mask & 8) rail(16, -8);
  outline(c, '#0a0d16');
  return { img: c, ax: cx, ay: base };
}

function cyberCrop(variant: number): Sprite {
  const [c, ctx] = canvas(24, 24);
  const cx = 12, base = 18;
  const col = ['#39ff88', '#00e5ff', '#ff2e93'][variant % 3];
  px(ctx, cx - 6, base - 5, '#263345', 12, 5);
  for (const dx of [-4, 0, 4]) {
    px(ctx, cx + dx - 1, base - 13, '#1a3845', 3, 8);
    px(ctx, cx + dx, base - 12, col, 1, 6);
  }
  outline(c, '#0a0d16');
  return { img: c, ax: cx, ay: base };
}

function cyberBench(): Sprite {
  const [c, ctx] = canvas(28, 22);
  const cx = 14, base = 16;
  shadowAt(ctx, cx, base, 9, 4);
  px(ctx, cx - 8, base - 7, '#323d54', 16, 5);
  px(ctx, cx - 8, base - 7, '#00e5ff', 16, 1);
  px(ctx, cx - 7, base - 2, '#5a6885', 2, 3);
  px(ctx, cx + 5, base - 2, '#5a6885', 2, 3);
  outline(c, '#0a0d16');
  return { img: c, ax: cx, ay: base };
}

function cyberSign(): Sprite {
  const [c, ctx] = canvas(26, 36);
  const cx = 13, base = 30;
  shadowAt(ctx, cx, base, 6, 3);
  px(ctx, cx - 1, base - 18, '#4e5d7a', 2, 18);
  px(ctx, cx - 8, base - 28, '#102438', 16, 11);
  px(ctx, cx - 8, base - 28, '#00e5ff', 16, 1);
  px(ctx, cx - 8, base - 18, '#00e5ff', 16, 1);
  px(ctx, cx - 6, base - 25, '#8cf8ff', 10, 2);
  px(ctx, cx - 6, base - 21, '#ff2e93', 7, 2);
  outline(c, '#0a0d16');
  return { img: c, ax: cx, ay: base };
}

function cyberMailbox(variant: number): Sprite {
  // Terminal de messagerie holographique !
  const [c, ctx] = canvas(26, 38);
  const cx = 13, base = 32;
  const unread = variant > 0;
  shadowAt(ctx, cx, base, 7, 3);
  px(ctx, cx - 4, base - 6, '#2a3347', 8, 6);
  px(ctx, cx - 3, base - 24, '#36435e', 6, 18);
  px(ctx, cx - 2, base - 22, unread ? '#ffaa2b' : '#00e5ff', 4, 8);
  if (unread) {
    px(ctx, cx - 4, base - 31, '#ff2e93', 8, 5);
    px(ctx, cx - 2, base - 29, '#ffffff', 4, 1);
  }
  outline(c, '#0a0d16');
  return { img: c, ax: cx, ay: base };
}

// ------------------------------------------------------------------ Accessoires extérieurs Star Wars

function starwarsTree(variant: number, fruits: boolean): Sprite {
  // Palmier d'oasis / arbre de Batuu (et fruitier Meiloorun si `fruits`).
  const [c, ctx] = canvas(38, 52);
  const cx = 19, base = 44;
  shadowAt(ctx, cx, base, 11, 5);
  // Vasque en pierre sable cerclée de bronze.
  px(ctx, cx - 7, base - 5, '#b88f63', 14, 5);
  px(ctx, cx - 7, base - 4, '#d9b584', 14, 1);
  // Tronc de palmier annelé légèrement courbé.
  const lean = variant % 2 ? 1 : -1;
  for (let i = 0; i < 18; i++) {
    const tx = cx - 2 + Math.round((i / 18) * lean * 2);
    const col = i % 3 === 0 ? '#785638' : '#9c734c';
    px(ctx, tx, base - 6 - i, col, 4, 1);
    px(ctx, tx, base - 6 - i, tone(col, 0.14), 1, 1);
  }
  const topX = cx + lean * 2, topY = base - 25;
  // Palmes rayonnantes en éventail !
  const dark = '#2a6343', mid = '#3f8a59', hi = '#73bd74';
  fillPoly(ctx, [[topX, topY], [topX - 15, topY + 2], [topX - 10, topY - 4]], dark);
  fillPoly(ctx, [[topX, topY], [topX + 15, topY + 2], [topX + 10, topY - 4]], dark);
  fillPoly(ctx, [[topX, topY], [topX - 13, topY - 8], [topX - 4, topY - 10]], mid);
  fillPoly(ctx, [[topX, topY], [topX + 13, topY - 8], [topX + 4, topY - 10]], mid);
  fillPoly(ctx, [[topX, topY - 2], [topX - 7, topY - 13], [topX + 1, topY - 11]], hi);
  fillPoly(ctx, [[topX, topY - 2], [topX + 8, topY - 12], [topX + 1, topY - 10]], hi);
  fillPoly(ctx, [[topX, topY], [topX - 8, topY + 7], [topX - 2, topY + 3]], mid);
  fillPoly(ctx, [[topX, topY], [topX + 8, topY + 7], [topX + 2, topY + 3]], mid);
  if (fruits) {
    // Fruits Meiloorun dorés/orangés sous les palmes !
    for (const [dx, dy] of [[-4, 1], [3, 1], [-1, 3], [5, -1]] as const) {
      px(ctx, topX + dx, topY + dy, '#e86f2c', 2, 2);
      px(ctx, topX + dx, topY + dy, '#ffe280', 1, 1);
    }
  }
  outline(c, '#1d1612');
  return { img: c, ax: cx, ay: base };
}

function starwarsPine(variant: number): Sprite {
  // Emblématique vaporateur d'humidité GX-8 de Tatooine !
  const [c, ctx] = canvas(32, 54);
  const cx = 16, base = 46;
  shadowAt(ctx, cx, base, 9, 4);
  // Socle métallique + jambes stabilisatrices.
  px(ctx, cx - 6, base - 6, '#586270', 12, 6);
  px(ctx, cx - 5, base - 10, '#788496', 10, 4);
  // Mât central en duracier brossé.
  px(ctx, cx - 2, base - 42, '#9ba6b5', 4, 32);
  px(ctx, cx, base - 42, '#dce3ec', 1, 32);
  // Ailettes de condensation et capteurs latéraux !
  for (const [y, w] of [[base - 17, 7], [base - 25, 8], [base - 33, 6], [base - 39, 4]] as const) {
    px(ctx, cx - w, y, '#464f5e', w * 2, 2);
    px(ctx, cx - w + 1, y, '#b5c0cf', w * 2 - 2, 1);
  }
  // Voyant d'état lumineux + antenne sommitale.
  px(ctx, cx - 1, base - 29, variant % 2 ? '#38d4ff' : '#f0c040', 2, 2);
  px(ctx, cx, base - 48, '#b5c0cf', 1, 6);
  px(ctx, cx - 1, base - 49, '#38d4ff', 3, 2);
  outline(c, '#1d1612');
  return { img: c, ax: cx, ay: base };
}

function starwarsBush(variant: number): Sprite {
  // Agave / succulente du désert en rocaille de grès.
  const [c, ctx] = canvas(26, 24);
  const cx = 13, base = 18;
  shadowAt(ctx, cx, base, 8, 3);
  ellipse(ctx, cx, base - 2, 7, 3, '#b58d5e');
  fillPoly(ctx, [[cx, base - 3], [cx - 8, base - 9], [cx - 2, base - 6]], '#3a7a5c');
  fillPoly(ctx, [[cx, base - 3], [cx + 8, base - 9], [cx + 2, base - 6]], '#3a7a5c');
  fillPoly(ctx, [[cx - 2, base - 4], [cx, base - 13], [cx + 2, base - 4]], '#5ba87f');
  px(ctx, cx - 1, base - 13, variant % 2 ? '#e86f2c' : '#f0c040', 2, 2);
  outline(c, '#1d1612');
  return { img: c, ax: cx, ay: base };
}

function starwarsRock(variant: number): Sprite {
  // Rocher de grès rougeâtre de Tatooine (ou caisse cargo ensablée).
  const [c, ctx] = canvas(26, 24);
  const cx = 13, base = 18;
  shadowAt(ctx, cx, base, 8, 3);
  if (variant % 2 === 1) {
    px(ctx, cx - 7, base - 10, '#5a6370', 14, 10);
    px(ctx, cx - 6, base - 9, '#8591a3', 12, 3);
    px(ctx, cx - 5, base - 5, '#e86f2c', 10, 2);
    px(ctx, cx - 2, base - 6, '#38d4ff', 3, 2);
  } else {
    fillPoly(ctx, [[cx - 8, base], [cx - 6, base - 9], [cx + 1, base - 12], [cx + 7, base - 7], [cx + 8, base]], '#b88354');
    fillPoly(ctx, [[cx - 6, base - 9], [cx + 1, base - 12], [cx + 2, base - 4], [cx - 5, base - 3]], '#d6a370');
    px(ctx, cx - 2, base - 10, '#ebd09a', 3, 2);
  }
  outline(c, '#1d1612');
  return { img: c, ax: cx, ay: base };
}

function starwarsFountain(): Sprite {
  // Fontaine d'oasis & Holoprojecteur Galactique au centre de la place !
  const [c, ctx] = canvas(60, 62);
  const cx = 30, base = 52;
  shadowAt(ctx, cx, base, 22, 10);
  ellipse(ctx, cx, base - 2, 21, 10, '#b58d5e');
  ellipse(ctx, cx, base - 5, 19, 9, '#d9b88c');
  ellipse(ctx, cx, base - 6, 15, 7, '#1d7599');
  ellipse(ctx, cx, base - 6, 11, 5, '#38d4ff');
  // Socle projecteur + planète / station holographique flottante !
  px(ctx, cx - 5, base - 21, '#464f5e', 10, 15);
  px(ctx, cx - 4, base - 19, '#f0c040', 8, 2);
  ellipse(ctx, cx, base - 34, 15, 5, '#f0c040');
  disc(ctx, cx, base - 35, 9, '#38d4ff');
  disc(ctx, cx - 2, base - 37, 4, '#bff6ff');
  disc(ctx, cx + 3, base - 37, 2, '#136085');
  line(ctx, cx - 9, base - 34, cx + 9, base - 34, '#136085');
  outline(c, '#1d1612');
  return { img: c, ax: cx, ay: base };
}

function starwarsStall(variant: number): Sprite {
  // Échoppe du bazar de Mos Espa (toile colorée + pièces droïdes & lait bleu !).
  const [c, ctx] = canvas(58, 48);
  const ox = 20, oy = 30;
  const canopy = ['#c4452b', '#2c7d78', '#cf842b', '#7d466b'][variant % 4];
  shadowAt(ctx, ox + 9, oy + 10, 22, 9);
  fillPoly(ctx, [[ox - 12, oy + 4], [ox + 20, oy + 20], [ox + 34, oy + 12], [ox + 2, oy - 4]], '#cfa778');
  fillPoly(ctx, [[ox - 12, oy - 4], [ox + 20, oy + 12], [ox + 20, oy + 20], [ox - 12, oy + 4]], '#b3895b');
  // Poteaux métalliques & toile tendue rayée.
  px(ctx, ox - 11, oy - 22, '#6d7787', 2, 20);
  px(ctx, ox + 19, oy - 6, '#6d7787', 2, 20);
  px(ctx, ox + 32, oy - 13, '#525b69', 2, 20);
  fillPoly(ctx, [[ox - 14, oy - 22], [ox + 22, oy - 4], [ox + 35, oy - 12], [ox - 1, oy - 29]], canopy);
  line(ctx, ox - 14, oy - 22, ox + 22, oy - 4, '#f0d8a8');
  line(ctx, ox - 8, oy - 25, ox + 28, oy - 7, '#f0d8a8');
  // Marchandises : pichets de lait bleu, épices ambre & pièces droïdes.
  for (let k = 0; k < 4; k++) {
    px(ctx, ox - 4 + k * 7, oy + k * 3, k % 2 ? '#38d4ff' : '#f0c040', 4, 3);
  }
  outline(c, '#1d1612');
  return { img: c, ax: ox, ay: oy };
}

function starwarsLamp(): Sprite {
  // Balise lumineuse de spatioport Batuu.
  const [c, ctx] = canvas(22, 46);
  const cx = 11, base = 39;
  shadowAt(ctx, cx, base, 6, 3);
  px(ctx, cx - 3, base - 5, '#586270', 6, 5);
  px(ctx, cx - 1, base - 34, '#7d8899', 2, 29);
  px(ctx, cx - 1, base - 34, '#a6b1c2', 7, 2);
  px(ctx, cx + 3, base - 32, '#f0c040', 5, 7);
  px(ctx, cx + 4, base - 31, '#fff5cc', 3, 5);
  outline(c, '#1d1612');
  return { img: c, ax: cx, ay: base };
}

function starwarsFence(mask: number): Sprite {
  // Barrière périmétrique de spatioport (pylônes duracier + barre énergétique).
  const [c, ctx] = canvas(34, 28);
  const cx = 17, base = 21;
  px(ctx, cx - 2, base - 12, '#5c6675', 4, 12);
  px(ctx, cx - 1, base - 13, '#f0c040', 2, 2);
  const rail = (dx: number, dy: number) => {
    line(ctx, cx, base - 9, cx + dx, base - 9 + dy, '#38d4ff');
    line(ctx, cx, base - 5, cx + dx, base - 5 + dy, '#d49a3a');
  };
  if (mask & 1) rail(16, 8);
  if (mask & 2) rail(-16, -8);
  if (mask & 4) rail(-16, 8);
  if (mask & 8) rail(16, -8);
  outline(c, '#1d1612');
  return { img: c, ax: cx, ay: base };
}

function starwarsCrop(variant: number): Sprite {
  // Dômes hydroponiques de ferme d'humidité.
  const [c, ctx] = canvas(24, 24);
  const cx = 12, base = 18;
  const col = ['#5eb86c', '#38d4ff', '#f0c040'][variant % 3];
  px(ctx, cx - 6, base - 5, '#786652', 12, 5);
  for (const dx of [-4, 0, 4]) {
    px(ctx, cx + dx - 1, base - 11, '#3b5c4d', 3, 6);
    px(ctx, cx + dx, base - 10, col, 1, 4);
  }
  outline(c, '#1d1612');
  return { img: c, ax: cx, ay: base };
}

function starwarsBench(): Sprite {
  const [c, ctx] = canvas(28, 22);
  const cx = 14, base = 16;
  shadowAt(ctx, cx, base, 9, 4);
  px(ctx, cx - 8, base - 7, '#b58d5e', 16, 5);
  px(ctx, cx - 8, base - 7, '#e3c79b', 16, 1);
  px(ctx, cx - 7, base - 2, '#586270', 2, 3);
  px(ctx, cx + 5, base - 2, '#586270', 2, 3);
  outline(c, '#1d1612');
  return { img: c, ax: cx, ay: base };
}

function starwarsSign(): Sprite {
  // Borne directionnelle Aurebesh lumineuse.
  const [c, ctx] = canvas(26, 36);
  const cx = 13, base = 30;
  shadowAt(ctx, cx, base, 6, 3);
  px(ctx, cx - 1, base - 18, '#6d7787', 2, 18);
  px(ctx, cx - 8, base - 28, '#28303d', 16, 11);
  px(ctx, cx - 8, base - 28, '#f0c040', 16, 1);
  px(ctx, cx - 8, base - 18, '#f0c040', 16, 1);
  px(ctx, cx - 6, base - 25, '#38d4ff', 10, 2);
  px(ctx, cx - 6, base - 21, '#f0c040', 8, 2);
  outline(c, '#1d1612');
  return { img: c, ax: cx, ay: base };
}

function starwarsMailbox(variant: number): Sprite {
  // Droïde astromécano de messagerie Holonet (style R2) projetant un hologramme si du courrier attend !
  const [c, ctx] = canvas(26, 40);
  const cx = 13, base = 34;
  const unread = variant > 0;
  shadowAt(ctx, cx, base, 7, 3);
  // Jambes latérales blanches.
  px(ctx, cx - 6, base - 10, '#cfd6df', 2, 10);
  px(ctx, cx + 4, base - 10, '#cfd6df', 2, 10);
  // Corps cylindrique blanc & bleu.
  px(ctx, cx - 4, base - 14, '#eef2f6', 8, 12);
  px(ctx, cx - 3, base - 12, '#2c6ec9', 6, 2);
  px(ctx, cx - 2, base - 8, '#2c6ec9', 4, 3);
  // Dôme argenté & capteur optique !
  px(ctx, cx - 4, base - 19, '#b8c3d1', 8, 5);
  px(ctx, cx - 3, base - 21, '#dce3ec', 6, 2);
  px(ctx, cx - 3, base - 18, '#2c6ec9', 6, 2);
  px(ctx, cx - 1, base - 19, '#181c24', 2, 2);
  px(ctx, cx + 2, base - 17, unread ? '#ff4d38' : '#38d4ff', 1, 1);
  // Enveloppe holographique bleue projetée au-dessus du dôme quand un message attend !
  if (unread) {
    line(ctx, cx, base - 21, cx - 4, base - 27, '#38d4ff');
    line(ctx, cx, base - 21, cx + 4, base - 27, '#38d4ff');
    px(ctx, cx - 5, base - 33, '#38d4ff', 10, 6);
    px(ctx, cx - 4, base - 32, '#bff6ff', 8, 4);
    line(ctx, cx - 4, base - 32, cx, base - 29, '#1d7599');
    line(ctx, cx + 4, base - 32, cx, base - 29, '#1d7599');
  }
  outline(c, '#1d1612');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

function shadowAt(ctx: Ctx, cx: number, cy: number, rx: number, ry: number) {
  ctx.globalAlpha = 0.24;
  ellipse(ctx, cx, cy, rx, ry, '#192214');
  ctx.globalAlpha = 1;
}

/** Chêne médiéval noueux (ou pommier du verger) avec feuillage en strates nuancées. */
function tree(variant: number, apples: boolean): Sprite {
  const W = 44, H = apples ? 48 : 58;
  const [c, ctx] = canvas(W, H);
  const cx = 22, base = H - 6;
  const R = rng(variant * 31 + (apples ? 7 : 1));
  shadowAt(ctx, cx + 1, base, apples ? 11 : 14, 5);

  // Tronc noueux avec racines apparentes et écorce texturée.
  const th = apples ? 11 : 16;
  fillPoly(ctx, [[cx - 3, base - th], [cx + 3, base - th], [cx + 4, base - 2], [cx + 6, base + 1], [cx + 2, base], [cx, base + 1], [cx - 2, base], [cx - 6, base + 1], [cx - 4, base - 2]], '#734729');
  fillPoly(ctx, [[cx + 1, base - th], [cx + 3, base - th], [cx + 5, base], [cx + 1, base]], '#52311b');
  line(ctx, cx - 2, base - th + 1, cx - 3, base - 1, '#94623d');
  // Petite touche de mousse au pied.
  px(ctx, cx - 4, base - 1, '#4c7e38', 2, 1);

  const greens = [
    ['#23522b', '#337538', '#529c43', '#82c456'],
    ['#244f30', '#3d823b', '#62ab48', '#96cf62'],
    ['#2b5732', '#3d7d45', '#5da355', '#8cc96c'],
  ][variant % 3];
  const top = apples ? base - 26 : base - 33;
  const r = apples ? 10 : 13;
  const blobs: Array<[number, number, number]> = [
    [0, 0, r],
    [-r + 3, 5, r - 4],
    [r - 3, 5, r - 4],
    [-4, -r + 5, r - 5],
    [4, -r + 6, r - 5],
    [-6, 7, r - 5],
    [6, 7, r - 5],
  ];
  // 4 plans de profondeur du feuillage (ombre → base → lumière → touches dorées).
  for (const [dx, dy, rr] of blobs) disc(ctx, cx + dx + 1, top + dy + 3, rr, greens[0]);
  for (const [dx, dy, rr] of blobs) disc(ctx, cx + dx, top + dy + 1, rr - 1, greens[1]);
  for (const [dx, dy, rr] of blobs.slice(0, 5)) disc(ctx, cx + dx - 2, top + dy - 2, Math.max(2, rr - 3), greens[2]);
  for (const [dx, dy, rr] of blobs.slice(0, 4)) disc(ctx, cx + dx - 3, top + dy - 4, Math.max(2, rr - 6), greens[3]);

  // Touffes de feuilles en pixels pour casser l'effet "boule lisse".
  for (let i = 0; i < 36; i++) {
    const a = R() * Math.PI * 2, d = R() * (r + 1);
    const fx = cx + Math.cos(a) * d, fy = top + Math.sin(a) * d * 0.88;
    const col = fy < top - 2 && fx < cx + 2 ? greens[3] : fy > top + 3 ? greens[0] : R() < 0.5 ? greens[1] : greens[2];
    px(ctx, fx, fy, col, 2, 1);
  }
  if (apples) {
    for (let i = 0; i < 8; i++) {
      const a = R() * Math.PI * 2, d = 3 + R() * (r - 2);
      const ax = Math.round(cx + Math.cos(a) * d), ay = Math.round(top + 2 + Math.sin(a) * d * 0.8);
      px(ctx, ax, ay, i % 4 === 0 ? '#e8a838' : '#cf2e2b', 2, 2);
      px(ctx, ax, ay, i % 4 === 0 ? '#ffe07a' : '#ff6b57', 1, 1);
    }
  }
  outline(c, '#19301b');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Sapin de forêt fantastique en strates d'aiguilles profondes. */
function pine(variant: number): Sprite {
  const W = 34, H = 62;
  const [c, ctx] = canvas(W, H);
  const cx = 17, base = H - 6;
  shadowAt(ctx, cx + 1, base, 11, 4);
  px(ctx, cx - 2, base - 9, '#5e3820', 5, 9);
  px(ctx, cx - 2, base - 9, '#7a4d2e', 2, 9);

  const cols = [
    ['#183c2c', '#23593f', '#357853', '#599e6d'],
    ['#1a4230', '#296346', '#3d8559', '#64ab74'],
    ['#163834', '#21544a', '#317362', '#529980'],
  ][variant % 3];
  const tiers = [
    [base - 6, 14, 15],
    [base - 17, 12, 15],
    [base - 28, 10, 15],
    [base - 38, 7, 14],
  ];
  for (const [y, w, h] of tiers) {
    fillPoly(ctx, [[cx, y - h], [cx + w, y], [cx + w - 4, y + 2], [cx, y], [cx - w + 4, y + 2], [cx - w, y]], cols[0]);
    fillPoly(ctx, [[cx, y - h], [cx + w - 2, y - 1], [cx - w + 2, y - 1]], cols[1]);
    fillPoly(ctx, [[cx - 1, y - h + 1], [cx + 2, y - 3], [cx - w + 3, y - 2]], cols[2]);
    line(ctx, cx - 1, y - h + 1, cx - w + 4, y - 2, cols[3]);
  }
  outline(c, '#12291c');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Buisson fleuri / haie à baies. */
function bush(variant: number): Sprite {
  const [c, ctx] = canvas(28, 22);
  const cx = 14, base = 17;
  shadowAt(ctx, cx, base, 10, 4);
  const g = variant ? ['#27592d', '#3c803b', '#62ad4a'] : ['#205232', '#337544', '#569e5d'];
  disc(ctx, cx - 5, base - 5, 5, g[0]);
  disc(ctx, cx + 5, base - 5, 5, g[0]);
  disc(ctx, cx, base - 8, 6, g[0]);
  disc(ctx, cx - 4, base - 6, 4, g[1]);
  disc(ctx, cx + 3, base - 6, 4, g[1]);
  disc(ctx, cx - 1, base - 9, 5, g[1]);
  disc(ctx, cx - 2, base - 11, 3, g[2]);
  disc(ctx, cx - 6, base - 7, 2, g[2]);
  if (variant) {
    px(ctx, cx + 2, base - 9, '#f5ce48', 2, 2);
    px(ctx, cx - 5, base - 5, '#e85872', 2, 2);
    px(ctx, cx + 5, base - 4, '#f5ce48', 2, 1);
  } else {
    px(ctx, cx + 1, base - 6, '#c93848', 1, 1);
    px(ctx, cx - 3, base - 8, '#c93848', 1, 1);
  }
  outline(c, '#19301b');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Rocher moussu (avec une petite rune gravée sur la variante 1). */
function rock(variant: number): Sprite {
  const [c, ctx] = canvas(26, 20);
  const cx = 13, base = 15;
  shadowAt(ctx, cx, base, 9, 3);
  if (variant) {
    // Petite stèle / rocher runique moussu.
    fillPoly(ctx, [[cx - 6, base], [cx + 6, base], [cx + 5, base - 9], [cx + 1, base - 13], [cx - 4, base - 11], [cx - 6, base - 5]], '#78756e');
    fillPoly(ctx, [[cx - 5, base - 2], [cx + 2, base - 2], [cx + 1, base - 12], [cx - 3, base - 10]], '#98948b');
    px(ctx, cx - 3, base - 10, '#bab5aa', 3, 2);
    // Petite rune cyan discrète + mousse.
    px(ctx, cx - 1, base - 8, '#5eb8c4', 1, 4);
    px(ctx, cx - 2, base - 7, '#8be4f0', 3, 1);
    px(ctx, cx - 5, base - 2, '#4f823a', 3, 2);
  } else {
    ellipse(ctx, cx, base - 4, 8, 5, '#7a756c');
    ellipse(ctx, cx - 1, base - 5, 6, 4, '#9a9488');
    ellipse(ctx, cx - 2, base - 7, 4, 2, '#bab4a6');
    px(ctx, cx + 3, base - 3, '#52803c', 3, 2);
  }
  outline(c, '#2d2824');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Projection locale d'un point 3D d'un objet (x, y en tuiles depuis le coin haut ; z en pixels). */
function proj(ox: number, oy: number) {
  return (x: number, y: number, z = 0): Pt => [ox + ((x - y) * TW) / 2, oy + ((x + y) * TH) / 2 - z];
}

/** Puits médiéval en pierre moussue, charpente de chêne, treuil, seau et toit en tuiles. */
function well(): Sprite {
  const [c, ctx] = canvas(72, 88);
  const ax = 36, ay = 46;
  const cx = ax, cy = ay + TH;
  shadowAt(ctx, cx + 3, cy + 3, 21, 9);
  const rx = 17, ry = 8, hgt = 11;

  // Margelle cylindrique en pierres taillées.
  ellipse(ctx, cx, cy, rx, ry, '#696258');
  px(ctx, cx - rx, cy - hgt, '#857d71', rx * 2 + 1, hgt);
  px(ctx, cx + 3, cy - hgt, '#6e665c', rx - 2, hgt);
  // Assises de pierre et touffes de mousse.
  for (let row = 0; row < 3; row++) {
    const yy = cy - hgt + 3 + row * 3;
    line(ctx, cx - rx + 1, yy, cx + rx - 1, yy, '#5c554c');
    for (let i = 0; i < 6; i++) {
      const xx = cx - rx + 3 + i * 5 + (row % 2) * 2;
      if (xx < cx + rx - 2) px(ctx, xx, yy - 2, '#5c554c', 1, 2);
    }
  }
  px(ctx, cx - rx + 2, cy - 2, '#4c7e38', 4, 2);
  px(ctx, cx + rx - 7, cy - 3, '#4c7e38', 3, 2);

  // Bord supérieur de la margelle et eau scintillante.
  ellipse(ctx, cx, cy - hgt, rx, ry, '#a8a092');
  ellipse(ctx, cx, cy - hgt, rx - 3, ry - 2, '#1f4f73');
  ellipse(ctx, cx + 1, cy - hgt + 1, rx - 6, ry - 4, '#367ba8');
  px(ctx, cx - 4, cy - hgt, '#88ccf0', 4, 1);
  px(ctx, cx + 2, cy - hgt + 2, '#6eb8e0', 3, 1);

  // Poteaux de chêne avec jambes de force et treuil.
  px(ctx, cx - rx + 1, cy - hgt - 24, OAK_MID, 3, 26);
  px(ctx, cx - rx + 3, cy - hgt - 24, OAK_DARK, 1, 26);
  px(ctx, cx + rx - 4, cy - hgt - 24, OAK_DARK, 3, 26);
  // Jambes de force diagonales.
  line(ctx, cx - rx + 4, cy - hgt - 17, cx - rx + 9, cy - hgt - 22, OAK_DARK);
  line(ctx, cx + rx - 4, cy - hgt - 17, cx + rx - 9, cy - hgt - 22, OAK_DARK);
  // Axe du treuil, manivelle en fer, corde et seau suspendu.
  px(ctx, cx - rx + 3, cy - hgt - 16, OAK_DARK, rx * 2 - 6, 2);
  px(ctx, cx - 3, cy - hgt - 17, '#d4be8e', 6, 4);
  px(ctx, cx + rx - 1, cy - hgt - 16, IRON, 4, 1);
  px(ctx, cx + rx + 2, cy - hgt - 16, IRON, 1, 4);
  line(ctx, cx, cy - hgt - 14, cx, cy - hgt - 7, '#d4be8e');
  px(ctx, cx - 3, cy - hgt - 7, '#8a5932', 6, 5);
  px(ctx, cx - 3, cy - hgt - 5, IRON, 6, 1);

  // Toit en tuiles cramoisies/terracotta festonnées avec épi doré !
  const roofTop = cy - hgt - 36, roofBot = cy - hgt - 21;
  fillPoly(ctx, [[cx - rx - 5, roofBot], [cx, roofTop], [cx + rx + 5, roofBot], [cx + rx + 5, roofBot + 3], [cx, roofTop + 3], [cx - rx - 5, roofBot + 3]], '#8f3834');
  fillPoly(ctx, [[cx - rx - 4, roofBot], [cx, roofTop], [cx, roofTop + 3], [cx - rx - 4, roofBot + 3]], '#b34b42');
  for (let k = 1; k < 5; k++) {
    const yy = roofTop + k * 3;
    const hw = Math.round((k / 5) * (rx + 3));
    line(ctx, cx - hw, yy, cx - hw + 3, yy, '#d46b5e');
    line(ctx, cx + hw - 3, yy, cx + hw, yy, '#6e2824');
  }
  px(ctx, cx, roofTop - 4, GOLD_HI, 1, 4);
  px(ctx, cx - 1, roofTop - 2, GOLD, 3, 1);

  outline(c, OUTLINE);
  return { img: c, ax, ay };
}

/** Étal / pavillon de marché médiéval à auvent héraldique et marchandises thématiques. */
function stall(variant: number): Sprite {
  const ox = 24, oy = 42;
  const [c, ctx] = canvas(64, oy + 32);
  const P = proj(ox, oy);
  const palettes: Array<[string, string, string]> = [
    ['#b83834', '#f5ebd4', GOLD],      // fruits & pain
    ['#345c96', '#f5ebd4', '#7ce8ff'], // potions & fioles
    ['#437c3b', '#f5ebd4', GOLD],      // herbes & fromages
    ['#783f84', '#f5ebd4', GOLD_HI],   // soieries & parchemins
  ];
  const [c1, c2, accent] = palettes[variant % 4];
  ctx.globalAlpha = 0.24;
  fillPoly(ctx, [P(0, 1.3), P(2.3, 1.3), P(2.3, 0), P(2, 0), P(2, 1), P(0, 1)], '#192214');
  ctx.globalAlpha = 1;

  const a = 0.08, b = 1.92, y0 = 0.12, y1 = 0.88, hz = 12;
  // Comptoir en chêne avec drap de guilde devant.
  fillPoly(ctx, [P(a, y1, 0), P(b, y1, 0), P(b, y1, hz), P(a, y1, hz)], '#8c5c34');
  fillPoly(ctx, [P(b, y0, 0), P(b, y1, 0), P(b, y1, hz), P(b, y0, hz)], '#6b4425');
  fillPoly(ctx, [P(a, y0, hz), P(b, y0, hz), P(b, y1, hz), P(a, y1, hz)], '#b5804c');
  for (let z = 3; z < hz; z += 4) line(ctx, ...P(a, y1, z), ...P(b, y1, z), OAK_DARK);
  // Nappe héraldique retombant au centre du comptoir.
  fillPoly(ctx, [P(0.45, y1, 3), P(1.55, y1, 3), P(1.55, y1, hz), P(0.45, y1, hz)], c1);
  line(ctx, ...P(0.45, y1, 4), ...P(1.55, y1, 4), accent);

  // Marchandises thématiques !
  const goods = [
    ['#d93b32', '#f2b838', '#68ab42', '#d98a42'],
    ['#e04a64', '#4ec4e8', '#7cd658', '#b06ee6'],
    ['#f2d878', '#529c43', '#e0a530', '#96cf62'],
    ['#9c3848', '#3c6eb0', '#f5ebd4', '#dfb04b'],
  ][variant % 4];
  for (let i = 0; i < 7; i++) {
    const [gx, gy] = P(a + 0.18 + i * 0.25, 0.48 + (i % 2) * 0.12, hz + 2);
    if (variant % 4 === 1) {
      // Fioles d'alchimiste !
      px(ctx, gx - 1, gy - 2, goods[i % 4], 3, 3);
      px(ctx, gx, gy - 4, '#d9eef7', 1, 2);
      px(ctx, gx - 1, gy - 2, '#ffffff', 1, 1);
    } else {
      disc(ctx, gx, gy, 2, goods[i % 4]);
      px(ctx, gx - 1, gy - 1, tone(goods[i % 4], 0.3), 1, 1);
    }
  }

  // Poteaux de chêne + pointes dorées.
  for (const [x, y] of [[a, y1], [b, y1], [b, y0]] as const) {
    line(ctx, ...P(x, y, hz), ...P(x, y, 31), OAK_DARK);
    px(ctx, ...P(x, y, 32), GOLD_HI, 1, 2);
  }
  // Auvent rayé festonné.
  const A = (x: number, y: number) => P(x, y, y > 0.5 ? 28 : 34);
  for (let i = 0; i < 6; i++) {
    const x0 = a - 0.1 + (i * (b - a + 0.2)) / 6, x1 = a - 0.1 + ((i + 1) * (b - a + 0.2)) / 6;
    const col = i % 2 === 0 ? c1 : c2;
    fillPoly(ctx, [A(x0, -0.06), A(x1, -0.06), A(x1, 1.06), A(x0, 1.06)], col);
    fillPoly(ctx, [P(x0, 1.06, 28), P(x1, 1.06, 28), P((x0 + x1) / 2, 1.06, 24)], tone(col, -0.14));
  }
  // Petit fanion au sommet !
  const [fx, fy] = P(1.0, 0.0, 35);
  px(ctx, fx, fy - 5, OAK_DARK, 1, 6);
  px(ctx, fx + 1, fy - 5, c1, 5, 2);
  px(ctx, fx + 1, fy - 4, accent, 3, 1);

  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Clôture rustique médiévale en chêne avec poteaux chanfreinés. */
function fence(mask: number): Sprite {
  const [c, ctx] = canvas(TW, 32);
  const ax = TW / 2, ay = 15;
  const cx = ax, cy = ay + TH / 2;
  const rail = '#a67442', hi = '#c7965e', dark = '#6b4626';
  const dirs: Array<[number, number, number]> = [[1, 8, 4], [2, -8, -4], [4, -8, 4], [8, 8, -4]];
  for (const z of [5, 11]) for (const [bit, dx, dy] of dirs) if (mask & bit) {
    line(ctx, cx, cy - z - 1, cx + dx, cy + dy - z - 1, hi);
    line(ctx, cx, cy - z, cx + dx, cy + dy - z, rail);
    line(ctx, cx, cy - z + 1, cx + dx, cy + dy - z + 1, dark);
  }
  px(ctx, cx - 2, cy - 14, '#8c5d34', 4, 15);
  px(ctx, cx + 1, cy - 14, dark, 1, 15);
  px(ctx, cx - 2, cy - 15, hi, 3, 1);
  px(ctx, cx - 1, cy - 16, hi, 2, 1);
  outline(c, '#322014');
  return { img: c, ax, ay };
}

/** Réverbère médiéval en fer forgé sur socle de pierre, à potence courbée et lanterne suspendue. */
function lamp(): Sprite {
  const make = (night: boolean) => {
    const [c, ctx] = canvas(24, 48);
    const cx = 10, base = 44;
    shadowAt(ctx, cx + 1, base, 5, 2);
    // Socle en pierre taillée.
    px(ctx, cx - 3, base - 4, '#7d766b', 6, 4);
    px(ctx, cx - 2, base - 5, '#9e9688', 4, 2);
    // Fût en fer forgé et potence recourbée.
    px(ctx, cx - 1, base - 34, IRON, 2, 30);
    px(ctx, cx - 1, base - 34, '#565b69', 1, 28);
    px(ctx, cx, base - 36, IRON, 6, 2);
    px(ctx, cx + 5, base - 35, IRON, 2, 3);
    // Volute décorative sous la potence.
    px(ctx, cx + 1, base - 33, IRON, 2, 1);
    px(ctx, cx + 2, base - 32, IRON, 1, 2);
    // Lanterne en verre ambré suspendue !
    const lx = cx + 6, ly = base - 31;
    px(ctx, lx - 2, ly - 1, IRON, 5, 1);
    px(ctx, lx - 2, ly, night ? '#ffd45e' : '#e6b85c', 5, 5);
    px(ctx, lx - 1, ly + 1, night ? '#fff8cc' : '#ffebb0', 3, 3);
    px(ctx, lx - 2, ly + 5, IRON, 5, 1);
    px(ctx, lx - 1, ly + 6, IRON, 3, 1);
    outline(c, '#191820');
    return c;
  };
  return { img: make(false), night: make(true), ax: 10, ay: 44 - TH / 2 };
}

/** Cultures du potager : choux feuillus, gerbes de blé doré, citrouilles côtelées. */
function crop(variant: number): Sprite {
  const [c, ctx] = canvas(18, 18);
  const cx = 9, base = 14;
  if (variant === 0) {
    disc(ctx, cx, base - 3, 4, '#367534');
    disc(ctx, cx - 1, base - 4, 3, '#58a346');
    px(ctx, cx - 2, base - 5, '#8cd16b', 2, 2);
  } else if (variant === 1) {
    for (const [dx, h] of [[-4, 8], [-2, 10], [0, 9], [2, 10], [4, 8]] as const) {
      line(ctx, cx + dx, base, cx + dx, base - h + 2, '#9e8232');
      px(ctx, cx + dx, base - h, '#e8c44a', 1, 4);
      px(ctx, cx + dx, base - h, '#fff09c', 1, 1);
    }
  } else {
    ellipse(ctx, cx, base - 3, 4, 3, '#c75a22');
    ellipse(ctx, cx, base - 3, 3, 3, '#e3772e');
    px(ctx, cx - 1, base - 5, '#f7a24f', 2, 2);
    px(ctx, cx, base - 7, '#3f7d36', 1, 2);
    px(ctx, cx + 1, base - 7, '#5fa346', 2, 1);
  }
  outline(c, '#242412');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Banc rustique en chêne et fer forgé. */
function bench(): Sprite {
  const [c, ctx] = canvas(34, 24);
  const ax = 17, ay = 7;
  const P = proj(ax, ay);
  fillPoly(ctx, [P(0.12, 0.35, 7), P(0.88, 0.35, 7), P(0.88, 0.68, 7), P(0.12, 0.68, 7)], '#ab7640');
  fillPoly(ctx, [P(0.12, 0.68, 5), P(0.88, 0.68, 5), P(0.88, 0.68, 7), P(0.12, 0.68, 7)], '#734b28');
  for (const [x, y] of [[0.18, 0.64], [0.82, 0.64], [0.18, 0.35], [0.82, 0.35]] as const) line(ctx, ...P(x, y, 0), ...P(x, y, 6), IRON);
  fillPoly(ctx, [P(0.12, 0.32, 8), P(0.88, 0.32, 8), P(0.88, 0.32, 14), P(0.12, 0.32, 14)], '#946234');
  line(ctx, ...P(0.12, 0.32, 11), ...P(0.88, 0.32, 11), OAK_DARK);
  outline(c, OUTLINE);
  return { img: c, ax, ay };
}

/** Poteau indicateur médiéval à flèches de bois sculptées. */
function sign(): Sprite {
  const [c, ctx] = canvas(28, 38);
  const cx = 14, base = 34;
  shadowAt(ctx, cx, base, 6, 2);
  px(ctx, cx - 2, base - 3, '#7d766b', 5, 3);
  px(ctx, cx - 1, base - 27, OAK_MID, 3, 25);
  px(ctx, cx + 1, base - 27, OAK_DARK, 1, 25);
  // Panneau supérieur pointant à droite.
  fillPoly(ctx, [[cx - 9, base - 26], [cx + 8, base - 26], [cx + 11, base - 23], [cx + 8, base - 20], [cx - 9, base - 20]], '#b8844c');
  px(ctx, cx - 7, base - 24, OAK_DARK, 12, 1);
  px(ctx, cx - 6, base - 22, OAK_DARK, 8, 1);
  // Second panneau pointant à gauche.
  fillPoly(ctx, [[cx + 8, base - 18], [cx - 8, base - 18], [cx - 11, base - 15], [cx - 8, base - 12], [cx + 8, base - 12]], '#9e6d3c');
  px(ctx, cx - 5, base - 16, OAK_DARK, 10, 1);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Boîte aux lettres médiévale-fantastique : borne postale en chêne à petit toit d'ardoise et fanion. */
function mailbox(variant: number): Sprite {
  const [c, ctx] = canvas(26, 40);
  const cx = 13, base = 34;
  shadowAt(ctx, cx, base, 6, 2);
  px(ctx, cx - 2, base - 3, '#827b70', 5, 3);
  px(ctx, cx - 1, base - 16, OAK_MID, 3, 14);
  px(ctx, cx + 1, base - 16, OAK_DARK, 1, 14);
  // Coffret postal bleu royal cerclé d'or.
  px(ctx, cx - 6, base - 24, '#2d5791', 12, 9);
  px(ctx, cx - 6, base - 24, '#3d6eb0', 6, 9);
  px(ctx, cx - 6, base - 16, GOLD, 12, 1);
  px(ctx, cx - 4, base - 21, '#1a3661', 4, 2);
  px(ctx, cx - 1, base - 19, GOLD_HI, 2, 2);
  // Petit toit en ardoise à deux pans !
  fillPoly(ctx, [[cx - 8, base - 24], [cx, base - 30], [cx + 8, base - 24]], '#2e6f6e');
  fillPoly(ctx, [[cx - 7, base - 24], [cx, base - 29], [cx, base - 24]], '#3f918d');
  px(ctx, cx, base - 31, GOLD_HI, 1, 2);
  // Fanion cramoisi levé quand du courrier attend !
  if (variant) {
    px(ctx, cx + 6, base - 33, GOLD, 1, 11);
    px(ctx, cx + 7, base - 33, '#cf3838', 5, 4);
    px(ctx, cx + 8, base - 32, GOLD_HI, 2, 2);
  } else {
    px(ctx, cx + 6, base - 20, '#cf3838', 4, 2);
  }
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base - TH / 2 };
}

// ------------------------------------------------------------------ Personnages

export interface Look {
  skin: string;
  hair: string;
  hairStyle: number;
  shirt: string;
  pants: string;
  shoes: string;
  hat: string;
}

const SKINS = ['#f6d2b4', '#eab894', '#c98e66', '#a0694a', '#7a4b32', '#f1c7a3'];
const HAIRS = ['#2b1d16', '#5a3a22', '#8b5a2b', '#c9a15a', '#e5d29a', '#a33b2b', '#d9d9d9', '#3b2f5e', '#2f4f6f'];
const SHIRTS = ['#b83b3b', '#3868ad', '#428f57', '#d49a35', '#7e4aa6', '#328c8c', '#cf6b2d', '#5d5d85', '#a63f6d', '#e5dcc6'];
const PANTS = ['#3b4a6b', '#5a4632', '#2f2f3a', '#6b5a3e', '#456345', '#6b3b3b'];
const HATS = ['#9e3430', '#c99332', '#344c7a', '#3c7a4e', '#6d4428', '#683b7a'];

/** Apparence stable tirée d'un identifiant (le même agent garde toujours la même tête). */
export function lookFromId(id: string): Look {
  const R = rng(hash(id));
  const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
  return {
    skin: pick(SKINS),
    hair: pick(HAIRS),
    hairStyle: Math.floor(R() * 5),
    shirt: pick(SHIRTS),
    pants: pick(PANTS),
    shoes: R() < 0.5 ? '#4a2c18' : '#2b2b30',
    hat: pick(HATS),
  };
}

export type Facing = 'down' | 'up' | 'left' | 'right';
export const CHAR_W = 16;
export const CHAR_H = 26;

function drawChar(ctx: Ctx, L: Look, facing: Exclude<Facing, 'right'>, frame: number) {
  const P = (x: number, y: number, c: string, w = 1, h = 1) => px(ctx, x, y + 1, c, w, h);
  const shirtD = tone(L.shirt, -0.24), skinD = shade(L.skin, -0.15), hairL = tone(L.hair, 0.22);
  if (facing === 'left') {
    // Jambes et bottes.
    const legs: Array<[number, number]> = frame === 1 ? [[4, 0], [9, 0]] : frame === 2 ? [[6, 0], [8, 0]] : [[6, 0], [8, 0]];
    legs.forEach(([x], i) => {
      P(x, 17, i ? shade(L.pants, -0.15) : L.pants, 2, 3);
      P(x - 1, 20, L.shoes, 3, 2);
    });
    // Tunique médiévale, ceinture et bras.
    P(5, 11, L.shirt, 6, 6);
    P(5, 15, '#4a2e1a', 6, 1);
    P(6, 15, GOLD, 1, 1);
    P(5, 16, shirtD, 6, 1);
    const ax = frame === 1 ? 6 : frame === 2 ? 9 : 7;
    P(ax, 11, shirtD, 2, 5);
    P(ax, 16, L.skin, 2, 1);
    // Tête de profil.
    P(7, 10, skinD, 2, 1);
    P(4, 2, L.skin, 7, 8);
    P(3, 6, L.skin, 1, 2);
    P(5, 6, '#241714', 1, 2);
    P(4, 8, skinD, 1, 1);
    hairSide(P, L, hairL);
    return;
  }
  // Face ou dos.
  const lift = (leg: 0 | 1) => (frame === 1 && leg === 0) || (frame === 2 && leg === 1) ? 1 : 0;
  for (const leg of [0, 1] as const) {
    const x = leg ? 8 : 5, up = lift(leg);
    P(x, 17 - up, leg ? shade(L.pants, -0.12) : L.pants, 3, 3);
    P(x, 20 - up, L.shoes, 3, 2);
  }
  // Tunique médiévale avec col/cape légère et ceinture à boucle dorée.
  P(4, 11, L.shirt, 8, 6);
  P(4, 15, '#4a2e1a', 8, 1);
  if (facing === 'down') {
    P(7, 11, tone(L.shirt, 0.2), 2, 2);
    P(7, 15, GOLD_HI, 2, 1);
  } else {
    P(5, 11, mixHex(L.shirt, '#2b1d16', 0.25), 6, 3);
  }
  P(4, 16, shirtD, 8, 1);
  const swing = frame === 1 ? 1 : frame === 2 ? -1 : 0;
  P(3, 11 + swing, shirtD, 1, 5);
  P(3, 16 + swing, L.skin, 1, 1);
  P(12, 11 - swing, shirtD, 1, 5);
  P(12, 16 - swing, L.skin, 1, 1);
  P(7, 10, skinD, 2, 1);
  P(4, 2, L.skin, 8, 8);
  if (facing === 'down') {
    P(6, 6, '#241714', 1, 2);
    P(9, 6, '#241714', 1, 2);
    P(5, 8, '#e89a8a', 1, 1);
    P(10, 8, '#e89a8a', 1, 1);
    P(7, 8, skinD, 2, 1);
  }
  hairFront(P, L, hairL, facing === 'up');
}

type Plot = (x: number, y: number, c: string, w?: number, h?: number) => void;

function hairFront(P: Plot, L: Look, hairL: string, back: boolean) {
  const h = L.hair;
  if (L.hairStyle === 4) {
    // Chapeau pointu de voyageur / mage médiéval avec ruban doré !
    P(2, 3, L.hat, 12, 1);
    P(4, 2, GOLD, 8, 1);
    P(5, 0, L.hat, 6, 2);
    P(6, -1, L.hat, 4, 1);
    P(7, -1, tone(L.hat, 0.2), 2, 1);
    P(4, 4, h, 1, 2);
    P(11, 4, h, 1, 2);
    if (back) P(4, 4, h, 8, 4);
    return;
  }
  P(5, 1, h, 6, 1);
  P(4, 2, h, 8, 2);
  P(4, 4, h, 1, 2);
  P(11, 4, h, 1, 2);
  P(6, 1, hairL, 3, 1);
  if (L.hairStyle === 1) {
    P(3, 3, h, 1, 8);
    P(12, 3, h, 1, 8);
    if (back) P(4, 4, h, 8, 8);
  } else if (L.hairStyle === 2) {
    P(6, -1, h, 4, 2);
    P(7, -1, hairL, 2, 1);
    if (back) P(4, 4, h, 8, 4);
  } else if (L.hairStyle === 3) {
    // Capuchon / béret à plume de barde.
    P(4, 1, L.hat, 8, 2);
    P(11, 0, '#f5ebd4', 2, 2);
    if (back) P(4, 4, h, 8, 3);
  } else {
    if (!back) P(5, 4, h, 2, 1);
    if (back) P(4, 4, h, 8, 4);
  }
}

function hairSide(P: Plot, L: Look, hairL: string) {
  const h = L.hair;
  if (L.hairStyle === 4) {
    P(2, 3, L.hat, 11, 1);
    P(4, 2, GOLD, 7, 1);
    P(5, 0, L.hat, 6, 2);
    P(7, -1, L.hat, 3, 1);
    P(8, 4, h, 3, 3);
    return;
  }
  P(5, 1, h, 5, 1);
  P(4, 2, h, 7, 2);
  P(8, 4, h, 3, 3);
  P(10, 4, h, 1, 4);
  P(6, 1, hairL, 3, 1);
  if (L.hairStyle === 1) P(8, 4, h, 3, 8);
  else if (L.hairStyle === 2) { P(10, 1, h, 2, 3); P(10, 1, hairL, 1, 1); }
  else if (L.hairStyle === 3) {
    P(4, 1, L.hat, 7, 2);
    P(9, 0, '#f5ebd4', 2, 2);
  }
}

export interface CharSheet {
  frames: Record<Facing, HTMLCanvasElement[]>;
}

const sheets = new Map<string, CharSheet>();

/** Planche d'un personnage : 4 directions × 3 images (repos, pas A, pas B). */
export function charSheet(L: Look): CharSheet {
  const key = JSON.stringify(L);
  let s = sheets.get(key);
  if (s) return s;
  const make = (f: Exclude<Facing, 'right'>, frame: number) => {
    const [c, ctx] = canvas(CHAR_W, CHAR_H);
    drawChar(ctx, L, f, frame);
    return outline(c, OUTLINE);
  };
  const down = [0, 1, 2].map((i) => make('down', i));
  const up = [0, 1, 2].map((i) => make('up', i));
  const left = [0, 1, 2].map((i) => make('left', i));
  s = { frames: { down, up, left, right: left.map(mirror) } };
  sheets.set(key, s);
  return s;
}

/** Portrait agrandi (tête et épaules) pour la boîte de dialogue. */
export function portrait(L: Look, size = 96) {
  const [c, ctx] = canvas(size, size);
  ctx.fillStyle = '#f3e3bf';
  ctx.fillRect(0, 0, size, size);
  const k = Math.floor(size / 16);
  ctx.drawImage(charSheet(L).frames.down[0], 0, 0, 16, 16, (size - 16 * k) / 2, size - 16 * k + k * 2, 16 * k, 16 * k);
  return c;
}
