// Attaawun Apps (dari Madiva) — QRIS dinamis tanpa penyedia pembayaran.
// Mengubah payload QRIS statis milik toko (stiker QRIS dari bank/e-wallet) menjadi QRIS dinamis
// berisi nominal pesanan, sesuai format EMVCo MPM yang dipakai QRIS:
//   tag 01 = 12 (dinamis), tag 54 = nominal, tag 55/56/57 (tip) dihapus, tag 63 = CRC16-CCITT baru.
// Uang langsung masuk ke rekening/merchant pemilik QRIS. Status bayar TIDAK bisa dicek otomatis
// dari sini; pembeli mengirim konfirmasi lewat WhatsApp dan admin mencocokkan dengan mutasi.
(function (root) {
  'use strict';

  function crc16(str) {
    let crc = 0xffff;
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  // TLV: [{tag, value}] — melempar Error bila format rusak
  function parse(payload) {
    const out = [];
    let i = 0;
    while (i < payload.length) {
      const tag = payload.substr(i, 2), len = Number(payload.substr(i + 2, 2));
      if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(payload.substr(i + 2, 2)) || i + 4 + len > payload.length) throw new Error('Format QRIS tidak valid');
      out.push({ tag, value: payload.substr(i + 4, len) });
      i += 4 + len;
    }
    return out;
  }
  const build = (tlv) => tlv.map((x) => x.tag + String(x.value.length).padStart(2, '0') + x.value).join('');

  // hanya buang spasi di ujung & baris baru hasil salin-tempel; spasi di nama merchant bagian dari payload
  function bersihkan(s) { return String(s || '').replace(/[\r\n\t]+/g, '').trim(); }

  // Periksa payload QRIS (statis atau dinamis). Mengembalikan info merchant atau melempar Error.
  function periksa(payload) {
    const p = bersihkan(payload);
    if (!p.startsWith('000201')) throw new Error('Bukan payload QRIS (harus diawali 000201)');
    if (!/6304[0-9A-Fa-f]{4}$/.test(p)) throw new Error('Payload QRIS tidak punya CRC (tag 63)');
    if (crc16(p.slice(0, -4)) !== p.slice(-4).toUpperCase()) throw new Error('CRC QRIS tidak cocok, payload rusak atau terpotong');
    const tlv = parse(p), get = (t) => (tlv.find((x) => x.tag === t) || {}).value || '';
    if (get('53') && get('53') !== '360') throw new Error('Mata uang QRIS bukan Rupiah');
    return { payload: p, merchant: get('59'), kota: get('60'), dinamis: get('01') === '12', nominalTetap: get('54') };
  }

  // Buat payload QRIS dinamis dengan nominal tertentu (rupiah, bilangan bulat).
  function dinamis(payloadStatis, nominal) {
    const n = Math.round(Number(nominal));
    if (!Number.isFinite(n) || n < 1 || n > 9999999999) throw new Error('Nominal QRIS tidak valid');
    const info = periksa(payloadStatis);
    let tlv = parse(info.payload).filter((x) => !['54', '55', '56', '57', '63'].includes(x.tag));
    tlv = tlv.map((x) => (x.tag === '01' ? { tag: '01', value: '12' } : x));
    if (!tlv.some((x) => x.tag === '01')) tlv.splice(1, 0, { tag: '01', value: '12' });
    const amt = { tag: '54', value: String(n) };
    const iCur = tlv.findIndex((x) => x.tag === '53');
    if (iCur >= 0) tlv.splice(iCur + 1, 0, amt);
    else { const i58 = tlv.findIndex((x) => x.tag === '58'); tlv.splice(i58 >= 0 ? i58 : tlv.length, 0, amt); }
    const body = build(tlv) + '6304';
    return body + crc16(body);
  }

  // SVG QR (butuh js/vendor/qrcode.js). Koreksi galat M: cukup kuat untuk layar & cetak.
  function svg(text, cell = 6) {
    if (typeof root.qrcode !== 'function') throw new Error('Library QR belum dimuat');
    const qr = root.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: cell, margin: cell * 4, scalable: true, alt: 'QRIS' });
  }

  // PNG (data URL) untuk diunduh: pembeli yang membuka toko di HP tidak bisa memindai layarnya sendiri,
  // jadi gambar disimpan lalu diunggah lewat menu "scan dari galeri" di aplikasi bank/e-wallet.
  function png(text, label, px = 720) {
    const qr = root.qrcode(0, 'M');
    qr.addData(text); qr.make();
    const n = qr.getModuleCount(), quiet = 4, cell = Math.floor(px / (n + quiet * 2)), size = cell * (n + quiet * 2);
    const foot = label ? 64 : 0;
    const c = document.createElement('canvas');
    c.width = size; c.height = size + foot;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect((k + quiet) * cell, (r + quiet) * cell, cell, cell);
    if (label) { g.font = 'bold 30px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(label, size / 2, size + 40); }
    return c.toDataURL('image/png');
  }

  const QRIS = { crc16, parse, periksa, dinamis, svg, png };
  if (typeof module !== 'undefined' && module.exports) module.exports = QRIS;
  else root.QRIS = QRIS;
})(typeof globalThis !== 'undefined' ? globalThis : this);
