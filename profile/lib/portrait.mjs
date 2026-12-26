import sharp from 'sharp';

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function rgbToHex([r, g, b]) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function lerpColor(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex([
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  ]);
}

export function buildSevenShades(squares) {
  // Interpolate 7 shades across squares[1..4] (squares[0] is empty background)
  const stops = squares.slice(1);
  const shades = [];
  for (let i = 0; i < 7; i++) {
    const pos = (i / 6) * (stops.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(stops.length - 1, lo + 1);
    shades.push(lerpColor(stops[lo], stops[hi], pos - lo));
  }
  return shades;
}

export async function photoToGrid(photoPath, size = 40) {
  try {
    const { data } = await sharp(photoPath)
      .resize(size, size, { fit: 'cover', position: 'attention' })
      .grayscale()
      .normalize()
      .raw()
      .toBuffer({ resolveWithObject: true });

    // Estimate corner background brightness to treat plain background as empty squares
    const corners = [
      data[0],
      data[size - 1],
      data[(size - 1) * size],
      data[size * size - 1]
    ];
    const cornerAvg = corners.reduce((a, b) => a + b, 0) / 4;
    const isLightBg = cornerAvg > 210;
    const isDarkBg = cornerAvg < 35;

    const grid = [];
    for (let r = 0; r < size; r++) {
      const row = [];
      for (let c = 0; c < size; c++) {
        const lum = data[r * size + c];
        // Treat plain background near edges or uniform extreme as empty (-1)
        const edgeDist = Math.min(r, c, size - 1 - r, size - 1 - c);
        if (
          (isLightBg && lum > 236 && (edgeDist < 6 || lum > 246)) ||
          (isDarkBg && lum < 20 && (edgeDist < 6 || lum < 12))
        ) {
          row.push(-1);
          continue;
        }
        // Quantize luminance 0..255 into 0..6 (0 = darkest, 6 = brightest)
        const level = Math.min(6, Math.floor((lum / 256) * 7));
        row.push(level);
      }
      grid.push(row);
    }
    return grid;
  } catch {
    // Fallback geometric avatar if photo is missing
    const grid = [];
    const mid = (size - 1) / 2;
    for (let r = 0; r < size; r++) {
      const row = [];
      for (let c = 0; c < size; c++) {
        const dHead = Math.hypot(c - mid, r - mid * 0.72);
        const dBody = Math.hypot((c - mid) * 0.7, r - size * 0.98);
        if (dHead < size * 0.23) {
          row.push(Math.min(6, Math.floor((dHead / (size * 0.23)) * 5) + 1));
        } else if (dBody < size * 0.34) {
          row.push(2);
        } else {
          row.push(-1);
        }
      }
      grid.push(row);
    }
    return grid;
  }
}
