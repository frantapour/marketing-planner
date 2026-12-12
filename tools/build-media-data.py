"""Build public/media-data.json for the Media planner tab.

Usage: python tools/build-media-data.py <folder with GeoTerra_*.csv and SA_media_planning_database.xlsx> <One Bill GTM folder> <BrandMapp pack .pptx files...>
Sources: GeoTerra_by_{province,municipality,main_place}.csv, GeoTerra_EA_dataset.csv (sub places and suburbs),
ZA_Suburbs_Postcodes_*.csv (suburb names, towns and postcodes),
SA_media_planning_database.xlsx, SA_Census2022_Solar_Municipal_Data.xlsx (built from the Stats SA SuperWEB2 raw CSVs),
One_Bill_TAM_Validated_v7.xlsx, and BrandMapp 2023 chart packs (raw pack = top-end, Packs A, B, C = mid market).
Only aggregates are kept (no person-level data).
"""
import csv, json, os, re, shutil, sys, tempfile
import openpyxl

src, gtm, packs = sys.argv[1], sys.argv[2], sys.argv[3:]
out = os.path.join(os.path.dirname(__file__), '..', 'public', 'media-data.json')
tmp = tempfile.mkdtemp()
def xl(path):  # read a copy so a workbook open in Excel doesn't block us
    p = os.path.join(tmp, os.path.basename(path)); shutil.copy(path, p)
    return openpyxl.load_workbook(p, data_only=True, read_only=True)
def num(v, d=0):
    try: return round(float(v), d) if d else int(round(float(v)))
    except (TypeError, ValueError): return None
def rows_csv(name):
    with open(os.path.join(src, name), encoding='utf-8-sig', newline='') as f: return list(csv.DictReader(f))
PROV = {'Gauteng': 'GP', 'Western Cape': 'WC', 'KwaZulu-Natal': 'KZN', 'Eastern Cape': 'EC', 'Free State': 'FS', 'North West': 'NW', 'Limpopo': 'LP', 'Mpumalanga': 'MP', 'Northern Cape': 'NC'}
def geo(r, name, parent=None):
    o = {'n': r[name], 'p': PROV.get(r['Province'], r['Province']), 'hh': num(r['Households 2022']), 'nli': num(r['HH NLI 7-10']),
         'up': num(r['Avg solar uptake'], 2), 'idx': num(r['Solar uptake index'], 1), 'cr': num(r['Avg credit risk score']),
         'opp': num(r['Solar opportunity score']), 't1': num(r['Tier 1 EAs']), 'sh': num(r['Share of national opportunity (%)'], 2)}
    if parent: o['up_'] = r[parent]
    return o
prov = [geo(r, 'Province') for r in rows_csv('GeoTerra_by_province.csv')]
muni = [dict(geo(r, 'Municipality'), d=r['District']) for r in rows_csv('GeoTerra_by_municipality.csv')]
mp = [geo(r, 'Main place', 'Municipality') for r in rows_csv('GeoTerra_by_main_place.csv')]
# Sub places: aggregated from the EA dataset the same way as the other levels (sums; plain means of scored EAs)
import collections
fl = lambda x: float(x) if x not in ('', None) else None
grp = collections.defaultdict(list)
EA = rows_csv('GeoTerra_EA_dataset.csv')
for r in EA: grp[(r['Province'], r['Municipality'], r['Sub place'])].append(r)
natopp = sum(m_['opp'] or 0 for m_ in prov)
sp = []
for (pr, mu, n), rs in grp.items():
    up = [fl(r['Solar uptake potential (1-10)']) for r in rs if fl(r['Solar uptake potential (1-10)']) is not None]
    ix = [fl(r['Solar uptake index (nat avg = 100)']) for r in rs if fl(r['Solar uptake index (nat avg = 100)']) is not None]
    cr = [fl(r['Avg credit risk score']) for r in rs if fl(r['Avg credit risk score'])]
    hh = sum(fl(r['Households 2022']) or 0 for r in rs); opp = sum(fl(r['Solar opportunity score']) or 0 for r in rs)
    if not up and not hh: continue
    sp.append({'n': n, 'p': PROV.get(pr, pr), 'up_': mu, 'hh': round(hh), 'nli': round(sum(fl(r['HH NLI 7-10']) or 0 for r in rs)),
               'up': round(sum(up)/len(up), 2) if up else None, 'idx': round(sum(ix)/len(ix), 1) if ix else None, 'cr': round(sum(cr)/len(cr)) if cr else None,
               'opp': round(opp), 't1': sum(1 for r in rs if r['Priority tier'] == 'Tier 1'), 'sh': round(opp/natopp*100, 2) if natopp else None})
sp.sort(key=lambda x: -(x['opp'] or 0))
# Suburbs: each EA's Census sub place matched to the suburb and postcode list (ZA_Suburbs_Postcodes_*.csv);
# where there is no match, the sub place name itself (suffixes like SP2 or Ext 3 removed). GeoTerra's own suburb file
# puts unmatched EAs under the postal town, which made towns like Centurion look like one suburb.
import glob
_sl = sorted(glob.glob(os.path.join(src, 'ZA_Suburbs_Postcodes_*.csv')))[-1]
with open(_sl, encoding='utf-8-sig', newline='') as f: SL = list(csv.DictReader(f))
_n = lambda t: re.sub(r'[^a-z0-9]', '', t.lower())
_strip = lambda t: re.sub(r'\s+(SP\d*|Ext(ension)?\.?\s*\d+.*|\d+)$', '', t.strip(), flags=re.I)
ref = {}
for r in sorted(SL, key=lambda r: r['postcode_type'] != 'street'): ref.setdefault((r['province'], _n(r['suburb_name'])), r)
sgrp = collections.defaultdict(list); matched = 0
for r in EA:
    m_ = ref.get((r['Province'], _n(r['Sub place']))) or ref.get((r['Province'], _n(_strip(r['Sub place']))))
    if m_: key, town, pc = m_['suburb_name'], m_['town'] or r['Postal town'], m_['postcode']; matched += fl(r['Households 2022']) or 0
    else: key, town, pc = _strip(r['Sub place']) or r['Sub place'], r['Postal town'], r['Street postcode']
    sgrp[(r['Province'], r['Municipality'], key)].append((r, town, pc))
sub = []
for (pr, mu, n), v in sgrp.items():
    rs = [r for r, _, _ in v]
    up = [fl(r['Solar uptake potential (1-10)']) for r in rs if fl(r['Solar uptake potential (1-10)']) is not None]
    ix = [fl(r['Solar uptake index (nat avg = 100)']) for r in rs if fl(r['Solar uptake index (nat avg = 100)']) is not None]
    cr = [fl(r['Avg credit risk score']) for r in rs if fl(r['Avg credit risk score'])]
    hh = sum(fl(r['Households 2022']) or 0 for r in rs); opp = sum(fl(r['Solar opportunity score']) or 0 for r in rs)
    if not up and not hh: continue
    town = collections.Counter(t for _, t, _ in v if t).most_common(1); pc = collections.Counter(c for _, _, c in v if c).most_common(1)
    sub.append({'n': n, 'p': PROV.get(pr, pr), 'mu': mu, 'up_': (town[0][0] if town else mu), 'pc': pc[0][0] if pc else '', 'hh': round(hh),
                'nli': round(sum(fl(r['HH NLI 7-10']) or 0 for r in rs)), 'up': round(sum(up)/len(up), 2) if up else None,
                'idx': round(sum(ix)/len(ix), 1) if ix else None, 'cr': round(sum(cr)/len(cr)) if cr else None,
                'opp': round(opp), 't1': sum(1 for r in rs if r['Priority tier'] == 'Tier 1'), 'sh': round(opp/natopp*100, 2) if natopp else None})
sub.sort(key=lambda x: -(x['opp'] or 0))
print('suburbs', len(sub), 'households matched to the suburb list %.0f%%' % (matched / max(1, sum(fl(r['Households 2022']) or 0 for r in EA)) * 100))
print('sub places', len(sp))

# Census 2022 per municipality, joined to GeoTerra names via GeoTerra_Muni
cw = xl(os.path.join(gtm, 'SA_Census2022_Solar_Municipal_Data.xlsx'))
g2c = {}
for r in list(cw['GeoTerra_Muni'].iter_rows(min_row=4, values_only=True)):
    if r[0] and r[1]:
        for g in str(r[1]).split(';'): g2c[g.strip().lower()] = r[0]
cen = {}
for r in cw['Municipal_Indicators'].iter_rows(min_row=4, values_only=True):
    if r[0] != 'Municipality': continue
    cen[r[3]] = {'hhT': num(r[4]), 'tgt': num(r[5]), 'own': num(r[7]), 'core': num(r[16]), 'urb': num(r[18]), 'age': num(r[19], 3),
                 'car': num(r[20], 3), 'net': num(r[35], 3), 'dstv': num(r[38], 3), 'radio': num(r[40], 3), 'lang': r[42], 'langSh': num(r[43], 3),
                 'est': num(r[57]), 'est2': num(r[58]), 'comp': num(r[37], 3), 'tv': num(r[39], 3), 'matric': num(r[31], 3), 'degree': num(r[32], 3),
                 'netHome': num(r[33], 3), 'netCell': num(r[34], 3), 'langs': {k: num(r[i], 3) for k, i in zip(['English', 'Afrikaans', 'isiZulu', 'isiXhosa', 'Sesotho', 'Setswana', 'Sepedi', 'Xitsonga', 'Tshivenda'], range(44, 53))}}
short = lambda s: re.sub(r'\s+(Metropolitan|Local) Municipality$', '', str(s or '')).strip().lower()
cbs = {short(k): k for k in cen}
# One Bill TAM (28 municipalities), joined via its Census_2022 sheet
tw = xl(os.path.join(gtm, 'One_Bill_TAM_Validated_v7.xlsx'))
t2c = {r[0]: r[1] for r in tw['Census_2022'].iter_rows(min_row=4, values_only=True) if r[0] and r[1]}
tam = {}
for r in tw['Sheet1'].iter_rows(min_row=2, values_only=True):
    if not r[0] or r[0] == 'Total': continue
    tam[t2c.get(r[0], r[0])] = {'name': r[0], 'elec': num(r[1]), 'prepaid': num(r[7]), 'spend1400': num(r[8]), 'inc40k': num(r[10]), 'ownRoof': num(r[12]), 'final': num(r[18])}
miss = []
for m in muni:
    ck = g2c.get(m['n'].lower()) or cbs.get(m['n'].lower()) or cbs.get(short(m['n']))
    if ck and ck in cen: m['c'] = cen[ck]; m['cg'] = ck
    else: miss.append(m['n'])
    if ck in tam: m['tam'] = tam[ck]
print('municipalities without census match:', len(miss), miss[:8])
print('TAM matched:', sum(1 for m in muni if 'tam' in m), 'of', len(tam))

# Media vehicles + BrandMapp segment reach
mw = xl(os.path.join(src, 'SA_media_planning_database.xlsx'))
COV = [('national', list(PROV.values())), ('gauteng', ['GP']), ('johannesburg', ['GP']), ('soweto', ['GP']), ('sandton', ['GP']), ('pretoria', ['GP']),
       ('western cape', ['WC']), ('cape town', ['WC']), ('garden route', ['WC']), ('kwazulu', ['KZN']), ('kzn', ['KZN']), ('durban', ['KZN']),
       ('eastern cape', ['EC']), ('ec/', ['EC']), ('/wc', ['WC']), ('free state', ['FS']), ('bloemfontein', ['FS']), ('north west', ['NW']),
       ('limpopo', ['LP']), ('mpumalanga', ['MP']), ('northern cape', ['NC']), ('metros', ['GP', 'WC', 'KZN', 'EC'])]
def cov(t):
    t = str(t or '').lower(); s = set()
    for k, v in COV:
        if k in t: s.update(v)
    return sorted(s)
veh = []
for r in mw['Media database'].iter_rows(min_row=2, values_only=True):
    if not r[0] or 'total' in str(r[2] or '').lower() or str(r[0]).lower().endswith(': total') or 'total market' in str(r[0]).lower(): continue
    veh.append({'n': r[0], 'ch': r[1], 'st': r[2], 'aud': num(r[3]), 'am': r[4], 'src': r[5], 'own': r[6], 'cov': r[7], 'pv': cov(r[7]), 'lang': r[8], 'note': r[9]})
SEG = ['Top-end TM (R40K+ homeowners, no solar)', 'Top-end existing solar', 'Mid TM (R10-40K homeowners, no solar)', 'Mid TM (all R10-40K, no solar)', 'Lower-mid TM (R10-20K, no solar)']
bm = [{'q': r[0], 'i': r[1], 'v': [num(x, 1) for x in r[2:7]]} for r in mw['Solar TM media (BrandMapp)'].iter_rows(min_row=2, values_only=True) if r[0] and r[1]]
nk = lambda s: re.sub(r'[^a-z0-9]', '', str(s).lower().replace('fm', ''))
for v in veh:
    k = nk(v['n'].split('/')[0].split('(')[0])
    hits = [b for b in bm if k and len(k) > 2 and (nk(b['i']) == k or nk(b['i']).startswith(k) or k.startswith(nk(b['i'])) and len(nk(b['i'])) > 3)]
    if hits: v['bm'] = max(hits, key=lambda b: b['v'][0] or 0)['v']; v['bmi'] = hits[0]['i'] + ' (' + hits[0]['q'] + ')'
print('vehicles', len(veh), 'with BrandMapp reach', sum(1 for v in veh if 'bm' in v))
srcs = [dict(zip(['s', 'covers', 'latest', 'use', 'where', 'cost'], r[:6])) for r in mw['Data sources'].iter_rows(min_row=2, values_only=True) if r[0]]
# BrandMapp 2023 chart packs: every chart's answers, Solar TM (no solar yet) vs existing solar, per pack
import zipfile, posixpath
from xml.etree import ElementTree as ET
NS = {'c': 'http://schemas.openxmlformats.org/drawingml/2006/chart', 'a': 'http://schemas.openxmlformats.org/drawingml/2006/main', 'p': 'http://schemas.openxmlformats.org/presentationml/2006/main'}
def xt(el): return ' '.join(t.text.strip() for t in el.iter('{%s}t' % NS['a']) if t.text and t.text.strip()) if el is not None else ''
def pts(el):
    o = {}
    if el is not None:
        for pt in el.iter('{%s}pt' % NS['c']): v = pt.find('c:v', NS); o[int(pt.get('idx'))] = v.text if v is not None else None
    return [o.get(i) for i in range(max(o) + 1)] if o else []
def pack_charts(f):
    z = zipfile.ZipFile(f); res = []; names = z.namelist()
    sl = sorted([x for x in names if re.match(r'ppt/slides/slide\d+\.xml$', x)], key=lambda x: int(re.findall(r'\d+', x)[0]))
    first = ' '.join(t.text for t in ET.fromstring(z.read(sl[0])).iter('{%s}t' % NS['a']) if t.text)
    idx = ' '.join(' '.join(t.text for t in ET.fromstring(z.read(x)).iter('{%s}t' % NS['a']) if t.text) for x in sl[1:7])
    sec, cur = {}, 'Other'
    for m_ in re.finditer(r'([A-Z][A-Z&/,\- ]{3,}?)?\s*(\d{3}) :', idx):
        if m_.group(1) and m_.group(1).strip() not in ('BRAND MAPP', 'SLIDE PACK INDEX'): cur = m_.group(1).strip().title()
        sec[m_.group(2)] = cur
    for s_ in sl:
        rel = posixpath.join(posixpath.dirname(s_), '_rels', posixpath.basename(s_) + '.rels')
        if rel not in names: continue
        for r in ET.fromstring(z.read(rel)):
            if not r.get('Type', '').endswith('/chart'): continue
            cx = ET.fromstring(z.read(posixpath.normpath(posixpath.join(posixpath.dirname(s_), r.get('Target'))))); sers = []
            for ser in cx.iter('{%s}ser' % NS['c']):
                tx = ser.find('c:tx', NS)
                sers.append({'n': xt(tx) or ' '.join(x or '' for x in pts(tx)), 'cat': pts(ser.find('c:cat', NS)), 'v': [round(float(x) * 100, 1) if x not in (None, '') else None for x in pts(ser.find('c:val', NS))]})
            if sers: res.append({'slide': int(re.findall(r'\d+', s_)[0]), 't': xt(cx.find('.//c:title', NS)), 'ser': sers})
    return first, sec, res
BSEG = [('te', 'Top-end R40K+ homeowners (free-standing house or estate)'), ('ta', 'Top-end R40K+, all'), ('ma', 'Mid R10-40K homeowners (Pack A)'), ('mb', 'Mid R10-40K, all (Pack B)'), ('mc', 'Lower-mid R10-20K (Pack C)')]
bq, secs = {}, {}
for f in packs:
    try: first, sec, ch = pack_charts(f)
    except zipfile.BadZipFile: print('skipped (not a readable pptx):', f); continue
    secs.update(sec)
    if 'RAW PACK' in first:
        sets = [('te', [c for c in ch if c['ser'][0]['n'] == 'Solar TM']), ('ta', [c for c in ch if c['ser'][0]['n'] == 'Solar Target Market'])]
    elif 'Profiler A' in first: sets = [('ma', ch)]
    elif 'Profiler C' in first or 'R10 – R20K' in first or 'R10-20K' in f or 'Pack C' in f: sets = [('mc', ch)]
    elif 'Profiler B' in first: sets = [('mb', ch)]
    else: print('skipped (summary deck, data is in the raw pack):', os.path.basename(f)); continue
    for k, cs in sets:
        for c in cs:
            if len(c['ser']) < 2 or not c['ser'][0]['cat']: continue
            m_ = re.match(r'(\d{3}) : (.+)', c['t'])
            if not m_: continue
            q = bq.setdefault(m_.group(1), {'id': m_.group(1), 't': m_.group(2).strip(), 'sec': '', 'a': [], 'v': {}})
            cats = [str(x).strip() for x in c['ser'][0]['cat']]
            for i, a in enumerate(cats):
                if a not in q['a']: q['a'].append(a)
            for si, tag in ((0, ''), (1, 'x')):
                vals = c['ser'][si]['v']; row = q['v'].setdefault(k + tag, {})
                for a, v in zip(cats, vals): row[a] = v
    print('pack', os.path.basename(f), [(k, len(cs)) for k, cs in sets])
bmq = []
for qid in sorted(bq):
    q = bq[qid]; q['sec'] = secs.get(qid, 'Other')
    q['v'] = {k: [row.get(a) for a in q['a']] for k, row in q['v'].items()}
    bmq.append(q)
MEDIA_SECS = {'Radio', 'Television', 'Streaming & Social', 'Tv Print Media', 'Mobile & Internet', 'Media Efficacy & Trust'}
for v in veh:
    k = nk(v['n'].split('/')[0].split('(')[0]); best = None
    if len(k) < 3 or k in ('local', 'radio', 'tv'): continue
    for q in bmq:
        if q['sec'] not in MEDIA_SECS: continue
        for i, a in enumerate(q['a']):
            ka = nk(a)
            if ka in ('radio', 'local', 'tv', 'news', 'television'): continue
            if ka and (ka == k or (min(len(ka), len(k)) > 3 and (ka.startswith(k) or k.startswith(ka)))):
                val = (q['v'].get('te') or [None] * (i + 1))[i] or 0
                if not best or val > best[2]: best = (q['id'], i, val)
    if best: v['bq'] = [best[0], best[1]]
print('vehicles linked to BrandMapp packs', sum(1 for v in veh if 'bq' in v))
print('BrandMapp questions', len(bmq), 'sections', sorted(set(q['sec'] for q in bmq))[:30])
# NLI income bands (GeoTerra definitions)
nli = []
try:
    gw = xl(os.path.join(src, 'Geoterra QGIS Data', 'DOCS', 'EA_SUMMARY_NLI_7_10_CRED_B_RL_2023_V2.xlsx'))
    for r in gw['Income Range Values'].iter_rows(min_row=4, values_only=True):
        if r[0] is not None and r[3] is not None: nli.append({'k': r[0], 'lo': num(r[3]), 'hi': num(r[4])})
except Exception as e: print('NLI bands not loaded:', e)
def cols(rows, keys): return {'k': keys, 'r': [[x.get(k) for k in keys] for x in rows]}
GK = ['n', 'p', 'up_', 'hh', 'nli', 'up', 'idx', 'cr', 'opp', 't1', 'sh']
data = {'built': '2026-12-12', 'prov': prov, 'muni': muni, 'mp': cols(mp, GK), 'sub': cols(sub, GK + ['pc', 'mu']), 'sp': cols(sp, GK), 'bseg': BSEG, 'bmq': bmq, 'nliBands': nli,
        'veh': veh, 'seg': SEG, 'bm': bm, 'srcs': srcs,
        'notes': {'geo': 'GeoTerra 2022 (scored EAs only), Census 2022 via Stats SA SuperWEB2, One Bill TAM v7.', 'bm': 'BrandMapp 2023, % of each segment.'}}
with open(out, 'w', encoding='utf-8') as f: json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
print('wrote', out, os.path.getsize(out), 'bytes')
