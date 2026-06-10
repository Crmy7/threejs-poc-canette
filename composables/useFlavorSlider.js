import { FLAVORS } from '~/utils/flavors';

// État partagé du slider entre l'interface (app.vue) et la scène 3D (CanScene).
export function useFlavorSlider() {
  const index = useState('flavor-index', () => 0);
  const direction = useState('flavor-direction', () => 1);
  const isAnimating = useState('flavor-animating', () => false);

  const total = FLAVORS.length;
  const current = computed(() => FLAVORS[index.value]);

  function goTo(i, dir) {
    if (isAnimating.value) return;
    const target = (i + total) % total;
    if (target === index.value) return;
    direction.value = dir ?? (target > index.value ? 1 : -1);
    index.value = target;
  }

  const next = () => goTo(index.value + 1, 1);
  const prev = () => goTo(index.value - 1, -1);

  return { index, direction, isAnimating, current, total, goTo, next, prev };
}
