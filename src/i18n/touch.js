// Words for fingers. On a tablet or phone the texts say "tap" where they
// say "click" with a mouse, and point at buttons instead of keys. Texts
// that need more than other words are listed in TOUCH_TEXT (and translated
// like all others, in nb.js); the rest is done by the rules below.

export const TOUCH_TEXT = {
  // Hints
  'Click to select · <kbd>Double-click</kbd> a face to select its body · Drag empty space to box-select · Right-drag to orbit': 'Tap to select · Drag to turn · Two fingers to move and zoom · Press and hold for more',
  '<b>Right-drag</b> to orbit · <b>Middle-drag</b> to pan · <b>Scroll</b> to zoom · <b>Z</b> to fit': '<b>One finger</b> turns the view · <b>Two fingers</b> move and zoom · <b>Press and hold</b> for more',
  'Click on the grid, a flat face or a sketch to start drawing': 'Drag on the grid, a flat face or a sketch to draw',
  'Click to add the next point · click the first point to close · <kbd>Enter</kbd> / double-click to finish · type a length': 'Drag to the next point · end on the first point to close',
  'Hover a curve to see which piece will be removed. Pieces are bounded by intersections with other curves.': 'Tap the piece of a curve to remove. Pieces are bounded by intersections with other curves.',
  // Settings
  'Clicking adds to the selection. Off: click replaces, Shift/Ctrl adds.': 'Tapping adds to the selection (the Select more button)',
  // Getting started
  '<b>1. Sketch.</b> Pick <b>Rectangle</b> (R) or <b>Circle</b> (C) and click on the grid. Click again to finish. Type numbers while drawing for exact sizes.': '<b>1. Sketch.</b> Pick <b>Rectangle</b> or <b>Circle</b> and drag on the grid. For exact sizes, tap where it starts and type numbers in the boxes.',
  '<b>2. Extrude.</b> Click the shaded region inside your sketch and drag the blue arrow up — or press E and type a distance.': '<b>2. Extrude.</b> Tap the shaded region inside your sketch and drag the blue arrow up — or tap <b>Extrude</b> and type a distance.',
  '<b>Navigate.</b> Right-drag to orbit, middle-drag to pan, scroll to zoom. Use the cube in the top right for standard views.': '<b>Navigate.</b> Drag with one finger to turn the view, and with two to move and zoom. Use the cube in the top right for standard views.',
  // The first tutorial
  'Swipe with <b>two fingers</b> on the trackpad, or hold the <b>right mouse button</b> and drag.<br><small>No mouse? Hold <kbd>Space</kbd> and drag, or press the arrow keys.</small>': 'Drag in the view with <b>one finger</b>.',
  'Hold the <b>right mouse button</b> and drag in the view.<br><small>On a laptop: hold <kbd>Space</kbd> and drag, or press the arrow keys.</small>': 'Drag in the view with <b>one finger</b>.',
  'Hold <kbd>Shift</kbd> and swipe with two fingers, or drag with the <b>middle mouse button</b>.<br><small>Or hold <kbd>Shift</kbd>+<kbd>Space</kbd> and drag.</small>': 'Drag in the view with <b>two fingers</b>.',
  'Drag with the <b>middle mouse button</b> (press the wheel), or hold <kbd>Shift</kbd> and right-drag.<br><small>Or hold <kbd>Shift</kbd>+<kbd>Space</kbd> and drag.</small>': 'Drag in the view with <b>two fingers</b>.',
  '<b>Pinch</b> on the trackpad, or press <kbd>+</kbd> and <kbd>−</kbd>. It zooms towards your pointer.': '<b>Pinch</b> with two fingers over the spot you want to see.',
  'Turn the <b>scroll wheel</b> over the spot you want to see, or press <kbd>+</kbd> and <kbd>−</kbd>.': '<b>Pinch</b> with two fingers over the spot you want to see.',
  'These buttons help too: <b>Fit</b> shows everything (<kbd>Z</kbd>), <b>Views</b> jumps to top/front/right, and <b>Orbit</b> / <b>Pan</b> let you drag with the left button. Click the <b>cube</b> to face a side.<br><br>Hover a button to see what it does. The <b>mouse</b> button lists every control.': 'These buttons help too: <b>Fit</b> shows everything and <b>Views</b> jumps to top/front/right. Tap the <b>cube</b> to face a side.',
  'All tools are on the right': 'All your tools',
  'Tools are grouped into <b>Sketch</b>, <b>Model</b>, <b>Transform</b>, <b>Shapes</b> and <b>Inspect</b>. Hover a tool to see what it does.<br><br>Can’t find something? Type in <b>Search tools</b> (<kbd>{mod}K</kbd>) — try “hole” or “round”.': 'Tools are grouped into <b>Sketch</b>, <b>Model</b>, <b>Transform</b>, <b>Shapes</b> and <b>Inspect</b>.<br><br>Can’t find something? Use the search — try “hole” or “round”.',
  'Click on the grid for the first corner, move the pointer, and click again for the opposite corner.<br><small>For an exact size, type <kbd>40</kbd> <kbd>Tab</kbd> <kbd>30</kbd> <kbd>Enter</kbd> after the first click.</small>': 'Drag on the grid from one corner to the opposite corner.<br><small>For an exact size, tap where the first corner should be, type the two sizes in the boxes and tap <b>Done</b>.</small>',
  'Press <kbd>Esc</kbd> (or the close button at the top of the Rectangle panel) to put the tool away.': 'Tap <b>Done</b> to put the tool away.',
  'The <b>Items</b> list shows your bodies, meshes and sketches. Click the <b>eye</b> to hide one, double-click a name to rename it, right-click for more.<br><small>Show or hide this list with <kbd>Tab</kbd>.</small>': 'The <b>Items</b> list shows your bodies, meshes and sketches. Tap the <b>eye</b> to hide one, and the dots for more.<br><small>Show or hide this list with the list button at the top.</small>',
  'Click <b>3D Print</b> to check your part (closed shape, fits your printer) and save an STL or 3MF file — or open it straight in your slicer.<br><br>Made a mistake? <b>Undo</b> with <kbd>{mod}Z</kbd>. Save your design with <kbd>{mod}S</kbd>.': '<b>3D Print</b> checks your part (closed shape, fits your printer) and saves an STL or 3MF file. On a phone it is in the <b>…</b> menu.<br><br>The arrows at the top <b>undo</b> and <b>redo</b>, and the disk saves your design.',
  'That’s the basics. A few more tips:<br>• Draw on any flat face of a body to add or cut shapes.<br>• Select a face and drag its arrow to push or pull it.<br>• {key}+K finds any tool. The <b>?</b> button has help and shortcuts.': 'That’s the basics. A few more tips:<br>• Draw on any flat face of a body to add or cut shapes.<br>• Select a face and drag its arrow to push or pull it.<br>• Press and hold on the design for more choices.',
  // The other tutorials
  'You made a hole with shapes. <b>Union</b> joins bodies and <b>Intersect</b> keeps only where they overlap.<br><br>Made a mistake? <b>Undo</b> with <kbd>{mod}Z</kbd>.': 'You made a hole with shapes. <b>Union</b> joins bodies and <b>Intersect</b> keeps only where they overlap.<br><br>Made a mistake? The arrows at the top <b>undo</b> and <b>redo</b>.',
  'Click <b>History</b> at the top of the list on the left (or press <kbd>Shift</kbd>+<kbd>H</kbd>).': 'Open the list with the button at the top, then tap <b>History</b>.',
  'Click <b>Visualization</b> at the top.': 'Tap <b>Visualization</b> at the top. On a small screen it is in the <b>…</b> menu.',
  'Click a material on the right, like <b>Walnut</b> or <b>Brushed metal</b>. Click a body first to change only that one.': 'Tap a material in the list, like <b>Walnut</b> or <b>Brushed metal</b>. Tap a body first to change only that one.',
  'Click <b>3D Print</b> at the top (or press <kbd>{mod}P</kbd>).': 'Tap <b>3D Print</b> at the top. On a phone it is in the <b>…</b> menu.',
};

const EN_KEYS = { R: 'Rectangle', C: 'Circle', L: 'Line', D: 'Dimension', E: 'Extrude', X: 'Section view' };
const NB_KEYS = { R: 'Rektangel', C: 'Sirkel', L: 'Linje', D: 'Målsett', E: 'Ekstruder', X: 'Snittvisning' };
const cap = (first, word) => (/[A-ZÆØÅ]/.test(first) ? word[0].toUpperCase() + word.slice(1) : word);

// [what to look for, what to put there], in this order.
const RULES = {
  en: [
    [/ \((?:or )?press <kbd>[^)]*\)/g, ''],
    [/,? or press <kbd>[^<]*<\/kbd>/g, ''],
    [/ \(<kbd>[^<]*<\/kbd>\)/g, ''],
    [/ \(hold Alt to skip[^)]*\)/g, ''],
    [/ (?:<kbd>)?(?:Esc|Enter)(?:<\/kbd>)? (?:cancels|puts it at the centre)\./g, ''],
    [/<kbd>([\d.]+)<\/kbd> <kbd>Tab<\/kbd> <kbd>([\d.]+)<\/kbd> <kbd>Enter<\/kbd>/g, '<kbd>$1</kbd> and <kbd>$2</kbd> in the boxes and tap <b>Done</b>'],
    [/click, click, then <kbd>Esc<\/kbd>/g, 'drag from one end to the other, then tap <b>Done</b>'],
    [/(p)ress <kbd>Enter<\/kbd> or click <b>Done<\/b>/gi, (m, p) => cap(p, 'tap <b>Done</b>')],
    [/(p)ress <kbd>(?:Esc|Enter)<\/kbd>/gi, (m, p) => cap(p, 'tap <b>Done</b>')],
    [/ in the tools on the right/g, ' in the tools'],
    [/before you press Enter/g, 'before you tap Done'],
    [/(p)ress <kbd>[A-Z]<\/kbd> for (?:a )?<b>/gi, (m, p) => cap(p, 'pick <b>')],
    [/(p)ress <kbd>([A-Z])<\/kbd>/gi, (m, p, k) => cap(p, `pick <b>${EN_KEYS[k] || k}</b>`)],
    [/\b(r)ight-click(?:ing)?\b/gi, (m, r) => cap(r, 'press and hold')],
    [/\b(c)lick(?=s?\b|ing\b|ed\b)/gi, (m, c) => cap(c, 'tap')],
    [/\b(t)ap(?=ing\b|ed\b)/gi, '$1app'],
    [/\bcomputer/g, 'device'],
  ],
  nb: [
    [/ \((?:eller )?trykk <kbd>[^)]*\)/g, ''],
    [/,? eller trykk <kbd>[^<]*<\/kbd>/g, ''],
    [/ \(<kbd>[^<]*<\/kbd>\)/g, ''],
    [/ \(hold (?:inne )?Alt [^)]*\)/g, ''],
    [/ (?:<kbd>)?(?:Esc|Enter)(?:<\/kbd>)? (?:avbryter|plasserer den i midten)\./g, ''],
    [/<kbd>([\d.,]+)<\/kbd> <kbd>Tab<\/kbd> <kbd>([\d.,]+)<\/kbd> <kbd>Enter<\/kbd>/g, '<kbd>$1</kbd> og <kbd>$2</kbd> i feltene og trykk på <b>Ferdig</b>'],
    [/klikk, klikk og så <kbd>Esc<\/kbd>/g, 'dra fra den ene enden til den andre, og trykk på <b>Ferdig</b>'],
    [/(t)rykk (så )?<kbd>Enter<\/kbd> eller klikk <b>Ferdig<\/b>/gi, '$1rykk $2på <b>Ferdig</b>'],
    [/(t)rykk (så )?<kbd>(?:Esc|Enter)<\/kbd>/gi, '$1rykk $2på <b>Ferdig</b>'],
    [/før du trykker Enter/g, 'før du trykker på Ferdig'],
    [/(t)rykk <kbd>[A-Z]<\/kbd> for <b>/gi, (m, p) => cap(p, 'velg <b>')],
    [/(t)rykk <kbd>([A-Z])<\/kbd>/gi, (m, p, k) => cap(p, `velg <b>${NB_KEYS[k] || k}</b>`)],
    [/\b(h)øyreklikk(?: på)? for/gi, '$1old inne for'],
    [/\b(h)øyreklikk(?: på)?/gi, '$1old fingeren på'],
    [/ i verktøyene til høyre/g, ' blant verktøyene'],
    [/(k)likk(?= (?!(?:<b>)?(?:på|for|der|nå|igjen|så|midt|inni|og|i|enda|når|eller|legger|velger|til)(?=[\s,.<]|$))\S)/gi, (m, k) => cap(k, 'trykk på')],
    [/(k)likk/gi, (m, k) => cap(k, 'trykk')],
    [/datamaskin(?=en\b|er\b|\b)/g, 'enhet'],
  ],
};

// A shown text (already in the right language) in words for fingers.
export function touchWords(text, lang) {
  if (!/<kbd>|click|klikk|computer|datamaskin|\bEsc\b|\bAlt\b|Enter/i.test(text)) return text;
  for (const [re, to] of RULES[lang] || RULES.en) text = text.replace(re, to);
  return text;
}
