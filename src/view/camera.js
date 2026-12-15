// CAD camera: Z-up turntable orbit around a pivot, pan, zoom to cursor,
// perspective/orthographic, and animated standard views.
import * as THREE from 'three';

const DEG = Math.PI / 180;
const Z = new THREE.Vector3(0, 0, 1);
const X = new THREE.Vector3(1, 0, 0);
// Closest zoom: the screen then shows about 0.3 mm, plenty for 0.01 mm
// details. Closer than that only showed a blur and stopped the zoom dead.
export const MIN_DIST = 0.5;

export const VIEWS = {
  iso: { az: 35 * DEG, el: 28 * DEG },
  front: { az: 0, el: 0 },
  back: { az: 180 * DEG, el: 0 },
  right: { az: 90 * DEG, el: 0 },
  left: { az: -90 * DEG, el: 0 },
  top: { az: 0, el: 90 * DEG },
  bottom: { az: 0, el: -90 * DEG },
};

export class CameraRig {
  constructor() {
    this.persp = new THREE.PerspectiveCamera(35, 1, 0.1, 10000);
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -10000, 10000);
    this.useOrtho = false;
    this.target = new THREE.Vector3(0, 0, 0);
    this.dist = 220;
    this.az = VIEWS.iso.az;
    this.el = VIEWS.iso.el;
    this.aspect = 1;
    this.anim = null;
    // The model's bounding sphere (null with nothing in the scene); the
    // viewport keeps it up to date.
    this.sceneCenter = null;
    this.sceneRadius = 100;
    this.update();
  }

  get camera() {
    return this.useOrtho ? this.ortho : this.persp;
  }

  static quat(az, el) {
    const q = new THREE.Quaternion().setFromAxisAngle(Z, az);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2 - el));
    return q;
  }

  get quaternion() {
    return CameraRig.quat(this.az, this.el);
  }

  // Unit vector from target towards the camera.
  get back() {
    return new THREE.Vector3(0, 0, 1).applyQuaternion(this.quaternion);
  }

  setAspect(aspect) {
    this.aspect = aspect;
    this.update();
  }

  // Visible height (world units) at the target distance.
  get viewHeight() {
    return 2 * this.dist * Math.tan((this.persp.fov * DEG) / 2);
  }

  update() {
    const q = this.quaternion;
    const pos = new THREE.Vector3(0, 0, this.dist).applyQuaternion(q).add(this.target);
    for (const cam of [this.persp, this.ortho]) {
      cam.position.copy(pos);
      cam.quaternion.copy(q);
    }
    const r = Math.max(this.sceneRadius, 1);
    // Far enough to see the whole model from wherever the camera is.
    const reach = Math.max(this.dist, this.sceneCenter ? pos.distanceTo(this.sceneCenter) : 0) + r * 8 + 1000;
    this.persp.aspect = this.aspect;
    this.persp.near = Math.max(this.dist * 0.002, 0.01);
    this.persp.far = reach;
    this.persp.updateProjectionMatrix();
    const h = this.viewHeight / 2;
    this.ortho.left = -h * this.aspect;
    this.ortho.right = h * this.aspect;
    this.ortho.top = h;
    this.ortho.bottom = -h;
    this.ortho.near = -reach;
    this.ortho.far = reach;
    this.ortho.updateProjectionMatrix();
    for (const cam of [this.persp, this.ortho]) cam.updateMatrixWorld(true);
  }

  // World units per CSS pixel at a given world point.
  pixelSize(point, viewportHeight) {
    if (this.useOrtho) return this.viewHeight / viewportHeight;
    const d = point ? Math.max(1e-6, point.clone().sub(this.persp.position).dot(this.back.negate())) : this.dist;
    return (2 * d * Math.tan((this.persp.fov * DEG) / 2)) / viewportHeight;
  }

  orbit(dx, dy, pivot) {
    this.finishGlide();
    this.stopAnim();
    const oldQ = this.quaternion;
    this.az -= dx * 0.008;
    this.el = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this.el + dy * 0.008));
    if (pivot) {
      const delta = this.quaternion.multiply(oldQ.invert());
      this.target.sub(pivot).applyQuaternion(delta).add(pivot);
    }
    this.update();
  }

  pan(dx, dy, viewportHeight, at) {
    this.finishGlide();
    this.stopAnim();
    const s = this.pixelSize(at || this.target, viewportHeight);
    const q = this.quaternion;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    this.target.addScaledVector(right, -dx * s).addScaledVector(up, dy * s);
    this.update();
  }

  // Zoom by factor (<1 zooms in) keeping `point` fixed on screen.
  zoom(factor, point) {
    this.stopAnim();
    const f = Math.max(0.2, Math.min(5, factor));
    const newDist = Math.max(Math.min(MIN_DIST, this.dist), Math.min(1e6, this.dist * f));
    const k = newDist / this.dist;
    // Scaling the camera about `point` keeps that point fixed on screen.
    const old = this.target.clone();
    if (point) this.target.sub(point).multiplyScalar(k).add(point);
    this.dist = newDist;
    this.keepNearModel(old);
    this.update();
  }

  // Zooming at empty space must not lose the model: the point the camera
  // looks at stays within half a screen of the model, so zooming out at
  // one spot and back in at another can't fly off into nothing. A view
  // that was panned further away comes back over a few steps, not at once.
  keepNearModel(old) {
    const c = this.sceneCenter;
    if (!c) return;
    const reach = this.sceneRadius + this.viewHeight * 0.5;
    const d = this.target.distanceTo(c);
    if (d <= reach) return;
    const allowed = Math.max(reach, old.distanceTo(c) * 0.85);
    if (d > allowed) this.target.sub(c).multiplyScalar(allowed / d).add(c);
  }

  // A mouse-wheel notch glides over about a tenth of a second instead of
  // jumping in one frame; tick() plays it out. Notches add up, and the rest
  // of the glide follows the pointer.
  zoomSmooth(factor, point) {
    const log = (this.glide?.log || 0) + Math.log(factor);
    this.glide = { log, point, t: this.glide?.t ?? performance.now() };
  }

  // Apply what is left of a gliding zoom at once.
  finishGlide() {
    const g = this.glide;
    if (!g) return;
    this.glide = null;
    this.zoom(Math.exp(g.log), g.point);
  }

  stepGlide(now) {
    const g = this.glide;
    if (!g) return false;
    const a = 1 - Math.exp(-Math.max(0, now - g.t) / 40);
    g.t = now;
    let step = g.log * a;
    if (Math.abs(g.log - step) < 2e-3) step = g.log;
    g.log -= step;
    if (g.log === 0) this.glide = null;
    this.zoom(Math.exp(step), g.point);
    return true;
  }

  // Animate to a new view. view: { az, el, target?, dist? }
  animateTo(view, ms = 350) {
    this.glide = null;
    const from = { az: this.az, el: this.el, target: this.target.clone(), dist: this.dist };
    let toAz = view.az ?? this.az;
    // Rotate the short way round.
    while (toAz - from.az > Math.PI) toAz -= Math.PI * 2;
    while (toAz - from.az < -Math.PI) toAz += Math.PI * 2;
    const to = { az: toAz, el: view.el ?? this.el, target: view.target ? view.target.clone() : from.target.clone(), dist: view.dist ?? this.dist };
    this.anim = { from, to, t0: performance.now(), ms };
  }

  stopAnim() {
    this.anim = null;
  }

  // Advance the animation; returns true while animating.
  tick(now) {
    const gliding = this.stepGlide(now);
    if (!this.anim) return gliding;
    const { from, to, t0, ms } = this.anim;
    let t = Math.min(1, (now - t0) / ms);
    t = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    this.az = from.az + (to.az - from.az) * t;
    this.el = from.el + (to.el - from.el) * t;
    this.target.lerpVectors(from.target, to.target, t);
    this.dist = from.dist + (to.dist - from.dist) * t;
    this.update();
    if (t >= 1) {
      this.anim = null;
      return false;
    }
    return true;
  }

  // Frame a bounding box. Returns the view parameters.
  fitView(box, { az = this.az, el = this.el, margin = 1.25 } = {}) {
    if (!box || box.isEmpty()) return { az, el, target: new THREE.Vector3(), dist: 220 };
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const r = Math.max(sphere.radius, 1);
    const fov = this.persp.fov * DEG;
    const fitH = r / Math.sin(fov / 2);
    const fitW = r / Math.sin(Math.atan(Math.tan(fov / 2) * this.aspect));
    return { az, el, target: sphere.center.clone(), dist: Math.max(fitH, fitW) * margin * 0.9 };
  }

  // Look straight at a plane (sketch or face).
  viewForPlane(normal, center) {
    const n = normal.clone().normalize();
    const el = Math.asin(Math.max(-1, Math.min(1, n.z)));
    let az = this.az;
    if (Math.abs(n.z) < 0.999) az = Math.atan2(n.x, -n.y);
    return { az, el, target: center.clone() };
  }

  toJSON() {
    return { az: this.az, el: this.el, dist: this.dist, target: this.target.toArray(), ortho: this.useOrtho };
  }

  fromJSON(j) {
    if (!j) return;
    this.glide = null;
    this.az = j.az;
    this.el = j.el;
    this.dist = j.dist;
    this.target.fromArray(j.target);
    this.useOrtho = !!j.ortho;
    this.update();
  }
}
