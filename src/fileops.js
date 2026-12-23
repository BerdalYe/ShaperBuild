// Opening, saving, importing and exporting.
import { parseSTL, writeSTL, parseOBJ, writeOBJ, parse3MF, write3MF } from './core/formats.js';
import { toast, modal } from './ui/overlays.js';
import { h } from './ui/dom.js';
import { t, tn, language } from './core/i18n.js';
import { emptyState } from './core/doc.js';
import { parseDXF, writeDXF } from './core/dxf.js';
import { parseSVG } from './core/svg.js';
import { EXAMPLES, buildExample } from './examples/examples.js';
import { GROUND } from './core/plane.js';

export const PROJECT_EXT = 'shaperbuild';
const THUMBS_KEY = 'shaperbuild.thumbs.v1';
const QUALITY = { coarse: 0.1, normal: 0.03, fine: 0.01, ultra: 0.003 };

export class FileOps {
  constructor(app) {
    this.app = app;
    this.path = null;
    this.name = t('Untitled');
  }

  get native() {
    return window.native || null;
  }

  basename(p) {
    return String(p).split(/[\\/]/).pop();
  }

  stem(p) {
    return this.basename(p).replace(/\.[^.]+$/, '');
  }

  rename(name) {
    this.name = name;
    this.app.updateTitle();
  }

  // ---- unsaved changes ---------------------------------------------------

  // Returns false if the user cancelled.
  async confirmDiscard() {
    if (!this.app.doc.dirty) return true;
    const v = await modal({
      title: 'Save changes?',
      body: h('div', { text: t('Do you want to save the changes to "{name}"?', { name: this.name }) }),
      buttons: [
        { label: 'Cancel', value: 'cancel' },
        { label: "Don't Save", value: 'discard' },
        { label: 'Save', value: 'save', primary: true },
      ],
    });
    if (v === 'save') return this.save();
    return v === 'discard';
  }

  // `keep`: shapes already read from the file about to be shown.
  async reset(name = t('Untitled'), { keep = [], keepRecovery = false } = {}) {
    const app = this.app;
    this.opened = (this.opened || 0) + 1;
    app.tools.activate('select');
    app.selection.clear();
    app.setSection({ enabled: false });
    app.doc.load(emptyState());
    app.meshCache.clear();
    app.regionCache.clear();
    await app.kernel.call('retainOnly', keep).catch(() => {});
    this.path = null;
    this.name = name;
    this.cloud = null;
    if (!keepRecovery) this.clearRecovery();
    app.vp.rig.fromJSON({ az: 35 * (Math.PI / 180), el: 28 * (Math.PI / 180), dist: 220, target: [0, 0, 0], ortho: app.vp.rig.useOrtho });
    app.vp.requestRender();
    app.updateTitle();
    this.native?.setRepresentedFile('');
  }

  async newDesign() {
    if (!(await this.confirmDiscard())) return false;
    await this.reset();
    this.app.home.hide();
    return true;
  }

  // Open a ready-made example: a new design built step by step, so its
  // History can be changed.
  async openExample(id) {
    const app = this.app;
    const ex = EXAMPLES.find((e) => e.id === id);
    if (!ex || !(await this.confirmDiscard())) return false;
    await this.reset(t(ex.title));
    app.home.hide();
    try {
      await buildExample(ex, (tool, input) => app.ai.run(tool, input), (i, n) => app.busy(true, t('Building {name}… step {i} of {n}', { name: t(ex.title), i: i + 1, n })));
      app.selection.clear();
      app.tools.activate('select');
      setTimeout(() => app.vp.setView('iso', { fit: true }), 60);
      toast(t('{name} is ready. Change any step in History, or save it as your own design.', { name: t(ex.title) }), { type: 'ok', ms: 6000 });
      return true;
    } catch (err) {
      toast(t('Could not build the example: {error}', { error: err.message }), { type: 'error', ms: 7000 });
      return false;
    } finally {
      app.busy(false);
    }
  }

  async closeDesign() {
    if (!(await this.confirmDiscard())) return;
    await this.reset();
    this.app.home.show();
  }

  // ---- open ----------------------------------------------------------------

  async openDialog() {
    if (!this.native) return this.browserPick('.shaperbuild,.stl,.obj,.3mf,.step,.stp,.dxf,.svg,.png,.jpg,.jpeg,.webp,.gif,.bmp');
    const paths = await this.native.openDialog({ kind: 'open' });
    for (const p of paths) await this.openPath(p);
  }

  async importDialog() {
    if (!this.native) return this.browserPick('.stl,.obj,.3mf,.step,.stp,.dxf,.svg,.png,.jpg,.jpeg,.webp,.gif,.bmp', true);
    const paths = await this.native.openDialog({ kind: 'import', multi: true });
    for (const p of paths) await this.openPath(p, { import: true });
  }

  browserPick(accept, multiple = false) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.multiple = multiple;
    inp.onchange = async () => {
      for (const f of inp.files) await this.openData(f.name, new Uint8Array(await f.arrayBuffer()), null);
    };
    inp.click();
  }

  async openPath(path, opts = {}) {
    try {
      const data = await this.native.readFile(path);
      // (A picked file can't be saved back to in a browser.)
      await this.openData(this.basename(path), data, this.native.savesTo?.(path) === false ? null : path, opts);
    } catch (err) {
      toast(t('Could not open {name}: {error}', { name: this.basename(path), error: t(err.message) }), { type: 'error', ms: 6000 });
    }
  }

  // Route a file by extension: projects open, everything else imports.
  async openData(name, data, path, opts = {}) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    const app = this.app;
    if (ext === PROJECT_EXT) {
      if (!opts.force && !(await this.confirmDiscard())) return;
      return this.loadProject(data, path, name);
    }
    // .shapr designs keep their shapes in a closed format (Parasolid) that
    // no open-source library can read.
    if (ext === 'shapr') {
      modal({
        title: 'This file cannot be opened',
        body: h('div', h('p', { text: '.shapr files store their shapes in a closed format that ShaperBuild cannot read.' }), h('p', { text: 'Open the design in the program that made it and export it as STEP (best: the shapes stay editable) or 3MF/STL. Then import that file here.' })),
      });
      return;
    }
    if (!['stl', 'obj', '3mf', 'step', 'stp', 'dxf', 'svg', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext)) {
      toast(t('Unsupported file type: .{ext}', { ext }), { type: 'error' });
      return;
    }
    // Importing from the home screen starts a new design named after the file.
    if (!app.home.el.hidden) {
      if (!(await this.confirmDiscard())) return;
      await this.reset(this.stem(name));
      app.home.hide();
    }
    void opts;
    if (ext === 'dxf') return this.importDXF(name, data);
    if (ext === 'svg') return this.importSVG(name, data);
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext)) return this.importImage(name, data);
    return this.importData(name, data);
  }

  // A DXF drawing becomes a new sketch on the grid.
  importDXF(name, data) {
    const app = this.app;
    try {
      const { entities, skipped } = parseDXF(new TextDecoder().decode(data));
      if (!entities.length) throw new Error('no lines, arcs or circles found');
      const id = app.cmd.addSketch(GROUND, entities, { name: this.stem(name), label: `Import ${name}` });
      app.selection.set([{ kind: 'sketch', sketchId: id }]);
      const extra = Object.entries(skipped).map(([type, c]) => `${c} ${type.toLowerCase()}`);
      toast(t('Imported {name} · {n} curves{skipped}. Click its closed shapes to extrude them.', { name, n: entities.length, skipped: extra.length ? ` (${t('skipped')}: ${extra.join(', ')})` : '' }), { type: 'ok', ms: 5000 });
      setTimeout(() => app.vp.fit(app.selectionBox()), 80);
      return id;
    } catch (err) {
      toast(t('Import failed: {error}', { error: t(err.message) }), { type: 'error', ms: 6000 });
      return null;
    }
  }

  // An SVG drawing (silhouettes, logos, cut files) becomes a new sketch on
  // the grid, centred, at the size the file gives.
  importSVG(name, data) {
    const app = this.app;
    try {
      const { entities, width, height } = parseSVG(new TextDecoder().decode(data));
      if (!entities.length) throw new Error('no shapes found');
      const id = app.cmd.addSketch(GROUND, entities, { name: this.stem(name), label: `Import ${name}` });
      app.selection.set([{ kind: 'sketch', sketchId: id }]);
      toast(t('Imported {name} · {w} × {h} mm. Click its closed shapes to extrude them; Scale changes the size.', { name, w: +width.toFixed(1), h: +height.toFixed(1) }), { type: 'ok', ms: 6000 });
      setTimeout(() => app.vp.fit(app.selectionBox()), 80);
      return id;
    } catch (err) {
      toast(t('Import failed: {error}', { error: t(err.message) }), { type: 'error', ms: 6000 });
      return null;
    }
  }

  // A picture to trace: placed on the selected flat face / plane, or the grid.
  async importImage(name, data) {
    const app = this.app;
    try {
      const ext = (name.split('.').pop() || '').toLowerCase();
      const mime = { png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp' }[ext] || 'image/jpeg';
      let src = `data:${mime};base64,${toB64(data)}`;
      const img = new Image();
      img.src = src;
      await img.decode();
      let { naturalWidth: w, naturalHeight: hgt } = img;
      // Keep designs small: big photos are scaled down to 2048 pixels.
      const max = 2048;
      if (Math.max(w, hgt) > max) {
        const k = max / Math.max(w, hgt);
        const c = document.createElement('canvas');
        c.width = Math.round(w * k);
        c.height = Math.round(hgt * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        src = c.toDataURL(mime === 'image/png' ? 'image/png' : 'image/jpeg', 0.9);
        w = c.width;
        hgt = c.height;
      }
      let plane = GROUND;
      const it = app.selection.list[0];
      if (it?.kind === 'plane') plane = app.doc.plane(it.planeId).plane;
      else if (it?.kind === 'face') {
        const info = app.faceInfo(it.bodyId, it.index);
        if (info?.type === 'plane') plane = { origin: info.center, normal: info.normal, xDir: info.xDir };
      }
      const width = 100;
      app.cmd.addImage({ src, plane, width, height: (width * hgt) / w, name: this.stem(name) });
      toast('Image added. Type its real width in the bar at the bottom, then trace it with the sketch tools.', { type: 'ok', ms: 5000 });
      setTimeout(() => app.vp.fit(app.selectionBox()), 80);
    } catch (err) {
      toast(t('Could not add the image: {error}', { error: t(err.message) }), { type: 'error', ms: 5000 });
    }
  }

  // Sketches as DXF: the selected ones, or every visible sketch.
  async exportDXF({ path = null } = {}) {
    const app = this.app;
    const ids = [...new Set(app.selection.list.map((it) => it.sketchId).filter(Boolean))];
    const sketches = (ids.length ? ids.map((id) => app.doc.sketch(id)) : app.doc.sketches.filter((s) => s.visible !== false)).filter(Boolean);
    if (!sketches.length) {
      toast('Draw or select a sketch first — DXF holds 2D sketches.', { type: 'error', ms: 3500 });
      return null;
    }
    const bytes = new TextEncoder().encode(writeDXF(sketches));
    const defaultName = sketches.length === 1 ? sketches[0].name : this.name;
    let target = path;
    if (!target) {
      if (!this.native) return downloadBytes(`${defaultName}.dxf`, bytes);
      target = await this.native.saveDialog({ kind: 'dxf', defaultName });
      if (!target) return null;
    }
    await this.native.writeFile(target, bytes);
    const planes = new Set(sketches.map((s) => JSON.stringify([s.plane.normal, s.plane.origin])));
    this.exported(target, planes.size > 1 ? t('sketches on different planes are drawn on top of each other') : '', { type: 'ok', ms: 3500 });
    return target;
  }

  async importData(name, data) {
    const app = this.app;
    const ext = (name.split('.').pop() || '').toLowerCase();
    const stem = this.stem(name);
    app.busy(true, t('Importing {name}…', { name }));
    try {
      let result;
      if (ext === 'step' || ext === 'stp') {
        result = await app.kernel.call('importSTEP', { data });
      } else {
        let meshes;
        if (ext === 'stl') meshes = [{ name: stem, ...parseSTL(data) }];
        else if (ext === 'obj') meshes = [{ name: stem, ...parseOBJ(data) }];
        else meshes = (await parse3MF(data)).map((m, i) => ({ ...m, name: m.name || `${stem} ${i + 1}` }));
        result = { bodies: [], removed: [] };
        for (const m of meshes) {
          if (!m.indices.length) continue;
          const res = await app.kernel.call('importMesh', { positions: m.positions, indices: m.indices });
          for (const b of res.bodies) result.bodies.push(Object.assign(b, { importName: m.name }));
        }
        if (!result.bodies.length) throw new Error('The file contains no triangles');
      }
      const created = app.cmd.applyResult(`Import ${name}`, result);
      app.doc.replaceSilently((d) => {
        created.forEach((id, i) => {
          const r = result.bodies[i];
          d.updateBody(id, { name: r.importName || (created.length > 1 ? `${stem} ${i + 1}` : stem) });
        });
      });
      const meshInfo = result.bodies.find((b) => b.mesh.kind === 'mesh');
      const tris = result.bodies.reduce((s, b) => s + (b.mesh.triangles || 0), 0);
      if (meshInfo) {
        const leaky = result.bodies.some((b) => b.mesh.kind === 'mesh' && !b.mesh.watertight);
        // A mesh can't be filleted or pushed: offer to make it a solid body.
        const meshIds = created.filter((id, i) => result.bodies[i]?.mesh.kind === 'mesh');
        toast(t('Imported {name} · {n} triangles', { name, n: tris.toLocaleString() }) + (leaky ? ` · ${t('mesh is not watertight (booleans unavailable)')}` : ''), {
          type: leaky ? 'info' : 'ok',
          ms: leaky ? 4200 : 9000,
          action: leaky ? null : { label: t('Convert to solid'), run: () => app.cmd.convertToSolid(meshIds) },
        });
      } else toast(tn(result.bodies.length, 'Imported {name} · 1 solid body', 'Imported {name} · {n} solid bodies', { name }), { type: 'ok' });
      this.warnUnits(result);
      setTimeout(() => app.vp.fit(), 50);
      return created;
    } catch (err) {
      toast(t('Import failed: {error}', { error: t(err.message) }), { type: 'error', ms: 6000 });
      return [];
    } finally {
      app.busy(false);
    }
  }

  warnUnits(result) {
    // Very small parts were probably modelled in metres or inches.
    let max = 0;
    for (const b of result.bodies) {
      const bb = b.mesh.bbox;
      if (bb) max = Math.max(max, ...bb.max.map((v, i) => v - bb.min[i]));
    }
    if (max > 0 && max < 2) toast('This model is very small. If it was made in inches or meters, use Scale (25.4 or 1000).', { ms: 6000 });
  }

  // ---- project files -------------------------------------------------------

  async serialize({ thumbnail: withThumb = true } = {}) {
    const app = this.app;
    const state = app.doc.state;
    // Current bodies plus the shapes the history starts from (imports).
    const base = (state.history || []).filter((f) => f.op === 'base').flatMap((f) => f.bodies.map((x) => x.s));
    const ids = [...new Set([...state.bodies.map((b) => b.shapeId), ...base])];
    const raw = ids.length ? await app.kernel.call('serialize', { ids }) : {};
    const shapes = {};
    for (const [id, s] of Object.entries(raw)) {
      shapes[id] = s.kind === 'mesh' ? { kind: 'mesh', positions: toB64(new Uint8Array(s.positions.buffer, s.positions.byteOffset, s.positions.byteLength)), indices: toB64(new Uint8Array(s.indices.buffer, s.indices.byteOffset, s.indices.byteLength)) } : s;
    }
    let thumbnail = null;
    try {
      if (withThumb) thumbnail = app.vp.capture({ width: 360, height: 240 });
    } catch {}
    return {
      format: 'shaperbuild',
      version: 1,
      app: (await this.native?.info())?.version || 'dev',
      saved: new Date().toISOString(),
      camera: app.vp.rig.toJSON(),
      state: { bodies: state.bodies, sketches: state.sketches, planes: state.planes || [], axes: state.axes || [], images: state.images || [], folders: state.folders || [], history: state.history || [], variables: state.variables || [], views: state.views || [], decals: state.decals || [], drawing: state.drawing || null, seq: state.seq, units: state.units },
      shapes,
      thumbnail,
    };
  }

  async save({ as = false, path = null } = {}) {
    const app = this.app;
    // A design opened from the cloud saves back to the cloud.
    if (this.cloud && !as && !path) return this.saveToCloud();
    let target = path || (!as && this.path);
    if (!target) {
      if (!this.native) {
        toast('Saving needs the desktop app', { type: 'error' });
        return false;
      }
      target = await this.native.saveDialog({ kind: 'project', defaultName: this.name });
      if (!target) return false;
    }
    try {
      app.busy(true, 'Saving…');
      // What is on screen now is what gets saved: changes made while the file
      // is being written stay unsaved.
      const state = app.doc.state;
      const opened = this.opened;
      const json = await this.serialize();
      const bytes = await gzip(new TextEncoder().encode(JSON.stringify(json)));
      // The file being replaced becomes an older version (File → Versions).
      await this.native.keepVersion?.(target).catch(() => {});
      await this.native.writeFile(target, bytes);
      storeThumb(target, json.thumbnail);
      await this.native.addRecent(target);
      // Another design was opened meanwhile: this file is no longer its own.
      if (opened === this.opened) {
        this.path = target;
        this.name = this.stem(target);
        this.cloud = null;
        app.doc.markSaved(state);
        app.updateTitle();
        if (!app.doc.dirty) this.clearRecovery();
        this.native.setRepresentedFile(target);
      }
      toast(t('Saved {name}', { name: this.basename(target) }), { type: 'ok', ms: 1600 });
      return true;
    } catch (err) {
      toast(t('Save failed: {error}', { error: t(err.message) }), { type: 'error', ms: 6000 });
      return false;
    } finally {
      app.busy(false);
    }
  }

  // ---- cloud designs (accounts) -----------------------------------------------

  // Save the design to the signed-in account's cloud (signing in first if
  // needed). The same cloud design is replaced unless it was changed
  // elsewhere since it was opened: then you choose.
  async saveToCloud({ asNew = false, force = false } = {}) {
    const app = this.app;
    const acct = app.account;
    if (!acct.signedIn && !(await acct.signInDialog({ reason: t('Sign in to save {name} to your cloud.', { name: this.name }) }))) return false;
    try {
      app.busy(true, 'Saving to the cloud…');
      const state = app.doc.state;
      const opened = this.opened;
      const json = await this.serialize();
      const bytes = await gzip(new TextEncoder().encode(JSON.stringify(json)));
      const thumb = await smallThumb(json.thumbnail);
      const cur = asNew ? null : this.cloud;
      const res = await acct.api.save({ id: cur?.id || null, name: this.name, bytes, thumb, expected: cur?.updatedAt || null, force });
      if (res.error) throw new Error(res.error);
      if (res.conflict) {
        app.busy(false);
        const pick = await modal({
          title: 'Changed somewhere else',
          body: h('div', { text: t('{name} was changed in your cloud (on another computer?) after you opened it here.', { name: this.name }) }),
          buttons: [
            { label: 'Cancel', value: null },
            { label: 'Save as a copy', value: 'copy' },
            { label: 'Replace it', value: 'replace', primary: true, danger: true },
          ],
        });
        if (pick === 'copy') {
          this.name = t('{name} copy', { name: this.name });
          return this.saveToCloud({ asNew: true });
        }
        if (pick === 'replace') return this.saveToCloud({ force: true });
        return false;
      }
      if (opened === this.opened) {
        this.cloud = { id: res.id, updatedAt: res.updated_at };
        this.path = null;
        app.doc.markSaved(state);
        app.updateTitle();
        if (!app.doc.dirty) this.clearRecovery();
      }
      toast(t('Saved {name} to your cloud', { name: this.name }), { type: 'ok', ms: 1800 });
      app.home.refreshCloud?.();
      return true;
    } catch (err) {
      toast(t('Could not save to the cloud: {error}', { error: t(err.message) }), { type: 'error', ms: 6000 });
      return false;
    } finally {
      app.busy(false);
    }
  }

  async openFromCloud(id) {
    const app = this.app;
    if (!(await this.confirmDiscard())) return false;
    try {
      app.busy(true, 'Opening…');
      const res = await app.account.api.open(id);
      if (res.error) throw new Error(res.error);
      if (!(await this.loadProject(res.bytes, null, res.name))) return false;
      this.cloud = { id: res.id, updatedAt: res.updated_at };
      this.name = res.name;
      app.doc.markSaved();
      app.updateTitle();
      return true;
    } catch (err) {
      toast(t('Could not open it from the cloud: {error}', { error: t(err.message) }), { type: 'error', ms: 6000 });
      return false;
    } finally {
      app.busy(false);
    }
  }

  // Returns true once the design is on screen. A file that can't be read
  // leaves the open design (and its recovery copy) as it was.
  async loadProject(data, path, name, { keepRecovery = false } = {}) {
    const app = this.app;
    app.busy(true, 'Opening…');
    try {
      let json = null;
      try {
        const bytes = data[0] === 0x1f && data[1] === 0x8b ? await gunzip(data) : data;
        json = JSON.parse(new TextDecoder().decode(bytes));
      } catch (err) {
        console.warn('design file', err);
        throw new Error('The file is damaged');
      }
      if (json?.format !== 'shaperbuild' || !json.state?.bodies) throw new Error('Not a ShaperBuild design');
      const items = {};
      for (const [id, s] of Object.entries(json.shapes || {})) {
        items[id] = s.kind === 'mesh' ? { kind: 'mesh', positions: new Float32Array(fromB64(s.positions).buffer), indices: new Uint32Array(fromB64(s.indices).buffer) } : s;
      }
      const res = await app.kernel.call('deserialize', { items });
      await this.reset(this.stem(name), { keep: Object.values(res.map), keepRecovery });
      for (const [id, mesh] of Object.entries(res.meshes)) app.meshCache.set(id, mesh);
      const state = json.state;
      state.bodies = state.bodies.filter((b) => res.map[b.shapeId]).map((b) => ({ ...b, shapeId: res.map[b.shapeId] }));
      state.history = (state.history || []).map((f) => (f.op === 'base' ? { ...f, bodies: f.bodies.filter((x) => res.map[x.s]).map((x) => ({ ...x, s: res.map[x.s] })) } : f));
      app.doc.load(state);
      if (json.camera) app.vp.rig.fromJSON(json.camera);
      app.vp.requestRender();
      this.path = path;
      this.name = this.stem(name);
      if (path) {
        await this.native?.addRecent(path);
        this.native?.setRepresentedFile(path);
        storeThumb(path, json.thumbnail);
      }
      app.home.hide();
      app.updateTitle();
      return true;
    } catch (err) {
      toast(t('Could not open {name}: {error}', { name, error: t(err.message) }), { type: 'error', ms: 6000 });
      return false;
    } finally {
      app.busy(false);
    }
  }

  // ---- autosave / recovery ---------------------------------------------------

  // Every minute, keep a copy of unsaved work so a crash loses little.
  startAutosave(ms = 60000) {
    if (!this.native?.writeRecovery) return;
    clearInterval(this.autosaveTimer);
    this.autosaveTimer = setInterval(() => this.autosave(), ms);
    // Phones and tablets close apps in the background without a word.
    if (this.native.web) document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && this.autosave());
  }

  // `keep`: a copy for a restart (language change), restored without asking.
  async autosave({ keep = false } = {}) {
    const app = this.app;
    if ((!keep && !app.doc.dirty) || app.doc.isEmpty || this.autosaving || !this.native?.writeRecovery) return false;
    this.autosaving = true;
    try {
      const json = await this.serialize({ thumbnail: false });
      const bytes = await gzip(new TextEncoder().encode(JSON.stringify(json)));
      await this.native.writeRecovery(bytes, { name: this.name, path: this.path, cloud: this.cloud || null, ...(keep ? { restore: true, dirty: app.doc.dirty, untitled: this.name === t('Untitled') } : {}) });
      return true;
    } catch (err) {
      console.warn('autosave failed', err);
    } finally {
      this.autosaving = false;
    }
  }

  clearRecovery() {
    return this.native?.clearRecovery?.();
  }

  // Offer to restore work from a session that ended without saving.
  async offerRecovery() {
    const rec = await this.native?.readRecovery?.();
    if (!rec) return false;
    if (rec.meta.restore) {
      // Kept for a restart: open it again as it was.
      if (!(await this.loadProject(rec.data, null, `${rec.meta.name || t('Recovered')}.${PROJECT_EXT}`, { keepRecovery: true }))) return false;
      this.path = rec.meta.path || null;
      this.cloud = rec.meta.cloud || null;
      // "Untitled" follows the new language.
      this.name = rec.meta.untitled ? t('Untitled') : rec.meta.name || this.name;
      if (rec.meta.dirty) this.app.doc.saved = null;
      else this.app.doc.markSaved();
      this.app.updateTitle();
      await this.clearRecovery();
      return true;
    }
    const when = new Date(rec.meta.saved).toLocaleString(language() === 'nb' ? 'nb-NO' : undefined);
    const v = await modal({
      title: 'Recover unsaved work?',
      body: h('div', { text: t('ShaperBuild closed before "{name}" was saved. A copy from {when} is available.', { name: rec.meta.name || t('Untitled'), when }) }),
      buttons: [
        { label: 'Discard', value: 'discard', danger: true },
        { label: 'Recover', value: 'recover', primary: true },
      ],
    });
    if (v !== 'recover') {
      await this.clearRecovery();
      return false;
    }
    if (!(await this.loadProject(rec.data, null, `${rec.meta.name || t('Recovered')}.${PROJECT_EXT}`, { keepRecovery: true }))) return false;
    this.path = rec.meta.path || null;
    this.cloud = rec.meta.cloud || null;
    this.name = rec.meta.name || this.name;
    // Keep it marked unsaved so the user saves it properly. The copy stays
    // until then, in case ShaperBuild closes again.
    this.app.doc.saved = null;
    this.app.updateTitle();
    return true;
  }

  // ---- versions ----------------------------------------------------------------

  // Older saves of a design file; any of them can become the latest again.
  async showVersions(path = this.path) {
    const native = this.native;
    if (!native?.listVersions) return toast('Versions need the desktop app', { type: 'error' });
    if (!path) return toast('Save the design first. Every later save keeps the version before it.', { ms: 4000 });
    const list = await native.listVersions(path);
    const locale = language() === 'nb' ? 'nb-NO' : undefined;
    const body = h('div.versions');
    let close;
    if (!list.length) body.append(h('div.home-empty', { text: 'No older versions yet. Each time you save, the version before is kept here.' }));
    for (const v of list) {
      const restore = h('button.btn.small', { text: 'Restore as latest' });
      restore.addEventListener('click', async () => {
        const ok = await modal({
          title: 'Restore this version?',
          body: h('div', { text: t('The design becomes the version from {when}. The current file is kept as a version too, so you can go back.', { when: new Date(v.time).toLocaleString(locale) }) }),
          buttons: [
            { label: 'Cancel', value: false },
            { label: 'Restore', value: true, primary: true },
          ],
        });
        if (!ok) return;
        close?.(null);
        try {
          const bytes = await native.readVersion(path, v.id);
          const current = this.path === path;
          if (current && !(await this.confirmDiscard())) return;
          await native.keepVersion(path);
          await native.writeFile(path, bytes);
          await this.openPath(path, { force: current });
          toast('Restored the older version', { type: 'ok' });
        } catch (err) {
          toast(t('Could not restore: {error}', { error: t(err.message) }), { type: 'error' });
        }
      });
      body.append(h('div.version-row', h('div', h('b', { str: new Date(v.time).toLocaleString(locale) }), h('span', { str: `${Math.max(1, Math.round(v.size / 1024))} KB` })), restore));
    }
    await modal({ title: t('Versions of {name}', { name: this.stem(this.basename(path)) }), body, buttons: [{ label: 'Close', primary: true }], width: 460, bind: (c) => (close = c) });
    return list;
  }

  // ---- export ----------------------------------------------------------------

  exportIds(ids) {
    const doc = this.app.doc;
    if (ids?.length) return ids;
    const sel = this.app.cmd.selectedBodyIds();
    if (sel.length) return sel;
    return doc.bodies.filter((b) => b.visible !== false).map((b) => b.id);
  }

  // (The web version says itself where the file went.)
  exported(target, note = '', opts = { type: 'ok' }) {
    const said = this.native.web ? '' : t('Exported {name}', { name: this.basename(target) });
    if (said || note) toast([said, note].filter(Boolean).join(' — '), opts);
  }

  async exportDialog(format, ids, { path = null } = {}) {
    const app = this.app;
    const bodyIds = this.exportIds(ids);
    if (!bodyIds.length) {
      toast('There is nothing to export yet', { type: 'error' });
      return null;
    }
    const bodies = bodyIds.map((id) => app.doc.body(id));
    const defaultName = bodies.length === 1 ? bodies[0].name : this.name;
    try {
      app.busy(true, t('Exporting {format}…', { format: format.toUpperCase() }));
      let bytes;
      let mtlParts = null;
      if (format === 'step') {
        const res = await app.kernel.call('exportSTEP', { ids: bodies.map((b) => b.shapeId) });
        bytes = res.data;
        if (res.skipped) toast(tn(res.skipped, '1 mesh body was skipped (STEP needs solids)', '{n} mesh bodies were skipped (STEP needs solids)'), { ms: 4000 });
      } else {
        const tol = QUALITY[app.settings.stlQuality] ?? QUALITY.fine;
        const { parts } = await app.kernel.call('exportMeshes', { ids: bodies.map((b) => b.shapeId), tolerance: tol });
        parts.forEach((p, i) => {
          p.name = bodies[i].name;
          p.color = bodies[i].color || null;
          p.material = bodies[i].material || null;
          p.look = bodies[i].look || null;
        });
        if (format === 'stl') bytes = writeSTL(parts, { binary: app.settings.stlBinary !== false, name: this.name });
        else if (format === 'obj') {
          // Colours go in a material file next to the OBJ.
          mtlParts = parts;
          bytes = writeOBJ(parts, { mtl: `${defaultName.replace(/[\\/:*?"<>|\s]+/g, '_')}.mtl` });
        } else if (format === '3mf') bytes = write3MF(parts);
        else if (format === 'glb') bytes = await (await import('./core/exporters.js')).writeGLB(parts);
        else if (format === 'usdz') bytes = await (await import('./core/exporters.js')).writeUSDZ(parts);
      }
      app.busy(false);
      let target = path;
      const { writeMTL } = mtlParts ? await import('./core/exporters.js') : {};
      const mtlName = (file) => `${this.basename(file).replace(/\.[^.]+$/, '').replace(/[\s]+/g, '_')}.mtl`;
      if (!target) {
        if (!this.native) {
          if (mtlParts) downloadBytes(mtlName(`${defaultName}.obj`), writeMTL(mtlParts));
          return downloadBytes(`${defaultName}.${format}`, mtlParts ? writeOBJ(mtlParts, { mtl: mtlName(`${defaultName}.obj`) }) : bytes);
        }
        target = await this.native.saveDialog({ kind: format, defaultName });
        if (!target) return null;
      }
      if (mtlParts) {
        // The OBJ names its material file after itself.
        const mtl = mtlName(target);
        bytes = writeOBJ(mtlParts, { mtl });
        await this.native.writeFile(target.replace(/[^\\/]+$/, mtl), writeMTL(mtlParts));
      }
      await this.native.writeFile(target, bytes);
      this.exported(target);
      return target;
    } catch (err) {
      toast(t('Export failed: {error}', { error: t(err.message) }), { type: 'error', ms: 6000 });
      return null;
    } finally {
      app.busy(false);
    }
  }

  // pixels: [width, height] of the picture (Full HD unless given).
  async exportPNG({ path = null, pixels = [1920, 1080], transparent = false } = {}) {
    const vp = this.app.vp;
    const pr = vp.renderer.getPixelRatio();
    const url = vp.capture({ width: pixels[0] / pr, height: pixels[1] / pr, transparent });
    const bytes = fromB64(url.split(',')[1]);
    let target = path;
    if (!target) {
      if (!this.native) return downloadBytes(`${this.name}.png`, bytes);
      target = await this.native.saveDialog({ kind: 'png', defaultName: this.name });
      if (!target) return null;
    }
    await this.native.writeFile(target, bytes);
    if (!this.native.web) toast(t('Saved image {name}', { name: this.basename(target) }), { type: 'ok' });
    return target;
  }
}

// ---- helpers ---------------------------------------------------------------

export function toB64(bytes) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}

export function fromB64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function gzip(bytes) {
  const cs = new CompressionStream('gzip');
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(cs)).arrayBuffer());
}

export async function gunzip(bytes) {
  const ds = new DecompressionStream('gzip');
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer());
}

function downloadBytes(name, bytes) {
  const url = URL.createObjectURL(new Blob([bytes]));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return name;
}

// Move a thumbnail when its design file is renamed.
export function moveThumb(from, to) {
  const all = loadThumbs();
  if (!all[from]) return;
  storeThumb(to, all[from]);
  const now = loadThumbs();
  delete now[from];
  try {
    localStorage.setItem(THUMBS_KEY, JSON.stringify(now));
  } catch {}
}

// A small JPEG of a design's picture for the cloud list.
async function smallThumb(dataUrl) {
  if (!dataUrl) return null;
  try {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 240;
    c.height = 160;
    c.getContext('2d').drawImage(img, 0, 0, 240, 160);
    return c.toDataURL('image/jpeg', 0.8);
  } catch {
    return null;
  }
}

export function loadThumbs() {
  try {
    return JSON.parse(localStorage.getItem(THUMBS_KEY) || '{}');
  } catch {
    return {};
  }
}

function storeThumb(path, url) {
  if (!url) return;
  const t = loadThumbs();
  // Last again, so the newest pictures are the ones kept.
  delete t[path];
  t[path] = url;
  const keys = Object.keys(t);
  while (keys.length > 16) delete t[keys.shift()];
  try {
    localStorage.setItem(THUMBS_KEY, JSON.stringify(t));
  } catch {}
}
