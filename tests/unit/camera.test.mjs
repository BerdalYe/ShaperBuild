// Zooming with the mouse: it follows the cursor but never loses the model.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CameraRig, MIN_DIST } from '../../src/view/camera.js';

// A 40 mm model at the origin, framed like "Zoom to fit".
function rig() {
  const r = new CameraRig();
  r.setAspect(1.6);
  r.sceneCenter = new THREE.Vector3(0, 0, 10);
  r.sceneRadius = 30;
  const v = r.fitView(new THREE.Box3(new THREE.Vector3(-20, -20, 0), new THREE.Vector3(20, 20, 20)));
  r.target.copy(v.target);
  r.dist = v.dist;
  r.update();
  return r;
}

// Where a screen point (-1..1) meets the plane through the target, as the
// viewport does for the cursor over empty space.
function emptyPoint(r, sx, sy) {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(sx, sy), r.camera);
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(r.back, r.target);
  return ray.ray.intersectPlane(plane, new THREE.Vector3());
}

test('zooming in and back out at one spot returns to the same view', () => {
  const r = rig();
  const start = { t: r.target.clone(), d: r.dist };
  const p = new THREE.Vector3(5, -5, 20);
  for (let i = 0; i < 20; i++) r.zoom(0.86, p);
  for (let i = 0; i < 20; i++) r.zoom(1 / 0.86, p);
  assert.ok(r.target.distanceTo(start.t) < 1e-6);
  assert.ok(Math.abs(r.dist - start.d) < 1e-6);
});

test('zooming out at one corner and in at the other stays at the model', () => {
  const r = rig();
  for (let i = 0; i < 30; i++) r.zoom(1.16, emptyPoint(r, -0.9, 0.9));
  // Still on screen: the model is within half a screen of the middle.
  assert.ok(r.target.distanceTo(r.sceneCenter) <= r.sceneRadius + r.viewHeight * 0.5 + 1e-6);
  for (let i = 0; i < 90; i++) r.zoom(0.86, emptyPoint(r, 0.9, -0.9));
  assert.ok(r.target.distanceTo(r.sceneCenter) <= r.sceneRadius + r.viewHeight * 0.5 + 1e-6, `target ${r.target.toArray()}`);
  assert.ok(r.dist >= MIN_DIST);
  // The model is not clipped away behind the far plane.
  assert.ok(r.persp.far > r.camera.position.distanceTo(r.sceneCenter) + r.sceneRadius);
});

test('a view panned far away comes back to the model gradually, not in one jump', () => {
  const r = rig();
  r.target.set(2000, 0, 0);
  r.update();
  r.zoom(0.86, emptyPoint(r, 0.5, 0));
  const d1 = r.target.distanceTo(r.sceneCenter);
  assert.ok(d1 < 2000 && d1 > 1500, `one step: ${d1}`);
  for (let i = 0; i < 40; i++) r.zoom(0.86, emptyPoint(r, 0.5, 0));
  assert.ok(r.target.distanceTo(r.sceneCenter) <= r.sceneRadius + r.viewHeight * 0.5 + 1e-6);
});

test('zoom stops at the closest distance without moving the view, and never jumps out', () => {
  const r = rig();
  const p = new THREE.Vector3(0, 0, 20);
  for (let i = 0; i < 200; i++) r.zoom(0.86, p);
  assert.equal(r.dist, MIN_DIST);
  const t = r.target.clone();
  r.zoom(0.86, p);
  assert.ok(r.target.equals(t));
  r.dist = 0.1;
  r.zoom(0.86, p);
  assert.equal(r.dist, 0.1);
});

test('with nothing in the scene, zoom just follows the cursor', () => {
  const r = new CameraRig();
  const p = new THREE.Vector3(500, 0, 0);
  for (let i = 0; i < 10; i++) r.zoom(1.16, p);
  assert.ok(r.target.x < -1000);
});

test('a wheel notch glides to the same view a jump would give', () => {
  const a = rig();
  const b = rig();
  const p = new THREE.Vector3(5, -5, 20);
  a.zoom(0.86, p);
  a.zoom(0.86, p);
  b.zoomSmooth(0.86, p);
  b.zoomSmooth(0.86, p);
  const t0 = b.glide.t;
  assert.equal(b.tick(t0 + 16), true, 'still gliding after one frame');
  assert.ok(b.dist > a.dist, 'part of the way there');
  for (let f = 2; f < 30 && b.tick(t0 + 16 * f); f++);
  assert.equal(b.glide, null, 'done within half a second');
  assert.ok(Math.abs(b.dist - a.dist) < 1e-6);
  assert.ok(b.target.distanceTo(a.target) < 1e-6);
});

test('orbiting during a glide finishes the zoom first; a view change drops it', () => {
  const r = rig();
  const d = r.dist;
  r.zoomSmooth(0.5, null);
  r.orbit(10, 0);
  assert.equal(r.glide, null);
  assert.ok(Math.abs(r.dist - d * 0.5) < 1e-6);
  r.zoomSmooth(0.5, null);
  r.animateTo({ az: 0, el: 0 });
  assert.equal(r.glide, null);
});
