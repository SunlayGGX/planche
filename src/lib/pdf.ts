// A small PDF writer: one JPEG per page, plus its links. The browser version uses it; the desktop app prints real text and shapes.
export interface PdfPage { jpeg: Uint8Array; w: number; h: number; /** page size in points */ pw: number; ph: number; links: { x: number; y: number; w: number; h: number; url: string }[] }

export function writePdf(pages: PdfPage[], title: string): Blob {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], offsets: number[] = [];
  let at = 0, id = 2;
  const put = (d: string | Uint8Array) => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); at += b.length; };
  const obj = (n: number, dict: string, stream?: Uint8Array) => { offsets[n] = at; put(`${n} 0 obj\n${dict}\n`); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
  const num = (v: number) => String(Math.round(v * 100) / 100);
  const text = (s: string) => `<FEFF${[...s].flatMap((c) => { const p = c.codePointAt(0)!; return p > 0xffff ? [c.charCodeAt(0), c.charCodeAt(1)] : [p]; }).map((v) => v.toString(16).padStart(4, '0')).join('')}>`;
  put('%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n');
  const kids: number[] = [];
  for (const p of pages) {
    const page = ++id, image = ++id, draw = ++id;
    kids.push(page);
    const links = p.links.map((l) => `<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[${num(l.x)} ${num(p.ph - l.y - l.h)} ${num(l.x + l.w)} ${num(p.ph - l.y)}]/A<</S/URI/URI(${encodeURI(decodeURI(l.url)).replace(/[()\\]/g, '\\$&')})>>>>`);
    obj(page, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${num(p.pw)} ${num(p.ph)}]/Resources<</XObject<</I ${image} 0 R>>>>/Contents ${draw} 0 R${links.length ? `/Annots[${links.join('')}]` : ''}>>`);
    obj(image, `<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.jpeg.length}>>`, p.jpeg);
    const s = enc.encode(`q ${num(p.pw)} 0 0 ${num(p.ph)} 0 0 cm /I Do Q`);
    obj(draw, `<</Length ${s.length}>>`, s);
  }
  const info = ++id;
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, `<</Type/Pages/Count ${kids.length}/Kids[${kids.map((k) => `${k} 0 R`).join(' ')}]>>`);
  obj(info, `<</Title${text(title)}/Producer(Planche)>>`);
  const xref = at;
  put(`xref\n0 ${id + 1}\n0000000000 65535 f \n${Array.from({ length: id }, (_, i) => `${String(offsets[i + 1]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${id + 1}/Root 1 0 R/Info ${info} 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts as Uint8Array<ArrayBuffer>[], { type: 'application/pdf' });
}

/** Writes the resolution into a PNG or JPEG, so that it prints at the right size. */
export async function withDpi(blob: Blob, dpi: number): Promise<Blob> {
  const b = new Uint8Array(await blob.arrayBuffer()), v = new DataView(b.buffer);
  if (blob.type === 'image/jpeg') { if (b[2] === 0xff && b[3] === 0xe0) { b[13] = 1; v.setUint16(14, dpi); v.setUint16(16, dpi); } return new Blob([b], { type: blob.type }); }
  if (blob.type !== 'image/png') return blob;
  const chunk = new Uint8Array(21), c = new DataView(chunk.buffer), perMeter = Math.round(dpi / 0.0254);
  c.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4); c.setUint32(8, perMeter); c.setUint32(12, perMeter); chunk[16] = 1;
  let crc = ~0;
  for (let i = 4; i < 17; i++) { crc ^= chunk[i]; for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1; }
  c.setUint32(17, ~crc >>> 0);
  return new Blob([b.slice(0, 33), chunk, b.slice(33)], { type: blob.type }); // right after the header chunk
}
