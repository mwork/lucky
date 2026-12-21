import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Experience } from '../src/scene/Experience.js';
import { PhotoWall } from '../src/scene/PhotoWall.js';
import { sampleFireworkImage } from '../src/scene/PhotoFireworks.js';
import { TreeParticles } from '../src/scene/TreeParticles.js';
import { THEMES } from '../src/config/themes.js';

function gallery() {
  const wall = new PhotoWall(null);
  const camera = new THREE.PerspectiveCamera(47, 16 / 9, 0.1, 100);
  camera.position.set(0, 4.25, 23);
  camera.lookAt(0, 4.25, 0);
  camera.updateMatrixWorld();
  wall.addPhoto({ id: 'left', dataUrl: '' });
  wall.addPhoto({ id: 'right', dataUrl: '' });
  return { wall, camera };
}

const gradient = { addColorStop() {} };
const ctx = new Proxy({}, {
  get(target, key) {
    if (key in target) return target[key];
    return key.startsWith('create') ? () => gradient : () => {};
  },
});
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
globalThis.Image = class {};

test('a completed fireworks show scatters the scene while a cancelled or failed show keeps its mode', async (t) => {
  let finishPlain;
  const events = [];
  const experience = Object.assign(Object.create(Experience.prototype), {
    mode: 'TREE',
    scatterFactor: 0,
    targetTheme: THEMES.pinkGold,
    onPhotoFireworksChange(playing, failed) { events.push([playing, failed]); },
    playFireworksWithoutPhotos(complete) { finishPlain = complete; },
    onFocusChange() {}, _emitStatus() {},
  });
  experience._initScene();
  const show = experience.photoFireworks;
  t.after(() => {
    for (const resource of [
      show, experience.photoWall, experience.treeParticles, experience.ribbonMesh,
      experience.sparkBurst, ...experience.shootingStars,
    ]) resource.dispose();
  });

  show.start([]);
  show.update(0.1, true, 390, 844);
  finishPlain();
  assert.equal(experience.mode, 'SCATTER');

  experience.setMode('TREE');
  show.start([]);
  show.update(0.1, true, 390, 844);
  show.stop();
  finishPlain();
  assert.equal(experience.mode, 'TREE');

  show.decode = async (photo) => {
    if (photo === 'bad') throw new Error('Unreadable photo');
    return sampleFireworkImage(new Uint8ClampedArray([180, 120, 90, 255]), 1, 1);
  };
  show.start(['valid', 'bad']);
  await new Promise(resolve => setImmediate(resolve));
  show.update(5, true, 390, 844);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(experience.mode, 'SCATTER');
  assert.equal(experience.scatterFactor, 1);
  assert.deepEqual(events.at(-1), [false, false]);

  experience.setMode('TREE');
  show.start(['bad']);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(experience.mode, 'TREE');
  assert.deepEqual(events.at(-1), [false, true]);
});

test('the star masks photos behind its body and keeps photos in front selectable', () => {
  const { wall, camera } = gallery();
  const tree = new TreeParticles(Object.values(THEMES)[0]);
  camera.position.y = 9.93;
  camera.lookAt(0, 9.93, 0);
  camera.updateMatrixWorld();
  tree.update(0, 0, 360 / Math.tan(47 * Math.PI / 360), 0, 1);
  wall.anyOpacityVisible = true;
  wall.items.forEach((item, index) => {
    item.cardGroup.position.set(0, 9.93, index ? 2 : -2);
    item.cardGroup.scale.setScalar(1);
    item.cardGroup.visible = true;
    item.currentOpacity = 1;
  });
  const experience = Object.assign(Object.create(Experience.prototype), {
    photoWall: wall, treeParticles: tree, camera, canvas: { clientHeight: 720 },
    renderW: 1280, renderH: 720, starPointLimit: 224,
  });
  assert.equal(tree.starDepthPoints.material.colorWrite, false);
  assert.equal(tree.starDepthPoints.material.depthWrite, true);
  assert.equal(wall.items[0].photoMat.depthTest, true);
  assert.equal(experience.resolvePhotoAtNDC(0, 0), 'right');
  wall.items[1].cardGroup.visible = false;
  assert.equal(experience.resolvePhotoAtNDC(0, 0), null);
  assert.equal(experience.resolvePhotoAtNDC(0, 0, 10), null);
  assert.equal(tree.starBodyDepthAtNDC(camera, 0.15, 0, 1280, 720, 224), Infinity);
  tree.update(0, 0, 360 / Math.tan(47 * Math.PI / 360), 0, 0.3);
  assert.equal(experience.resolvePhotoAtNDC(0, 0), 'left');
  tree.dispose();
  wall.dispose();
});

test('the star fades out in nebula mode so it no longer masks photos', () => {
  const { wall, camera } = gallery();
  const tree = new TreeParticles(Object.values(THEMES)[0]);
  camera.position.y = 5.1;
  camera.lookAt(0, 5.1, 0);
  camera.updateMatrixWorld();
  tree.update(0, 0, 360 / Math.tan(47 * Math.PI / 360), 1, 1);
  wall.anyOpacityVisible = true;
  wall.items.forEach((item, index) => {
    item.cardGroup.position.set(0, 5.1, index ? 2 : -2);
    item.cardGroup.scale.setScalar(1);
    item.cardGroup.visible = true;
    item.currentOpacity = 1;
  });
  const experience = Object.assign(Object.create(Experience.prototype), {
    photoWall: wall, treeParticles: tree, camera, canvas: { clientHeight: 720 },
    renderW: 1280, renderH: 720, starPointLimit: 224,
  });
  wall.items[1].cardGroup.visible = false;
  assert.equal(tree.starBodyDepthAtNDC(camera, 0, 0, 1280, 720, 224), Infinity);
  assert.equal(experience.resolvePhotoAtNDC(0, 0), 'left');
  tree.dispose();
  wall.dispose();
});

test('the medallion back shows the same photo mirrored horizontally', () => {
  const { wall } = gallery();
  const { photoMesh, back } = wall.items[0];
  assert.equal(back.material, photoMesh.material);
  const frontUv = photoMesh.geometry.getAttribute('uv');
  const backUv = back.geometry.getAttribute('uv');
  for (let i = 0; i < frontUv.count; i++) {
    assert.ok(Math.abs(frontUv.getX(i) + backUv.getX(i) - 1) < 1e-7);
    assert.equal(frontUv.getY(i), backUv.getY(i));
  }
  wall.dispose();
});

test('the visible foreground circle owns overlaps and empty space does not snap to one', () => {
  const { wall, camera } = gallery();
  for (let i = 0; i < wall.items.length; i++) {
    const item = wall.items[i];
    item.cardGroup.position.set(0, 4.25, i * 2);
    item.cardGroup.scale.setScalar(1);
    item.cardGroup.visible = true;
    item.currentOpacity = 1;
  }
  wall.anyOpacityVisible = true;
  assert.equal(wall.pickAtScreenPoint(camera, 0, 0, 720, 5), 'right');
  assert.equal(wall.pickAtScreenPoint(camera, 0.09, 0, 720, 5), null);
  wall.items[1].cardGroup.visible = false;
  assert.equal(wall.pickAtScreenPoint(camera, 0, 0, 720), 'left');
  wall.dispose();
});

test('the selected medallion completes two turns with a cinematic flourish', () => {
  const { wall, camera } = gallery();
  const angles = [];
  const sweepOffsets = new Set();
  let maxScale = 0;
  let maxHalo = 0;
  let maxSweep = 0;
  let sawTilt = false;
  for (let i = 0; i < 90; i++) {
    wall.update(1 / 60, 4 + i / 60, camera, 'FOCUS', 'left', 1, 1);
    const item = wall.items[0];
    angles.push(item.coin.rotation.y);
    maxScale = Math.max(maxScale, item.cardGroup.scale.x);
    maxHalo = Math.max(maxHalo, item.haloMat.opacity);
    maxSweep = Math.max(maxSweep, item.sweepMat.opacity);
    sawTilt ||= Math.abs(item.coin.rotation.x) > 0.05;
    sweepOffsets.add(item.sweepTex.offset.x);
  }
  assert.ok(angles.some((angle) => Math.cos(angle) < -0.99));
  assert.ok(Math.max(...angles) >= 3.9 * Math.PI);
  assert.ok(Math.abs(Math.cos(angles.at(-1)) - 1) < 1e-8);
  assert.ok(maxScale > 1.05, 'focus should overshoot before settling');
  assert.ok(sawTilt, 'focus should tilt on X while flipping');
  assert.ok(maxHalo > 0.2, 'focus halo should flare');
  assert.ok(maxSweep > 0.2, 'light sweep should cross the photo');
  assert.ok(sweepOffsets.size > 5, 'sweep texture should travel');
  assert.ok(Math.abs(wall.items[0].coin.rotation.x) < 1e-8);
  assert.ok(Math.abs(wall.items[0].coin.rotation.z) < 1e-8);
  assert.equal(wall.items[1].coin.rotation.y, 0);
  wall.dispose();
});

test('a circular edge has a small tolerance but two nearby edges never snap', () => {
  const { wall, camera } = gallery();
  wall.anyOpacityVisible = true;
  wall.items.forEach((item, index) => {
    item.cardGroup.position.set(index ? 0.49 : -0.49, 4.25, 0);
    item.cardGroup.scale.setScalar(1);
    item.cardGroup.visible = true;
    item.currentOpacity = 1;
  });
  assert.equal(wall.pickAtScreenPoint(camera, 0, 0, 720, 5), null);
  wall.items[1].cardGroup.visible = false;
  assert.equal(wall.pickAtScreenPoint(camera, 0, 0, 720), null);
  assert.equal(wall.pickAtScreenPoint(camera, 0, 0, 720, 5), 'left');
  wall.dispose();
});

test('portrait gallery fits the orbit and separates visible photo centers', () => {
  const { wall, camera } = gallery();
  camera.aspect = 390 / 844;
  camera.updateProjectionMatrix();
  for (let i = 0; i < 10; i++) wall.addPhoto({ id: 'photo-' + i, dataUrl: '' });
  for (let i = 0; i < 80; i++) wall.update(1 / 60, 5 + i / 60, camera, 'SCATTER', null, 1, 1);
  for (const item of wall.items) {
    const point = item.cardGroup.position.clone().project(camera);
    assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1);
    assert.equal(wall.pickAtScreenPoint(camera, point.x, point.y, 844, 5), item.id);
  }
  wall.dispose();
});
