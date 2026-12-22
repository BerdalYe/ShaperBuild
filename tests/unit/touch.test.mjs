// Tablets, phones and the web version: words for fingers, PDFs, versions.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { setLanguage, setTouchWords, t } from '../../src/core/i18n.js';
import { TOUCH_TEXT } from '../../src/i18n/touch.js';
import { NB as nb } from '../../src/i18n/nb.js';
import { jpegPDF } from '../../src/core/pdf.js';
import { fromRelease, newer } from '../../src/platform/web.js';

const read = (f) => fs.readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');

test('the texts of the tutorials are about fingers on a touch screen', () => {
  const lessons = read('ui/lessons.js');
  // Every text of a lesson that has a translation.
  const texts = Object.keys(nb).filter((en) => lessons.includes(JSON.stringify(en).slice(1, -1)) || lessons.includes(en.replaceAll("'", "\\'")));
  assert.ok(texts.length > 100, `${texts.length} texts`);
  setTouchWords(true);
  try {
    for (const lang of ['en', 'nb']) {
      setLanguage(lang);
      const wrong = texts.map((en) => t(en, { mod: 'Ctrl+', key: 'Ctrl' })).filter((s) => /click|klikk|\bmouse\b|\bmus(?:en|eknapp)?\b|<kbd>(?:Esc|Enter|Tab|Shift|Space|Ctrl|[A-Z])\b/i.test(s));
      assert.deepEqual(wrong, [], lang);
    }
  } finally {
    setTouchWords(false);
    setLanguage('en');
  }
});

test('a phone is not called a computer', () => {
  const en = 'Designs, settings, saved versions, thumbnails and crash-recovery copies stay on this computer.';
  setTouchWords(true);
  try {
    assert.match(t(en), /stay on this device\.$/);
    setLanguage('nb');
    assert.match(t(en), /blir på denne enheten\.$/);
  } finally {
    setTouchWords(false);
    setLanguage('en');
  }
});

test('texts for fingers belong to a text of the app and are translated', () => {
  for (const [mouse, touch] of Object.entries(TOUCH_TEXT)) {
    assert.ok(Object.hasOwn(nb, mouse), `not a text of the app: ${mouse}`);
    assert.ok(Object.hasOwn(nb, touch), `not translated: ${touch}`);
  }
});

test('a drawing becomes a PDF page of the right size', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
  const pdf = jpegPDF({ jpeg, pixels: [20, 10], page: [297, 210] });
  const text = Buffer.from(pdf).toString('latin1');
  assert.match(text, /^%PDF-1\.4\n/);
  assert.match(text, /MediaBox \[0 0 841\.89 595\.276\]/);
  assert.match(text, /\/Width 20 \/Height 10/);
  assert.ok(text.includes(Buffer.from(jpeg).toString('latin1')));
  // The table at the end points at each object.
  const table = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(text.slice(table, table + 4), 'xref');
  const places = [...text.slice(table).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
  assert.equal(places.length, 5);
  places.forEach((at, i) => assert.ok(text.slice(at).startsWith(`${i + 1} 0 obj`), `object ${i + 1}`));
});

test('an update is only offered when the release has the Android app', () => {
  const release = (...names) => ({ tag_name: 'v2.1.0', assets: names.map((name) => ({ name })) });
  assert.equal(fromRelease(release('ShaperBuild-2.1.0.apk', 'latest.yml'), '2.0.99').status, 'available');
  assert.equal(fromRelease(release('ShaperBuild-2.1.0.apk'), '2.1.0').status, 'latest');
  assert.equal(fromRelease(release('ShaperBuild-Setup-2.1.0.exe'), '2.0.99').status, 'latest');
  assert.equal(fromRelease({}, '2.0.99').status, 'latest');
});

test('which version is newer', () => {
  assert.ok(newer('2.1.0', '2.0.3'));
  assert.ok(newer('2.0.10', '2.0.9'));
  assert.ok(newer('3', '2.9.9'));
  assert.ok(!newer('2.0.3', '2.0.3'));
  assert.ok(!newer('2.0.3', '2.1.0'));
  assert.ok(!newer('', '2.0.3'));
});
