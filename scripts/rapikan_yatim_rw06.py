"""Rapikan 'Database Yatim RW 06 Duren Baru Susukan' menjadi CSV siap import ke Attaawun Apps (menu Yatim -> Import CSV).

Pemakaian: python3 scripts/rapikan_yatim_rw06.py <file-sumber.csv> <file-hasil.csv>
"""
import csv, re, sys, collections

SRC, OUT = sys.argv[1], sys.argv[2]
KECIL = {'bin', 'binti', 'al', 'el', 'ul', 'dan'}


def judul(s):
    kata = re.sub(r'\s+', ' ', s.strip()).split(' ')
    return ' '.join(w if (i and w.lower() in KECIL) else w[:1].upper() + w[1:].lower() for i, w in enumerate(kata) if w)


def hp(s):
    d = re.sub(r'\D', '', s or '')
    if not d: return ''
    if d.startswith('62'): d = '0' + d[2:]
    elif d.startswith('8'): d = '0' + d          # angka 0 di depan hilang karena Excel
    return d if re.fullmatch(r'08\d{7,12}', d) else ''


def tgl(s):
    m = re.fullmatch(r'(\d{1,2})-(\d{1,2})-(\d{4})', (s or '').strip())
    return f'{m[3]}-{int(m[2]):02d}-{int(m[1]):02d}' if m else ''


def alamat(a, rt):
    a = re.sub(r'\s+', ' ', (a or '').strip()).rstrip(',')
    bag = [a] if a else []
    bag.append(f'RT {int(rt):03d}/RW 006' if (rt or '').strip().isdigit() else 'RW 006')
    if not re.search(r'duren baru', a, re.I): bag.append('Duren Baru')
    if not re.search(r'susukan', a, re.I): bag.append('Susukan')
    if not re.search(r'bojong', a, re.I): bag.append('Bojonggede')
    return ', '.join(bag)


rows = list(csv.DictReader(open(SRC, encoding='utf-8-sig')))
rows = [{re.sub(r'\s+', ' ', k).strip(): (v or '').strip() for k, v in r.items()} for r in rows]
rows = [r for r in rows if r['Nama']]

# saudara kandung: nomor HP kontak sama
kel = collections.defaultdict(list)
for r in rows:
    if hp(r['Contact Person']): kel[hp(r['Contact Person'])].append(judul(r['Nama']))

KOL = ['Nama', 'L/P', 'Tempat Lahir', 'Tanggal Lahir', 'Usia', 'Ayah', 'Status Ayah', 'Ibu', 'Status Ibu', 'Wali', 'Hubungan Wali',
       'HP Wali', 'Alamat', 'Pendidikan', 'Status Binaan', 'Catatan']
cek = collections.Counter()
with open(OUT, 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f)
    w.writerow(KOL)
    for r in rows:
        nama, ibu, kontak = judul(r['Nama']), judul(r['Nama Ibu']), hp(r['Contact Person'])
        jk = {'perempuan': 'P', 'lakilaki': 'L'}.get(re.sub(r'[^a-z]', '', r['Jenis Kelamin'].lower()), '')
        catatan = [f"Data awal Database Yatim RW 06 Duren Baru Susukan (No. {r['No']})",
                   'Status ayah dicatat wafat sesuai database yatim, mohon diverifikasi']
        sdr = [n for n in kel.get(kontak, []) if n != nama]
        if sdr: catatan.append('Saudara: ' + ', '.join(sdr))
        if not jk: cek['jenis kelamin kosong'] += 1
        if not tgl(r['Tanggal Lahir']) and not r['Usia']: cek['tanggal lahir & usia kosong'] += 1; catatan.append('Usia belum diketahui')
        if not ibu: cek['nama ibu/wali kosong'] += 1
        if not kontak: cek['no. HP kosong'] += 1
        w.writerow([nama, jk, judul(r['Tempat Lahir']), tgl(r['Tanggal Lahir']), '' if tgl(r['Tanggal Lahir']) else r['Usia'],
                    '', 'wafat', ibu, 'hidup' if ibu else '', ibu, 'Ibu' if ibu else '', kontak,
                    alamat(r['Alamat'], r['RT']), r['Pendidikan'], 'Aktif', '. '.join(catatan)])
print(f'{len(rows)} anak ditulis ke {OUT}')
for k, v in cek.items(): print(f'  perlu dilengkapi: {k} = {v}')
