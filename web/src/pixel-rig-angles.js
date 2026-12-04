// Lightweight directional lighting helper (zero 64×64 pixel-grid allocation).
import { shadeHex } from "./chibi-renderer.js";

const SHADABLE_KEYS = ["A", "a", "d", "S", "s", "P", "m", "H", "h", "k", "N", "n", "B", "b", "w", "G", "g"];

export function shadePaletteForAngle(paletteMap, angle = "front") {
  if (!angle || angle === "front") return paletteMap;
  const shift = angle === "side" ? -0.055 : angle === "back" ? -0.115 : 0;
  if (!shift) return paletteMap;
  const out = { ...paletteMap };
  for (const key of SHADABLE_KEYS) {
    const val = out[key];
    if (typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val)) {
      out[key] = shadeHex(val, shift);
    }
  }
  return out;
}
