// Laporan: ekspor Excel/CSV dan impor CSV/Excel transaksi, di DOM tiruan.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { muatApp } from './yatim-import.test.mjs';

const siap = async (ctx) => { for (let i = 0; i < 100 && !vm.runInContext('!!db', ctx); i++) await new Promise((r) => setImmediate(r)); };
const csvFile = (t, name = 'x.csv') => ({ name, text: async () => t });
const run = (c, code) => vm.runInContext(code, c);
const P = (x) => JSON.parse(JSON.stringify(x));

test('impor CSV: format uang/tanggal Indonesia, pos & rincian, duplikat dilewati, baris salah dilaporkan', async () => {
  const c = muatApp(); await siap(c);
  const pin = run(c, 'db.kategori.find((k) => k.jenis === "in").nama'), pout = run(c, 'db.kategori.find((k) => k.jenis === "out").nama');
  const awal = run(c, 'db.transaksi.length');
  const csv = '\ufeffTanggal;Jenis;Pos;Rincian;Jumlah;Catatan\n' +
    `13/12/2026;Pemasukan;${pin};;Rp 1.500.000;Infaq Jumat\n` +
    `2026-12-12;Pengeluaran;${pout};;250000;"=HYPERLINK(""x"")"\n` +
    `12-12-2026;Keluar;${pout};;75.000,50;kedua\n` +
    `31/02/2026;Pemasukan;${pin};;1000;tanggal salah\n` +
    `13/12/2026;Pemasukan;Pos Tidak Ada;;1000;x\n` +
    `13/12/2026;Pemasukan;${pin};;0;nol\n`;
  let pesan = ''; c.confirm = (m) => { pesan = m; return true; };
  await run(c, 'lapImport')(csvFile(csv));
  assert.equal(run(c, 'db.transaksi.length'), awal + 3);
  assert.match(pesan, /Impor 3 transaksi baru/); assert.match(pesan, /3 baris dilewati/); assert.match(pesan, /Pos Tidak Ada/);
  const T = run(c, 'db.transaksi.slice(-3)');
  assert.deepEqual(P(T.map((t) => [t.tanggal, t.jumlah])), [['2026-12-13', 1500000], ['2026-12-12', 250000], ['2026-12-12', 75001]]);
  assert.equal(T[1].catatan, '=HYPERLINK("x")');
  assert.equal(run(c, 'bulan'), '2026-12');
  // impor ulang tidak menggandakan
  pesan = ''; await run(c, 'lapImport')(csvFile(csv));
  assert.equal(run(c, 'db.transaksi.length'), awal + 3);
  assert.ok(c.toasts.some((m) => /sudah ada/.test(m)));
  // id unik
  assert.equal(new Set(run(c, 'db.transaksi.map((t) => t.id)')).size, awal + 3);
  // tanpa kolom wajib
  c.toasts.length = 0; await run(c, 'lapImport')(csvFile('Nama,Umur\nA,1\n'));
  assert.match(c.toasts.at(-1), /Kolom Tanggal dan Jumlah/);
});

test('ekspor Excel dibaca kembali (impor Excel), ekspor CSV bisa diimpor ulang', async () => {
  const c = muatApp(); await siap(c);
  const pin = run(c, 'db.kategori.find((k) => k.jenis === "in").nama');
  c.confirm = () => true;
  await run(c, 'lapImport')(csvFile(`Tanggal,Jenis,Pos,Rincian,Jumlah,Catatan\n2026-11-02,Pemasukan,${pin},,125000,"Zakat, ""amil"""\n2026-11-03,Pemasukan,${pin},,50000,\n`));
  run(c, 'bulan = "2026-11"');
  let hasil = {}; run(c, 'unduh = (n, isi, t) => { globalThis.__x = { n, isi, t }; }');
  run(c, 'lapExcel()');
  const x = c.__x; assert.equal(x.n, 'laporan-attaawun-2026-11.xlsx');
  const buf = await x.isi.arrayBuffer();
  const rows = await c.LK.bacaXlsx(buf);
  assert.deepEqual(P(rows[1]), ['Tanggal', 'Jenis', 'Pos', 'Rincian', 'Jumlah', 'Catatan']);
  assert.deepEqual(P([rows[2][0], rows[2][4], rows[2][5]]), ['2026-11-02', '125000', 'Zakat, "amil"']);
  // impor Excel ke aplikasi baru
  const d = muatApp(); await siap(d); d.confirm = () => true;
  await run(d, 'lapImport')({ name: 'a.xlsx', arrayBuffer: async () => buf });
  assert.equal(run(d, 'db.transaksi.filter((t) => t.tanggal.startsWith("2026-11")).length'), 2);
  // CSV: ada BOM, header benar, dan lolos impor ulang
  run(c, 'lapCSV()');
  assert.equal(c.__x.n, 'attaawun-2026-11.csv'); assert.ok(c.__x.isi.startsWith('\ufeffTanggal,Jenis,Pos'));
  const e = muatApp(); await siap(e); e.confirm = () => true;
  await run(e, 'lapImport')(csvFile(c.__x.isi));
  assert.equal(run(e, 'db.transaksi.filter((t) => t.tanggal.startsWith("2026-11")).length'), 2);
});

test('pembaca xlsx: file terkompresi (deflate), sharedStrings, tanggal bergaya', async () => {
  const dir = process.env.KIROCREW_SCRATCH || '/tmp'; const f = `${dir}/lap-uji.xlsx`;
  execFileSync('python3', ['-c', `
import zipfile
z=zipfile.ZipFile(${JSON.stringify(f)},'w',zipfile.ZIP_DEFLATED)
z.writestr('xl/sharedStrings.xml','<sst><si><t>Tanggal</t></si><si><t>Jumlah</t></si><si><r><t>Infaq</t></r><r><t> &amp; Sedekah</t></r></si></sst>')
z.writestr('xl/styles.xml','<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>')
z.writestr('xl/worksheets/sheet1.xml','<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" s="1"><v>46369</v></c><c r="B2"><v>1500000</v></c></row></sheetData></worksheet>')
z.close()`]);
  const c = muatApp(); await siap(c);
  c.DecompressionStream = DecompressionStream; c.Response = Response;
  const b = fs.readFileSync(f); const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const rows = await c.LK.bacaXlsx(ab);
  assert.deepEqual(P(rows[0]), ['Tanggal', 'Jumlah', 'Infaq & Sedekah']);
  assert.deepEqual(P(rows[1]), ['2026-12-13', '1500000']);
  fs.unlinkSync(f);
});

test('impor format buku arus kas: judul dilewati, Rp koma, tanggal salah ketik diperbaiki, pos ditebak, saldo awal', async () => {
  const c = muatApp(); await siap(c);
  const csv = 'LAPORAN KEUANGAN YAYASAN,,,,,\n,,,,,\n,,,,,\nNo,Tanggal,Pemasukan,Pengeluaran,Saldo,Keterangan\n' +
    '1,05/082022,,,"Rp9,745,000",Saldo Per Agustus 2022\n' +
    '2,31/08/2022,"Rp600,000",,"Rp10,345,000",Infaq Sapta\n' +
    '3,28/08/2022,,"Rp3,000,000","Rp7,345,000",Santunan Yatim Royal\n' +
    '4,28/08/2022,,"Rp122,000","Rp7,223,000",Konsumsi Santunan\n' +
    '5,25//03/2023,"Rp200,000",,"Rp7,423,000",Donatur Bu Vino\n' +
    '6,9/4/20232,"Rp100,000","Rp0","Rp7,523,000","pembayaran rompi+bordir"\n' +
    '7,18/6/200,"Rp200,000",,"Rp7,723,000",tanggal rusak\n' +
    '8,10/10/2024,"Rp600,000","Rp50,000","Rp8,273,000",sedekah Bu Rukmawati\n' +
    ',,,,"Rp8,273,000",\n';
  let pesan = ''; c.confirm = (m) => { pesan = m; return true; };
  await run(c, 'lapImport')(csvFile(csv));
  assert.match(pesan, /format arus kas/); assert.match(pesan, /Saldo awal Rp 9\.745\.000/); assert.match(pesan, /baris 9: tanggal "18\/6\/200"/);
  const T = P(run(c, 'db.transaksi.map((t) => [t.tanggal, t.jenis, t.kategori, t.jumlah])'));
  assert.deepEqual(T, [['2022-08-05', 'in', 'masuk-lain', 9745000], ['2022-08-31', 'in', 'infaq', 600000], ['2022-08-28', 'out', 'santunan', 3000000], ['2022-08-28', 'out', 'dakwah', 122000],
    ['2023-03-25', 'in', 'infaq', 200000], ['2023-04-09', 'in', 'usaha', 100000], ['2024-10-10', 'in', 'infaq', 600000], ['2024-10-10', 'out', 'lainnya', 50000]]);
  // ekspor format arus kas: saldo berjalan benar, lalu bisa diimpor ulang tanpa ganda
  run(c, 'bulan = "2024-10"'); run(c, '$("lapFormat").value = "aruskas"; $("lapRentang").value = "semua"');
  run(c, 'unduh = (n, isi) => { globalThis.__x = { n, isi }; }'); run(c, 'lapCSV()');
  assert.equal(c.__x.n, 'arus-kas-attaawun-semua.csv'); assert.match(c.__x.isi, /No,Tanggal,Pemasukan,Pengeluaran,Saldo,Keterangan,Pos/);
  assert.match(c.__x.isi, /"Rp9,745,000"/); assert.match(c.__x.isi, /"Rp10,345,000"/);
  const n0 = run(c, 'db.transaksi.length'); c.toasts.length = 0;
  await run(c, 'lapImport')(csvFile(c.__x.isi));
  assert.equal(run(c, 'db.transaksi.length'), n0); assert.ok(c.toasts.some((m) => /sudah ada/.test(m)));
  // Excel arus kas
  run(c, 'lapExcel()'); assert.equal(c.__x.n, 'arus-kas-attaawun-semua.xlsx');
});
