# NOVA — Slider de saveurs 3D

Site vitrine immersif pour une marque de boisson fictive : une canette 3D
procédurale (Three.js) au centre d'un slider de saveurs où toute la scène —
couleur de la canette, étiquette, lumière d'accent, particules, fond et
interface — se transforme à chaque goût.

## Stack

- **Nuxt 3** (Vue 3, SSR pour l'interface, scène 3D montée côté client)
- **Three.js** — canette et socle GLB (`public/can.glb`, `public/base.glb`),
  éclairage HDRI (`public/hdri2.hdr`), étiquette "imprimée" générée en canvas
  et appliquée au mesh `Etiquette` du modèle, ombres douces, particules
- **GSAP** — transitions de saveur (rotation 360°, rebond, crossfade de
  l'étiquette, cascade des textes)

## Lancer le projet

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # build de production
npm run generate   # site statique (déployable sur n'importe quel CDN)
```

## Structure

| Fichier | Rôle |
| --- | --- |
| `app.vue` | Layout, textes du hero, contrôles du slider, crossfade du fond |
| `components/CanScene.client.vue` | Scène Three.js (client-only) : canette, lumières, particules, transitions |
| `composables/useFlavorSlider.js` | État partagé du slider (index, direction, navigation) |
| `utils/flavors.js` | Les 5 saveurs : textes + palette complète (canette, accent, fond, glow…) |
| `utils/createCan.js` | Habillage des GLB (canette + socle) + génération de l'étiquette en canvas |

## Interactions

- Flèches / points de navigation, **molette**, **clavier** (← →), **swipe** mobile
- **Glisser sur la canette** pour la faire tourner (inertie)
- Autoplay toutes les 7 s, réinitialisé à chaque interaction

## Ajouter une saveur

Ajouter une entrée dans `utils/flavors.js` — textes, couleur de canette,
accent, dégradé de fond, particules. Tout le reste (étiquette, lumières,
points de navigation) s'adapte automatiquement.
