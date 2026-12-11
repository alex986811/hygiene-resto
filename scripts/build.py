import pickle, collections, json, re, datetime, unicodedata, sys
r = pickle.load(open('/tmp/work/recs.pkl', 'rb'))

def norm(s):
    s = re.sub(r'\(.*?\)', ' ', s or '')
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().upper()
    return re.sub(r'[^A-Z0-9]+', ' ', s).strip()

def fixact(a):
    return a.replace('’', "'").strip()

par = {}
def find(x):
    while par.setdefault(x, x) != x:
        par[x] = par[par[x]]; x = par[x]
    return x
def union(a, b):
    ra, rb = find(a), find(b)
    if ra != rb: par[ra] = rb
def keys(v):
    name, siret, addr, cp = v[0], v[1], v[2], v[3]
    nn = norm(name)[:40]
    ks = []
    if len(siret) == 14 and siret.strip('0'):
        ks.append('S' + siret + '|' + nn)
    na = norm(addr)
    if na:
        ks.append('A' + nn + '|' + cp + '|' + na)
    if not ks:
        ks.append('X' + nn + '|' + cp + '|' + norm(v[4]))
    return ks
for (ek, d, a), (snap, v) in r.items():
    ks = keys(v)
    for k in ks[1:]: union(ks[0], k)
groups = collections.defaultdict(list)
for (ek, d, a), (snap, v) in r.items():
    if not (len(v[1]) == 14 and v[1].strip('0')):
        v = (v[0], '') + v[2:]
    groups[find(keys(v if v[1] else r[(ek, d, a)][1])[0])].append((snap, v))

# merge name-variants of the same SIRET when they share the same postcode+address (renamed shops)
acts, coms = {}, {}
comcanon = {}
for _,(snap,v) in r.items():
    k=norm(v[4]); c=comcanon.setdefault(k,collections.Counter()); c[v[4]]+=1
comcanon={k:max(c, key=lambda x:(not x.isupper(), c[x])) for k,c in comcanon.items()}
def ix(dct, k):
    if k not in dct:
        dct[k] = len(dct)
    return dct[k]

EPOCH = datetime.date(2000, 1, 1)
out = []
for gk, items in groups.items():
    items.sort(key=lambda x: (x[1][6], x[0]))
    last = max(items, key=lambda x: (x[0], x[1][6]))[1]
    name, siret, addr, cp, com, act, d, lvl, geo, num, ua = last
    lat = lon = 0
    for snap, v in sorted(items, key=lambda x: x[0], reverse=True):
        m = re.match(r'\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)', v[8] or '')
        if m:
            lat, lon = round(float(m.group(1)) * 1e5), round(float(m.group(2)) * 1e5)
            break
    hist = {}
    for snap, v in items:
        dd = (datetime.date.fromisoformat(v[6]) - EPOCH).days
        k = (dd, v[7])
        hist.setdefault(k, set()).add(ix(acts, fixact(v[5])))
    h = sorted([[k[0], k[1]] + sorted(s) for k, s in hist.items()], key=lambda x: -x[0])
    out.append([name, addr.title() if addr.isupper() else addr, cp, ix(coms, comcanon.get(norm(com), com)), lat, lon, siret, h])

out.sort(key=lambda e: (e[2], e[0]))
meta = {
    'generated': datetime.date.today().isoformat(),
    'acts': [k for k, _ in sorted(acts.items(), key=lambda x: x[1])],
    'coms': [k for k, _ in sorted(coms.items(), key=lambda x: x[1])],
    'epoch': '2000-01-01',
    'count': len(out),
    'inspections': sum(len(e[7]) for e in out),
}
first = min(x[0] for e in out for x in e[7]); lastd = max(x[0] for e in out for x in e[7])
meta['from'] = (EPOCH + datetime.timedelta(first)).isoformat(); meta['to'] = (EPOCH + datetime.timedelta(lastd)).isoformat()
print(meta['count'], meta['inspections'], meta['from'], meta['to'], len(acts), len(coms))
with open(sys.argv[1], 'w') as f:
    json.dump({'meta': meta, 'e': out}, f, ensure_ascii=False, separators=(',', ':'))
