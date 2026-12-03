#!/usr/bin/env bash
# Mirror the free sample packs listed in samples/manifest.json into <dest>.
#
#   scripts/mirror-samples.sh <dest> [--tier 0.1|0.2|all] [--only id,id] [--public] [--force]
#                                    [--cache DIR] [--url-prefix /samples] [--list]
#
# For each pack it fetches the pinned commit (blobless shallow fetch, so only the audio
# files that are needed are downloaded), keeps only audio and the sample map, and writes
#   <dest>/<id>/strudel.json   with "_base": "<url-prefix>/<id>/" and relative paths
#   <dest>/<id>/LICENCE.txt    source, commit, licence statement and credit line
# plus <dest>/index.json and <dest>/LICENCES.md.
#
# Idempotent: a pack whose commit, selection and files are unchanged is skipped. Nothing is
# ever deleted from <dest>. Run it on a machine that can reach github.com, then copy <dest>
# to the share (lead only; see docs/SAMPLES.md). Needs git >= 2.25 and python3 >= 3.8.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
for tool in git python3; do
  command -v "$tool" >/dev/null 2>&1 || { echo "mirror-samples: $tool is required" >&2; exit 2; }
done

exec python3 -I - "$here/.." "$@" <<'PY'
import argparse, hashlib, json, os, shutil, subprocess, sys, time, urllib.parse, urllib.request

ROOT = sys.argv[1]
AUDIO = ('.wav', '.mp3', '.ogg', '.flac', '.aif', '.aiff')
SAFE = "/()'!,~@+:=-_.*"


def die(msg):
    print('mirror-samples: ' + msg, file=sys.stderr)
    sys.exit(1)


ap = argparse.ArgumentParser(prog='mirror-samples.sh')
ap.add_argument('dest', nargs='?')
ap.add_argument('--tier', default='0.1', help='0.1 (default), 0.2 or all')
ap.add_argument('--only', default='', help='comma separated pack ids (ignores the pack tier, but --tier still picks the subset of a partial pack)')
ap.add_argument('--public', action='store_true', help='only the packs marked "public": true in the manifest (the clearly licensed ones)')
ap.add_argument('--force', action='store_true', help='rebuild packs even when up to date')
ap.add_argument('--cache', default=os.environ.get('NARSIL_SAMPLES_CACHE') or os.path.join(
    os.environ.get('XDG_CACHE_HOME') or os.path.expanduser('~/.cache'), 'narsil-samples'))
ap.add_argument('--url-prefix', default=None, help='URL the dest directory is served at (default from manifest: /samples)')
ap.add_argument('--manifest', default=os.path.join(ROOT, 'samples', 'manifest.json'))
ap.add_argument('--list', action='store_true', help='print the planned packs and estimated sizes, then exit')
args = ap.parse_args(sys.argv[2:])

manifest = json.load(open(args.manifest))
prefix = (args.url_prefix or manifest['urlPrefix']).rstrip('/')
tier_rank = {'0.1': 1, '0.2': 2, 'all': 9}
if args.tier not in tier_rank:
    die('--tier must be 0.1, 0.2 or all')
only = [x for x in args.only.split(',') if x]
by_id = {p['id']: p for p in manifest['packs']}
for x in only:
    if x not in by_id:
        die('unknown pack id: ' + x)


def selected():
    for p in manifest['packs']:
        if args.public and p.get('public') is not True:
            continue
        if only:
            if p['id'] in only:
                yield p
        elif tier_rank[p['since']] <= tier_rank[args.tier]:
            yield p


def est(p):
    e = p['est']
    if args.tier == '0.1' and 'mb_0_1' in e:
        return e['files_0_1'], e['mb_0_1']
    return e['files'], e['mb']


if args.list:
    tot = 0.0
    print('%-22s %-6s %-9s %7s %9s  %s' % ('pack', 'since', 'licence', 'files', 'MB', 'class'))
    for p in selected():
        f, mb = est(p)
        tot += mb
        print('%-22s %-6s %-9s %7d %9.1f  %s' % (p['id'], p['since'], p['licence']['id'][:9], f, mb, p['class']))
    print('%-22s %-6s %-9s %7s %9.1f' % ('TOTAL', '', '', '', tot))
    sys.exit(0)

if not args.dest:
    die('usage: mirror-samples.sh <dest> [--tier 0.1|0.2|all] [--only ids] [--force] [--list]')
dest = os.path.abspath(args.dest)
os.makedirs(dest, exist_ok=True)
os.makedirs(args.cache, exist_ok=True)
GENV = dict(os.environ, GIT_TERMINAL_PROMPT='0', GIT_LFS_SKIP_SMUDGE='1')


def g(cwd, *a, inp=None, out=False):
    r = subprocess.run(['git', '-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false'] + list(a), cwd=cwd,
                       input=inp, env=GENV, stdout=subprocess.PIPE if out else subprocess.DEVNULL,
                       stderr=subprocess.PIPE)
    if r.returncode:
        die('git %s failed in %s: %s' % (' '.join(a[:2]), cwd, r.stderr.decode(errors='replace')[-400:]))
    return r.stdout


def checkout_dir(repo, commit):
    """Blobless shallow checkout of one commit, no files yet. Returns the directory."""
    d = os.path.join(args.cache, repo.replace('/', '__'))
    if not os.path.isdir(os.path.join(d, '.' + 'git')):
        os.makedirs(d, exist_ok=True)
        g(d, 'init', '-q')
        g(d, 'remote', 'add', 'origin', 'https://github.com/%s' % repo)
        g(d, 'config', 'remote.origin.promisor', 'true')
        g(d, 'config', 'remote.origin.partialclonefilter', 'blob:none')
    head = subprocess.run(['git', 'rev-parse', '-q', '--verify', 'HEAD'], cwd=d, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, env=GENV).stdout.decode().strip()
    if head != commit:
        g(d, 'fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', commit)
        g(d, 'reset', '-q', '--mixed', commit)
    return d


def tree(d):
    out = g(d, 'ls-tree', '-r', '-z', '--name-only', 'HEAD', out=True)
    return set(x.decode('utf-8', 'surrogateescape') for x in out.split(b'\0') if x)


def fetch_files(d, paths):
    paths = sorted(set(paths))
    if not paths:
        return
    inp = b'\0'.join((':(literal)' + p).encode('utf-8', 'surrogateescape') for p in paths) + b'\0'
    g(d, 'checkout', '-q', 'HEAD', '--pathspec-from-file=-', '--pathspec-file-nul', inp=inp)


def enc(p):
    """URL form of a relative path: keep already-encoded paths, encode plain ones."""
    return p if '%' in p else urllib.parse.quote(p, safe=SAFE)


def dec(p):
    return urllib.parse.unquote(p) if '%' in p else p


def clean(p):
    return ''.join(c if (c.isalnum() and c.isascii()) or c in '._-/' else '_' for c in p)


def load_map(pack, b):
    src = b.get('mapFrom') or {'repo': pack['repo'], 'commit': pack['commit'], 'file': b.get('mapFile', 'strudel.json')}
    d = checkout_dir(src['repo'], src['commit'])
    if src['file'] not in tree(d):
        die('%s: map file %s not found in %s' % (pack['id'], src['file'], src['repo']))
    fetch_files(d, [src['file']])
    with open(os.path.join(d, src['file']), encoding='utf-8') as f:
        return json.load(f)


def plan_map(pack, d, files):
    b = pack['build']
    m = load_map(pack, b)
    root = b.get('mapRoot', '').strip('/')
    keys = b.get('keys')
    bank, copies = {}, []
    for k, v in m.items():
        if k == '_base' or (keys and k not in keys):
            continue
        if isinstance(v, str):
            v = [v]
        if isinstance(v, list):
            lst = v
        else:  # {note: path | [paths]}
            lst = [p for x in v.values() for p in ([x] if isinstance(x, str) else x)]
        ok = set()
        for p in lst:
            rel = dec(p)
            srcp = (root + '/' + rel) if root else rel
            if srcp in files:
                copies.append((srcp, rel))
                ok.add(p)
            else:
                print('  warn: %s: %s lists a missing file %s' % (pack['id'], k, rel), file=sys.stderr)
        if isinstance(v, list):
            if ok:
                bank[k] = [enc(dec(p)) for p in v if p in ok]
        else:
            nv = {n: ([enc(dec(x))] if isinstance(x, str) else [enc(dec(y)) for y in x if y in ok])
                  for n, x in v.items() if (x in ok if isinstance(x, str) else any(y in ok for y in x))}
            if nv:
                bank[k] = {n: (x[0] if len(x) == 1 and isinstance(v[n], str) else x) for n, x in nv.items()}
    return bank, copies, {}


def plan_files(pack, d, files):
    b = pack['build']
    root = b['root'].strip('/') + '/'
    exts = tuple(b.get('exts', AUDIO))
    dirmap = b.get('dirMap', {})
    bank, copies = {}, []
    for p in sorted(files):
        if not p.startswith(root) or not p.lower().endswith(exts):
            continue
        rel = p[len(root):]
        parts = rel.split('/')
        out = clean(rel.replace(' ', '_'))
        if b['keyMode'] == 'stem':
            key = clean(os.path.splitext(parts[-1])[0].replace(' ', '_'))
        else:
            if len(parts) < 2 or parts[0] not in dirmap:
                continue
            key = dirmap[parts[0]]
        bank.setdefault(key, []).append(urllib.parse.quote(out, safe=SAFE))
        copies.append((p, out))
    return bank, copies, {}


def plan_machines(pack, d, files):
    b = pack['build']
    root = b['root'].strip('/') + '/'
    inc = b['include'].get(args.tier)
    bank, copies, machines = {}, [], set()
    for p in sorted(files):
        if not p.startswith(root) or not p.lower().endswith('.wav'):
            continue
        parts = p[len(root):].split('/')
        if len(parts) != 3 or (inc and parts[0] not in inc):
            continue
        machine, folder, fname = parts
        if '-' not in folder:
            continue
        key = '%s_%s' % (machine, folder.rsplit('-', 1)[1])
        rel = '/'.join(parts)
        bank.setdefault(key, []).append(urllib.parse.quote(rel, safe=SAFE))
        copies.append((p, rel))
        machines.add(machine)
    extra = {'alias.json': {k: v for k, v in b['aliases'].items() if k in machines}}
    return bank, copies, extra


PLAN = {'map': plan_map, 'files': plan_files, 'machines': plan_machines}


def licence_text(pack, commit):
    L = pack['licence']
    cls = ('Clear licence' if pack['class'] == 'clear'
           else 'No licence stated: private use only. Not part of the public build.')
    return '\n'.join([
        'Pack:     %s' % pack['title'],
        'Source:   https://github.com/%s' % pack['repo'],
        'Commit:   %s' % commit,
        'Licence:  %s' % L['id'],
        'Status:   %s' % cls,
        'Statement: %s' % L['quote'],
        'Credit:   %s' % pack['credit'],
        ''])


def build(pack):
    pid = pack['id']
    out_dir = os.path.join(dest, pid)
    st_path = os.path.join(out_dir, '.mirror.json')
    sig = hashlib.sha256(json.dumps([pack, prefix, args.tier], sort_keys=True).encode()).hexdigest()
    if os.path.exists(st_path) and not args.force:
        try:
            st = json.load(open(st_path))
            if st.get('sig') == sig and all(os.path.exists(os.path.join(out_dir, f)) for f in st['files']):
                return dict(st, skipped=True)
        except (ValueError, KeyError):
            pass
    d = checkout_dir(pack['repo'], pack['commit'])
    files = tree(d)
    bank, copies, extra = PLAN[pack['build']['kind']](pack, d, files)
    if not bank:
        die('%s: nothing selected' % pid)
    lic = pack['licence'].get('file')
    need = [s for s, _ in copies] + ([lic] if lic and lic in files else [])
    fetch_files(d, need)
    os.makedirs(out_dir, exist_ok=True)
    written, total = [], 0
    for srcp, rel in copies:
        to = os.path.join(out_dir, rel)
        os.makedirs(os.path.dirname(to), exist_ok=True)
        shutil.copyfile(os.path.join(d, srcp), to)
        total += os.path.getsize(to)
        written.append(rel)
    smap = {'_base': '%s/%s/' % (prefix, pid)}
    smap.update(bank)
    with open(os.path.join(out_dir, 'strudel.json'), 'w') as f:
        json.dump(smap, f, indent=1)
    for name, data in extra.items():
        with open(os.path.join(out_dir, name), 'w') as f:
            json.dump(data, f, indent=1)
    with open(os.path.join(out_dir, 'LICENCE.txt'), 'w') as f:
        f.write(licence_text(pack, pack['commit']))
    if lic and lic in files:
        shutil.copyfile(os.path.join(d, lic), os.path.join(out_dir, 'LICENCE.upstream.txt'))
    st = {'sig': sig, 'commit': pack['commit'], 'files': ['strudel.json'] + written,
          'audio': len(written), 'bytes': total, 'banks': len(bank)}
    json.dump(st, open(st_path, 'w'))
    return st


t0 = time.time()
rows, index = [], []
for p in selected():
    print('[%s] %s@%s' % (p['id'], p['repo'], p['commit'][:8]), flush=True)
    st = build(p)
    rows.append((p['id'], st['audio'], st['bytes'], st['banks'], 'up to date' if st.get('skipped') else 'mirrored', p['class']))
    index.append({'id': p['id'], 'repo': p['repo'], 'commit': p['commit'], 'licence': p['licence']['id'],
                  'class': p['class'], 'files': st['audio'], 'bytes': st['bytes'], 'banks': st['banks'],
                  'credit': p['credit']})

# index.json keeps every pack ever mirrored into this dest, not just this run's.
ip = os.path.join(dest, 'index.json')
old = {}
if os.path.exists(ip):
    try:
        old = {x['id']: x for x in json.load(open(ip))['packs']}
    except (ValueError, KeyError):
        old = {}
for x in index:
    old[x['id']] = x
json.dump({'generated': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'urlPrefix': prefix,
           'packs': sorted(old.values(), key=lambda x: x['id'])}, open(ip, 'w'), indent=1)
lic_md = os.path.join(ROOT, 'LICENCES.md')
if os.path.exists(lic_md):
    shutil.copyfile(lic_md, os.path.join(dest, 'LICENCES.md'))

print()
print('%-22s %7s %10s %6s  %-10s %s' % ('pack', 'files', 'MB', 'banks', 'state', 'licence class'))
tot = 0
for r in rows:
    tot += r[2]
    print('%-22s %7d %10.1f %6d  %-10s %s' % (r[0], r[1], r[2] / 1e6, r[3], r[4], r[5]))
print('%-22s %7s %10.1f' % ('TOTAL (this run)', '', tot / 1e6))
print('done in %.0fs -> %s (serve it at %s/)' % (time.time() - t0, dest, prefix))
PY
