// Start screen: new design, open, import, recent designs and tutorials.
import { h, clear, escapeHtml } from './dom.js';
import { icon } from './icons.js';
import { loadThumbs, moveThumb } from '../fileops.js';
import { showMenu, modal, toast, confirmDialog } from './overlays.js';
import { t, language } from '../core/i18n.js';
import { LESSONS, LEVELS } from './lessons.js';
import { EXAMPLES } from '../examples/examples.js';

// "2 days ago", in the app's language.
function ago(ms) {
  const fmt = new Intl.RelativeTimeFormat(language() === 'nb' ? 'nb' : 'en', { numeric: 'auto' });
  const s = (ms - Date.now()) / 1000;
  for (const [unit, size] of [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
    if (Math.abs(s) >= size) return fmt.format(Math.round(s / size), unit);
  }
  return fmt.format(0, 'minute');
}

export class Home {
  constructor(el, app) {
    this.el = el;
    this.app = app;
  }

  accountButton() {
    if (!this.watchingAccount) {
      this.watchingAccount = true;
      this.app.account.on(() => this.refreshCloud());
    }
    return this.app.account.button();
  }

  // Fill the cloud section: signed in, the account's designs; else nothing.
  async refreshCloud() {
    const sec = this.cloudSection;
    const acct = this.app.account;
    if (!sec) return;
    if (!acct.signedIn) {
      clear(sec);
      return;
    }
    const res = await acct.api.list();
    if (sec !== this.cloudSection) return;
    clear(sec);
    sec.append(h('div.home-sec', h('h2', { text: 'Cloud designs' }), Array.isArray(res) ? h('span.count', { str: String(res.length) }) : null));
    if (!Array.isArray(res)) {
      sec.append(h('div.home-empty.small', h('div', { str: t('Could not load your cloud designs: {error}', { error: res?.error || '' }) })));
      return;
    }
    if (!res.length) {
      const up = h('button.btn', { html: `${icon('cloudUp')}<span>${escapeHtml(t('Save the open design to the cloud'))}</span>` });
      up.addEventListener('click', () => this.app.files.saveToCloud());
      sec.append(h('div.home-empty.small', h('div.he-icon', { html: icon('cloud') }), h('div', { text: 'Designs you save to the cloud show up here, on every device you sign in on.' }), this.app.doc.isEmpty ? null : up));
      return;
    }
    const grid = h('div.recent-grid.cloud-grid');
    for (const p of res) {
      const thumb = h('div.thumb');
      if (p.thumb) thumb.style.backgroundImage = `url(${p.thumb})`;
      else thumb.append(h('span.thumb-empty', { html: icon('cloud') }));
      const more = h('span.rc-more', { html: icon('more'), title: 'More', role: 'button' });
      const card = h('button.recent-card.cloud-card', thumb, h('div.meta', h('b', { str: p.name }), h('span.rc-when', { str: t('Changed {when}', { when: ago(Date.parse(p.updated_at)) }) }), h('span.rc-path', { html: `${icon('cloud')}<span>${escapeHtml(t('In your cloud'))}</span>` })), more);
      card.dataset.cloud = p.id;
      const menu = (e) => {
        e.preventDefault();
        showMenu(e.clientX, e.clientY, [
          { label: 'Open', icon: 'folder', action: () => this.app.files.openFromCloud(p.id) },
          { label: 'Rename…', icon: 'edit', action: () => this.renameCloud(p) },
          '-',
          { label: 'Delete from the cloud…', icon: 'trash', danger: true, action: () => this.deleteCloud(p) },
        ]);
      };
      card.addEventListener('click', (e) => (more.contains(e.target) ? menu(e) : this.app.files.openFromCloud(p.id)));
      card.addEventListener('contextmenu', menu);
      grid.append(card);
    }
    sec.append(grid);
  }

  revealCloud() {
    setTimeout(() => this.cloudSection?.scrollIntoView({ block: 'start' }), 80);
    if (!this.app.account.signedIn) this.app.account.signInDialog();
  }

  async renameCloud(p) {
    const inp = h('input.text-input', { type: 'text', value: p.name });
    const ok = await modal({ title: 'Rename', body: inp, buttons: [{ label: 'Cancel', value: false }, { label: 'Rename', value: true, primary: true }] });
    if (!ok || !inp.value.trim() || inp.value.trim() === p.name) return;
    const res = await this.app.account.api.rename(p.id, inp.value.trim());
    if (res?.error) toast(res.error, { type: 'error' });
    if (this.app.files.cloud?.id === p.id && !res?.error) {
      this.app.files.name = res.name;
      this.app.updateTitle();
    }
    this.refreshCloud();
  }

  async deleteCloud(p) {
    const ok = await confirmDialog('Delete from the cloud?', t('{name} will be deleted from your cloud on every device. This cannot be undone.', { name: p.name }), { ok: 'Delete', danger: true });
    if (!ok) return;
    const res = await this.app.account.api.remove(p.id);
    if (res?.error) toast(res.error, { type: 'error' });
    if (this.app.files.cloud?.id === p.id) this.app.files.cloud = null;
    this.refreshCloud();
  }

  async show() {
    const app = this.app;
    if (!app.tools.isSelect) app.tools.cancel();
    const native = window.native;
    const turn = (this.turn = {});
    const recent = (await native?.getRecent()) || [];
    const times = (await native?.fileTimes?.(recent).catch(() => null)) || {};
    const info = await native?.info().catch(() => null);
    if (this.turn !== turn) return; // left, or shown again, in the meantime
    const thumbs = loadThumbs();
    clear(this.el);

    // ---- left: what you can do ----
    const side = (ic, label, fn, cls = '') => {
      const b = h(`button.hs-btn${cls}`, { html: `${icon(ic)}<span>${escapeHtml(label)}</span>` });
      b.addEventListener('click', fn);
      return b;
    };
    const help = side('help', t('Help'), (e) => app.helpMenu(e));
    const sidebar = h(
      'aside.home-side',
      h('div.hs-brand', h('div.logo', { html: icon('logo', 'logo') }), h('b', { str: 'ShaperBuild' })),
      side('plus', t('New design'), () => app.files.newDesign(), '.primary'),
      side('folder', t('Open…'), () => app.files.openDialog()),
      side('import', t('Import…'), () => app.files.importDialog()),
      h('div.hs-sep'),
      side('learn', t('Tutorials'), () => app.tutorial.library()),
      native?.showDesignsFolder ? side('folder2', t('Designs folder'), () => native.showDesignsFolder()) : null,
      h('div.hs-grow'),
      app.account.available ? this.accountButton() : null,
      side('settings', t('Settings'), () => app.dialogs.settings()),
      help,
      info?.version ? h('div.hs-version', { str: t('Version {v}', { v: info.version }) }) : null,
    );

    // ---- right: your work and what to learn ----
    const main = h('div.home-main');
    if (!app.doc.isEmpty || app.files.path) {
      const back = h('button.home-back', { html: `${icon('chevron')}<span>${escapeHtml(t('Back to {name}', { name: app.files.name }))}</span>` });
      back.addEventListener('click', () => this.hide());
      main.append(back);
    }
    main.append(h('div.home-head', h('h1', { text: 'Welcome to ShaperBuild' }), h('p', { text: 'Sketch, model and print — precise 3D design' })));

    // Continue learning: the next tutorial not finished yet.
    const next = app.tutorial.nextLesson;
    const doneCount = app.tutorial.done.size;
    if (next && !app.settings.hideNextTutorial) {
      const level = LEVELS.find((l) => l.id === next.level);
      const start = h('button.btn.primary.hn-start', { html: `${icon('play')}<span>${escapeHtml(doneCount ? t('Start') : t('Start the tutorial'))}</span>` });
      start.addEventListener('click', () => app.tutorial.start(next.id));
      const all = h('button.btn.hn-all', { text: 'All tutorials' });
      all.addEventListener('click', () => app.tutorial.library());
      // Hide this card for good; the tutorials stay in the sidebar.
      const hide = h('button.hn-close', { html: icon('close'), title: t('Hide this (Tutorials stays in the sidebar)'), 'aria-label': t('Hide') });
      hide.addEventListener('click', () => {
        app.settings.hideNextTutorial = true;
        app.saveSettings();
        hide.closest('.home-next')?.remove();
      });
      main.append(
        h(
          'section.home-next',
          h('div.hn-icon', { html: icon(next.icon) }),
          h(
            'div.hn-text',
            h('span.hn-kicker', { str: `${doneCount ? t('Next tutorial') : t('New here?')} · ${t(level.label)} · ${t('{n} min', { n: next.minutes })}` }),
            h('b', { text: next.title }),
            h('span', { text: next.desc }),
            h('div.hn-progress', h('div', { style: { width: `${(doneCount / LESSONS.length) * 100}%` } })),
            h('small', { str: t('{done} of {n} tutorials done', { done: doneCount, n: LESSONS.length }) }),
          ),
          h('div.hn-buttons', start, all),
          hide,
        ),
      );
    }

    // Recent designs.
    main.append(h('div.home-sec', h('h2', { text: 'Recent designs' }), recent.length ? h('span.count', { str: String(recent.length) }) : null));
    if (recent.length) {
      const grid = h('div.recent-grid');
      for (const p of recent) {
        const name = p.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
        const thumb = h('div.thumb');
        if (thumbs[p]) thumb.style.backgroundImage = `url(${thumbs[p]})`;
        else thumb.append(h('span.thumb-empty', { html: icon('box') }));
        const more = h('span.rc-more', { html: icon('more'), title: 'More', role: 'button' });
        const when = times[p];
        const missing = p in times && when === null;
        const card = h(
          `button.recent-card${missing ? '.missing' : ''}`,
          thumb,
          h('div.meta', h('b', { str: name }), h('span.rc-when', { str: missing ? t('File not found') : when ? t('Changed {when}', { when: ago(when) }) : '' }), window.native?.web ? h('span.rc-path', { text: 'On this device' }) : h('span.rc-path', { str: p, title: p })),
          more,
        );
        card.dataset.path = p;
        card.addEventListener('click', (e) => {
          if (more.contains(e.target)) return this.cardMenu(e, p, name);
          this.app.files.openPath(p);
        });
        card.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          this.cardMenu(e, p, name);
        });
        grid.append(card);
      }
      main.append(grid);
    } else {
      const create = h('button.btn.primary', { html: `${icon('plus')}<span>${escapeHtml(t('New design'))}</span>` });
      create.addEventListener('click', () => app.files.newDesign());
      main.append(h('div.home-empty', h('div.he-icon', { html: icon('box') }), h('div', { text: 'Designs you save will show up here.' }), create));
    }

    // Designs in the cloud (when signed in).
    this.cloudSection = h('div.home-cloud');
    main.append(this.cloudSection);
    this.refreshCloud();

    // Ready-made examples to open and change.
    main.append(h('div.home-sec', h('h2', { text: 'Examples' }), h('span.count', { str: String(EXAMPLES.length) })));
    const examples = h('div.recent-grid.example-grid');
    for (const ex of EXAMPLES) {
      const thumb = h('div.thumb');
      thumb.style.backgroundImage = `url(examples/thumbs/${ex.id}.jpg)`;
      const card = h('button.recent-card.example-card', thumb, h('div.meta', h('b', { text: ex.title }), h('span.ex-desc', { text: ex.desc })));
      card.dataset.example = ex.id;
      card.addEventListener('click', () => app.files.openExample(ex.id));
      examples.append(card);
    }
    main.append(examples);

    // Every tutorial, easy to hard.
    main.append(h('div.home-sec', h('h2', { text: 'Tutorials' }), h('span.count', { str: t('{done} of {n} done', { done: doneCount, n: LESSONS.length }) })));
    const done = app.tutorial.done;
    const lessons = h('div.home-lessons');
    for (const l of LESSONS) {
      const level = LEVELS.find((x) => x.id === l.level);
      const card = h(
        `button.home-lesson${done.has(l.id) ? '.done' : ''}`,
        h('span.hl-top', h('span.hl-ic', { html: icon(l.icon) }), h(`span.hl-level.lv${l.level}`, { text: level.label }), done.has(l.id) ? h('span.hl-check', { html: icon('check'), title: 'Done' }) : null),
        h('b', { text: l.title }),
        h('span.hl-desc', { text: l.desc }),
        h('span.hl-min', { str: t('{n} min', { n: l.minutes }) }),
      );
      card.dataset.lesson = l.id;
      card.addEventListener('click', () => app.tutorial.start(l.id));
      lessons.append(card);
    }
    main.append(lessons);

    this.el.append(sidebar, h('div.home-scroll', main));
    this.el.hidden = false;
    app.starter?.update();
  }

  // Open, rename, duplicate, versions, show in folder, remove, bin.
  cardMenu(e, p, name) {
    const files = this.app.files;
    const native = window.native;
    const run = (fn) => async () => {
      try {
        await fn();
      } catch (err) {
        toast(t(err.message), { type: 'error' });
      }
      if (!this.el.hidden) this.show();
    };
    showMenu(e.clientX, e.clientY, [
      { label: 'Open', icon: 'folder', action: () => files.openPath(p) },
      {
        label: 'Rename…',
        icon: 'edit',
        action: run(async () => {
          const input = h('input', { type: 'text', value: name });
          const ok = await modal({ title: 'Rename design', body: h('div.form-row', h('label', { text: 'Name' }), input), buttons: [{ label: 'Cancel', value: false }, { label: 'Rename', value: true, primary: true }] });
          if (!ok || !input.value.trim() || input.value.trim() === name) return;
          const to = await native.renameFile(p, input.value.trim());
          moveThumb(p, to);
          if (files.path === p) {
            files.path = to;
            files.name = files.stem(to);
            this.app.updateTitle();
          }
        }),
      },
      { label: 'Duplicate', icon: 'duplicate', action: run(() => native.duplicateFile(p)) },
      { label: 'Versions…', icon: 'history', action: () => files.showVersions(p) },
      native.showInFolder ? { label: 'Show in folder', icon: 'folder', action: () => native.showInFolder(p) } : { label: 'Save a copy as a file…', icon: 'export', action: run(() => native.exportFile(p)) },
      '-',
      native.removeRecent && { label: 'Remove from this list', icon: 'close', action: run(() => native.removeRecent(p)) },
      native.deleteFile && {
        label: 'Delete…',
        icon: 'trash',
        danger: true,
        action: run(async () => {
          if (files.path === p) throw new Error('Close this design before deleting it');
          const ok = await confirmDialog('Delete this design?', t('"{name}" and its older versions will be deleted from this device. This cannot be undone.', { name }), { ok: 'Delete', danger: true });
          if (ok) await native.deleteFile(p);
        }),
      },
      native.trashFile && {
        label: 'Move to the bin…',
        icon: 'trash',
        danger: true,
        action: run(async () => {
          if (files.path === p) throw new Error('Close this design before moving it to the bin');
          const ok = await modal({ title: 'Move to the bin?', body: h('div', { text: t('"{name}" goes to the bin (recycle bin). You can get it back from there.', { name }) }), buttons: [{ label: 'Cancel', value: false }, { label: 'Move to the bin', value: true, danger: true }] });
          if (ok) await native.trashFile(p);
        }),
      },
    ].filter(Boolean));
  }

  hide() {
    this.turn = null;
    this.el.hidden = true;
    this.app.vp.resize();
    this.app.starter?.update();
  }
}
