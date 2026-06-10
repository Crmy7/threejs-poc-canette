<script setup>
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import gsap from 'gsap';
import { FLAVORS } from '~/utils/flavors';
import { buildCan } from '~/utils/createCan';

const canvasEl = ref(null);
const { index, direction, isAnimating } = useFlavorSlider();
const sceneReady = useState('scene-ready', () => false);
const loaderDone = useState('loader-done', () => false);
const hasDragged = useState('has-dragged', () => false);

let renderer;
let rafId = 0;
let disposed = false;
const cleanups = [];

onMounted(() => {
  init().catch((err) => console.error('[CanScene]', err));
});

async function init() {
  const canvas = canvasEl.value;
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 50);
  camera.position.set(0, 1.7, 5.0);
  camera.lookAt(0, 1.02, 0);

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.32;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Chargement des assets : HDRI studio + modèle GLB de la canette.
  const [hdrTex, canGltf] = await Promise.all([
    new RGBELoader().loadAsync('/hdri2.hdr'),
    new GLTFLoader().loadAsync('/can.glb'),
  ]);
  if (disposed) return;

  // Environnement : l'HDRI fournie éclaire l'aluminium et le vernis.
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
  scene.environmentIntensity = 1.15;
  hdrTex.dispose();

  // Lumières — la lumière d'accent (contre-jour) change avec la saveur.
  const key = new THREE.DirectionalLight(0xffffff, 1.7);
  key.position.set(2.5, 5, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -3;
  key.shadow.camera.right = 3;
  key.shadow.camera.top = 4;
  key.shadow.camera.bottom = -2;
  scene.add(key);

  const rimLight = new THREE.DirectionalLight(FLAVORS[0].rim, 2.2);
  rimLight.position.set(-3, 2.5, -3.5);
  scene.add(rimLight);

  scene.add(new THREE.AmbientLight(0xffffff, 0.32));

  // Canette (GLB).
  const root = new THREE.Group();
  scene.add(root);

  const can = buildCan(canGltf.scene);
  root.add(can.group);
  can.setLabel(FLAVORS[0]);
  // Redessine l'étiquette quand la police display est chargée.
  document.fonts?.ready.then(() => !disposed && can.setLabel(FLAVORS[index.value]));

  // Ombre portée douce au sol (pas de socle).
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(2.2, 48),
    new THREE.ShadowMaterial({ opacity: 0.28 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // Particules / bulles flottantes — nuée dense répartie en profondeur.
  const COUNT = 460;
  const positions = new Float32Array(COUNT * 3);
  const speeds = new Float32Array(COUNT);
  const baseX = new Float32Array(COUNT);
  const velX = new Float32Array(COUNT);
  const velY = new Float32Array(COUNT);
  const sizes = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 7.5;
    positions[i * 3 + 1] = Math.random() * 4 - 0.4;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 5 - 0.5;
    speeds[i] = 0.06 + Math.random() * 0.28;
    baseX[i] = positions[i * 3];
    // Mélange de fines bulles et de quelques plus grosses, plus proches.
    sizes[i] = (0.02 + Math.random() * 0.05) * (Math.random() < 0.18 ? 2.1 : 1);
  }
  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  particleGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const particleMat = new THREE.PointsMaterial({
    color: FLAVORS[0].particles,
    size: 1, // multiplié par l'attribut aSize de chaque particule
    map: makeDotSprite(),
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  // Taille par particule (variété de bulles) : on multiplie gl_PointSize par aSize.
  particleMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute float aSize;\nvoid main() {')
      .replace('gl_PointSize = size;', 'gl_PointSize = size * aSize;');
  };
  const particles = new THREE.Points(particleGeo, particleMat);
  scene.add(particles);

  // Rotation : tour piloté par GSAP (changement de saveur) + drag utilisateur.
  // Décalage pour que la face avant (logo) regarde la caméra au repos.
  const FRONT_OFFSET = 1.72;
  const spin = { v: 0 };

  // Entrée de la canette : hors champ en haut, elle descend en vissant
  // (2 tours) et vient se poser en douceur — elle flotte, pas de rebond.
  can.group.position.y = 3.4;
  spin.v = -Math.PI * 4;
  watch(
    loaderDone,
    (done) => {
      if (!done) return;
      const tl = gsap.timeline({ delay: 0.15 });
      tl.to(spin, { v: 0, duration: 1.7, ease: 'power3.out' }, 0);
      tl.to(can.group.position, { y: 0, duration: 1.7, ease: 'power3.out' }, 0);
    },
    { immediate: true },
  );
  let userRot = 0;
  let userVel = 0;
  let dragging = false;
  let lastX = 0;

  const onDown = (e) => {
    dragging = true;
    hasDragged.value = true;
    lastX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    userVel = dx * 0.006;
    userRot += userVel;
  };
  const onUp = () => (dragging = false);

  // Curseur global : projection 3D pour les particules + inclinaison de la canette.
  const mouseNDC = new THREE.Vector2(0, 0);
  const mouseWorld = new THREE.Vector3(9999, 9999, 0);
  const particlePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const raycaster = new THREE.Raycaster();
  let hasPointer = false;
  let mouseYaw = 0;
  const onGlobalMove = (e) => {
    hasPointer = true;
    mouseNDC.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  };
  addEventListener('pointermove', onGlobalMove);
  cleanups.push(() => removeEventListener('pointermove', onGlobalMove));

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  cleanups.push(() => {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
  });

  // Sur desktop, la canette est décalée à droite du texte.
  const layoutPos = new THREE.Vector3();
  function layout() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    const wide = innerWidth > 900;
    layoutPos.set(wide ? 0.85 : 0, wide ? 0 : 0.7, wide ? 0 : -2.6);
    root.position.copy(layoutPos);
  }
  layout();
  addEventListener('resize', layout);
  cleanups.push(() => removeEventListener('resize', layout));

  // Transition de saveur : tour complet, rebond, crossfade de l'étiquette.
  watch(index, (ni) => {
    const flavor = FLAVORS[ni];
    const dir = direction.value;
    isAnimating.value = true;

    can.prepareFade(flavor);
    const rimColor = new THREE.Color(flavor.rim);
    const particleColor = new THREE.Color(flavor.particles);

    // Replie la rotation manuelle puis atterrit pile de face (multiple de 2pi).
    spin.v += userRot;
    userRot = 0;
    const target = Math.round(spin.v / (Math.PI * 2)) * Math.PI * 2 + Math.PI * 2 * dir;
    const tl = gsap.timeline({ onComplete: () => (isAnimating.value = false) });
    tl.to(spin, { v: target, duration: 1.3, ease: 'power3.inOut' }, 0);
    tl.to(can.group.position, { y: 0.28, duration: 0.55, ease: 'power2.out' }, 0);
    tl.to(can.group.position, { y: 0, duration: 0.75, ease: 'power2.inOut' }, 0.55);
    tl.to(can.labelFadeMat, { opacity: 1, duration: 0.7, ease: 'power2.inOut' }, 0.25);
    tl.add(() => can.commitFade(), 1.0);
    tl.to(rimLight.color, { ...pick(rimColor), duration: 0.9 }, 0.15);
    tl.to(particleMat.color, { ...pick(particleColor), duration: 0.9 }, 0.15);
  });

  // Boucle de rendu.
  const clock = new THREE.Clock();
  let frames = 0;
  function tick() {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    if (!dragging) {
      userVel *= 0.94;
      userRot += userVel - dt * 0.18; // inertie du drag + rotation continue (sens de lecture)
    }
    // Balancement doux autour de la face avant.
    can.group.rotation.y = FRONT_OFFSET + spin.v + userRot + mouseYaw + Math.sin(t * 0.5) * 0.05;
    if (can.sheenTex) can.sheenTex.offset.x = -t * 0.045; // reflet qui balaye

    // La canette tourne légèrement de gauche à droite en suivant le curseur.
    if (hasPointer) {
      const k = Math.min(dt * 4, 1);
      mouseYaw += (mouseNDC.x * 0.16 - mouseYaw) * k;
    }
    root.position.y = layoutPos.y + Math.sin(t * 0.9) * 0.02;

    // Particules : répulsion autour du curseur + rappel élastique + dérive.
    if (hasPointer) {
      raycaster.setFromCamera(mouseNDC, camera);
      raycaster.ray.intersectPlane(particlePlane, mouseWorld);
    }
    const R = 0.65;
    const pos = particleGeo.attributes.position;
    for (let i = 0; i < COUNT; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      const dx = x - mouseWorld.x;
      const dy = y - mouseWorld.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < R * R && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const f = ((1 - d / R) * 2.6 * dt) / d;
        velX[i] += dx * f;
        velY[i] += dy * f;
      }
      velX[i] += (baseX[i] - x) * 0.5 * dt; // rappel vers la position d'origine
      velX[i] *= 0.92;
      velY[i] *= 0.92;
      x += velX[i] + Math.sin(t * 0.6 + i) * 0.0008;
      y += velY[i] + speeds[i] * dt;
      if (y > 3.6) y = -0.3;
      pos.setX(i, x);
      pos.setY(i, y);
    }
    pos.needsUpdate = true;

    renderer.render(scene, camera);
    if (++frames === 3) sceneReady.value = true;
  }
  tick();
}

onBeforeUnmount(() => {
  disposed = true;
  cancelAnimationFrame(rafId);
  cleanups.forEach((fn) => fn());
  renderer?.dispose();
});

function pick(c) {
  return { r: c.r, g: c.g, b: c.b };
}

// Petit sprite rond et doux pour les particules.
function makeDotSprite() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
</script>

<template>
  <canvas ref="canvasEl" class="scene-canvas" aria-label="Canette 3D — glissez pour la faire tourner" />
</template>
