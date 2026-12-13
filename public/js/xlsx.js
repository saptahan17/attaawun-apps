/*
 * Attaawun Apps - pembuat file Excel (.xlsx) ringan tanpa library.
 *   LK.xlsx({ sheet: 'Data Yatim', judul: 'Judul di baris 1', kolom: [{ h: 'Nama', w: 28, angka: false }], baris: [[...]] }) -> Blob
 * Isi teks disimpan sebagai teks (nomor HP/NIK tidak berubah jadi angka), header tebal & dibekukan, ada filter.
 * File ZIP ditulis tanpa kompresi (metode "stored") dengan CRC32.
 */
(function (root) {
  'use strict';
  const LK = (root.LK = root.LK || {});
  const te = new TextEncoder();
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(files) {
    const parts = [], central = []; let off = 0;
    const now = new Date(), dt = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff,
      dd = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;
    for (const [nama, isi] of files) {
      const n = te.encode(nama), d = typeof isi === 'string' ? te.encode(isi) : isi, c = crc32(d);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true);
      h.setUint16(26, n.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), n, d);
      const e = new DataView(new ArrayBuffer(46));
      e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x0800, true); e.setUint16(10, 0, true);
      e.setUint16(12, dt, true); e.setUint16(14, dd, true); e.setUint32(16, c, true); e.setUint32(20, d.length, true); e.setUint32(24, d.length, true);
      e.setUint16(28, n.length, true); e.setUint32(42, off, true);
      central.push(new Uint8Array(e.buffer), n);
      off += 30 + n.length + d.length;
    }
    const size = central.reduce((s, x) => s + x.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, size, true); end.setUint32(16, off, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const x = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const kolHuruf = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

  LK.xlsx = function ({ sheet = 'Data', judul = '', kolom, baris }) {
    const r0 = judul ? 3 : 1;                         // baris header
    const sel = (v, ref, gaya, angka) => {
      if (v === null || v === undefined || v === '') return '';
      if (angka && typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${gaya ? ` s="${gaya}"` : ''}><v>${v}</v></c>`;
      return `<c r="${ref}" t="inlineStr"${gaya ? ` s="${gaya}"` : ''}><is><t xml:space="preserve">${x(v)}</t></is></c>`;
    };
    const rows = [];
    if (judul) rows.push(`<row r="1">${sel(judul, 'A1', 3)}</row>`);
    rows.push(`<row r="${r0}">${kolom.map((k, i) => sel(k.h, kolHuruf(i) + r0, 1)).join('')}</row>`);
    baris.forEach((b, j) => {
      const r = r0 + 1 + j;
      rows.push(`<row r="${r}">${b.map((v, i) => sel(v, kolHuruf(i) + r, 2, kolom[i] && kolom[i].angka)).join('')}</row>`);
    });
    const akhir = kolHuruf(kolom.length - 1) + (r0 + baris.length);
    const ws = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane xSplit="${kolom.findIndex((k) => /nama/i.test(k.h)) + 1 || 0}" ySplit="${r0}" topLeftCell="${kolHuruf(kolom.findIndex((k) => /nama/i.test(k.h)) + 1 || 0)}${r0 + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>
<cols>${kolom.map((k, i) => `<col min="${i + 1}" max="${i + 1}" width="${k.w || 14}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rows.join('')}</sheetData>
${baris.length ? `<autoFilter ref="A${r0}:${akhir}"/>` : ''}
<pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF065E62"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0A999C"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD9E9E9"/></left><right style="thin"><color rgb="FFD9E9E9"/></right><top style="thin"><color rgb="FFD9E9E9"/></top><bottom style="thin"><color rgb="FFD9E9E9"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
    const namaSheet = x(String(sheet).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Data');
    return zip([
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${namaSheet}" sheetId="1" r:id="rId1"/></sheets>
${baris.length ? `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${namaSheet}'!$A$${r0}:$${kolHuruf(kolom.length - 1)}$${r0 + baris.length}</definedName></definedNames>` : ''}</workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/worksheets/sheet1.xml', ws],
      ['xl/styles.xml', styles]
    ]);
  };
})(typeof window !== 'undefined' ? window : globalThis);
