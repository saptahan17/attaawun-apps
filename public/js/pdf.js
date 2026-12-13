/*
 * Attaawun Apps - pembuat PDF ringan (diadaptasi dari Madiva Finance) tanpa library (A4, Helvetica, WinAnsi).
 * Cukup untuk laporan bulanan berbentuk teks + tabel.
 *   const d = new LK.PDF({ judul, sub });  d.teks(..); d.tabel(..); d.blob()
 */
(function (root) {
  'use strict';
  const MF = (root.LK = root.LK || {});
  // A4 tegak; {landscape:true} = A4 mendatar. Dokumen dibuat sinkron satu per satu, jadi W/H aman diatur per dokumen.
  let W = 595.28, H = 841.89;
  const M = 40;
  // perkiraan lebar karakter Helvetica (per 1 pt ukuran font)
  const lebarChar = (c) => {
    if (/[0-9]/.test(c)) return 0.556;
    if (' .,:;\'|!il'.includes(c)) return 0.278;
    if ('()[]-/f t'.includes(c)) return 0.333;
    if ('mwMW'.includes(c)) return 0.833;
    if (/[A-Z]/.test(c)) return 0.667;
    return 0.53;
  };
  const GANTI = { '−': '-', '–': '-', '—': '-', '’': "'", '‘': "'", '“': '"', '”': '"', '…': '...', '✓': 'v', '×': 'x', '•': '\u0095', '·': '\u00b7' };
  const bersih = (s) => String(s ?? '').replace(/[^\x20-\xff]/g, (c) => GANTI[c] || '').replace(/\s+/g, ' ');
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  class PDF {
    constructor({ judul = '', sub = '', usaha = 'Yayasan Attaawun', info = '', landscape = false } = {}) {
      [W, H] = landscape ? [841.89, 595.28] : [595.28, 841.89];
      this.W = W; this.H = H;
      this.judul = bersih(judul); this.sub = bersih(sub); this.usaha = bersih(usaha); this.info = bersih(info);
      this.pages = []; this.baru();
    }
    lebar(s, size, bold) { let w = 0; for (const c of s) w += lebarChar(c); return w * size * (bold ? 1.06 : 1); }
    potong(s, size, bold, maks) {
      if (this.lebar(s, size, bold) <= maks) return s;
      while (s.length > 1 && this.lebar(s + '...', size, bold) > maks) s = s.slice(0, -1);
      return s + '...';
    }
    baru() {
      [W, H] = [this.W, this.H];
      this.ops = []; this.pages.push(this.ops); this.y = H - M;
      // kepala halaman
      this.kotak(0, H - 6, W, 6, [0.04, 0.6, 0.61]);
      this.tulis(this.usaha, M, this.y - 4, 9, true, [0.02, 0.45, 0.47]);
      this.tulis('Attaawun Apps', W - M - this.lebar('Attaawun Apps', 8), this.y - 4, 8, false, [0.5, 0.5, 0.5]);
      this.y -= 22;
      if (this.judul) { this.tulis(this.judul, M, this.y, 16, true); this.y -= 16; }
      if (this.sub) { this.tulis(this.sub, M, this.y, 9.5, false, [0.4, 0.4, 0.4]); this.y -= 13; }
      if (this.info) { this.tulis(this.potong(this.info, 8.5, false, W - 2 * M), M, this.y, 8.5, false, [0.45, 0.45, 0.45]); this.y -= 13; }
      this.garis(); this.y -= 10;
    }
    perlu(h) { if (this.y - h < M + 20) this.baru(); }
    tulis(s, x, y, size = 10, bold = false, rgb = [0.1, 0.1, 0.1]) {
      this.ops.push(`${rgb.join(' ')} rg BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${esc(bersih(s))}) Tj ET`);
    }
    kotak(x, y, w, h, rgb) { this.ops.push(`${rgb.join(' ')} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`); }
    garis(tebal = 0.6, rgb = [0.8, 0.9, 0.9]) { this.ops.push(`${rgb.join(' ')} RG ${tebal} w ${M} ${this.y.toFixed(2)} m ${(W - M).toFixed(2)} ${this.y.toFixed(2)} l S`); }
    spasi(n = 8) { this.y -= n; }
    teks(s, { size = 10, bold = false, rgb, kanan = false } = {}) {
      // bungkus teks panjang per baris
      const kata = bersih(s).split(' '); let baris = '';
      const maks = W - 2 * M, out = [];
      for (const k of kata) { const c = baris ? baris + ' ' + k : k; if (this.lebar(c, size, bold) > maks && baris) { out.push(baris); baris = k; } else baris = c; }
      if (baris) out.push(baris);
      for (const b of out) {
        this.perlu(size + 4);
        this.tulis(b, kanan ? W - M - this.lebar(b, size, bold) : M, this.y, size, bold, rgb);
        this.y -= size + 4;
      }
    }
    judulBagian(s) { this.perlu(30); this.spasi(6); this.tulis(s, M, this.y, 11, true, [0.02, 0.45, 0.47]); this.y -= 6; this.garis(); this.y -= 12; }
    // baris label ... nilai (untuk laporan keuangan)
    kv(label, nilai, { bold = false, indent = 0, latar = false, size = 10 } = {}) {
      this.perlu(size + 12);
      if (latar) this.y -= 3;
      if (latar) this.kotak(M - 4, this.y - 4, W - 2 * M + 8, size + 8, [0.89, 0.96, 0.96]);
      const v = bersih(nilai);
      this.tulis(this.potong(bersih(label), size, bold, W - 2 * M - indent - 130), M + indent, this.y, size, bold);
      this.tulis(v, W - M - this.lebar(v, size, bold), this.y, size, bold);
      this.y -= size + 7;
    }
    // tabel: kolom = [{ h:'Judul', w:0.3, a:'r' }], baris = [[...]], opsi { total: [...] }
    tabel(kolom, baris, { total, size = 8.5 } = {}) {
      const lebarTotal = W - 2 * M;
      const xs = []; let x = M;
      kolom.forEach((k) => { xs.push(x); x += k.w * lebarTotal; });
      const cetak = (row, bold, latar) => {
        this.perlu(size + 8);
        if (latar) this.kotak(M - 3, this.y - 4, lebarTotal + 6, size + 8, latar);
        row.forEach((v, i) => {
          const k = kolom[i], mw = k.w * lebarTotal - 6;
          const s = this.potong(bersih(v), size, bold, mw);
          const xx = k.a === 'r' ? xs[i] + k.w * lebarTotal - 4 - this.lebar(s, size, bold) : xs[i];
          this.tulis(s, xx, this.y, size, bold);
        });
        this.y -= size + 7;
      };
      const kepala = () => cetak(kolom.map((k) => k.h), true, [0.84, 0.94, 0.94]);
      kepala();
      baris.forEach((r, i) => {
        if (this.y - (size + 8) < M + 20) { this.baru(); kepala(); }
        cetak(r, false, i % 2 ? [0.96, 0.99, 0.99] : null);
      });
      if (total) cetak(total, true, [0.89, 0.96, 0.96]);
      this.spasi(4);
    }
    blob() {
      [W, H] = [this.W, this.H];
      const n = this.pages.length, tgl = new Date().toLocaleString('id-ID');
      this.pages.forEach((ops, i) => {
        const s = `Dibuat ${tgl}  ·  hal ${i + 1}/${n}`;
        ops.push(`0.55 0.55 0.55 rg BT /F1 7.5 Tf ${(W - M - this.lebar(s, 7.5)).toFixed(2)} 22 Td (${esc(bersih(s))}) Tj ET`);
      });
      const obj = [];
      obj[1] = '<< /Type /Catalog /Pages 2 0 R >>';
      obj[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
      obj[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
      const kids = [];
      this.pages.forEach((ops, i) => {
        const pg = 5 + i * 2, ct = pg + 1, isi = ops.join('\n');
        kids.push(`${pg} 0 R`);
        obj[pg] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${ct} 0 R >>`;
        obj[ct] = `<< /Length ${isi.length} >>\nstream\n${isi}\nendstream`;
      });
      obj[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${n} >>`;
      let out = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
      const off = [];
      for (let i = 1; i < obj.length; i++) { off[i] = out.length; out += `${i} 0 obj\n${obj[i]}\nendobj\n`; }
      const x = out.length;
      out += `xref\n0 ${obj.length}\n0000000000 65535 f \n` + off.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
      out += `trailer\n<< /Size ${obj.length} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
      const bytes = new Uint8Array(out.length);
      for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
      return new Blob([bytes], { type: 'application/pdf' });
    }
  }
  MF.PDF = PDF;
})(typeof globalThis !== 'undefined' ? globalThis : this);
