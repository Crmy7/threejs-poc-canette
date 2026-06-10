import * as THREE from 'three';

// Habille le modèle GLB de la canette : métal poli clair + étiquette
// "imprimée" générée en canvas (deux couches pour le crossfade) + voile de
// brillance animé.
export function buildCan(gltfScene) {
  const group = new THREE.Group();
  group.add(gltfScene);

  // Normalise le modèle : hauteur 2, centré, posé sur y = 0.
  const box = new THREE.Box3().setFromObject(gltfScene);
  const size = box.getSize(new THREE.Vector3());
  gltfScene.scale.setScalar(2.0 / size.y);
  const box2 = new THREE.Box3().setFromObject(gltfScene);
  gltfScene.position.set(
    -(box2.min.x + box2.max.x) / 2,
    -box2.min.y,
    -(box2.min.z + box2.max.z) / 2,
  );

  // Aluminium clair et lumineux (col, couvercle, fond de la canette).
  const aluminum = new THREE.MeshStandardMaterial({
    color: 0xf0f2f5,
    metalness: 0.9,
    roughness: 0.26,
    envMapIntensity: 1.8,
  });

  // Étiquette brillante (vernis type impression métal).
  const labelOpts = {
    metalness: 0.58,
    roughness: 0.3,
    clearcoat: 0.65,
    clearcoatRoughness: 0.25,
  };
  const labelBaseMat = new THREE.MeshPhysicalMaterial(labelOpts);
  const labelFadeMat = new THREE.MeshPhysicalMaterial({
    ...labelOpts,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  let labelMesh = null;
  gltfScene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    if (o.material?.name === 'Etiquette') {
      labelMesh = o;
      o.material = labelBaseMat;
    } else {
      o.material = aluminum;
    }
  });

  let sheenTex = null;
  if (labelMesh) {
    // Couche de fondu (crossfade de saveur).
    const fade = new THREE.Mesh(labelMesh.geometry, labelFadeMat);
    fade.renderOrder = 2;
    fade.position.copy(labelMesh.position);
    fade.rotation.copy(labelMesh.rotation);
    fade.scale.copy(labelMesh.scale);
    labelMesh.parent.add(fade);

    // Voile de brillance qui balaye la canette (reflet "photo produit").
    sheenTex = makeSheenTexture();
    const sheenMat = new THREE.MeshBasicMaterial({
      map: sheenTex,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    const sheen = new THREE.Mesh(labelMesh.geometry, sheenMat);
    sheen.renderOrder = 3;
    sheen.position.copy(labelMesh.position);
    sheen.rotation.copy(labelMesh.rotation);
    sheen.scale.copy(labelMesh.scale);
    labelMesh.parent.add(sheen);
  }

  function setLabel(flavor) {
    const old = labelBaseMat.map;
    labelBaseMat.map = makeLabelTexture(flavor);
    labelBaseMat.needsUpdate = true;
    if (old) old.dispose();
  }

  // Prépare la nouvelle saveur sur la couche de fondu (opacité animée ailleurs).
  function prepareFade(flavor) {
    const old = labelFadeMat.map;
    labelFadeMat.map = makeLabelTexture(flavor);
    labelFadeMat.needsUpdate = true;
    labelFadeMat.opacity = 0;
    if (old) old.dispose();
  }

  // Bascule la couche de fondu vers la base une fois le crossfade terminé.
  function commitFade() {
    if (!labelFadeMat.map) return;
    const old = labelBaseMat.map;
    labelBaseMat.map = labelFadeMat.map;
    labelBaseMat.needsUpdate = true;
    labelFadeMat.map = null;
    labelFadeMat.opacity = 0;
    labelFadeMat.needsUpdate = true;
    if (old) old.dispose();
  }

  return { group, labelFadeMat, sheenTex, setLabel, prepareFade, commitFade };
}

// ---------------------------------------------------------------------------
// Étiquette v3 — design complet pleine couleur :
// fond dégradé saveur, rubans dynamiques, halftone, éclat derrière le logo,
// logo "sticker" NOVA + ENERGY détouré, bannière de goût, dos structuré
// (carte nutrition, ingrédients, code-barres, recyclage).
// Canvas 2048×1500 ≈ ratio réel circonférence/hauteur de la canette.
// ---------------------------------------------------------------------------
const W = 2048;
const H = 1500;

export function makeLabelTexture(flavor) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const col = new THREE.Color(flavor.can);
  const light = col.clone().lerp(new THREE.Color(0xffffff), 0.14).getStyle();
  const mid = col.getStyle();
  const deepC = col.clone().multiplyScalar(0.52);
  const deep = deepC.getStyle();
  const ink = col.clone().multiplyScalar(0.32).getStyle();

  // --- Fond pleine couleur. ---
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, light);
  grad.addColorStop(0.45, mid);
  grad.addColorStop(1, deep);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // --- Rubans ondulés continus sur 360° (pas de raccord). ---
  const ribbon = (yBase, amp, phase, thickness, fill) => {
    const f = (x) => yBase + amp * Math.sin((x / W) * Math.PI * 2 + phase);
    ctx.beginPath();
    for (let x = 0; x <= W; x += 32) {
      const y = f(x);
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    for (let x = W; x >= 0; x -= 32) ctx.lineTo(x, f(x) + thickness);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  ribbon(H * 0.38, 110, 0.6, 230, 'rgba(255,255,255,0.07)');
  ribbon(H * 0.5, 130, 2.6, 300, 'rgba(0,0,0,0.10)');
  ribbon(H * 0.16, 70, 4.2, 90, 'rgba(255,255,255,0.05)');

  // --- Halftone en bas (points qui s'estompent vers le haut). ---
  ctx.fillStyle = ink;
  for (let row = 0; row < 9; row++) {
    const y = H * 0.94 - row * 42;
    const r = 7 - row * 0.7;
    if (r <= 0.6) break;
    ctx.globalAlpha = 0.3 - row * 0.028;
    for (let x = (row % 2) * 24; x < W; x += 48) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // --- Étincelles (déterministes). ---
  let seed = 13;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W;
    const y = rnd() * H * 0.5 + H * 0.05;
    const s = 4 + rnd() * 12;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = 0.25 + rnd() * 0.5;
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.quadraticCurveTo(s * 0.18, -s * 0.18, s, 0);
    ctx.quadraticCurveTo(s * 0.18, s * 0.18, 0, s);
    ctx.quadraticCurveTo(-s * 0.18, s * 0.18, -s, 0);
    ctx.quadraticCurveTo(-s * 0.18, -s * 0.18, 0, -s);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // --- Cadre : liserés + micro-texte qui tourne autour. ---
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(0, 26, W, 4);
  ctx.fillRect(0, H - 30, W, 4);
  ctx.font = '600 26px "Space Grotesk", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  const band = 'NOVA ENERGY DRINK — ÉNERGIE PÉTILLANTE — 250 ML — ';
  const bandW = ctx.measureText(band).width;
  for (let x = 0; x < W; x += bandW) ctx.fillText(band, x, 66);

  // ----- FACE AVANT -----
  const fx = W * 0.25;

  // Éclat radial derrière le logo.
  const glow = ctx.createRadialGradient(fx, H * 0.3, 0, fx, H * 0.3, 460);
  glow.addColorStop(0, 'rgba(255,255,255,0.12)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(fx - 560, H * 0.3 - 560, 1120, 1120);

  // Logo "sticker" : NOVA blanc, contour profond, ombre décalée.
  ctx.save();
  ctx.translate(fx, H * 0.27);
  ctx.transform(1, 0, -0.2126, 1, 0, 0); // skewX(-12deg), comme le logo du site
  ctx.font = '400 320px "Archivo Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillText('NOVA', 10, 14);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 26;
  ctx.strokeText('NOVA', 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('NOVA', 0, 0);
  ctx.restore();

  // ENERGY détouré, italique.
  ctx.save();
  ctx.translate(fx, H * 0.435);
  ctx.transform(1, 0, -0.28, 1, 0, 0);
  ctx.font = '400 118px "Archivo Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 7;
  ctx.strokeText('ENERGY', 0, 0);
  ctx.restore();

  // Bannière de goût : capsule blanche, nom sur UNE ligne.
  const name = flavor.name.toUpperCase();
  ctx.font = '400 62px "Archivo Black", sans-serif';
  const tw = ctx.measureText(name).width;
  const bw = tw + 120;
  const bh = 108;
  const by = H * 0.56;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.roundRect(fx - bw / 2 + 6, by + 8, bw, bh, bh / 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(fx - bw / 2, by, bw, bh, bh / 2);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(fx - bw / 2 + 10, by + 10, bw - 20, bh - 20, (bh - 20) / 2);
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, fx, by + bh / 2 + 4);

  // Goût + mentions sous la bannière.
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '700 42px "Space Grotesk", sans-serif';
  drawSpacedCentered(ctx, flavor.gout, fx, H * 0.68, 10);

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '600 36px "Space Grotesk", sans-serif';
  drawSpacedCentered(ctx, 'ZÉRO SUCRE | VEGAN | 250 ML', fx, H * 0.87, 9);

  // Trait décoratif entre goût et mentions.
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(fx - 90, H * 0.775, 180, 3);

  // ----- DOS -----
  const bx = W * 0.75;

  // En-tête dos.
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.font = '400 54px "Archivo Black", sans-serif';
  ctx.save();
  ctx.translate(bx, H * 0.085);
  ctx.transform(1, 0, -0.2126, 1, 0, 0);
  ctx.fillText('NOVA® ENERGY', 0, 0);
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 30px "Space Grotesk", sans-serif';
  drawSpacedCentered(ctx, name, bx, H * 0.135, 8);

  // Carte nutrition (verre dépoli clair).
  const cw = 720;
  const chh = 600;
  const cyTop = H * 0.19;
  ctx.fillStyle = 'rgba(255,255,255,0.93)';
  ctx.beginPath();
  ctx.roundRect(bx - cw / 2, cyTop, cw, chh, 26);
  ctx.fill();

  ctx.fillStyle = '#1d1f24';
  ctx.textAlign = 'left';
  ctx.font = '700 32px "Space Grotesk", sans-serif';
  ctx.fillText('VALEURS NUTRITIONNELLES', bx - cw / 2 + 44, cyTop + 64);
  ctx.font = '500 25px "Space Grotesk", sans-serif';
  ctx.fillStyle = 'rgba(29,31,36,0.6)';
  ctx.fillText('Valeurs moyennes pour 100 ml', bx - cw / 2 + 44, cyTop + 106);

  const rows = [
    ['Énergie', '8 kJ / 2 kcal'],
    ['Matières grasses', '0 g'],
    ['Glucides', '0,4 g'],
    ['dont sucres', '0 g'],
    ['Protéines', '0 g'],
    ['Sel', '0,02 g'],
    ['Caféine', '30 mg'],
  ];
  ctx.font = '500 27px "Space Grotesk", sans-serif';
  rows.forEach(([k, v], i) => {
    const y = cyTop + 168 + i * 58;
    ctx.fillStyle = 'rgba(29,31,36,0.88)';
    ctx.fillText(k, bx - cw / 2 + 44, y);
    ctx.textAlign = 'right';
    ctx.font = '700 27px "Space Grotesk", sans-serif';
    ctx.fillText(v, bx + cw / 2 - 44, y);
    ctx.font = '500 27px "Space Grotesk", sans-serif';
    ctx.textAlign = 'left';
    if (i < rows.length - 1) {
      ctx.fillStyle = 'rgba(29,31,36,0.16)';
      ctx.fillRect(bx - cw / 2 + 44, y + 26, cw - 88, 2);
    }
  });

  // Ingrédients.
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '500 25px "Space Grotesk", sans-serif';
  ctx.fillText('Eau gazéifiée, arômes naturels, caféine (30 mg/100 ml),', bx, H * 0.645);
  ctx.fillText('guarana, vitamines B3, B6, B12. Sans édulcorants.', bx, H * 0.672);

  // Code-barres + recyclage.
  const bcX = bx - 330;
  const bcY = H * 0.73;
  ctx.fillStyle = '#f6f4f0';
  ctx.beginPath();
  ctx.roundRect(bcX, bcY, 300, 215, 10);
  ctx.fill();
  ctx.fillStyle = '#15140f';
  let x = bcX + 24;
  seed = 7;
  while (x < bcX + 264) {
    const w = 3 + (Math.floor(rnd() * 9000) % 9);
    ctx.fillRect(x, bcY + 18, Math.min(w, bcX + 264 - x), 145);
    x += w + 4 + (Math.floor(rnd() * 7000) % 7);
  }
  ctx.font = '500 26px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('7 612345 678906', bcX + 150, bcY + 188);

  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(bx + 190, bcY + 85, 50, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '700 30px "Space Grotesk", sans-serif';
  ctx.fillText('ALU', bx + 190, bcY + 85);
  ctx.font = '500 24px "Space Grotesk", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.fillText('100% recyclable', bx + 190, bcY + 168);

  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '500 24px "Space Grotesk", sans-serif';
  ctx.fillText('NOVA Drinks SA — Genève, Suisse · nova.swiss', bx, H - 64);

  // Grain d'impression léger.
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = THREE.RepeatWrapping;
  // Convention glTF : v = 0 en haut de l'image.
  texture.flipY = false;
  // L'axe V du modèle est inversé par rapport au canvas :
  // on retourne verticalement pour remettre l'impression à l'endroit.
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, -1);
  texture.offset.set(0, 1);
  return texture;
}

// Voile de brillance : fines bandes blanches diagonales très douces,
// défilent autour de la canette (offset animé dans la boucle de rendu).
function makeSheenTexture() {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const streak = (cx, width, alpha) => {
    const g = ctx.createLinearGradient(cx - width, 0, cx + width, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.translate(cx, h / 2);
    ctx.rotate(0.18);
    ctx.translate(-cx, -h / 2);
    ctx.fillStyle = g;
    ctx.fillRect(cx - width, -h, width * 2, h * 3);
    ctx.restore();
  };
  streak(w * 0.3, 70, 0.5);
  streak(w * 0.42, 26, 0.3);
  streak(w * 0.8, 44, 0.25);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = false;
  return tex;
}

function drawSpacedCentered(ctx, text, cx, y, spacing) {
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  const widths = [...text].map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (text.length - 1);
  let x = cx - total / 2;
  [...text].forEach((ch, i) => {
    ctx.fillText(ch, x, y);
    x += widths[i] + spacing;
  });
  ctx.textAlign = prevAlign;
}
