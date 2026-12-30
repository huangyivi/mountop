import type { Appearance } from '../../../server/types';

export type Pen = CanvasRenderingContext2D;
export type Point = { x: number; y: number };
export type Placement = [string, number, number];
interface Entry {
  rect: number[];
  anchor: number[];
  foot?: number[][] | null;
  chairOffset?: number[];
  approach?: number[];
}
type Bank = 'interior' | 'tiles' | 'ui' | 'effects';
const catalog = window.mounttop.art;
const { cast } = catalog;
export const world = catalog.layout;
export const bossLook: Appearance = {
  version: 3,
  detailId: 0,
  hairId: 3,
  topId: 8,
  pantsId: 3,
  hair: 11,
  skin: 3,
  fabric: 7,
};
export const signature = (v: Appearance) =>
  [v.version, v.hairId, v.topId, v.pantsId, v.hair, v.skin, v.fabric, v.detailId].join('-');
export const entry = (group: Bank, key: string) => (catalog[group].items as Record<string, Entry>)[key];
const sources = new Map<string, HTMLImageElement>();
const sprites = new Map<string, HTMLCanvasElement>();
const languages = cast.clips as Record<string, { frames: number[][]; ms: number[]; loop: boolean }>;
const layers = cast.layers as Record<
  string,
  { image: string; part: 'hairId' | 'topId' | 'pantsId' | 'detailId'; offsets: number[][] }
>;

// Decode before presenting the interactive scene, even on a cold file:// launch.
export const ready = Promise.all(
  [
    ...new Set([
      ...Object.values(layers).map((layer) => layer.image),
      catalog.ui.image,
      catalog.interior.image,
      catalog.effects.image,
      catalog.tiles.image,
    ]),
  ].map(async (file) => {
    const image = new Image();
    image.src = new URL(`art/r1/${file}`, document.baseURI).href;
    await image.decode();
    sources.set(file, image);
  }),
);

export function surface(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return g;
}

export function stamp(g: Pen, group: Bank, key: string, x: number, y: number) {
  const {
    rect: [sx, sy, w, h],
    anchor: [ax, ay],
  } = entry(group, key);
  g.drawImage(sources.get(catalog[group].image)!, sx, sy, w, h, Math.round(x - ax), Math.round(y - ay), w, h);
}

export function phaseOf(clip: string, elapsed: number) {
  const { ms, loop } = languages[clip];
  let msLeft = Math.max(0, elapsed);
  if (loop) msLeft %= ms.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ms.length; i++) {
    if (msLeft < ms[i]) return i;
    msLeft -= ms[i];
  }
  return ms.length - 1;
}

// One immutable head/wardrobe combination and one ramp mapping for every pose and crop.
function recolor(g: Pen, v: Appearance) {
  const { hair, skin, fabric } = cast.ramps;
  const map = new Map<number, number>();
  function ramp(src: string[], dest: string[]) {
    if (src !== dest) src.forEach((s, i) => map.set(parseInt(s, 16), parseInt(dest[i], 16)));
  }
  ramp(hair[v.hairId], hair[v.hair]);
  ramp(skin[0], skin[v.skin]);
  ramp(fabric[v.topId], fabric[v.fabric]);
  if (!map.size) return;
  const image = g.getImageData(0, 0, g.canvas.width, g.canvas.height),
    rgba = image.data;
  for (let i = 0; i < rgba.length; i += 4) {
    if (!rgba[i + 3]) continue;
    const color = map.get((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]);
    if (color !== undefined) {
      rgba[i] = color >> 16;
      rgba[i + 1] = (color >> 8) & 255;
      rgba[i + 2] = color & 255;
    }
  }
  g.putImageData(image, 0, 0);
}

export function sprite(v: Appearance, clip = 'idle.south', phase = 0, hands = false) {
  const key = `${signature(v)}/${clip}/${phase}/${hands}`;
  const cached = sprites.get(key);
  if (cached) return cached;
  const portrait = clip === 'portrait';
  const [width, height] = portrait ? cast.portraitSize : cast.size;
  const g = surface(width, height);
  if (portrait) {
    const [x, y] = cast.portraitCrop;
    g.drawImage(sprite(v), x, y, width, height, 0, 0, width, height);
  } else {
    const [sx, sy] = languages[clip].frames[phase];
    for (const name of hands ? ['hands'] : cast.order) {
      const layer = layers[name];
      const [dx, dy] = layer.offsets[v[layer.part]];
      g.drawImage(sources.get(layer.image)!, sx + dx, sy + dy, width, height, 0, 0, width, height);
    }
    recolor(g, v);
  }
  if (sprites.size >= 512) sprites.delete(sprites.keys().next().value!);
  sprites.set(key, g.canvas);
  return g.canvas;
}

export function drawActor(g: Pen, p: Point, v: Appearance, clip: string, frame: number, hands = false) {
  g.drawImage(
    sprite(v, clip, frame, hands),
    Math.round(p.x) - cast.anchor[0],
    Math.round(p.y) - cast.anchor[1],
  );
}
