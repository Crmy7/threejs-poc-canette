<script setup>
import gsap from 'gsap';
import { FLAVORS } from '~/utils/flavors';

const { index, current, total, next, prev, goTo, isAnimating } = useFlavorSlider();
const sceneReady = useState('scene-ready', () => false);
const hasDragged = useState('has-dragged', () => false);

// `shown` alimente les textes : il est mis à jour au milieu de l'animation
// de sortie pour que le contenu change pendant qu'il est invisible.
const shown = ref(FLAVORS[0]);

// Crossfade du fond : deux couches superposées.
const gradient = (f) =>
  `linear-gradient(168deg, ${f.bg[0]} 0%, ${f.bg[1]} 52%, ${f.bg[2]} 100%)`;
const bgA = ref(gradient(FLAVORS[0]));
const bgB = ref(gradient(FLAVORS[0]));
const activeA = ref(true);

const pad = (n) => String(n + 1).padStart(2, '0');

watch(index, (ni) => {
  const flavor = FLAVORS[ni];

  // Fond : on peint la couche cachée puis on la révèle.
  if (activeA.value) bgB.value = gradient(flavor);
  else bgA.value = gradient(flavor);
  activeA.value = !activeA.value;

  // Textes : sortie, swap du contenu, entrée en cascade.
  const tl = gsap.timeline();
  tl.to('.anim', { y: -22, opacity: 0, duration: 0.3, stagger: 0.03, ease: 'power2.in' }, 0);
  tl.to('.watermark', { opacity: 0, duration: 0.3, ease: 'power2.in' }, 0);
  tl.add(() => (shown.value = flavor));
  tl.set('.anim', { y: 26 });
  tl.to('.anim', { y: 0, opacity: 1, duration: 0.6, stagger: 0.055, ease: 'power3.out' }, '+=0.12');
  tl.to('.watermark', { opacity: 1, duration: 0.9, ease: 'power2.out' }, '<');
});

// ---------- Loader : progression simulée, complétée quand la scène est prête. ----------
const progress = ref(0);
const loaderDone = useState('loader-done', () => false);
const pv = { v: 0 };
const syncProgress = () => (progress.value = pv.v);

watch(sceneReady, (ready) => {
  if (!ready || loaderDone.value) return;
  gsap.killTweensOf(pv);
  gsap.to(pv, {
    v: 1,
    duration: 0.45,
    ease: 'power1.inOut',
    onUpdate: syncProgress,
    onComplete: () => {
      loaderDone.value = true;
      entrance();
    },
  });
});

// Animation d'entrée : tout le site se construit en cascade.
function entrance() {
  const tl = gsap.timeline({ delay: 0.25 });
  tl.from('.site-header', { y: -26, opacity: 0, duration: 0.65, ease: 'power2.out' }, 0);
  tl.from('.anim', { y: 40, opacity: 0, duration: 0.8, stagger: 0.08, ease: 'power3.out' }, 0.15);
  tl.from('.bottombar', { y: 26, opacity: 0, duration: 0.65, ease: 'power2.out' }, 0.4);
  tl.from('.watermark', { opacity: 0, duration: 1.6, ease: 'power2.out' }, 0.35);
}

// ---------- Interactions curseur : blob lumineux + parallaxe du filigrane. ----------
let moveBlobX;
let moveBlobY;
let moveWmX;
let moveWmY;

function onCursorMove(e) {
  const nx = e.clientX / innerWidth - 0.5;
  const ny = e.clientY / innerHeight - 0.5;
  moveBlobX?.(nx * 90);
  moveBlobY?.(ny * 70);
  moveWmX?.(nx * -42);
  moveWmY?.(ny * -28);
}

// Molette, clavier, swipe + autoplay.
let wheelLock = 0;
let autoplayTimer;
let touchX = null;

function restartAutoplay() {
  clearInterval(autoplayTimer);
  autoplayTimer = setInterval(() => next(), 8000);
}
function interact(fn) {
  return (...args) => {
    fn(...args);
    restartAutoplay();
  };
}
const goNext = interact(next);
const goPrev = interact(prev);
const goTab = interact((i) => goTo(i));

function onWheel(e) {
  const now = Date.now();
  if (now - wheelLock < 1200 || Math.abs(e.deltaY) < 12) return;
  wheelLock = now;
  e.deltaY > 0 ? goNext() : goPrev();
}
function onKey(e) {
  if (e.key === 'ArrowRight') goNext();
  if (e.key === 'ArrowLeft') goPrev();
}
function onTouchStart(e) {
  if (e.target.closest('.scene-canvas')) return; // le canvas sert au drag 3D
  touchX = e.touches[0].clientX;
}
function onTouchEnd(e) {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  touchX = null;
  if (Math.abs(dx) > 60) (dx < 0 ? goNext : goPrev)();
}

// Onglet masqué : rAF (donc GSAP) est suspendu — on coupe l'autoplay pour
// éviter d'empiler des transitions gelées.
function onVisibility() {
  if (document.hidden) clearInterval(autoplayTimer);
  else restartAutoplay();
}

onMounted(() => {
  // Progression simulée du loader (complétée par sceneReady).
  gsap.to(pv, { v: 0.92, duration: 2.6, ease: 'power2.out', onUpdate: syncProgress });

  // Suiveurs doux pour le blob et le filigrane.
  moveBlobX = gsap.quickTo('.backlight', 'x', { duration: 0.9, ease: 'power3' });
  moveBlobY = gsap.quickTo('.backlight', 'y', { duration: 0.9, ease: 'power3' });
  moveWmX = gsap.quickTo('.watermark-wrap', 'x', { duration: 1.2, ease: 'power3' });
  moveWmY = gsap.quickTo('.watermark-wrap', 'y', { duration: 1.2, ease: 'power3' });

  addEventListener('pointermove', onCursorMove, { passive: true });
  addEventListener('wheel', onWheel, { passive: true });
  addEventListener('keydown', onKey);
  addEventListener('touchstart', onTouchStart, { passive: true });
  addEventListener('touchend', onTouchEnd, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  restartAutoplay();
});
onBeforeUnmount(() => {
  removeEventListener('pointermove', onCursorMove);
  removeEventListener('wheel', onWheel);
  removeEventListener('keydown', onKey);
  removeEventListener('touchstart', onTouchStart);
  removeEventListener('touchend', onTouchEnd);
  document.removeEventListener('visibilitychange', onVisibility);
  clearInterval(autoplayTimer);
});
</script>

<template>
  <div class="page" :style="{ '--accent': shown.accent, '--glow': shown.glow }">
    <!-- Fond dégradé (2 couches pour le crossfade) + grain -->
    <div class="bg-layer" :style="{ backgroundImage: bgA, opacity: activeA ? 1 : 0 }" />
    <div class="bg-layer" :style="{ backgroundImage: bgB, opacity: activeA ? 0 : 1 }" />
    <div class="backlight" />
    <div class="grain" />

    <!-- Mot en filigrane derrière la canette (parallaxe curseur) -->
    <div class="watermark-wrap" aria-hidden="true">
      <div class="watermark">{{ shown.watermark }}</div>
    </div>

    <ClientOnly>
      <CanScene />
    </ClientOnly>

    <header class="site-header">
      <a class="logo" href="#">NOVA<sup>®</sup></a>
      <nav class="site-nav">
        <a href="#">Saveurs</a>
        <a href="#">Notre histoire</a>
        <a href="#">Trouver NOVA</a>
      </nav>
      <a class="btn-outline header-cta" href="#">Commander</a>
    </header>

    <main class="hero">
      <div class="hero-left">
        <p class="anim kicker">
          <span class="kicker-no">Saveur {{ pad(index) }}</span>
          <span class="kicker-sep" />
          <span>{{ shown.eyebrow }}</span>
        </p>
        <h1 class="anim flavor-name">{{ shown.name }}</h1>
        <p class="anim flavor-tagline">{{ shown.tagline }}</p>
        <p class="anim flavor-desc">{{ shown.description }}</p>
        <p class="anim flavor-notes">
          <template v-for="(note, i) in shown.notes" :key="note">
            <span v-if="i > 0" class="note-sep">/</span>{{ note }}
          </template>
        </p>
        <div class="anim hero-actions">
          <a class="btn-solid" href="#">Découvrir</a>
          <a class="link-more" href="#">Où la trouver <span aria-hidden="true">→</span></a>
        </div>
      </div>
    </main>

    <!-- Barre basse : navigation du slider -->
    <div class="bottombar">
      <div class="bb-left">
        <button class="arrow" aria-label="Saveur précédente" :disabled="isAnimating" @click="goPrev">
          <svg viewBox="0 0 24 24" fill="none"><path d="M15 5l-7 7 7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <button class="arrow" aria-label="Saveur suivante" :disabled="isAnimating" @click="goNext">
          <svg viewBox="0 0 24 24" fill="none"><path d="M9 5l7 7-7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <span class="counter">{{ pad(index) }} <em>/ {{ pad(total - 1) }}</em></span>
      </div>
      <nav class="bb-tabs" aria-label="Saveurs">
        <button
          v-for="(f, i) in FLAVORS"
          :key="f.id"
          class="tab"
          :class="{ active: i === index }"
          @click="goTab(i)"
        >
          {{ f.watermark }}
        </button>
      </nav>
      <div class="bb-right">
        <span class="drag-hint" :class="{ hidden: hasDragged }">Glissez la canette pour la faire tourner</span>
      </div>
    </div>

    <!-- Écran de chargement -->
    <div class="loader" :class="{ done: loaderDone }">
      <div class="loader-inner">
        <span class="loader-logo">NOVA<sup>®</sup></span>
        <span class="loader-bar"><span :style="{ transform: `scaleX(${progress})` }" /></span>
        <span class="loader-meta">
          <span>Énergie en charge</span>
          <span class="loader-pct">{{ Math.round(progress * 100) }}%</span>
        </span>
      </div>
    </div>
  </div>
</template>
