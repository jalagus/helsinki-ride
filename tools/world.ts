// The world by blocks without the game around it: tools/world.html?at=x,z,height,towards x,towards z,towards height,hour&quality=ultra on the dev server. For looking at how it loads.
import * as THREE from 'three';
import { Town } from '../src/game/town';
import { loadWorld } from '../src/world/worldFiles';
import { loadSketch, loadTile, tilesRound } from '../src/world/sketch';
import { loadFacts } from '../src/world/facts';
import { Stage } from '../src/world/stage';
import { Plants } from '../src/world/plants';
import { Post } from '../src/world/post';
import { Sky } from '../src/world/sky';
import { noiseTexture, surfaceUniforms } from '../src/world/surfaces';
import { surfaceTextures } from '../src/world/textures';
import { TreesAhead } from '../src/world/treesAhead';
import { Waves } from '../src/world/waves';
import { finish } from '../src/world/parts';
import { worldShore } from '../src/world/worldShore';

const t0 = performance.now(), log: [string, number][] = [], mark = (s: string) => { log.push([s, Math.round(performance.now() - t0)]); console.log(s, log.at(-1)![1]); }, q = new URLSearchParams(location.search), canvas = document.querySelector('canvas')!;
const [x, z, up, tx, tz, tup, hour = 13.6] = (q.get('at') ?? '0,-240,2,0,-300,2').split(',').map(Number);
const [head, sketch] = await Promise.all([loadWorld(), loadSketch()]); const facts = await loadFacts(head.stamp); await Promise.all(tilesRound(sketch, x, z, 1300).map(({ i, j }) => loadTile(sketch, i, j))); mark('files');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, reversedDepthBuffer: true }); renderer.setSize(innerWidth, innerHeight, false); renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const holder = new THREE.Scene(), sky = new Sky(holder, renderer), noise = noiseTexture(), surfaces = surfaceUniforms(surfaceTextures(renderer), sky.dir), waves = new Waves(), post = new Post(renderer, sky, noise, waves); mark('sky');
const town = new Town(head, sketch, facts, { renderer, sky, noise, surfaces, waves }); mark('town'); finish(town.begin(x, z)); mark('light');
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.2, 9000), lamp = new THREE.SpotLight('#fff', 0), stage = new Stage(sky, town.scene, lamp); town.scene.add(lamp, lamp.target);
town.tell((f) => f.shore(finish(worldShore(sketch, head.shore, x, z)))); mark('sea'); post.enter(waves.map.image.width * 2, [0, 0], town.open.uniforms, town.lamplight);
sky.shadows(4096, 420); post.setQuality({ samples: 0, occlusion: true, reflections: true, bounce: true, steady: true, mirror: false }); post.setSize(canvas.width, canvas.height); sky.aim(hour); sky.repaint();
town.show({ quality: 'ultra', life: false, near: 110, far: 3200, grass: [{ step: 0.075, from: 0, to: 15, blades: 4 }, { step: 0.17, from: 11, to: 36, blades: 4 }, { step: 0.40, from: 28, to: 85, blades: 5 }], post: { samples: 0, occlusion: true, reflections: true, bounce: true, steady: true, mirror: false } }); town.light(sky);
const trees = new TreesAhead(); void trees.ready.then(() => { town.flora = finish(Plants.flora(renderer, trees)); mark('trees'); });
let last = performance.now(), n = 0, worst = 0, first = true, all = 0, frames = 0; const eye = new THREE.Vector3(), h = (u: number, w: number) => town.terrain.ground(u, w), blocks: [number, number][] = [];
const frame = (now: number) => {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; const clock = (now - t0) / 1000, [a, b, c, d, e, f] = state.view; camera.position.set(a, h(a, b) + c, b); camera.lookAt(d, h(d, e) + f, e); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const was = performance.now(); town.follow(camera.position, clock, dt, state.budget); worst = Math.max(worst, performance.now() - was); all += performance.now() - was; frames++; state.spent = [frames, Math.round(all)]; sky.update(camera.position, dt); town.bounce.update(camera.position, sky.look.lamps);
  post.render(stage, { scene: town.scene, camera, quality: 'ultra', cut: first || eye.distanceTo(camera.position) > 6, relit: false, time: clock, dt, hour, look: sky.look, weather: sky.weather, sun: sky.dir, aurora: 0, plants: town.plants, waterLevel: null, waterShare: 1, wakes: [], paddlers: [], grass: [], treads: [], rollers: [], bike: null, headlight: { at: lamp.position, to: lamp.target.position, power: 0 }, focus: { at: 5, blur: 0 }, dark: 0, bank: 0 }); eye.copy(camera.position);
  if (first) { first = false; mark('first picture'); } if (town.stream.built.size !== n) { n = town.stream.built.size; blocks.push([n, Math.round(performance.now() - t0)]); } state.done = town.settled(a, b, 1000) && !!town.plants; state.worst = worst; requestAnimationFrame(frame);
};
const state = { view: [x, z, up, tx, tz, tup], budget: 12, done: false, worst: 0, spent: [0, 0], log, blocks, town, sky, renderer, THREE }; Object.assign(window, { lab: state }); requestAnimationFrame(frame);
