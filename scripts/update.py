"""Merge a fresh Alim'confiance export (CSV) into data.json, keeping all past history.

Usage: python3 scripts/update.py export.csv data.json
The official export only lists each establishment's latest inspection for one year,
so running this every week keeps every inspection that ever appeared.
"""
import csv, io, json, re, sys, datetime, unicodedata

csv.field_size_limit(10 ** 8)
EPOCH = datetime.date(2000, 1, 1)
LEVELS = {'très satisfaisant': 1, 'satisfaisant': 2, 'a améliorer': 3, 'à améliorer': 3,
          'a corriger de manière urgente': 4, 'à corriger de manière urgente': 4}


def norm(s):
    s = re.sub(r'\(.*?\)', ' ', s or '')
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().upper()
    return re.sub(r'[^A-Z0-9]+', ' ', s).strip()


def fixdate(s):
    s = (s or '').strip()
    if len(s) < 10 or not s[:4].isdigit():
        return None
    d = s[:10]
    if len(s) >= 16 and s.endswith(('+00:00', 'Z')) and int(s[11:13]) >= 21:
        d = (datetime.date.fromisoformat(d) + datetime.timedelta(days=1)).isoformat()
    return d


def keys(name, siret, addr, cp, com):
    nn = norm(name)[:40]
    ks = []
    if len(siret) == 14 and siret.strip('0'):
        ks.append('S' + siret + '|' + nn)
    na = norm(addr)
    if na:
        ks.append('A' + nn + '|' + cp + '|' + na)
    if not ks:
        ks.append('X' + nn + '|' + cp + '|' + norm(com))
    return ks


def main(csv_path, data_path):
    data = json.load(open(data_path, encoding='utf-8'))
    E, meta = data['e'], data['meta']
    acts = {a: i for i, a in enumerate(meta['acts'])}
    coms = {c: i for i, c in enumerate(meta['coms'])}
    comnorm = {norm(c): i for i, c in enumerate(meta['coms'])}
    index = {}
    for i, e in enumerate(E):
        for k in keys(e[0], e[6], e[1], e[2], meta['coms'][e[3]]):
            index.setdefault(k, i)

    text = open(csv_path, encoding='utf-8-sig', errors='replace').read()
    head = text.split('\n', 1)[0]
    delim = ';' if head.count(';') > head.count(',') else ','
    rows = csv.reader(io.StringIO(text), delimiter=delim)
    header = next(rows)
    col = {}
    for j, h in enumerate(header):
        col.setdefault(h.strip().lstrip('#').lower(), j)

    def g(row, *names):
        for n in names:
            j = col.get(n)
            if j is not None and j < len(row) and row[j].strip():
                return row[j].strip()
        return ''

    added_insp = added_est = 0
    for row in rows:
        lvl = LEVELS.get(g(row, 'synthese_eval_sanit').lower())
        d = fixdate(g(row, 'date_inspection'))
        if not lvl or not d:
            continue
        name = g(row, 'app_libelle_etablissement', 'libelle_etablissement')
        siret = re.sub(r'\D', '', g(row, 'siret'))
        if not (len(siret) == 14 and siret.strip('0')):
            siret = ''
        addr = g(row, 'adresse_2_ua', 'adresse_activite', 'ods_adresse')
        cp = g(row, 'code_postal')
        if cp.isdigit() and len(cp) == 4:
            cp = '0' + cp
        com = g(row, 'libelle_commune', 'com_name', 'localite')
        act = g(row, 'app_libelle_activite_etablissement').replace('’', "'")
        geo = re.match(r'\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)', g(row, 'geores') or '')
        day = (datetime.date.fromisoformat(d) - EPOCH).days
        ks = keys(name, siret, addr, cp, com)
        i = next((index[k] for k in sorted(ks, key=lambda k: k[0] != 'A') if k in index), None)
        if act not in acts:
            acts[act] = len(acts)
        a = acts[act]
        if i is None:
            ci = comnorm.get(norm(com))
            if ci is None:
                ci = coms[com] = len(coms)
                comnorm[norm(com)] = ci
            lat, lon = (round(float(geo.group(1)) * 1e5), round(float(geo.group(2)) * 1e5)) if geo else (0, 0)
            E.append([name, addr.title() if addr.isupper() else addr, cp, ci, lat, lon, siret, []])
            i = len(E) - 1
            added_est += 1
        for k in ks:
            index.setdefault(k, i)
        e = E[i]
        h = next((x for x in e[7] if x[0] == day and x[1] == lvl), None)
        if h is None:
            e[7].append([day, lvl, a])
            e[7].sort(key=lambda x: -x[0])
            added_insp += 1
        elif a not in h[2:]:
            h.append(a)
        if e[7][0][0] == day:  # newest inspection: refresh name, address, position
            e[0] = name or e[0]
            if addr:
                e[1] = addr.title() if addr.isupper() else addr
            if geo:
                e[4], e[5] = round(float(geo.group(1)) * 1e5), round(float(geo.group(2)) * 1e5)
            if siret:
                e[6] = siret

    meta['acts'] = [k for k, _ in sorted(acts.items(), key=lambda x: x[1])]
    meta['coms'] = [k for k, _ in sorted(coms.items(), key=lambda x: x[1])]
    meta['count'] = len(E)
    meta['inspections'] = sum(len(e[7]) for e in E)
    days = [x[0] for e in E for x in e[7]]
    meta['to'] = (EPOCH + datetime.timedelta(max(days))).isoformat()
    meta['generated'] = datetime.date.today().isoformat()
    with open(data_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{added_insp} new inspections, {added_est} new establishments, total {meta["count"]} / {meta["inspections"]}')
    return added_insp


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
