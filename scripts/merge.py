import csv, io, sys, subprocess, gzip, glob, pickle, datetime, re
csv.field_size_limit(10**8)
DL = '/tmp/dl'
recs = {}   # key -> (snapshot_date, record tuple)
seen = set()
stats = {}

def idxmap(header):
    m = {}
    for i, h in enumerate(header):
        k = h.strip().lstrip('﻿').lstrip('#').lower()
        m.setdefault(k, i)
    return m

def g(row, m, *names):
    for n in names:
        i = m.get(n)
        if i is not None and i < len(row) and row[i].strip():
            return row[i].strip()
    return ''

def fixdate(s):
    s = s.strip()
    if len(s) < 10 or not s[:4].isdigit():
        return None
    d = s[:10]
    if len(s) >= 16 and s.endswith(('+00:00', 'Z')):
        try:
            hh = int(s[11:13])
            if hh >= 21:
                d = (datetime.date.fromisoformat(d) + datetime.timedelta(days=1)).isoformat()
        except Exception:
            pass
    return d

LEVELS = {'très satisfaisant': 1, 'satisfaisant': 2, 'a améliorer': 3, 'à améliorer': 3,
          'a corriger de manière urgente': 4, 'à corriger de manière urgente': 4}

def ingest(text, snap, src):
    lines = text.split('\n')
    if not lines:
        return
    head = lines[0]
    delim = ';' if head.count(';') > head.count(',') else ','
    new = []
    for l in lines[1:]:
        h = hash(l)
        if h in seen or not l.strip():
            continue
        seen.add(h)
        new.append(l)
    if not new:
        return
    m = idxmap(next(csv.reader([head], delimiter=delim)))
    n = 0
    for row in csv.reader(io.StringIO('\n'.join(new)), delimiter=delim):
        lvl = LEVELS.get(g(row, m, 'synthese_eval_sanit').lower())
        d = fixdate(g(row, m, 'date_inspection'))
        if not lvl or not d:
            continue
        name = g(row, m, 'app_libelle_etablissement', 'libelle_etablissement')
        siret = re.sub(r'\D', '', g(row, m, 'siret'))
        addr = g(row, m, 'adresse_2_ua', 'adresse_activite', 'ods_adresse')
        cp = g(row, m, 'code_postal')
        if cp.isdigit() and len(cp) == 4:
            cp = '0' + cp
        com = g(row, m, 'libelle_commune', 'com_name', 'localite')
        act = g(row, m, 'app_libelle_activite_etablissement')
        geo = g(row, m, 'geores')
        ua = g(row, m, 'code_ua')
        num = g(row, m, 'numero_inspection')
        if len(siret) == 14 and siret.strip('0'):
            ek = 'S' + siret
        else:
            ek = 'N' + name.upper() + '|' + cp + '|' + addr.upper()
        key = (ek, d, act)
        prev = recs.get(key)
        if prev is None or snap >= prev[0]:
            recs[key] = (snap, (name, siret, addr, cp, com, act, d, lvl, geo, num, ua))
        n += 1
    stats[src] = stats.get(src, 0) + n

# 1. cquest daily archive 2017-2024
vers = [l.split() for l in open('/tmp/work/cquest_versions.txt')]
vers.sort()
done = set()
for i, (d, b) in enumerate(vers):
    if b in done:
        continue
    done.add(b)
    t = subprocess.run(['git', '-C', DL + '/cquest.git', 'cat-file', '-p', b], capture_output=True).stdout.decode('utf-8', 'replace')
    ingest(t, d, 'cquest')
    if i % 100 == 0:
        print(i, d, len(recs), flush=True)

# 2. extra one-off exports (date = max inspection date approx)
extra = {
    'trustii': ('extra/trustii.csv', '2020-12-31'),
    'koune': ('extra/koune.csv', '2022-01-15'),
    'lebon': ('lebon/export.csv', '2022-01-15'),
    'ngbsk': ('ngbsk_alim_confiance_prediction/database/data/export_alimconfiance.csv', '2022-01-15'),
    'yannis': ('yannismxflux_securite_alimentaire/Data_base/export_alimconfiance.csv', '2022-01-15'),
    'cstrachan': ('extra/cstrachan.csv', '2024-04-30'),
    'cephalee': ('extra/cephalee.csv', '2026-10-31'),
}
for k, (p, d) in extra.items():
    ingest(open(DL + '/' + p, encoding='utf-8-sig', errors='replace').read(), d, k)
    print(k, len(recs), flush=True)

# 3. flemops weekly 2026
for p in sorted(glob.glob(DL + '/flemops/snapshots/*.csv.gz')):
    d = re.search(r'(\d{4}-\d\d-\d\d)', p).group(1)
    ingest(gzip.open(p, 'rt', encoding='utf-8-sig', errors='replace').read(), d, 'flemops')
    print(p[-25:], len(recs), flush=True)

print(stats)
pickle.dump(recs, open('/tmp/work/recs.pkl', 'wb'))
