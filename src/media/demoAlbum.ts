export interface DemoPageBlueprint {
  fileName: string;
  captionTitle: string;
  caption: string;
  chapter: string;
  dateTaken: string;
  location: string;
  dominantColor: string;
  blob: Blob;
  width: number;
  height: number;
}

function drawRidge(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  points: readonly (readonly [number, number])[],
  fillStyle: string,
): void {
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (const pt of points) {
    ctx.lineTo(pt[0] * w, pt[1] * h);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
}

function drawEditorialVignette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  title: string,
  subtitle: string,
  label: string,
): void {
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.25, w * 0.5, h * 0.5, w * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(5,8,14,0.46)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  const scrim = ctx.createLinearGradient(0, h - 180, 0, h);
  scrim.addColorStop(0, 'rgba(5,8,14,0)');
  scrim.addColorStop(1, 'rgba(5,8,14,0.72)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, h - 180, w, 180);

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, w - 56, h - 56);

  ctx.fillStyle = 'rgba(253, 230, 138, 0.92)';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(label, 56, h - 98);

  ctx.fillStyle = 'rgba(248, 250, 252, 0.98)';
  ctx.font = '600 42px Georgia, serif';
  ctx.fillText(title, 56, h - 54);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.font = '400 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(subtitle, w - 56, h - 56);
  ctx.textAlign = 'left';
}

function drawPine(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  height: number,
  width: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, baseY - height);
  ctx.lineTo(x + width * 0.5, baseY);
  ctx.lineTo(x - width * 0.5, baseY);
  ctx.closePath();
  ctx.fill();
}

function renderSunrise(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.68);
  sky.addColorStop(0, '#0f2035');
  sky.addColorStop(0.38, '#28405c');
  sky.addColorStop(0.68, '#b45a47');
  sky.addColorStop(0.88, '#e89c5e');
  sky.addColorStop(1, '#fce1a6');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const sunX = w * 0.52;
  const sunY = h * 0.53;
  const halo = ctx.createRadialGradient(sunX, sunY, 16, sunX, sunY, 270);
  halo.addColorStop(0, 'rgba(255, 248, 214, 0.98)');
  halo.addColorStop(0.28, 'rgba(251, 191, 96, 0.55)');
  halo.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 270, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fff9e6';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 54, 0, Math.PI * 2);
  ctx.fill();

  drawRidge(
    ctx,
    w,
    h,
    [
      [0, 0.56],
      [0.14, 0.44],
      [0.27, 0.51],
      [0.42, 0.41],
      [0.57, 0.52],
      [0.72, 0.4],
      [0.86, 0.49],
      [1, 0.43],
    ],
    'rgba(43, 52, 74, 0.65)',
  );
  drawRidge(
    ctx,
    w,
    h,
    [
      [0, 0.64],
      [0.1, 0.52],
      [0.24, 0.59],
      [0.37, 0.49],
      [0.51, 0.61],
      [0.66, 0.52],
      [0.81, 0.58],
      [0.94, 0.49],
      [1, 0.55],
    ],
    '#222c42',
  );

  const water = ctx.createLinearGradient(0, h * 0.64, 0, h);
  water.addColorStop(0, '#c88055');
  water.addColorStop(0.28, '#46546b');
  water.addColorStop(1, '#101827');
  ctx.fillStyle = water;
  ctx.fillRect(0, h * 0.64, w, h * 0.36);

  for (let i = 0; i < 28; i += 1) {
    const t = i / 28;
    const y = h * (0.65 + t * 0.32);
    const rw = 120 - t * 68 + Math.sin(i * 1.9) * 18;
    ctx.fillStyle = `rgba(255, 224, 150, ${(0.48 - t * 0.36).toFixed(2)})`;
    ctx.fillRect(sunX - rw / 2, y, rw, 3 + t * 2.5);
  }

  drawEditorialVignette(
    ctx,
    w,
    h,
    'Lever de soleil sur le lac',
    'Alpes • 06:42',
    'COUVERTURE — MONTAGNES & LACS',
  );
}

function renderAutumnForest(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#2a1811');
  bg.addColorStop(0.35, '#7c3a1d');
  bg.addColorStop(0.66, '#d97724');
  bg.addColorStop(1, '#2a140d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w * 0.48, h * 0.12);
  for (let i = -3; i <= 3; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * 42, -100);
    ctx.lineTo(i * 42 + 95, h);
    ctx.lineTo(i * 42 - 30, h);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 226, 158, 0.10)';
    ctx.fill();
  }
  ctx.restore();

  const foliage = ['#a13d1c', '#c85a17', '#e08b24', '#8b2f19', '#f2b138'];
  for (let i = 0; i < 20; i += 1) {
    const cx = (i / 19) * w;
    const cy = h * (0.28 + Math.sin(i * 1.4) * 0.1);
    const r = 90 + (i % 4) * 35;
    ctx.fillStyle = foliage[i % foliage.length] ?? '#c85a17';
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawRidge(
    ctx,
    w,
    h,
    [
      [0, 0.68],
      [0.3, 0.62],
      [0.54, 0.7],
      [0.78, 0.61],
      [1, 0.67],
    ],
    '#4a1d12',
  );

  for (let i = 0; i < 12; i += 1) {
    const x = i < 6 ? 40 + i * 74 : w - 40 - (i - 6) * 74;
    const depth = i % 3;
    drawPine(
      ctx,
      x,
      h * 0.84 + depth * 20,
      290 + depth * 95,
      78 + depth * 28,
      depth === 2 ? '#1f0e0a' : '#35170f',
    );
  }

  drawEditorialVignette(
    ctx,
    w,
    h,
    'Sentier sous les mélèzes',
    'Queyras • 16:15',
    'CHAPITRE 1 — MONTAGNES & LACS',
  );
}

function renderAlpineNight(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.75);
  sky.addColorStop(0, '#070b14');
  sky.addColorStop(0.55, '#122238');
  sky.addColorStop(1, '#26435e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Étoiles
  ctx.fillStyle = 'rgba(248, 250, 252, 0.8)';
  for (let i = 0; i < 75; i += 1) {
    const sx = (i * 157 + 29) % w;
    const sy = (i * 73 + 17) % (h * 0.56);
    ctx.beginPath();
    ctx.arc(sx, sy, i % 7 === 0 ? 2.2 : 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Croissant de lune
  const moonX = w * 0.72;
  const moonY = h * 0.24;
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0d182a';
  ctx.beginPath();
  ctx.arc(moonX + 16, moonY - 8, 34, 0, Math.PI * 2);
  ctx.fill();

  drawRidge(
    ctx,
    w,
    h,
    [
      [0, 0.68],
      [0.18, 0.49],
      [0.36, 0.62],
      [0.54, 0.44],
      [0.72, 0.58],
      [0.88, 0.5],
      [1, 0.61],
    ],
    '#0e1726',
  );

  // Refuge éclairé
  ctx.fillStyle = '#090e18';
  ctx.fillRect(w * 0.34, h * 0.67, 74, 46);
  ctx.beginPath();
  ctx.moveTo(w * 0.34 - 10, h * 0.67);
  ctx.lineTo(w * 0.34 + 37, h * 0.635);
  ctx.lineTo(w * 0.34 + 84, h * 0.67);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(w * 0.34 + 18, h * 0.67 + 16, 14, 14);
  ctx.fillRect(w * 0.34 + 42, h * 0.67 + 16, 14, 14);

  drawEditorialVignette(
    ctx,
    w,
    h,
    'Nuit claire au refuge',
    'Écrins • 22:50',
    'CHAPITRE 1 — MONTAGNES & LACS',
  );
}

function renderAtlanticCoast(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.6);
  sky.addColorStop(0, '#07111e');
  sky.addColorStop(0.45, '#13304a');
  sky.addColorStop(0.8, '#2b6a7a');
  sky.addColorStop(1, '#d98a5f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w * 0.35, h * 0.57, 10, w * 0.35, h * 0.57, 360);
  glow.addColorStop(0, 'rgba(255, 214, 165, 0.72)');
  glow.addColorStop(0.45, 'rgba(217, 138, 95, 0.28)');
  glow.addColorStop(1, 'rgba(19, 48, 74, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h * 0.65);

  const sea = ctx.createLinearGradient(0, h * 0.58, 0, h);
  sea.addColorStop(0, '#2a5a6e');
  sea.addColorStop(0.35, '#102b3f');
  sea.addColorStop(1, '#06111c');
  ctx.fillStyle = sea;
  ctx.fillRect(0, h * 0.58, w, h * 0.42);

  for (let row = 0; row < 12; row += 1) {
    const y = h * (0.61 + row * 0.031);
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= w; x += 64) {
      ctx.lineTo(x, y + Math.sin(x * 0.015 + row * 1.3) * (3 + row * 0.45));
    }
    ctx.strokeStyle =
      row % 2 === 0
        ? `rgba(226, 240, 245, ${(0.12 + row * 0.025).toFixed(2)})`
        : 'rgba(251, 191, 130, 0.14)';
    ctx.lineWidth = 2 + row * 0.18;
    ctx.stroke();
  }

  drawRidge(
    ctx,
    w,
    h,
    [
      [0.54, 0.6],
      [0.64, 0.53],
      [0.77, 0.48],
      [0.9, 0.46],
      [1, 0.43],
      [1, 0.72],
      [0.58, 0.72],
    ],
    '#0b1420',
  );

  const lhX = w * 0.815;
  const lhY = h * 0.37;
  ctx.beginPath();
  ctx.moveTo(lhX, lhY);
  ctx.lineTo(0, lhY - 95);
  ctx.lineTo(0, lhY + 55);
  ctx.closePath();
  const beam = ctx.createLinearGradient(lhX, lhY, 0, lhY);
  beam.addColorStop(0, 'rgba(254, 243, 199, 0.52)');
  beam.addColorStop(1, 'rgba(254, 243, 199, 0)');
  ctx.fillStyle = beam;
  ctx.fill();

  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(lhX - 10, lhY);
  ctx.lineTo(lhX + 10, lhY);
  ctx.lineTo(lhX + 18, h * 0.485);
  ctx.lineTo(lhX - 18, h * 0.485);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#be123c';
  ctx.fillRect(lhX - 14, h * 0.425, 28, 16);
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(lhX, lhY, 9, 0, Math.PI * 2);
  ctx.fill();

  drawEditorialVignette(
    ctx,
    w,
    h,
    'Crépuscule sur le phare',
    'Bretagne • 21:08',
    'CHAPITRE 2 — CÔTE ATLANTIQUE',
  );
}

function renderMorningHarbor(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#1e3a5f');
  sky.addColorStop(0.55, '#4b7b9a');
  sky.addColorStop(1, '#f3d5a5');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const sea = ctx.createLinearGradient(0, h * 0.6, 0, h);
  sea.addColorStop(0, '#7294a6');
  sea.addColorStop(0.45, '#2b4f69');
  sea.addColorStop(1, '#102130');
  ctx.fillStyle = sea;
  ctx.fillRect(0, h * 0.6, w, h * 0.4);

  // Voiliers stylisés
  const boats = [
    { x: w * 0.28, y: h * 0.66, scale: 1 },
    { x: w * 0.56, y: h * 0.63, scale: 0.72 },
    { x: w * 0.73, y: h * 0.69, scale: 1.15 },
  ];

  for (const b of boats) {
    const s = b.scale;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(b.x, b.y - 10 * s);
    ctx.lineTo(b.x, b.y - 120 * s);
    ctx.lineTo(b.x + 68 * s, b.y - 14 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.moveTo(b.x - 6 * s, b.y - 14 * s);
    ctx.lineTo(b.x - 6 * s, b.y - 96 * s);
    ctx.lineTo(b.x - 46 * s, b.y - 14 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(b.x - 44 * s, b.y - 8 * s);
    ctx.lineTo(b.x + 56 * s, b.y - 8 * s);
    ctx.lineTo(b.x + 38 * s, b.y + 12 * s);
    ctx.lineTo(b.x - 32 * s, b.y + 12 * s);
    ctx.closePath();
    ctx.fill();
  }

  drawEditorialVignette(
    ctx,
    w,
    h,
    'Départ à la marée haute',
    'Golfe du Morbihan • 08:30',
    'CHAPITRE 2 — CÔTE ATLANTIQUE',
  );
}

function renderToPngBlob(
  drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): Promise<Blob> {
  const width = 1280;
  const height = 800;
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Contexte Canvas 2D indisponible.'));
      return;
    }
    drawFn(ctx, width, height);
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Impossible de générer une image de démonstration.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

export async function generateDemoAlbumPages(): Promise<DemoPageBlueprint[]> {
  const specs = [
    {
      fileName: '01_Lever_de_soleil.png',
      captionTitle: 'Lever de soleil sur le lac',
      caption: 'Les premiers rayons réchauffent les crêtes alpines et se reflètent dans le lac.',
      chapter: 'Montagnes & Lacs',
      dateTaken: '14 juillet 2025',
      location: 'Alpes du Nord',
      dominantColor: 'hsl(220, 34%, 16%)',
      draw: renderSunrise,
    },
    {
      fileName: '02_Sentier_melezes.png',
      captionTitle: 'Sentier sous les mélèzes',
      caption: 'Lumière dorée de fin d’après-midi le long du chemin d’automne.',
      chapter: 'Montagnes & Lacs',
      dateTaken: '18 octobre 2025',
      location: 'Vallée du Queyras',
      dominantColor: 'hsl(24, 44%, 16%)',
      draw: renderAutumnForest,
    },
    {
      fileName: '03_Nuit_au_refuge.png',
      captionTitle: 'Nuit claire au refuge',
      caption: 'Un ciel limpide illuminé par le croissant de lune au-dessus du refuge.',
      chapter: 'Montagnes & Lacs',
      dateTaken: '22 octobre 2025',
      location: 'Massif des Écrins',
      dominantColor: 'hsl(214, 38%, 14%)',
      draw: renderAlpineNight,
    },
    {
      fileName: '04_Crepuscule_phare.png',
      captionTitle: 'Crépuscule sur le phare',
      caption: 'Le faisceau du phare balaie l’océan alors que l’horizon s’éteint doucement.',
      chapter: 'Côte Atlantique',
      dateTaken: '3 mai 2026',
      location: 'Finistère',
      dominantColor: 'hsl(198, 40%, 15%)',
      draw: renderAtlanticCoast,
    },
    {
      fileName: '05_Maree_haute.png',
      captionTitle: 'Départ à la marée haute',
      caption: 'Les voiliers quittent le port dans la brise légère du matin.',
      chapter: 'Côte Atlantique',
      dateTaken: '4 mai 2026',
      location: 'Golfe du Morbihan',
      dominantColor: 'hsl(206, 36%, 16%)',
      draw: renderMorningHarbor,
    },
  ];

  const results: DemoPageBlueprint[] = [];
  for (const spec of specs) {
    const blob = await renderToPngBlob(spec.draw);
    results.push({
      fileName: spec.fileName,
      captionTitle: spec.captionTitle,
      caption: spec.caption,
      chapter: spec.chapter,
      dateTaken: spec.dateTaken,
      location: spec.location,
      dominantColor: spec.dominantColor,
      blob,
      width: 1280,
      height: 800,
    });
  }
  return results;
}
