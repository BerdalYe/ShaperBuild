// A one-page PDF that holds one JPEG picture, filling the page. The browser
// and Android versions use it for 2D drawings (the desktop app prints the
// drawing's vectors instead).
const MM = 72 / 25.4; // PDF units per millimetre

// jpeg: Uint8Array, pixels: [w, h], page: [w, h] in millimetres
export function jpegPDF({ jpeg, pixels, page }) {
  const enc = new TextEncoder();
  const [w, h] = page.map((v) => +(v * MM).toFixed(3));
  const chunks = [];
  const offsets = [];
  let size = 0;
  const add = (x) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    chunks.push(b);
    size += b.length;
  };
  const object = (n, ...parts) => {
    offsets[n] = size;
    add(`${n} 0 obj\n`);
    for (const p of parts) add(p);
    add('\nendobj\n');
  };
  const draw = `q ${w} 0 0 ${h} 0 0 cm /Im Do Q`;
  add('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im 4 0 R >> >> /Contents 5 0 R >>`);
  object(4, `<< /Type /XObject /Subtype /Image /Width ${pixels[0]} /Height ${pixels[1]} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream');
  object(5, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  const xref = size;
  add(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  add(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
