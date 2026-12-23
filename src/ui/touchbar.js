// Buttons that take the place of keys on touch screens: Cancel for Escape and
// Done for Enter, and "Select more" for whether taps add to the selection.
// They sit at the bottom of the view together with the tool hint and the bar
// for what is selected.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t } from '../core/i18n.js';
import { isTouch } from './layout.js';

export class TouchBar {
  constructor(app) {
    this.app = app;
    if (!isTouch()) return;
    const button = (cls, ic, label, run) => {
      const b = h(`button.touch-btn${cls}`, { html: `${icon(ic)}<span>${t(label)}</span>`, 'aria-label': label });
      b.addEventListener('click', () => {
        run();
        this.update();
      });
      return b;
    };
    this.more = button('.select-more', 'selectMore', 'Select more', () => {
      app.settings.additiveSelect = !app.settings.additiveSelect;
      app.saveSettings();
    });
    this.cancel = button('.touch-cancel', 'close', 'Cancel', () => this.key('Escape'));
    this.done = button('.primary', 'check', 'Done', () => this.finish());
    this.actions = h('div.touch-actions', this.cancel, this.done);
    // One stack at the bottom, so nothing covers anything else.
    const $ = (id) => document.getElementById(id);
    this.el = h('div.touch-stack', app.dim.el, h('div.touch-row', this.more, $('context-bar')), h('div.touch-row', $('tool-hint'), this.actions));
    $('viewport').append(this.el);

    app.tools.on('change', () => this.update());
    app.selection.on('change', () => this.update());
    app.doc.on('change', () => this.update());
    for (const ev of ['pointerup', 'pointercancel', 'input', 'keyup', 'focusin', 'focusout']) document.addEventListener(ev, () => this.later());
    // On a phone the view moves up when a tool's settings cover it. Not while
    // a finger holds an arrow: it would slip away. (The settings wait, too.)
    app.vp.on('grab', (on) => {
      document.body.classList.toggle('grabbing', on);
      this.place();
    });
    new ResizeObserver(() => this.place()).observe($('tool-panel'));
    this.update();
  }

  place() {
    if (document.body.classList.contains('grabbing')) return;
    document.documentElement.style.setProperty('--panel-height', `${document.getElementById('tool-panel').offsetHeight}px`);
  }

  // After the tools have handled the event.
  later() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.update());
  }

  // A shape is being drawn.
  get drawing() {
    return !!this.app.tools.active?.pts?.length;
  }

  key(key) {
    this.app.tools.active?.onKeyDown?.({ key, native: new KeyboardEvent('keydown', { key }) });
  }

  // Use the sizes typed in the boxes, end the line, or put the tool away.
  finish() {
    const { app } = this;
    if (app.visual) return app.setVisualization(false);
    if (app.dim.active && Object.keys(app.dim.locked).length) return app.dim.onCommit?.({ ...app.dim.locked });
    if (this.drawing && app.tools.active.finish) return app.tools.active.finish();
    app.tools.activate('select');
  }

  update() {
    if (!this.el) return;
    const { app } = this;
    const select = app.tools.isSelect;
    this.more.hidden = !select || !!app.visual || app.doc.isEmpty;
    const adds = !!app.settings.additiveSelect;
    this.more.classList.toggle('on', adds);
    this.more.setAttribute('aria-pressed', String(adds));
    // Panels with their own Cancel and Done buttons need no second pair.
    const own = !!app.panel.spec?.onOk;
    this.cancel.hidden = !this.drawing;
    const typing = document.activeElement?.matches('.dim-edit'); // (leaving the field uses the size)
    this.done.hidden = select ? !app.visual && !typing : own;
    this.actions.hidden = this.cancel.hidden && this.done.hidden;
  }
}
