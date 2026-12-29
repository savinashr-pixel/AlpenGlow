// First person in Valmora: loads the car's own interior, keeps it in the camera's eased frame, and draws the inside of the car in a second pass
// with its own near plane, so the dashboard is never cut off and the wide world keeps its depth precision.
import * as THREE from 'three';

export const INSIDE = 1; // render layer of everything that belongs to the inside of the player's car
export function createCockpit({ scene, renderer, lights, U }) {
  const root = new THREE.Group(), cam = new THREE.PerspectiveCamera(72, 1.6, 0.03, 80); root.name = 'cockpit'; root.matrixAutoUpdate = false; root.visible = false; scene.add(root); cam.matrixAutoUpdate = false; cam.layers.set(INSIDE); for (const l of lights) l.layers.enable(INSIDE);
  let lib = null, inner = null, key = '', asked = false;
  const drop = () => { if (!inner) return; root.remove(inner.group); inner.dispose(); inner = null; };
  return {
    cam, get interior() { return inner; }, get eye() { return inner?.eye || null; },
    load() { if (asked) return; asked = true; import('./interiors.js').then((m) => { lib = m; }, () => { lib = null; }); }, // without the file the car's plain cabin is used
    /** on: seen from inside. id: catalogue id (or 'patrol'). Returns true when the interior replaces the plain cabin. */
    update(on, id, color, p, frame, top, dt) {
      root.visible = on; if (!on) { if (inner) { drop(); key = ''; } return false; }
      const k = `${id}|${color}`; if (lib && k !== key) { drop(); key = k; inner = lib.createInterior(id, color || '#ff6b35', { uniforms: U }); inner.group.traverse((o) => { o.layers.set(INSIDE); o.frustumCulled = false; }); root.add(inner.group); }
      root.matrix.copy(frame.matrix); root.matrixWorldNeedsUpdate = true; if (inner) inner.update({ speed: Math.abs(p.speed || 0), topSpeed: top, nitro: p.nitro ?? 0, steer: p.steer || 0, dt, nitroActive: !!p.nitroActive, siren: !!p.siren }); return !!inner;
    },
    render(main) {
      cam.fov = main.fov; cam.aspect = main.aspect; cam.updateProjectionMatrix(); cam.matrixWorld.copy(main.matrixWorld); cam.matrixWorldInverse.copy(main.matrixWorld).invert(); cam.matrixWorldAutoUpdate = false;
      const auto = renderer.shadowMap.autoUpdate, tally = renderer.info.autoReset; renderer.info.autoReset = false; renderer.shadowMap.autoUpdate = false; renderer.autoClear = false; renderer.clearDepth(); renderer.render(scene, cam); renderer.autoClear = true; renderer.shadowMap.autoUpdate = auto; renderer.info.autoReset = tally;
    },
    dispose() { drop(); scene.remove(root); },
  };
}
