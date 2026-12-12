import { Graphics } from 'pixi.js';
import type { AgentSpecies } from '../core';

interface Palette {
  [ch: string]: number;
}

const SPRITE_GRIDS: Record<AgentSpecies, { rows: string[]; palette: Palette }> = {
  rex: {
    rows: [
      '....BBBBBB..',
      '...BBBBBBBB.',
      '...BBWBBBBB.',
      '...BBBBBBBB.',
      '...BBBBB....',
      '..BBBBBBB...',
      '.BBBBBBLLY..',
      'BBBBBBBLL...',
      '.BBBBBBLL...',
      '..BBBBBB....',
      '...BB..BB...',
      '...DD..DD...',
    ],
    palette: {
      B: 0x22c55e,
      L: 0x86efac,
      D: 0x15803d,
      W: 0xf8fafc,
      Y: 0x4ade80,
    },
  },
  tricera: {
    rows: [
      '..FF........',
      '.FFFF..H..H.',
      '.FFFFBBBBBBH',
      '.FFFBBWBBBBB',
      '..BBBBBBBBBB',
      '.BBBBBBBBBBB',
      'BBBBBBBBLLLL',
      '.BBBBBBBBBB.',
      '..BBBBBBBB..',
      '..BB.BB.BB..',
      '..DD.DD.DD..',
      '............',
    ],
    palette: {
      B: 0xf59e0b,
      F: 0xd97706,
      L: 0xfde68a,
      D: 0xb45309,
      H: 0xfef3c7,
      W: 0x0f172a,
    },
  },
  raptor: {
    rows: [
      '......CC....',
      '.....BBBB...',
      '....BBWBBBB.',
      '....BBBBBBB.',
      '.....BBBB...',
      'T...BBBBBB..',
      'TT.BBBBBBLL.',
      '.TTBBBBBB...',
      '..BBBBBB....',
      '....BB.BB...',
      '...DD...DD..',
      '............',
    ],
    palette: {
      B: 0x38bdf8,
      C: 0xf43f5e,
      L: 0xbae6fd,
      T: 0x0284c7,
      D: 0x0369a1,
      W: 0xf8fafc,
    },
  },
  voltbot: {
    rows: [
      '.....CC.....',
      '.....AA.....',
      '...MMMMMM...',
      '..MMMMMMMM..',
      '..MMCCCCMM..',
      '..MMMMMMMM..',
      '.AA.MMMM.AA.',
      '.AA.MPPM.AA.',
      '....MMMM....',
      '..TTTTTTTT..',
      '..TWTWTWTW..',
      '............',
    ],
    palette: {
      M: 0xa855f7,
      P: 0x22d3ee,
      C: 0x67e8f9,
      A: 0xc084fc,
      T: 0x334155,
      W: 0x94a3b8,
    },
  },
};

/**
 * Draws a centered 12x12 pixel-art character sprite onto a PixiJS v8 Graphics instance.
 */
export function drawAgentPixelSprite(
  g: Graphics,
  species: AgentSpecies,
  pixelSize = 2.4,
): void {
  const def = SPRITE_GRIDS[species];
  const half = (12 * pixelSize) / 2;

  g.clear();
  // Soft ground shadow
  g.ellipse(0, half - 1, half * 0.78, 3.5).fill({ color: 0x020617, alpha: 0.48 });

  for (let r = 0; r < def.rows.length; r++) {
    const row = def.rows[r]!;
    for (let c = 0; c < row.length; c++) {
      const ch = row[c]!;
      if (ch === '.') continue;
      const color = def.palette[ch];
      if (color === undefined) continue;
      g.rect(-half + c * pixelSize, -half + r * pixelSize, pixelSize, pixelSize).fill(color);
    }
  }
}
