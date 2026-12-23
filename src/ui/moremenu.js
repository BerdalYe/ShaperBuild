// The "…" menu: what the menu bar has in the desktop app, for browsers and
// touch screens, and the buttons there is no room for on small ones.
import { showMenu } from './overlays.js';
import { modKey } from './dom.js';
import { isTouch } from './layout.js';

export function moreMenu(app, anchor) {
  const r = anchor.getBoundingClientRect();
  const run = (cmd) => () => app.onMenu(cmd);
  const key = (k) => (isTouch() ? '' : `${modKey()}${k}`);
  const shown = (id) => document.getElementById(id)?.offsetParent != null;
  const items = [
    { label: 'New design', icon: 'plus', action: run('new') },
    { label: 'Open a file…', icon: 'folder', kbd: key('O'), action: run('open') },
    { label: 'Save as…', icon: 'save', action: run('save-as') },
    app.account.available && { label: 'Save to cloud', icon: 'cloudUp', action: run('save-cloud') },
    { label: 'Versions…', icon: 'history', action: run('versions') },
    '-',
    !shown('btn-import') && { label: 'Import…', icon: 'import', action: run('import') },
    !shown('btn-export') && { label: 'Export…', icon: 'export', action: () => app.dialogs.exportMenu({ currentTarget: anchor }) },
    !shown('btn-print') && { label: '3D print…', icon: 'printer', action: run('print') },
    !shown('mode-seg') && { label: app.visual ? 'Modeling' : 'Visualization', icon: 'color', action: () => app.setVisualization(!app.visual) },
    { label: 'Screenshot…', icon: 'camera', action: run('export-png') },
    { label: '2D drawing…', icon: 'file', action: run('drawing') },
    '-',
    // What the status bar has, where there is no status bar.
    !shown('btn-snap') && { label: 'Snap to…', icon: 'grid', action: () => app.snapMenu(anchor) },
    !shown('filter-select') && { label: 'Select only…', icon: 'select', action: () => app.filterMenu(anchor) },
    !shown('btn-settings') && { label: 'Settings', icon: 'settings', action: () => app.dialogs.settings() },
    !shown('btn-help') && { label: 'Help…', icon: 'help', action: () => app.helpMenu({ currentTarget: anchor }) },
  ].filter(Boolean);
  // No lines at the ends or two in a row.
  const list = items.filter((it, i) => it !== '-' || (i && i < items.length - 1 && items[i - 1] !== '-'));
  showMenu(r.right - 220, r.bottom + 6, list);
}
