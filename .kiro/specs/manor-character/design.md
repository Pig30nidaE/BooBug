# Design

## Identity and references

The character is a curious lantern keeper in a haunted coding manor. Broad hat, visible
face, short split mantle, amber lantern and notebook identify the explorer at game scale.
The guide uses the same silhouette with cool spectral materials, retaining its distinct role.
Existing character proportions, rig and CC0 provenance remain intact. This is an original
costume, not a copy of a reference character.

- Three.js AnimationAction: weighted animation and crossfade semantics.
  https://threejs.org/docs/pages/AnimationAction.html
- Quaternius Universal Animation Library: existing humanoid rig, CC0 locomotion/action clips.
  https://quaternius.com/packs/universalanimationlibrary.html
- Quaternius Universal Base Characters: existing humanoid character and compatible rig.
  https://quaternius.com/packs/universalbasecharacters.html
- Nintendo Luigi's Mansion 3: tools and readable gestures communicate character purpose.
  https://www.nintendo.com/au/games/nintendo-switch/luigis-mansion-3/
  Applying that principle to a lantern and notebook is our design inference, not a copied asset.
- Character-design-continuity and motion-design skills: stable silhouette, secondary motion,
  readable poses and reduced-motion treatment.

## Ownership

- `game/character-motion.ts`: reusable mixer controller, gait weights, one-shot actions.
- `game/character-costume.ts`: bone-attached costume and cosmetic secondary motion.
- `game/character-geometry.ts`: reusable cloth and hat geometry.
- `game/character-effects.ts`: fixed-size footstep/contact and action effects.
- `state/character-style.ts`: cosmetic configuration and validated defaults only.
- `game/character-wardrobe.tsx`: optional controls. World owns the real character preview.
- `game/manor-actor.ts`: actor composition and lifecycle.
- `game/manor-models.ts`: essential and optional asset loading.
- `game/manor-resources.ts`: shared GPU resources and skeleton disposal.
- `game/manor-world.ts`: movement/trace clocks, reduced motion and camera integration.

## Motion contract

World movement remains authoritative. Animation reads measured speed; it never moves the
collision root. Idle/walk/run weights sum to one. Locomotion loops share phase, timed
actions blend in once, and paused trace does not advance the guide. Cloth, lean and gaze
modify presentation transforms after the mixer. The explorer uses wall time; guide effects
use trace time. No per-frame object/array creation in new hot paths. Dispose owned resources.

## Wardrobe

Provide a contained panel with labeled choices and preview poses. Opening it stops manual
input and pauses presentation. Closing restores the camera and prior follow state, while
playback remains explicitly paused. Outfit choices survive reload when storage is available;
storage failure falls back to in-memory settings. Source and execution state are untouched.

## Validation

Test blending, one-shot recovery, frame-rate behavior, config validation and bounded effects.
Record actual UI movement and outfit changes on an isolated localhost server. Inspect the
encoded recording. Do not claim human playtesting or complete C support.
