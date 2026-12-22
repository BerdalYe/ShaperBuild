// Hole sizes for metric screws, in mm.
//   pass    the screw slides through (medium fit)
//   bite    the screw cuts or needs a thread in the material (tap drill size)
//   insert  a brass insert melted into printed plastic (sizes differ a little
//           between makers)
//   head    room for a cylinder head (counterbore), and how deep it sits
//   cone    a flat head (countersink), widest part
export const SCREWS = {
  M2: { pass: 2.4, bite: 1.6, insert: 3.2, head: 4.4, headDepth: 2.4, cone: 4.4 },
  M2_5: { pass: 2.9, bite: 2.05, head: 5.5, headDepth: 2.9, cone: 5.5 },
  M3: { pass: 3.4, bite: 2.5, insert: 4, head: 6.5, headDepth: 3.4, cone: 6.72 },
  M4: { pass: 4.5, bite: 3.3, insert: 5.6, head: 8, headDepth: 4.4, cone: 8.96 },
  M5: { pass: 5.5, bite: 4.2, insert: 6.4, head: 10, headDepth: 5.4, cone: 11.2 },
  M6: { pass: 6.6, bite: 5, insert: 8, head: 11, headDepth: 6.4, cone: 13.44 },
  M8: { pass: 9, bite: 6.8, insert: 9.7, head: 15, headDepth: 8.6, cone: 17.92 },
  M10: { pass: 11, bite: 8.5, head: 18, headDepth: 10.6, cone: 22.4 },
  M12: { pass: 13.5, bite: 10.2, head: 20, headDepth: 12.6, cone: 26.88 },
};

export const screwName = (key) => key.replace('_', '.');

// Which screw a name means: "M3", "m2.5", "M2,5". null if there is no such size.
export function screwKey(name) {
  const k = String(name || '')
    .trim()
    .toUpperCase()
    .replace(/[.,]/, '_')
    .replace(/^(?=\d)/, 'M');
  return SCREWS[k] ? k : null;
}

// Hole sizes for a screw. fit: 'pass' | 'bite' | 'insert'. An insert that
// is not made in this size falls back to letting the screw through.
export function screwHole(key, fit = 'pass') {
  const s = SCREWS[key];
  if (!s) return null;
  return { diameter: s[fit] ?? s.pass, headDiameter: s.head, headDepth: s.headDepth, coneDiameter: s.cone };
}
