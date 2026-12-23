# -*- coding: utf-8 -*-
"""The raw files of one map for the page's 3D replay player (BACKLOG 104, 18.11.2026): copied out of the client's packages
as classic scripts the page can load under file:// (web/playback/mapbuild-page.js builds the map from them in a worker and
keeps it in IndexedDB). Ported from the trial's work/map-playback/rawcopy.py, its choice of files unchanged; here it runs
in the mod (the client's Python 2.7 and CPython 3), in steps (copy_steps), on the export thread's 'mapraw' job, which the
page asks for only when its IndexedDB lacks the map (exporter.request_map_raw).

Nothing is computed: bytes are copied as the client stores them; only slices are cut (sections of space.bin, mip levels
of global_am.dds and of the textures - a stored texture is read from its first wanted level on, nothing before it -, one
member of each terrain chunk). Written under CFG/mapraw/:
  <arena>/part-NNN.js + manifest.js   the arena's own inputs and every resource its objects and plants read (plant, visual
                                      model, havok, texture), PART_BYTES of raw bytes a part (MapRaw.put(name, base64)),
                                      the manifest last (MapRaw.manifest; `sig`: the packages it is of); made in <arena>.tmp/ and renamed at the end
  index/                              the packages' directories as one sorted table (entries.bin: path hashes and
                                      the zip entries, Index), the terrain chunks' names (chunks.txt) and the references
                                      found in resources (deps3.txt, References); the table made again only when a
                                      package's size or mtime changed (a client update)
19.11 profile under the client's python27 on the stand: the per-resource files (two of them each) and the per-package text
index were most of the 8-19 s the game spent; one table and few large parts replace them.
"""
from __future__ import absolute_import
import array, bisect, io, json, logging, math, os, re, shutil, struct, sys, threading, time, zlib, base64, binascii

LOG = logging.getLogger('local.armor_inspector')
PART_BYTES = 8 << 20       # raw bytes per part script (~11 MB of base64 text)
INDEX_VERSION = 3
MANIFEST_VERSION = 9       # of <arena>/manifest.js; an older one is copied again (exporter.request_map_raw); 4 (21.11): scenario.json; 8 (22.12): the normal maps of the cut-out materials; 9 (22.12): the models by their placed box, the giants round every map, flora.xml with its far models (outland/flora/), the outland's tiles from 256 px; the ground picture's 4096 level (its colour alone), the terrain's holes, the ground decals; each model's own visual (`own`), tiled walls' textures, leaves 256 px, a finer level of each model
#                            5 (29.11, BACKLOG 148): sky.dds (the forward sky panorama) and the objects / plants to the chunks' end
#                            6 (29.11, BACKLOG 148): outland/height_0.png and outland/height_1.png (the outland cascades'
#                              height maps, their boxes; format 6 was never built, so cascade 1 joined it unbumped)
#                            7 (29.11 after 1.43, BACKLOG 148): outland/tile_<n>.png and outland/tiles/<i>.dds (the
#                              outland's ground: its tile maps and the tiles they index, cut to 64 px)
HASH_STEP = 20000          # index entries hashed a step (Packages.build_steps)
SORT_BITS = 6              # the table sorted in 2**SORT_BITS runs, a run a step (Packages.build_steps)
# Arenas whose minimap is a rendered top view: the page balances the global colour map on it (the trial's
# mapbuild9.MINIMAP_RENDERED, one table on each side: web/playback/mapbuild9.js has the same).
MINIMAP_RENDERED = ('05_prohorovka',)
# 21.12 (BACKLOG 225): a member's zip header, its data and what of it is wanted come in ONE read of the package when they lie
# within READ_AT_ONCE. In the game every file call gives the interpreter away and waits to get it back from the game's
# thread, so the number of calls costs there what no stand shows (Westwall: 21 000 calls before, about 5 000 now).
READ_AT_ONCE = 256 << 10
RECENT_BYTES = 16 << 20    # of the resources read last, kept for their next use (Resources.bytes)
COUNT = {'packages scanned (central directory read)': 0, 'index read': 0,
         'package files opened for reading': 0, 'members read': 0, 'bytes read from packages': 0}
if sys.version_info[0] >= 3:
    xrange = range


# ---------------------------------------------------------------- zip central directory (own reader: zip64 aware)
def read_directory(path):
    """[(name, local header offset, method, compressed size, size, crc32)] of one zip file."""
    f = open(path, 'rb')
    try:
        f.seek(0, 2); size = f.tell()
        tail = min(size, 65557 + 20)
        f.seek(size - tail); buf = f.read(tail)
        e = buf.rfind(b'PK\x05\x06')
        if e < 0:
            raise ValueError('no end of central directory: %s' % path)
        n, cd_size, cd_off = struct.unpack_from('<HII', buf, e + 10)
        if n == 0xffff or cd_off == 0xffffffff:  # zip64: the locator sits just before the end record
            l = buf.rfind(b'PK\x06\x07', 0, e)
            z64 = struct.unpack_from('<Q', buf, l + 8)[0]
            f.seek(z64); r = f.read(56)
            n, cd_size, cd_off = struct.unpack_from('<QQQ', r, 32)
        f.seek(cd_off); cd = f.read(cd_size)
    finally:
        f.close()
    out, p = [], 0
    for _ in range(n):
        (method, crc, csize, usize, nl, xl, cl) = struct.unpack_from('<10xH4xIIIHHH', cd, p)
        lho = struct.unpack_from('<I', cd, p + 42)[0]
        name = cd[p + 46:p + 46 + nl].decode('utf-8', 'replace')
        if 0xffffffff in (csize, usize, lho):  # zip64 extra field
            x, xe = p + 46 + nl, p + 46 + nl + xl
            while x + 4 <= xe:
                tag, ln = struct.unpack_from('<HH', cd, x)
                if tag == 1:
                    q = x + 4
                    if usize == 0xffffffff: usize = struct.unpack_from('<Q', cd, q)[0]; q += 8
                    if csize == 0xffffffff: csize = struct.unpack_from('<Q', cd, q)[0]; q += 8
                    if lho == 0xffffffff: lho = struct.unpack_from('<Q', cd, q)[0]
                x += 4 + ln
        if not name.endswith('/'):
            out.append((name, lho, method, csize, usize, crc))
        p += 46 + nl + xl + cl
    return out


def path_key(low):
    """The index's key of a lower-case client path: crc32 << 32 | adler32 of its UTF-8 (490 698 paths of the 2.4.1.1
    client, no two alike, 19.11)."""
    b = low.encode('utf-8') if not isinstance(low, bytes) else low
    return (binascii.crc32(b) & 0xffffffff) << 32 | (zlib.adler32(b) & 0xffffffff)


FIELDS = (('k1', 'I'), ('k2', 'I'), ('lho', 'I'), ('csize', 'I'), ('usize', 'I'), ('crc', 'I'), ('pkg', 'H'), ('method', 'B'))


class Packages(object):
    """The client's packages through one on-disk table (index/entries.bin: every member's path key, package, offset,
    method, sizes and CRC, sorted by key; packages.json the packages' sizes and mtimes; chunks.txt the terrain chunks'
    names). A package whose size or mtime changed (a client update) makes the table again; else it is read in one go
    (12 MB, arrays) and a path is found by bisection."""

    def __init__(self, client, index_dir, build=True):
        self.dir = os.path.join(client, 'res', 'packages')
        self.idx_dir = index_dir
        self.names = []
        self.cols = None
        self.chunk_names = None
        self.files = {}
        self.starts = {}        # (package, local header offset) -> where the member's data starts, once read
        self.lookups = None     # a dict: every path looked up from then on -> its CRC, None when no package has it
        if build:
            for _ in self.scan_steps(): pass

    def scan_steps(self):
        """Read the table, or make it again when a package is new or changed (one package's directory a step)."""
        if not os.path.isdir(self.idx_dir):
            os.makedirs(self.idx_dir)
        meta_path = os.path.join(self.idx_dir, 'packages.json')
        old = {}
        if os.path.isfile(meta_path):
            try:
                with open(meta_path) as f: old = json.load(f)
            except ValueError:
                old = {}
        now = {}
        for name in sorted(os.listdir(self.dir)):
            if name.endswith('.pkg'):
                st = os.stat(os.path.join(self.dir, name))
                now[name] = [st.st_size, int(st.st_mtime)]
        if (old.get('version') == INDEX_VERSION and old.get('packages') == now
                and os.path.isfile(os.path.join(self.idx_dir, 'entries.bin'))):
            self.names = old['order']
            self.load(old['count'])
            return
        for _ in self.build_steps(sorted(now)): yield
        write_text(meta_path, json.dumps(dict(version=INDEX_VERSION, packages=now, order=self.names, count=len(self.cols['k1']))))

    def load(self, n):
        cols = {}
        with open(os.path.join(self.idx_dir, 'entries.bin'), 'rb') as f:
            for key, code in FIELDS:
                a = array.array(code)
                a.fromfile(f, n)
                cols[key] = a
        self.cols = cols
        COUNT['index read'] += 1

    def build_steps(self, names):
        """Every package's directory into the table: read and hashed in steps, sorted in SORT_BUCKETS runs by the top
        bits of the path's crc32 (a run a step; the runs in bucket order are the whole table in key order), written a
        column a step. 19.11: one sort of all 490k keys was a single C call of 0.24 s on the stand's python27 - the
        interpreter lock held, the game stood still for it; a run is a few ms (the longest step of the build 0.03 s)."""
        self.names = list(names)
        raw = dict((key, array.array(code)) for key, code in FIELDS)
        chunks = []
        for pid, name in enumerate(self.names):
            entries = read_directory(os.path.join(self.dir, name))
            COUNT['packages scanned (central directory read)'] += 1
            yield
            for at in xrange(0, len(entries), HASH_STEP):
                part = entries[at:at + HASH_STEP]
                lows = [e[0].lower().encode('utf-8') for e in part]
                raw['k1'].extend([binascii.crc32(b) & 0xffffffff for b in lows])
                raw['k2'].extend([zlib.adler32(b) & 0xffffffff for b in lows])
                raw['lho'].extend([e[1] for e in part])
                raw['method'].extend([e[2] for e in part])
                raw['csize'].extend([e[3] for e in part])
                raw['usize'].extend([e[4] for e in part])
                raw['crc'].extend([e[5] for e in part])
                raw['pkg'].extend([pid] * len(part))
                chunks.extend(e[0] for e in part if e[0].endswith('o.cdata_processed') and e[0].lower().startswith('spaces/'))
                yield
        n = len(raw['k1'])
        k1, k2 = raw['k1'], raw['k2']
        shift = 32 - SORT_BITS
        runs = [[] for _ in xrange(1 << SORT_BITS)]
        for at in xrange(0, n, HASH_STEP):
            for i in xrange(at, min(n, at + HASH_STEP)):
                runs[k1[i] >> shift].append(k1[i] << 52 | k2[i] << 20 | i)   # i < 2**20
            yield
        cols = dict((key, array.array(code)) for key, code in FIELDS)
        for run in runs:
            run.sort()
            order = [v & 0xfffff for v in run]
            for key, _ in FIELDS:
                col = raw[key]
                cols[key].extend(array.array(cols[key].typecode, [col[i] for i in order]))
            yield
        del runs, raw
        self.cols = cols
        temp = os.path.join(self.idx_dir, 'entries.bin.tmp')
        with open(temp, 'wb') as f:
            for key, code in FIELDS:
                cols[key].tofile(f)
                yield
        target = os.path.join(self.idx_dir, 'entries.bin')
        if os.path.exists(target): os.remove(target)
        os.rename(temp, target)
        write_text(os.path.join(self.idx_dir, 'chunks.txt'), u'\n'.join(sorted(chunks)) + u'\n')
        yield

    def find(self, path):
        """(package, entry) of a client path; entry = (lower path, local header offset, method, compressed size,
        size, crc32), or (None, None)."""
        low = path.lower()
        found = self._find(low)
        if self.lookups is not None: self.lookups[low] = found[1][5] if found[1] is not None else None
        return found

    def _find(self, low):
        key = path_key(low)
        h, l = key >> 32, key & 0xffffffff
        c = self.cols
        k1, k2 = c['k1'], c['k2']
        i = bisect.bisect_left(k1, h)
        n = len(k1)
        while i < n and k1[i] == h:
            if k2[i] == l:
                return (self.names[c['pkg'][i]], (low, c['lho'][i], c['method'][i], c['csize'][i], c['usize'][i], c['crc'][i]))
            i += 1
        return None, None

    def chunks(self, arena):
        """The terrain chunks' paths of one arena (spaces/<arena>/<x><z>o.cdata_processed), as the packages name them."""
        if self.chunk_names is None:
            with io.open(os.path.join(self.idx_dir, 'chunks.txt'), encoding='utf-8') as f:
                self.chunk_names = [line.rstrip('\n') for line in f if line.strip()]
        sp = ('spaces/%s/' % arena).lower()
        return [p for p in self.chunk_names if p.lower().startswith(sp) and len(p) - len(sp) == 25]

    def _file(self, pkg):
        f = self.files.get(pkg)
        if f is None:
            f = self.files[pkg] = open(os.path.join(self.dir, pkg), 'rb')
            COUNT['package files opened for reading'] += 1
        return f

    def read(self, pkg, entry, start=0, length=None):
        """Bytes [start, start + length) of a member (a stored member: read by offset; deflated: inflated whole)."""
        name, lho, method, csize, usize, crc = entry
        f = self._file(pkg)
        COUNT['members read'] += 1
        first = 0 if method else start
        size = csize if method else usize - start if length is None else length
        at, b = self.starts.get((pkg, lho)), None
        if at is None:
            # the header with the data after it; its extra field's length is known only from the header itself
            near = first <= READ_AT_ONCE
            f.seek(lho)
            h = f.read(30 + len(name) + 64 + first + size if near else 30)
            nl, xl = struct.unpack_from('<HH', h, 26)
            at = self.starts[(pkg, lho)] = lho + 30 + nl + xl
            lo = at - lho + first
            if near and len(h) >= lo + size: b = h[lo:lo + size]
        if b is None:
            f.seek(at + first)
            b = f.read(size)
        if method:
            b = zlib.decompressobj(-15).decompress(b)
            b = b[start:start + length] if length is not None else b[start:]
        COUNT['bytes read from packages'] += len(b)
        return b

    def close(self):
        for f in self.files.values():
            f.close()
        self.files = {}


class Parts(object):
    """The part scripts of one arena: a resource or an arena input goes into the current part, a part is written when
    the next would pass PART_BYTES. -> the part's number of each."""

    def __init__(self, out_dir, names=()):
        self.dir, self.cur, self.n, self.names, self.written = out_dir, [], 0, list(names), 0   # names: the parts there (add_steps)
        if not os.path.isdir(out_dir):
            os.makedirs(out_dir)

    def put(self, name, b):
        if self.cur and self.n + len(b) > PART_BYTES:
            self.flush()
        self.cur += [b'MapRaw.put(' + json.dumps(name).encode('ascii') + b',"', binascii.b2a_base64(b)[:-1], b'");\n']
        self.n += len(b)
        return len(self.names)

    def flush(self):
        if not self.cur:
            return
        pname = 'part-%03d.js' % len(self.names)
        data = b''.join(self.cur)
        write_bytes(os.path.join(self.dir, pname), data)
        self.written += len(data)
        self.names.append(pname)
        self.cur, self.n = [], 0


# ---------------------------------------------------------------- a stored zip inside a member (the terrain chunks)
def inner_member(pk, pkg, entry, *members):
    """(bytes, crc32) of each of `members` ((None, None) for one that is not there; the pair itself for a single name)
    of a zip stored as a package member, reading only its directory and those members."""
    size = entry[4]
    tail = pk.read(pkg, entry, max(0, size - 4096), min(size, 4096))
    e = tail.rfind(b'PK\x05\x06')
    n, cd_size, cd_off = struct.unpack_from('<HII', tail, e + 10)
    cd = tail[cd_off - size:e] if size - len(tail) <= cd_off else pk.read(pkg, entry, cd_off, cd_size)
    p, out = 0, [(None, None)] * len(members)
    for _ in range(n):
        method, crc, csize, usize, nl, xl, cl = struct.unpack_from('<10xH4xIIIHHH', cd, p)
        lho = struct.unpack_from('<I', cd, p + 42)[0]
        name = cd[p + 46:p + 46 + nl].decode('utf-8')
        if name in members:
            h = pk.read(pkg, entry, lho, min(size - lho, 30 + nl + 64 + csize))
            hn, hx = struct.unpack_from('<HH', h, 26)
            b = h[30 + hn + hx:30 + hn + hx + csize]
            if len(b) < csize: b = pk.read(pkg, entry, lho + 30 + hn + hx, csize)
            if method == 8:
                b = zlib.decompressobj(-15).decompress(b)
            out[members.index(name)] = (b, crc)
            if all(m[1] is not None for m in out): break
        p += 46 + nl + xl + cl
    return out if len(members) > 1 else out[0]


# ---------------------------------------------------------------- packed XML: only what finds activeEnvironment
def packed_text(data, path):
    """Text of the first element at `path` (tags joined by '/') of a BigWorld packed XML (string values only)."""
    if not data.startswith(b'EN\xa1b\x00'):
        return None
    names, pos = [], 5
    while True:
        end = data.index(b'\x00', pos)
        if end == pos:
            pos += 1
            break
        names.append(data[pos:end].decode('utf-8')); pos = end + 1
    want = path.split('/')

    def section(a, depth):
        count, own = struct.unpack_from('<HI', data, a)
        header = a + 6 + count * 6
        offset = own & 0xfffffff
        for i in range(count):
            name, word = struct.unpack_from('<HI', data, a + 6 + i * 6)
            end = word & 0xfffffff
            if names[name] == want[depth]:
                lo, hi = header + offset, header + end
                if depth == len(want) - 1:
                    return data[lo:hi].decode('utf-8') if word >> 28 == 1 else None
                if word >> 28 == 0:
                    return section(lo, depth + 1)
            offset = end
        return None
    return section(pos, 0)


# ---------------------------------------------------------------- round 9: a whole packed XML (only to find references)
class Node(object):
    __slots__ = ('tag', 'text', 'kids')

    def __init__(self, tag):
        self.tag, self.text, self.kids = tag, None, []

    def find(self, path):
        cur = [self]
        for part in path.split('/'):
            cur = [k for e in cur for k in e.kids if k.tag == part]
            if not cur:
                return None
        return cur[0]

    def findtext(self, path):
        e = self.find(path)
        return None if e is None else (e.text or '')

    def walk(self):
        yield self
        for k in self.kids:
            for e in k.walk():
                yield e


PARSED = [None, None]      # the file parsed last and its tree: a visual's three finders ask one after the other


def packed_xml(data):
    """A BigWorld packed XML as Node tree; only string values are kept as text (the references are strings)."""
    if PARSED[0] is not data: PARSED[:] = [data, packed_tree(data)]
    return PARSED[1]


def packed_tree(data):
    if not data.startswith(b'EN\xa1b\x00'):
        return None
    if data[5:6] == b'\x00': names, pos = [], 6
    else:
        end = data.index(b'\x00\x00', 5)
        names, pos = data[5:end].decode('utf-8').split(u'\0'), end + 2

    def value(el, kind, a, b):
        if kind == 0:
            section(el, a, b)
        elif kind == 1:
            el.text = data[a:b].decode('utf-8', 'replace')
        elif kind == 2:   # 19.11: integers and floats too (the rock shader's g_atlasSizes), as packed_xml.decode
            raw = bytearray(data[a:b])
            n = sum(v << (8 * i) for i, v in enumerate(raw))
            el.text = str(n - (1 << (8 * len(raw))) if raw and raw[-1] & 128 else n)
        elif kind == 3:
            el.text = ' '.join(str(struct.unpack_from('<f', data, i)[0]) for i in range(a, b - 3, 4))
        elif kind == 4:   # 19.11: kinds 4 and 5 as the page's builder reads them (mapbuild.js packedXml)
            el.text = 'true' if b > a else 'false'
        elif kind == 5:   # base64: a visual's block name 'vertices' is stored as those six bytes
            el.text = base64.b64encode(data[a:b]).decode('ascii')

    def section(el, a, b):
        count, own = struct.unpack_from('<HI', data, a)
        header = a + 6 + count * 6
        offset = own & 0xfffffff
        value(el, own >> 28, header, header + offset)
        for i in range(count):
            nm, word = struct.unpack_from('<HI', data, a + 6 + i * 6)
            e = word & 0xfffffff
            child = Node(names[nm])
            el.kids.append(child)
            value(child, word >> 28, header + offset, header + e)
            offset = e
    root = Node('root')
    section(root, pos, len(data))
    return root


# ---------------------------------------------------------------- round 9: space.bin sections that name the resources
def vec(d, p):
    size, count = struct.unpack_from('<II', d, p)
    return size, count, p + 8, p + 8 + size * count


def space_text(raw):
    """A string of space.bin's table. UTF-8 as a rule; 95_lost_city_ctf (20.11.2026) carries a name in a one-byte
    Cyrillic code page (byte 0xd1 where UTF-8 wants a continuation) - one such string must not stop the whole map."""
    try: return raw.decode('utf-8')
    except UnicodeDecodeError:
        try: return raw.decode('cp1251', 'replace')
        except LookupError: return raw.decode('latin-1')


def space_strings(d):
    size, n, at, p = vec(d, 0)
    total = struct.unpack_from('<I', d, p)[0]
    base = p + 4
    out = {}
    for i in range(n):
        h, off, ln = struct.unpack_from('<III', d, at + i * size)
        out[h] = space_text(d[base + off:base + off + ln])
    return out


# 22.12.2026: THE EDGE OF THE MAP. A model belongs to the map when its placed box meets the map's (not when its origin does): a
# cliff whose middle lies beyond the ground still holds the trees on its ledges. And what the game stands round the map -
# mountains, sea cliffs, the far forest's flat cards on them - is wanted wherever it lies (the backdrop, mapbuild9.js): a
# placement over GIANT m corner to corner, one over BEYOND m wholly off the ground, one ending more than PASS m past it, any
# of the models of FOREST. The same in map-raw.js and mapbuild9.js (tests/test_far_forest.cjs)
GIANT, BEYOND, PASS, FOREST = 400, 100, 200, 'content/decor/hd_dec_uni_014_outtrees/'
# the largest levels copied for a model the backdrop can take (px): the colour of a whole mountain (a texture of the outland's
# own folders), the rock shader's tiles, its blend mask and global texture (one texel of a mask covers 2-10 m)
BACKDROP_TEX, BACKDROP_ROCK, BACKDROP_MASK, BACKDROP_OWN = 1024, 256, 1024, 'content/outland/'


def placed_box(b, t):
    """The placed box [x0, y0, z0, x1, y1, z1] of a model's own box b (six numbers) by the rows of t (16 numbers)."""
    o = [t[12], t[13], t[14], t[12], t[13], t[14]]
    for r in (0, 1, 2):
        lo, hi = b[r], b[3 + r]
        for c in (0, 1, 2):
            u, v = lo * t[r * 4 + c], hi * t[r * 4 + c]
            if u > v: u, v = v, u
            o[c] += u
            o[3 + c] += v
    return o


def space_objects(bsmi, bsmo, st, box, rim, far):
    """(primitives path, havok path) of every static model instance that is wanted (above), any gameplay (a superset: the
    copy is per arena, the builder picks the gameplay's visibility bit); far: a set that gets the paths of the models with
    a placement the backdrop can take, past the ground or past `rim` - the box built with the surroundings off (its texture
    sizes)."""
    s, n, ta, p = vec(bsmi, 0)
    s2, n2, a2, p = vec(bsmi, p)
    s3, n3, va, p = vec(bsmi, p)
    s4, n4, ma, p = vec(bsmi, p)
    p = 0
    p = vec(bsmo, p)[3]; p = vec(bsmo, p)[3]
    bs, bn, ba, p = vec(bsmo, p)
    for _ in range(12):
        p = vec(bsmo, p)[3]
    cs, cn, ca, p = vec(bsmo, p)
    x0, z0, x1, z1 = box
    out, rows, model, boxes = set(), struct.Struct('<16f'), struct.Struct('<6fI'), {}
    for i in range(n):
        t = rows.unpack_from(bsmi, ta + i * s)
        m = struct.unpack_from('<I', bsmi, ma + i * s4)[0]
        b = boxes.get(m)
        if b is None:
            b = boxes[m] = model.unpack_from(bsmo, ba + m * bs)
        prim, o = st.get(b[6]), placed_box(b, t)
        size = math.sqrt((o[3] - o[0]) * (o[3] - o[0]) + (o[4] - o[1]) * (o[4] - o[1]) + (o[5] - o[2]) * (o[5] - o[2]))
        inside = (x0 <= t[12] <= x1 and z0 <= t[14] <= z1) or (o[0] <= x1 and o[3] >= x0 and o[2] <= z1 and o[5] >= z0)
        if not inside and not size > BEYOND and not (prim or '').lower().startswith(FOREST):
            continue
        past = max(rim[0] - o[0], o[3] - rim[2], rim[1] - o[2], o[5] - rim[3])
        off = o[0] > rim[2] or o[3] < rim[0] or o[2] > rim[3] or o[5] < rim[1]
        if prim and (size > GIANT or (size > BEYOND and off) or past > PASS):
            far.add(prim)
        hh = struct.unpack_from('<I', bsmo, ca + m * cs)[0]
        out.add((prim, st.get(hh) if hh else None))
    return sorted(out, key=lambda x: (x[0] or '', x[1] or ''))


# ---------------------------------------------------------------- 21.11: map scenarios (the game's random events)
# A scenario (a building bombed, a plane crashing, ...) is not in BSMI: space.bin's GOBJ places a CGF prefab (JSON) whose
# tree holds, per part (a '*_complete' prefab), a '*_normal.prefab' (standing) and a '*_destroyed.prefab' (ruin) state
# besides the collapse itself; the replay switches a part by its state entities (outputs/map-random-events-2026-11-21.md).
SCENARIO_PREFIX = 'content/cgfprefabs/map_scenarios/'


def space_game_objects(gobj, st):
    """space.bin GOBJ's first vector: [(prefab path, gameplay visibility mask, 4x4 transform in BSMI's layout)]; an
    88-byte element = transform (64 B, translation at floats 12-14), the object's uuid (16 B), u32 mask, u32 BWST hash
    of the prefab path (measured 21.11.2026 on the 15 maps with scenarios)."""
    size, n, at, _ = vec(gobj, 0)
    out = []
    if size < 88:
        return out
    for i in range(n):
        q = at + i * size
        mask, h = struct.unpack_from('<II', gobj, q + 80)
        out.append((st.get(h), mask, list(struct.unpack_from('<16f', gobj, q))))
    return out


def prefab_json(raw):
    """A CGF prefab's JSON (UTF-8, a BOM allowed; a one-byte code page read as space_text does)."""
    if raw[:3] == b'\xef\xbb\xbf':
        raw = raw[3:]
    return json.loads(space_text(raw))


def euler_matrix(pos, rot, scale):
    """4x4 (column vectors) of a cgf::TransformComponent: R = Ry(y) Rx(x) Rz(z), angles in degrees, then the scale.
    The order and signs are measured: 9 of 9 server hit points of the 20.11 Lost City replay lie on the collision mesh
    composed so (largest distance < 0.5 mm; the other 11 orders / signs miss by up to 0.33 m)."""
    x, y, z = [math.radians(a) for a in rot]
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    r = [[cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx],
         [cx * sz, cx * cz, -sx],
         [-sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx]]
    return [[r[0][0] * scale[0], r[0][1] * scale[1], r[0][2] * scale[2], pos[0]],
            [r[1][0] * scale[0], r[1][1] * scale[1], r[1][2] * scale[2], pos[1]],
            [r[2][0] * scale[0], r[2][1] * scale[1], r[2][2] * scale[2], pos[2]],
            [0.0, 0.0, 0.0, 1.0]]


def mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def local_transform(comps):
    """The object's own matrix: its cgf::TransformComponent and the reference's overrides ('.../position/x')."""
    t = comps.get('cgf::TransformComponent') if isinstance(comps, dict) else None
    t = t if isinstance(t, dict) else {}
    parts = {'position': dict(t.get('position') or {}), 'rotation': dict(t.get('rotation') or {}),
             'scale': dict(t.get('scale') or {})}
    if isinstance(comps, dict):
        for k, v in comps.items():
            if k.startswith('cgf::TransformComponent/'):
                bits = k.split('/')
                if len(bits) == 3 and bits[1] in parts:
                    parts[bits[1]][bits[2]] = v
    p, r, s = parts['position'], parts['rotation'], parts['scale']
    return euler_matrix([float(p.get(a, 0.0)) for a in 'xyz'], [float(r.get(a, 0.0)) for a in 'xyz'],
                        [float(s.get(a, 1.0)) for a in 'xyz'])


def scenario_instances(read, path, mask, t, counts):
    """The standing and ruin models of one scenario prefab: [dict(part, state 'normal' | 'ruin', name (the state
    prefab's file name, as the replay names its entity), model, collider (the mesh collider's model or None), m (16
    floats, BSMI's layout), mask)]. `read(path)` gives a client file's bytes or None. A standing model under an inactive
    object (SelfInactive) is not drawn standing; a ruin's own reference is inactive by design. A part without both
    states (a moving train) is left out and counted."""
    world = [[t[4 * c + r] for c in range(4)] for r in range(4)]
    out = []

    def walk(o, m, part, state, name, off):
        comps = o.get('components') or {}
        m = mat_mul(m, local_transform(comps))
        if 'SelfInactive' in (o.get('flags') or []):
            off = True
        ref = o.get('prefab')
        if ref:
            low = ref.rsplit('/', 1)[-1].lower()
            if low.endswith('_normal.prefab'):
                state, name = 'normal', low
                if off: state = 'inactive'
            elif low.endswith('_destroyed.prefab'):
                state, name, off = 'ruin', low, False
            elif '_complete' in low:
                part = low[:-len('.prefab')] if low.endswith('.prefab') else low
            raw = read(ref)
            if raw is None:
                counts['prefabs missing'] = counts.get('prefabs missing', 0) + 1
            else:
                walk(prefab_json(raw).get('objects') or {}, m, part, state, name, off)
        dm = comps.get('BW::DynamicModel') if isinstance(comps, dict) else None
        if isinstance(dm, dict) and dm.get('modelName') and state in ('normal', 'ruin'):
            if state == 'normal' and off:
                counts['standing models inactive'] = counts.get('standing models inactive', 0) + 1
            else:
                col = None
                for cd in ((comps.get('BW::Colliders') or {}).get('colliders') or []):
                    if isinstance(cd, dict) and cd.get('__ctype__') == 'BW::MeshColliderDesc':
                        col = (cd.get('__cvalue__') or {}).get('modelName') or None
                out.append(dict(part=part, state=state, name=name, model=dm['modelName'], collider=col,
                                m=[round(m[r][c], 5) for c in range(4) for r in range(4)], mask=mask))
        for ch in o.get('children') or []:
            walk(ch, m, part, state, name, off)
    raw = read(path)
    if raw is None:
        counts['prefabs missing'] = counts.get('prefabs missing', 0) + 1
        return []
    root = prefab_json(raw).get('objects') or {}
    walk(root, world, root.get('name') or path.rsplit('/', 1)[-1], None, None, False)
    have = {}
    for it in out:
        have.setdefault(it['part'], set()).add(it['state'])
    keep = [it for it in out if have[it['part']] == set(('normal', 'ruin'))]
    dropped = [p for p, s in have.items() if s != set(('normal', 'ruin'))]
    if dropped:
        counts['parts without both states (left out)'] = counts.get('parts without both states (left out)', 0) + len(dropped)
    return keep


def space_scenarios(pk, gobj, st):
    """Every scenario of the space (GOBJ prefabs under content/CGFPrefabs/Map_scenarios/) with its instances; and the
    counts for the copy's report."""
    counts = {}
    scen = []

    def read(path):
        pkg, e = pk.find(path)
        return pk.read(pkg, e) if e is not None else None
    for path, mask, t in space_game_objects(gobj, st) if gobj else []:
        if not path or not path.lower().startswith(SCENARIO_PREFIX):
            continue
        items = scenario_instances(read, path, mask, t, counts)
        if not items:
            counts['scenarios without standing and ruin models (left out)'] = counts.get('scenarios without standing and ruin models (left out)', 0) + 1
            continue
        scen.append(dict(path=path, mask=mask, parts=len(set(it['part'] for it in items)),
                         normal=sum(1 for it in items if it['state'] == 'normal'),
                         ruin=sum(1 for it in items if it['state'] == 'ruin'), instances=items))
    return scen, counts


def scenario_objects(pk, scen):
    """(primitives path, havok path) of the scenarios' models, as space_objects gives the BSMI ones (one copy of them)."""
    out = set()
    for s in scen:
        for it in s['instances']:
            stem = it['model'][:-len('.model')] if it['model'].lower().endswith('.model') else it['model']
            hav = None
            if it['collider']:
                cs = it['collider'][:-len('.model')] if it['collider'].lower().endswith('.model') else it['collider']
                if pk.find(cs + '.havok')[1] is not None:
                    hav = cs + '.havok'
            it['prim'], it['havok'] = stem + '.primitives', hav
            out.add((it['prim'], hav))
    return sorted(out, key=lambda x: (x[0] or '', x[1] or ''))


def lone_models(bsmo, st):
    """{the geometry file (without its ending, lower case) of a model without collision whose name no model of the map
    (space.bin's strings) bears: the map's models that no geometry or collision file is named after} - its own is among
    them (Resources.own_stem; map-raw.js loneModels)."""
    p = vec(bsmo, vec(bsmo, 0)[3])[3]
    bs, bn, ba, p = vec(bsmo, p)
    for _ in range(12):
        p = vec(bsmo, p)[3]
    cs, cn, ca, p = vec(bsmo, p)
    used, bare = set(), set()
    for i in range(bn):
        g, h = st.get(struct.unpack_from('<I', bsmo, ba + i * bs + 24)[0]), struct.unpack_from('<I', bsmo, ca + i * cs)[0]
        for name in (g, st.get(h) if h else None):
            if name: used.add(name.rsplit('.', 1)[0].lower())
        if g and not h and not skipped(g): bare.add(g.rsplit('.', 1)[0].lower())
    models = [v[:-6] for v in st.values() if v.endswith('.model')]
    lone = sorted(v for v in models if v.lower() not in used)
    return dict((g, lone) for g in bare.difference(v.lower() for v in models))


def space_plants(sptr, st, box):
    size, n, at, _ = vec(sptr, 0)
    x0, z0, x1, z1 = box
    out = set()
    for i in range(n):
        x, y, z = struct.unpack_from('<3f', sptr, at + i * size + 48)
        if x0 <= x <= x1 and z0 <= z <= z1:
            out.add(st.get(struct.unpack_from('<I', sptr, at + i * size + 64)[0], '?'))
    return sorted(out)


# objects_visual.texture_of / skip_path, the same rules (the copy step must copy what the builder will read)
SKIP_PREFIX = ('particles/', 'objects/misc/', 'system/')
def skipped(prim):
    return not prim.endswith('.primitives') or prim.lower().startswith(SKIP_PREFIX) or 'null_model' in prim.lower()


TEX_MAX = 128          # a texture's copy starts at this level where the caller names no other
LEAF_MAX = 256         # the plants' textures (22.12: leaves 256, were 128; bark 64)
KIND_V = 2             # the plant kind product's version in its key (mapbuild9.js KIND_V; 2 (28.11): textures from the render states)
VIS_TEX_MAX = 512      # the visual models' textures (23.11, NOTEBOOK A6): atlas tiles sized to one texel density, up to 512 px (mapbuild9.js TILE_MAX)


class References(object):
    """The references found in the game's resources (index/deps3.txt: a line per resource, its key - path + zip crc -, a tab,
    the value as JSON), for every map. A line is read as JSON when it is asked for and new ones are written after the old
    (21.12, BACKLOG 225: one JSON of 15 MB was read whole at every copy and written whole at every copy that found one
    reference - 0.47 s of 1.5 s on the stand, one step of 2.06 s in the game). A line cut short by a crash is passed over."""

    def __init__(self, index_dir):
        self.path = os.path.join(index_dir, 'deps3.txt')
        try:
            with open(self.path, 'rb') as f: raw = f.read()
        except (IOError, OSError): raw = b''
        self.whole = not raw or raw.endswith(b'\n')
        lines = (raw if str is bytes else raw.decode('utf-8', 'replace')).split('\n')
        self.kept = dict(line.split('\t', 1) for line in lines[:-1] if '\t' in line)
        self.known, self.new = {}, []

    def get(self, key):
        got = self.known.get(key)
        if got is None and key in self.kept:
            try: got = self.known[key] = json.loads(self.kept[key])
            except ValueError: del self.kept[key]
        return got

    def put(self, key, value):
        self.known[key] = value
        self.new.append(key)

    def save(self):
        if not self.new: return
        text = u''.join(u'%s\t%s\n' % (key, json.dumps(self.known[key], separators=(',', ':'))) for key in self.new)
        with open(self.path, 'ab') as f: f.write((b'' if self.whole else b'\n') + text.encode('utf-8'))
        self.new = []


class Resources(object):
    """The resources of one map (plants, visual models, havok, textures), each copied once into the arena's parts
    (Parts) under the name 'res:<path>' ('res:<path>@<px>' for a texture cut at another level than TEX_MAX); a
    resource's references (model parent and visual, a visual's textures, an atlas's first tile, a plant's textures) are
    found once and kept in the index folder (References).
    `held`: the page's word on what its IndexedDB holds (19.11) - the FNV-1a hashes of its builder's product keys
    (mapbuild9.js Products.key: '<type>|<path>|<zip crc>[|<extra>]|<resv>'); a resource whose every product the builder
    would read is held is listed in the manifest (path, crc, held) but not copied. The rock shader's inputs are read raw
    by the builder (no product of their own): always copied."""

    def __init__(self, pk, parts, index_dir, held=None, resv=None, whole_only=False, far=(), names=None):
        self.names, self.own = names or {}, {}   # 22.12: lone_models; {'<primitives>|<havok>': the model's own name} where it is not its geometry's (own_stem)
        self.prims = {}         # a visual -> its primitives file, where that bears another name (prim_of; the manifest entry's `prim`)
        self.pk, self.parts, self.whole_only = pk, parts, whole_only
        self.far = far          # 22.12: the models the backdrop can take (space_objects), copied with the backdrop's texture sizes
        self.held, self.resv = held or set(), resv
        self.deps = References(index_dir)
        self.entries = {}       # lower path -> manifest entry
        self.found = {}         # lower path -> (package, entry)
        self.recent, self.order, self.kept = {}, [], 0   # the whole resources read last (RECENT_BYTES): lower path -> bytes
        self.told = {}          # a product key -> does the page hold it
        self.count = dict(resources=0, bytesRead=0, bytesRaw=0, depsFromCache=0, depsFound=0, texturesCut=0, held=0,
                          heldSourceBytes=0)

    def key(self, kind, path, extra=None):
        """The builder's product key of a resource (Products.key), or None when the client has no such file."""
        e = self.entry(path)[1]
        if e is None or self.resv is None:
            return None
        return u'%s|%s|%d%s|%s' % (kind, e[0], e[5], u'' if extra is None else u'|%s' % extra, self.resv)

    def covered(self, cover):
        """True when the page holds every product of `cover` (a list of keys; a tuple inside it: any one of them)."""
        if not cover or not self.held:
            return False
        for k in cover:
            alts = k if isinstance(k, tuple) else (k,)
            if not any(a is not None and self.holds(a) for a in alts):
                return False
        return True

    def holds(self, key):
        got = self.told.get(key)
        if got is None: got = self.told[key] = fnv(key) in self.held
        return got

    def peek(self, path, find, kind=None):
        """find(bytes) of a resource, found once (References), without the resource joining the set; None: no such file."""
        e = self.entry(path)[1]
        if e is None:
            return None
        key = '%s|%08x' % (e[0], e[5]) + ('|' + kind if kind else '')
        out = self.deps.get(key)
        if out is None:
            out = find(self.bytes(path))
            self.deps.put(key, out)
            self.count['depsFound'] += 1
        return out

    def prim_of(self, vs):
        """The primitives file of a visual: the one it names (22.12: several models share one), else the one beside it."""
        named = self.peek(vs + '.visual_processed', visual_primitives, 'prim')
        beside = vs + '.primitives_processed'
        if not named or (named[0] + '.primitives_processed').lower() == beside.lower():
            return beside
        self.prims[vs.lower() + '.visual_processed'] = (named[0] + '.primitives_processed').lower()
        return named[0] + '.primitives_processed'

    def own_stem(self, prim, hav):
        """A model's own name: its collision file's when that model's visual has these primitives; without collision, the
        first of its `names` (lone_models) whose visual has them; else the geometry file's."""
        stem, own = prim.rsplit('.', 1)[0], None
        want = (stem + '.primitives_processed').lower()
        if hav:
            h = hav.rsplit('.', 1)[0]
            if h.lower() != stem.lower() and self.exists(h + '.visual_processed') and self.prim_of(h).lower() == want:
                own = h
        else:
            for n in self.names.get(stem.lower(), ()):
                r = self.peek(n + '.model', model_refs)
                if r and self.prim_of(r[0] or n).lower() == want:
                    own = n
                    break
        if own:
            self.own['%s|%s' % (prim, hav or '')] = own
        return own or stem

    def lod_cover(self, vs):
        """The products of one visual LOD (mapbuild9.js lodInfo, lodGeometry): its groups and its geometry."""
        pe = self.entry(self.prim_of(vs))[1]
        if pe is None:
            return None
        return [self.key('lod', vs + '.visual_processed', pe[5]), self.key('geo', vs + '.visual_processed', pe[5])]

    def entry(self, path):
        low = path.lower()
        got = self.found.get(low)
        if got is None:
            got = self.found[low] = self.pk.find(low)
        return got

    def exists(self, path):
        return self.entry(path)[1] is not None

    def bytes(self, path):
        low = path.lower()
        b = self.recent.get(low)
        if b is not None:
            return b
        pkg, e = self.entry(path)
        b = self.pk.read(pkg, e)
        self.count['bytesRead'] += len(b)
        self.recent[low] = b
        self.order.append(low)
        self.kept += len(b)
        while self.kept > RECENT_BYTES and len(self.order) > 1:
            self.kept -= len(self.recent.pop(self.order.pop(0)))
        return b

    def texture(self, path, size):
        """A texture's levels from the first no larger than `size` px down (dds_slice): a stored member is read from
        that level on, its header first; a deflated or a small one whole."""
        pkg, e = self.entry(path)
        b = read_cut(self.pk, pkg, e, size)
        if b is not None:
            self.count['bytesRead'] += len(b)
            self.count['texturesCut'] += 1
            return b
        return dds_slice(self.bytes(path), size)

    def add(self, path, texture=False, cover=None):
        """Copy one resource (once); -> its manifest entry or None when the client has no such file. `texture`: True (the
        mip levels from TEX_MAX px down) or the largest level wanted in px (19.11, the rock stage: a cell of an atlas at
        ROCK_SIZE); a texture already added with smaller levels is copied again with the larger ones (another name).
        `cover`: the builder's products made of it (covered); when the page holds them all, it is listed, not copied - a
        later use the page does not hold copies it after all, and one it does hold leaves a copy made for another use
        (21.12, BACKLOG 225: a rock's atlas, copied for the rock shader that reads its bytes, was turned into a held one by
        the next model with the same texture as its colour - the build then asked for the whole map again)."""
        low = path.lower()
        size = (TEX_MAX if texture is True else int(texture)) if texture else None
        held = self.covered(cover)
        if low in self.entries:
            old = self.entries[low]
            if old is None or held:
                return old
            if not old.get('held') and not old.get('sparse') and (size is None or old.get('slice', TEX_MAX) >= size):
                return old
            if old.get('sparse'):
                self.count['sparse'] -= 1
                self.count['sparseSourceBytes'] -= old['sourceSize']
                self.count['resources'] -= 1
                self.count['bytesRaw'] -= old['size']
            elif old.get('held'):
                self.count['held'] -= 1
                self.count['heldSourceBytes'] -= old['sourceSize']
            else:
                self.count['resources'] -= 1
                self.count['bytesRaw'] -= old['size']
            del self.entries[low]
        pkg, e = self.entry(path)
        if e is None:
            self.entries[low] = None
            return None
        if held:
            ent = self.entries[low] = dict(path=low, crc=e[5], held=True, sourceSize=e[4])
            if low in self.prims: ent['prim'] = self.prims[low]
            self.count['held'] += 1
            self.count['heldSourceBytes'] += e[4]
            return ent
        b = self.texture(path, size) if texture else self.bytes(path)
        name = 'res:' + low + ('' if size in (None, TEX_MAX) else '@%d' % size)
        ent = dict(path=low, crc=e[5], name=name, part=self.parts.put(name, b), size=len(b), sourceSize=e[4])
        if size is not None and size != TEX_MAX:
            ent['slice'] = size
        if low in self.prims: ent['prim'] = self.prims[low]
        self.count['resources'] += 1
        self.count['bytesRaw'] += len(b)
        self.entries[low] = ent
        return ent

    def add_sparse(self, path, ranges, cover=None):
        """A resource of which the builder reads only `ranges` ([offset, length], from the start of the member): those bytes
        copied one after the other; the manifest entry's `sparse` says where they go (the page lays them into a zeroed
        buffer of the member's size). A resource copied whole already stays whole."""
        if self.whole_only:
            return self.add(path)
        low = path.lower()
        held = self.covered(cover)
        old = self.entries.get(low)
        if old is not None and (not old.get('held') or held):
            return old
        if old is not None:
            self.count['held'] -= 1
            self.count['heldSourceBytes'] -= old['sourceSize']
            del self.entries[low]
        pkg, e = self.entry(path)
        if e is None:
            self.entries[low] = None
            return None
        if held:
            ent = self.entries[low] = dict(path=low, crc=e[5], held=True, sourceSize=e[4])
            self.count['held'] += 1
            self.count['heldSourceBytes'] += e[4]
            return ent
        whole = self.small(path)
        b = b''.join(self.pk.read(pkg, e, o, n) if whole is None else whole[o:o + n] for o, n in ranges)
        name = 'res:' + low
        ent = dict(path=low, crc=e[5], name=name, part=self.parts.put(name, b), size=len(b), sourceSize=e[4],
                   sparse=[list(r) for r in ranges])
        self.count['resources'] += 1
        self.count['sparse'] = self.count.get('sparse', 0) + 1
        self.count['sparseSourceBytes'] = self.count.get('sparseSourceBytes', 0) + e[4]
        self.count['bytesRead'] += len(b)
        self.count['bytesRaw'] += len(b)
        self.entries[low] = ent
        return ent

    def small(self, path):
        """A resource of which only pieces are wanted, whole: a deflated one, or one a single read brings; else None."""
        e = self.entry(path)[1]
        return self.bytes(path) if e[2] or e[4] <= READ_AT_ONCE else None

    def refs(self, path, find, kind=None, cover=None):
        """Cached references of a resource (find(bytes) -> [paths]); the resource itself is added first (`cover` as
        add's). `kind` names another finder of the same resource (its own cache entry)."""
        ent = self.add(path, cover=cover)
        if ent is None:
            return []
        key = '%s|%08x' % (ent['path'], ent['crc']) + ('|' + kind if kind else '')
        out = self.deps.get(key)
        if out is not None:
            self.count['depsFromCache'] += 1
            return out
        out = find(self.bytes(path))
        self.deps.put(key, out)
        self.count['depsFound'] += 1
        return out

    def save(self):
        self.deps.save()
        PARSED[:] = [None, None]


def fnv(text):
    """FNV-1a 32 of a text's characters (mapbuild.js MB.fnv, the page's digest of its product keys)."""
    h = 0x811c9dc5
    try: codes = bytearray(text.encode('ascii') if not isinstance(text, bytes) else text)
    except UnicodeError: codes = [ord(c) for c in text]
    for c in codes:
        h = ((h ^ c) * 0x01000193) & 0xffffffff
    return h


def dds_cut(head, size):
    """(the cut DDS's header, the offset of its first level) of a DDS whose first 148 bytes are `head`: its mip levels
    from the first no larger than `size` (or the last) down, width, height and mip count rewritten; None when it is
    not a block-compressed DDS (kept whole)."""
    if head[:4] != b'DDS ' or len(head) < 128:
        return None
    hdr = bytearray(head[:128])
    h, w = struct.unpack_from('<2I', hdr, 12)
    mips = max(1, struct.unpack_from('<I', hdr, 28)[0])
    flags, four = struct.unpack_from('<I4s', hdr, 80)
    p = 128
    extra = b''
    if four == b'DX10':
        if len(head) < 148:
            return None
        extra = bytes(head[128:148]); p = 148
        fmt = struct.unpack_from('<I', head, 128)[0]
        bs = 8 if fmt in (70, 71, 72, 79, 80, 81) else 16
    elif not flags & 4:
        return None
    else:
        bs = 8 if four == b'DXT1' else 16
    ww, hh = w, h
    for level in range(mips):
        nb = max(1, (ww + 3) // 4) * max(1, (hh + 3) // 4) * bs
        if max(ww, hh) <= size or level == mips - 1:
            struct.pack_into('<2I', hdr, 12, hh, ww)
            struct.pack_into('<I', hdr, 28, mips - level)
            return bytes(hdr) + extra, p
        p += nb; ww, hh = max(1, ww // 2), max(1, hh // 2)
    return None


def dds_slice(b, size):
    """A DDS cut to its mip levels from the first no larger than `size` (or the last) down: a DDS of its own (width,
    height and mip count rewritten). Another format than block-compressed: returned whole."""
    cut = dds_cut(b[:148], size)
    if cut is None:
        return b
    return cut[0] + b[cut[1]:]


def read_cut(pk, pkg, e, size):
    """A stored DDS read from its first level no larger than `size` px down, its header first; None for a deflated or a
    small member and for one that is not block-compressed (the caller reads it whole)."""
    if e[2] != 0 or e[4] <= READ_AT_ONCE: return None
    cut = dds_cut(pk.read(pkg, e, 0, min(e[4], 148)), size)
    return None if cut is None else cut[0] + pk.read(pkg, e, cut[1], e[4] - cut[1])


def colour_half(b):
    """The colour blocks of DXT5 levels alone (8 of each block's 16 bytes: the builder reads nothing else of global_am),
    by slices: no loop over the blocks in the game."""
    out = bytearray(len(b) // 2)
    for k in range(8): out[k::8] = b[8 + k::16]
    return bytes(out)


def model_refs(b):
    m = packed_xml(b)
    if m is None:
        return []
    vis = (m.findtext('nodelessVisual') or m.findtext('nodefullVisual') or '').strip()
    par = (m.findtext('parent') or '').strip()
    return [vis, par]


def visual_textures(b):
    """objects_visual.texture_of per primitive group, before the atlas step: the property it would take."""
    v = packed_xml(b)
    out = []
    if v is None:
        return out
    for rs in [k for k in v.kids if k.tag == 'renderSet']:
        for g in [k for k in rs.kids if k.tag == 'geometry']:
            for pg in [k for k in g.kids if k.tag == 'primitiveGroup']:
                m = pg.find('material')
                if m is None:
                    continue
                props = {}
                for pp in [k for k in m.kids if k.tag == 'property']:
                    tex = pp.findtext('Texture')
                    if tex:
                        props[(pp.text or '').strip()] = tex.strip()
                for k in ('diffuseMap', 'albedoHeightTile0', 'atlasAlbedoHeight', 'diffuseMap2'):
                    if k in props:
                        out.append([k, props[k]])
                        break
    return out


def visual_cuts(b):
    """The normal maps of a visual's groups whose material asks for the alpha test (alphaTestEnable true): the cut-out is
    their red channel (22.12, mapbuild9.js cutOf reads the same materials)."""
    out = []
    v = packed_xml(b) if b'alphaTestEnable' in b else None
    if v is None:
        return out
    for rs in [k for k in v.kids if k.tag == 'renderSet']:
        for g in [k for k in rs.kids if k.tag == 'geometry']:
            for pg in [k for k in g.kids if k.tag == 'primitiveGroup']:
                m = pg.find('material')
                if m is None:
                    continue
                props = {}
                for pp in [k for k in m.kids if k.tag == 'property']:
                    props[(pp.text or '').strip()] = (pp.findtext('Texture') or pp.findtext('Bool') or '').strip()
                n = props.get('normalMap')
                if props.get('alphaTestEnable') == 'true' and props.get('diffuseMap') and n and n not in out:
                    out.append(n)
    return out


# ---------------------------------------------------------------- 19.11: the rock shader's inputs (objects_visual.Rocks)
ROCK_FX = 'pbs_tiled_atlas_global'
TILED_FX = ('/pbs_tiled.fx', '/pbs_tiled_global.fx')   # 22.12: drawn by the same shader (mapbuild9.js Rocks.tiled)
TILED_TEX = (('tile', 'albedoHeightTile0'), ('tile', 'albedoHeightTile1'), ('tile', 'albedoHeightTile2'), ('whole', 'blendMask'),
             ('whole', 'globalTex'), ('whole', 'colorTex'), ('tile', 'dirtMap'))
ROCK_SIZE = 128                      # objects_visual.ROCK_SIZE: a tile is copied at the mip where it is 128 px
ROCK_MASK = 256                      # a blend mask, a global or a colour texture where it (a cell of an atlas) is 256 px
BACKDROP_TILED = 512                 # PBS_tiled's masks ('whole') in the backdrop
ROCK_SIZES = (2, 2, 8, 1)            # g_atlasSizes' default (the shader's cbuffer)


def visual_rocks(b):
    """What the rock shader reads of a visual's groups (mapbuild9.js Rocks): [['atlas' (an .atlas) | 'tile' | 'mask', path,
    cells across]] (the larger of a grid's columns and rows: the copy keeps the levels where a cell is ROCK_SIZE or
    ROCK_MASK px); 22.12: PBS_tiled and PBS_tiled_global too, their masks as 'whole' (map-raw.js visualRocks)."""
    v = packed_xml(b)
    out = []
    if v is None:
        return out
    for rs in [k for k in v.kids if k.tag == 'renderSet']:
        for g in [k for k in rs.kids if k.tag == 'geometry']:
            for pg in [k for k in g.kids if k.tag == 'primitiveGroup']:
                m = pg.find('material')
                fx = (m.findtext('fx') or '').strip().lower() if m is not None else ''
                tiled = fx.endswith(TILED_FX)
                if not tiled and ROCK_FX not in fx:
                    continue
                props, sizes = {}, list(ROCK_SIZES)
                for pp in [k for k in m.kids if k.tag == 'property']:
                    name = (pp.text or '').strip()
                    tex = pp.findtext('Texture')
                    if tex:
                        props[name] = tex.strip()
                    elif name == 'g_atlasSizes':
                        for ch in pp.kids:
                            if ch.tag in ('Vector4', 'Float', 'Int', 'Bool'):
                                try:
                                    f = [float(x) for x in (ch.text or '').split()]
                                    sizes = f + sizes[len(f):]
                                except ValueError:
                                    sizes = list(ROCK_SIZES)
                cols, rows, bcols, brows = [max(1, int(round(x))) for x in sizes[:4]]
                alb = props.get('atlasAlbedoHeight') or ''
                items = [[what, props.get(name) or '', 1] for what, name in TILED_TEX] if tiled else [
                    ['atlas' if alb.lower().endswith('.atlas') else 'tile', alb, max(cols, rows)],
                    ['mask', props.get('atlasBlend') or '', max(bcols, brows)], ['mask', props.get('globalTex') or '', 1],
                    ['tile', props.get('dirtMap') or '', 1]]
                out += [item for i, item in enumerate(items) if item[1] and item not in out and item not in items[:i]]
    return out


def dds_of(R, path):
    """objects_visual._dds_of: a material's texture path (.png / .dds as named) -> the .dds the packages have, or None."""
    if not path:
        return None
    base = path.rsplit('.', 1)[0]
    if '/' not in base:
        return None
    for cand in (base + '.dds', base.rsplit('/', 1)[0] + '/dds/' + base.rsplit('/', 1)[1] + '.dds'):
        if R.exists(cand):
            return cand
    return None


def atlas_tiles(R, data):
    """objects_visual.atlas_tiles: every tile texture an .atlas_processed lists (u32 1, W, H, 1, then per tile x0, x1,
    y0, y1 and a zero-ended path)."""
    out = []
    if not data or len(data) <= 16:
        return out
    p = 16
    while p + 16 < len(data):
        x0, x1 = struct.unpack_from('<2I', data, p)
        p += 16
        e = data.find(b'\0', p)
        if e < 0:
            break
        name = data[p:e].decode('ascii', 'replace')
        p = e + 1
        dd = dds_of(R, name)
        if dd and x1 > x0 and dd not in out:
            out.append(dd)
    return out


def rock_textures(R, item, size=ROCK_SIZE, mask=ROCK_MASK, whole=ROCK_MASK):
    """Copy one input of the rock shader (visual_rocks): an .atlas' tiles, or a texture from the level where a cell is `size`
    px (a tile, the dirt map) or `mask` px (a blend mask, the global texture; PBS_tiled's: `whole`)."""
    what, path, grid = item
    if what == 'atlas':
        ap = path.rsplit('.', 1)[0] + '.atlas_processed'
        if R.exists(ap):
            for t in R.refs(ap, lambda b: atlas_tiles(R, b), 'rock-tiles'):
                R.add(t, texture=size)
    else:
        d = dds_of(R, path)
        if d:
            R.add(d, texture=(mask if what == 'mask' else whole if what == 'whole' else size) * grid)


# 19.11: the builder's LOD choice (mapbuild9.js chooseLod): along a model's LOD chain, the first LOD whose textured
# triangles fit a budget - 160 for its size probe, then budget(diag, count), always within [BUDGET_LO, BUDGET_HI] - or the
# last one. Only the LODs that can be chosen for some budget there are drawn (their geometry read: lodGeometry); of the
# others the builder reads only the triangle counts (lodInfo: the block table, each index block's header and groups).
BUDGET_LO, BUDGET_HI = 100, 800
FINE_HI = 3200   # 22.12: the finer level near the camera (mapbuild9.js fineBudget): this one budget above BUDGET_HI


def visual_primitives(b):
    """[the geometry file a visual names, without its ending], or []."""
    v = packed_xml(b) if b'primitivesName' in b else None
    n = (v.findtext('primitivesName') or '').strip() if v is not None else ''
    return [n] if n else []


def visual_groups(b):
    """mapbuild9.js visualXml, what the LOD choice needs: per geometry [vertices block, primitive block, [[primitive
    group, the texture property texture_of takes, its texture]]]."""
    v = packed_xml(b)
    out = []
    if v is None:
        return out
    for rs in [k for k in v.kids if k.tag == 'renderSet']:
        for g in [k for k in rs.kids if k.tag == 'geometry']:
            groups = []
            for pg in [k for k in g.kids if k.tag == 'primitiveGroup']:
                m = pg.find('material')
                props = {}
                if m is not None:
                    for pp in [k for k in m.kids if k.tag == 'property']:
                        tex = pp.findtext('Texture')
                        if tex:
                            props[(pp.text or '').strip()] = tex.strip()
                pick = ['', '']
                for k in ('diffuseMap', 'albedoHeightTile0', 'atlasAlbedoHeight', 'diffuseMap2'):
                    if k in props:
                        pick = [k, props[k]]
                        break
                n = re.match(r'\s*([-+]?\d+)', (pg.text or '0').strip() or '0')
                groups.append([int(n.group(1)) if n else 0] + pick)
            out.append([(g.findtext('vertices') or '').strip(), (g.findtext('primitive') or '').strip(), groups])
    return out


def lod_info(R, vs):
    """(textured triangles, ranges of the primitives file lodInfo reads) of one visual LOD, or None when it has no visual
    or no primitives (lodInfo: null). Kept with the references by both files' CRCs."""
    prim = R.prim_of(vs)
    pkg, pe = R.entry(prim)
    ve = R.entry(vs + '.visual_processed')[1]
    if pe is None or ve is None:
        return None
    key = '%s|%08x|%08x|lod1' % (pe[0], pe[5], ve[5])
    got = R.deps.get(key)
    if got is None:
        groups = R.refs(vs + '.visual_processed', visual_groups, 'groups', cover=[R.key('lod', vs + '.visual_processed', pe[5])])
        size = pe[4]
        whole = R.small(prim)

        def read(o, n):
            return R.pk.read(pkg, pe, o, n) if whole is None else whole[o:o + n]
        tsize = struct.unpack('<I', read(size - 4, 4))[0]
        tp = size - 4 - tsize
        table = read(tp, tsize)
        ranges = [[tp, tsize + 4]]
        blocks, p, pos = {}, 0, 4
        while p < tsize:
            bsize, nlen = struct.unpack_from('<I', table, p)[0], struct.unpack_from('<I', table, p + 20)[0]
            blocks[table[p + 24:p + 24 + nlen].decode('latin-1')] = (pos, bsize)
            p += 24 + ((nlen + 3) & ~3)
            pos += (bsize + 3) & ~3
        ntri = []
        heads = {}
        for vname, pname, gl in groups:
            if vname not in blocks or pname not in blocks:
                ntri.append(None)
                continue
            if pname not in heads:
                at = blocks[pname][0]
                h = read(at, 72)
                fmt = h[:64].split(b'\0', 1)[0].decode('latin-1')
                n, ng = struct.unpack_from('<2I', h, 64)
                w = 4 if fmt == 'list32' else 2
                gp = at + 72 + n * w
                gt = read(gp, 16 * ng)
                heads[pname] = (n, [struct.unpack_from('<2I', gt, 16 * i) for i in range(ng)])
                ranges += [[at, 72], [gp, 16 * ng]]
            n, ig = heads[pname]
            ntri.append([[gi, (max(0, min(n, ig[gi][0] + ig[gi][1] * 3) - ig[gi][0]) // 3) if gi < len(ig) else None]
                         for gi, _, _ in gl])
        got = dict(ntri=ntri, ranges=sorted(set(tuple(r) for r in ranges)))
        R.deps.put(key, got)
    groups = R.refs(vs + '.visual_processed', visual_groups, 'groups', cover=[R.key('lod', vs + '.visual_processed', pe[5])])
    total, used = 0, set()
    for (vname, pname, gl), counts in zip(groups, got['ntri']):
        if counts is None:
            continue
        for (gi, kind, tex), (_, nt) in zip(gl, counts):
            if nt is None:
                continue
            t = texture_of(R, kind, tex)
            if t:
                total += nt
                used.add(t.lower())
    return total, [list(r) for r in got['ranges']], frozenset(used)


def texture_of(R, kind, tex):
    """mapbuild9.js textureOf: the texture a group is drawn with (an atlas's first tile), or None."""
    if not tex:
        return None
    if kind == 'atlasAlbedoHeight':
        ap = tex.rsplit('.', 1)[0] + '.atlas_processed'
        if R.exists(ap):
            tiles = R.refs(ap, lambda b: atlas_tile(R, b), cover=[R.key('atl', ap)])
            return tiles[0] if tiles else None
        return tex if tex.lower().endswith('.dds') and R.exists(tex) else None
    return tex


def lod_chain_walked(chain):
    """mapbuild9.js chooseLod (23.11, NOTEBOOK A6): the walk along [(visual, textured triangles, its textures)] stops
    before a LOD drawn with a texture the first LOD does not use (the game's far impostor, one texture baked over the
    model) -> the LODs the walk can reach."""
    if not chain:
        return []
    ref = chain[0][2] if len(chain[0]) > 2 else None
    for i in range(1, len(chain)):
        if ref is not None and len(chain[i]) > 2 and not chain[i][2] <= ref:
            return chain[:i]
    return chain


def lod_drawn(chain):
    """Of [(visual, textured triangles[, its textures])] along a chain, the LODs chooseLod can pick for some budget in
    [BUDGET_LO, BUDGET_HI] or FINE_HI: each first to fit a budget there, and the last one when none fits the smallest - along the
    part of the chain its walk reaches (lod_chain_walked)."""
    chain = [(c[0], c[1]) for c in lod_chain_walked(chain)]
    out, best, fine = set(), None, False
    for vs, n in chain:
        if n <= FINE_HI and not fine:
            out.add(vs)
            fine = True
        if n <= BUDGET_HI and (best is None or (n < best and best > BUDGET_LO)):
            out.add(vs)
        best = n if best is None else min(best, n)
    if chain and best > BUDGET_LO:
        out.add(chain[-1][0])
    return out


def collect_resources(R, objects, plants):
    """Every file the builder will read for these objects and plants (objects_visual.build, build.build_statics,
    build.plant_kind): visual LOD chains, their geometry and colour textures, the rock shader's textures (19.11,
    rock_textures), havok, .srt and their textures. A generator:
    it yields after each object and plant kind."""
    for prim, hav in objects:
        yield
        if hav:
            R.add(hav, cover=[R.key('hav', hav)])
        if not prim or skipped(prim):
            continue
        far = prim in R.far
        stem = R.own_stem(prim, hav)
        R.add(stem + '.visual_processed', cover=(R.lod_cover(stem) or [])[:1] or None)
        seen, chain, textures = set(), [], {}
        while stem and stem.lower() not in seen:
            seen.add(stem.lower())
            r = R.refs(stem + '.model', model_refs, cover=[R.key('mdl', stem + '.model')])
            if not r:
                break
            vs = r[0] or stem
            lod = R.lod_cover(vs)
            info = lod_info(R, vs)
            if info is not None:
                chain.append((vs, info))
            own = textures[vs] = []
            for kind, tex in R.refs(vs + '.visual_processed', visual_textures, cover=lod[:1] if lod else None):
                if kind == 'atlasAlbedoHeight':
                    ap = tex.rsplit('.', 1)[0] + '.atlas_processed'
                    own += R.refs(ap, lambda b, tex=tex: atlas_tile(R, b), cover=[R.key('atl', ap)]) if R.exists(ap) else ([tex] if tex.lower().endswith('.dds') and R.exists(tex) else [])
                else:
                    own.append(tex)
            stem = r[1]
        # the LODs that can be drawn whole (and their visual for the geometry product) with their colour textures (23.11:
        # from VIS_TEX_MAX px down, only a drawn LOD's), the others' counts only
        drawn = lod_drawn([(vs, info[0], info[2]) for vs, info in chain])
        for vs, info in chain:
            if vs in drawn:
                lod = R.lod_cover(vs)
                R.add(vs + '.visual_processed', cover=lod)
                R.add(R.prim_of(vs), cover=lod)
                for t in textures.get(vs, ()):
                    if far and t.lower().startswith(BACKDROP_OWN): R.add(t, texture=BACKDROP_TEX, cover=[R.key('tex', t, BACKDROP_TEX), R.key('tex', t)])
                    else: R.add(t, texture=VIS_TEX_MAX, cover=[R.key('tex', t)])
                for item in R.refs(vs + '.visual_processed', visual_rocks, 'rock2', cover=lod):   # 19.11: the rock shader's inputs
                    rock_textures(R, item, *((BACKDROP_ROCK, BACKDROP_MASK, BACKDROP_TILED) if far else ()))
                for t in R.refs(vs + '.visual_processed', visual_cuts, 'cut1', cover=lod):   # 22.12: the cut-out's normal maps
                    R.add(t, texture=VIS_TEX_MAX, cover=[R.key('tex', t)])
            else:
                R.add_sparse(R.prim_of(vs), info[1], cover=R.lod_cover(vs)[:1])
    for path in plants:
        yield
        if R.add(path, cover=[R.key('kind', path, KIND_V)]) is None:
            continue
        folder = path.rsplit('/', 1)[0]
        for n in R.refs(path, srt_pictures, cover=[R.key('kind', path, KIND_V)]):
            t = folder + '/' + n   # a leaf (LEAF_MAX px) or a bark (64 px) texture: the kind says which (mapbuild9.js plants)
            R.add(t, texture=LEAF_MAX, cover=[(R.key('ptex', t, LEAF_MAX), R.key('ptex', t, 64))])
    for p, kind in (('scripts/destructibles.xml', 'destr'), ('vegetation/bushes.xml', 'bush')):
        R.add(p, cover=[R.key(kind, p)])


def atlas_tile(R, data):
    """objects_visual.atlas_first_tile: the first tile texture an .atlas_processed lists."""
    i = data.find(b'content/')
    if i < 0:
        return []
    name = data[i:data.find(b'\0', i)].decode('ascii', 'replace').rsplit('.', 1)[0] + '.dds'
    for cand in (name, name.rsplit('/', 1)[0] + '/dds/' + name.rsplit('/', 1)[1]):
        if R.exists(cand):
            return [cand]
    return []


# ---------------------------------------------------------------- the default view's raw set
# terrain table + bbox, water bodies, user data objects (spawn points); round 9: strings, static models and their
# placements, speed trees, destructibles' table
SPACE_SECTIONS = ('BWT2', 'BWWa', 'UDOS', 'BWST', 'BSMI', 'BSMO', 'SpTr', 'WGDE', 'WTCP', 'WGSD')  # WTCP: the base circles (19.11); WGSD: the ground decals (22.12)
GLOBAL_TOP, GLOBAL_LEVELS = 4096, 4        # global_am.dds: the 4096, 2048, 1024 and 512 levels (22.12; before, from 2048)
DECAL_TEX = 256                            # the ground decals' colour textures: the largest level copied, px


def chunk_box(names, sp):
    """(x0, z0, x1, z1) of the terrain chunks named (spaces/<arena>/<x><z>o.cdata_processed, x and z 16-bit signed hex,
    100 m a chunk) - the builder's chunkExtent -, or None without names."""
    xs, zs = [], []
    for p in names:
        h = p[len(sp):len(sp) + 8]
        try:
            x, z = int(h[:4], 16), int(h[4:], 16)
        except ValueError:
            continue
        xs.append(x - 65536 if x >= 32768 else x)
        zs.append(z - 65536 if z >= 32768 else z)
    if not xs:
        return None
    return (min(xs) * 100.0, min(zs) * 100.0, (max(xs) + 1) * 100.0, (max(zs) + 1) * 100.0)


def decal_textures(b, st):
    """The colour textures (paths, sorted) of the static decals that fall on the terrain, in a WGSD section
    (docs/KNOWLEDGE.md «Static decals»; mapbuild.js decalRows reads the rest): u32 groups, each u32 kind, count, size and
    `count` records of `size` bytes; the colour texture's BWST hash at 73, the byte of what it falls on (bit 1: the
    terrain) at 93."""
    seen, p = set(), 4
    for _ in range(struct.unpack_from('<I', b, 0)[0] if len(b) >= 4 else 0):
        if p + 12 > len(b): break
        n, size = struct.unpack_from('<4x2I', b, p)
        p += 12
        if size < 94 or p + n * size > len(b): break
        row = struct.Struct('<73xI16xB%dx' % (size - 94))
        seen.update(h for h, on in (row.unpack_from(b, p + i * size) for i in range(n)) if on & 2)
        p += n * size
    return sorted(set(st[h].lower() for h in seen if st.get(h)))


def outland_vector(b2):
    """(count, start, end) of the outland vector of a BWT2 section (outland_cascades), or None."""
    try:
        q = 4 + 32
        q = vec(b2, q)[3]
        q = vec(b2, q)[3]
        if struct.unpack_from('<I', b2, q)[0] != 128:
            return None
        q = vec(b2, q + 4 + 128)[3]
        q = vec(b2, q)[3]
        size, n, at, end = vec(b2, q)
        if size != 40 or end > len(b2):
            return None
    except struct.error:
        return None
    return n, at, end


def outland_tiles(b2, st):
    """The outland's ground tiles of a BWT2 section: the vector right after the outland vector, 4-byte BWST hashes, its
    position the index the cascades' tile maps hold (bits 8-11 and 12-15 of each 16-bit texel; 22.12: 4 bits each, not
    3 - maps with 9 to 15 tiles use them) - each a path
    'maps/landscape/00_All_Outland_Tiles/<name>.dds' (None for a name the table lacks). Measured 29.11.2026 on
    Prokhorovka, Fjords, Pilsen (NA 2.4.2.0): 8 tiles each (7 to 15 on the others), the only references to those names in space.bin. [] where
    the section has none or ends early."""
    v = outland_vector(b2)
    if not v:
        return []
    try:
        size, n, at, end = vec(b2, v[2])
    except struct.error:
        return []
    if size != 4 or n > 64 or end > len(b2):
        return []
    return [st.get(h) for h in struct.unpack_from('<%dI' % n, b2, at)]


def srt_pictures(b):
    """The colour pictures a .srt names (not the billboards', which no package holds)."""
    return sorted(set(m.decode('ascii') for m in re.findall(br'([A-Za-z0-9_\-]+_AM\.dds)\x00', b) if b'billboard' not in m.lower()))


def flora_models(b, tiles):
    """The models a flora.xml grows on the ground tiles `tiles` (speedgrass/population by tileType, its grassType/layer
    models), each once, in the file's order, lower case."""
    x = packed_xml(b)
    on = set(t.lower() for t in tiles if t)
    kids = lambda e, tag: [k for k in e.kids if k.tag == tag]
    out = []
    for sg in kids(x, 'speedgrass')[:1] if x is not None else ():
        for p in kids(sg, 'population'):
            if not any((t.text or '').strip().lower() in on for t in kids(p, 'tileType')):
                continue
            for g in kids(p, 'grassType'):
                for l in kids(g, 'layer'):
                    m = (l.findtext('model') or '').strip().lower()
                    if m and m not in out:
                        out.append(m)
    return out


def outland_cascades(b2, st):
    """The outland (far terrain round the map) of a BWT2 section: per cascade, nearest first, a dict of its box
    (x0, y0, z0, x1, y1, z1 in metres; y the height range its 16-bit height map spans), the height, normal and tile map
    paths (space.bin's string table) and its last float (90 / 900 m on Prokhorovka: the size of a ground tile on the
    ground - inferred 22.12 from its range over all maps, 20..120 m near and 20..1000 m far). BWT2 after its 128-byte
    settings: the LOD distances, a vector skipped, then the outland vector of 40-byte elements 6f3If (work/map-recon/spacebin.py bwt2; measured on Prokhorovka, Fjords, Pilsen, NA 2.4, 29.11.2026).
    [] where the section has none or ends early."""
    v = outland_vector(b2)
    if not v:
        return []
    n, at = v[0], v[1]
    out = []
    for i in range(n):
        v = struct.unpack_from('<6f3If', b2, at + 40 * i)
        out.append(dict(box=[round(x, 3) for x in v[:6]], height=st.get(v[6]), normal=st.get(v[7]), tile=st.get(v[8]),
                        blend=round(v[9], 3)))
    return out


def sky_texture(b):
    """The diffuse texture a sky dome visual (skyDome/forward/skybox.visual_processed) names, or None."""
    for k, tex in visual_textures(b):
        if k == 'diffuseMap':
            return tex
    return None


def collect(pk, arena, minimap, out, found):
    """The arena's default-view inputs, each handed to out(name, bytes, source dict); `found` gets the 'objects' and
    'plants' inside the terrain box. A generator: it yields every 32 terrain chunks and after them."""
    sp = 'spaces/%s/' % arena

    def get(path, required=True):
        pkg, e = pk.find(path)
        if e is None and required:
            raise RuntimeError('not in the packages: %s' % path)
        return pkg, e
    names = pk.chunks(arena)
    if not names and get(sp + 'space.bin', False)[1] is None:
        raise RuntimeError('no package holds %s' % sp)
    # terrain chunks: terrain2/heights and, where the chunk has it, terrain2/holes of each <x><z>o.cdata_processed (16-bit hex x, z)
    for i, path in enumerate(names):
        pkg, e = get(path)
        for member, (b, crc) in zip(('heights', 'holes'), inner_member(pk, pkg, e, 'terrain2/heights', 'terrain2/holes')):
            if b is not None:
                out('chunk/%s/%s' % (path[len(sp):len(sp) + 8].lower(), member), b, dict(path=path, pkg=pkg, crc=e[5], member='terrain2/' + member, memberCrc=crc))
        if i % 32 == 31: yield
    yield
    # space.bin: the table of contents, then only the sections the builder reads
    pkg, e = get(sp + 'space.bin')
    head = pk.read(pkg, e, 0, 24)
    assert head[:4] == b'BWTB', head[:4]
    n = struct.unpack_from('<I', head, 20)[0]
    toc = pk.read(pkg, e, 24, 24 * n)
    secs = {}
    gobj = None
    for i in range(n):
        m, v, o, l = struct.unpack_from('<4sIQQ', toc, 24 * i)
        m = m.decode('ascii')
        if m == 'GOBJ':     # 21.11: read here, its scenarios written as scenario.json (the builder needs no GOBJ)
            gobj = pk.read(pkg, e, o, l)
        if m in SPACE_SECTIONS:
            secs[m] = pk.read(pkg, e, o, l)
            out('space.bin/' + m, secs[m], dict(path=e[0], pkg=pkg, crc=e[5], section=m, version=v, offset=o))
            yield
    # round 9: the objects and plants inside the terrain box, any gameplay. 29.11 (BACKLOG 148): to the terrain chunks'
    # end (+-700 m on the usual maps), so the page can draw the whole chunked ground (its Settings' extent); without
    # chunk names the playable box + 60 m as before (spacebin.bwt2's bbox + build.MARGIN)
    b2 = secs['BWT2']
    q = 4 + 32
    q += 8 + struct.unpack_from('<I', b2, q)[0] * struct.unpack_from('<I', b2, q + 4)[0]
    q += 8 + struct.unpack_from('<I', b2, q)[0] * struct.unpack_from('<I', b2, q + 4)[0]
    bb = struct.unpack_from('<4f', b2, q + 4 + 128 - 16)
    rim = (bb[0] - 60.0, bb[1] - 60.0, bb[2] + 60.0, bb[3] + 60.0)
    box = chunk_box(names, sp) or rim
    st = space_strings(secs['BWST'])
    yield
    found['far'] = set()
    found['objects'] = space_objects(secs['BSMI'], secs['BSMO'], st, box, rim, found['far'])
    found['names'] = lone_models(secs['BSMO'], st)
    yield
    # 21.11: the scenarios' standing and ruin models - their files through the same per-model copy, their placements
    # in scenario.json (the builder adds them to the BSMI instances)
    scen, counts = space_scenarios(pk, gobj, st)
    extra = scenario_objects(pk, scen)
    have = set(found['objects'])
    found['objects'] = found['objects'] + [x for x in extra if x not in have]
    js = json.dumps(dict(format=1, scenarios=[dict((k, v) for k, v in s.items() if k != 'instances') for s in scen],
                         instances=[dict(part=it['part'], state=it['state'], name=it['name'], prim=it['prim'],
                                         havok=it['havok'], m=it['m'], mask=it['mask'])
                                    for s in scen for it in s['instances']]),
                    separators=(',', ':'), sort_keys=True)
    jb = js if isinstance(js, bytes) else js.encode('utf-8')
    out('scenario.json', jb, dict(path='scenario.json', crc=zlib.crc32(jb) & 0xffffffff, scenarios=len(scen)))
    found['scenarios'] = dict(counts, scenarios=len(scen), parts=sum(s['parts'] for s in scen),
                              standing=sum(s['normal'] for s in scen), ruin=sum(s['ruin'] for s in scen))
    yield
    found['plants'] = space_plants(secs['SpTr'], st, box)
    yield
    for name in ('space.settings',):
        pkg, e = get(sp + name, False)
        if e:
            out(name, pk.read(pkg, e), dict(path=e[0], pkg=pkg, crc=e[5]))
    # environment: environments.xml names the active one
    pkg, e = get(sp + 'environments/environments.xml')
    env = pk.read(pkg, e)
    out('environments.xml', env, dict(path=e[0], pkg=pkg, crc=e[5]))
    guid = packed_text(env, 'activeEnvironment').strip().replace('.', '-')
    pkg, e = get(sp + 'environments/%s/environment.xml' % guid)
    out('environment.xml', pk.read(pkg, e), dict(path=e[0], pkg=pkg, crc=e[5], guid=guid))
    # 29.11 (BACKLOG 148): the sky panorama of the standard-graphics renderer, the texture its forward sky dome names
    # (a 4096x1024 DXT1 picture of the sky and the map's far surroundings), copied whole as sky.dds; a map without one
    # has none (the page draws its own sky then)
    pkg, e = get(sp + 'environments/%s/skyDome/forward/skybox.visual_processed' % guid, False)
    tex = sky_texture(pk.read(pkg, e)) if e else None
    if tex:
        pkg, e = get(tex, False)
        if e:
            out('sky.dds', pk.read(pkg, e), dict(path=e[0], pkg=pkg, crc=e[5]))
    # 29.11 (BACKLOG 148, the far relief): the outland cascades' height maps (16-bit grey PNGs over their boxes: cascade
    # 0 +-2.8 km, cascade 1 +-16..21 km on the maps read), copied whole as outland/height_<n>.png with the box; the normal
    # and tile maps are not copied (the page shades by its own normals, the tiles' texture table is unknown). A map
    # without an outland has none (the page draws nothing there); cascade 1 only beside a cascade 0
    ol = outland_cascades(b2, st)
    for k, c in enumerate(ol[:2]):
        if not c['height']:
            break
        pkg, e = get(c['height'], False)
        if not e:
            break
        out('outland/height_%d.png' % k, pk.read(pkg, e), dict(path=e[0], pkg=pkg, crc=e[5], box=c['box'],
                                                              blend=c['blend'], cascades=len(ol)))
        # 29.11 after 1.43 (format 7, the user: the far relief had no detail): what the game colours the outland
        # with - each cascade's tile map whole as outland/tile_<n>.png (16-bit: two tile indices and a weight a texel)
        # and, below, the tiles it indexes (outland_tiles) cut to their 256 px levels down (22.12; 64 before) as
        # outland/tiles/<i>.dds (DXT5, ~87 KB each of 1.4 MB); the page blends the pair's mean colours and draws the
        # tile's own pattern close by (mapbuild.js tileMap, far-relief.js). A missing file: none copied
        tpkg, te = get(c['tile'], False) if c['tile'] else (None, None)
        if te:
            out('outland/tile_%d.png' % k, pk.read(tpkg, te), dict(path=te[0], pkg=tpkg, crc=te[5], box=c['box']))
    tiles = outland_tiles(b2, st) if ol else []
    for i, name in enumerate(tiles):
        pkg, e = get(name, False) if name else (None, None)
        if e:
            out('outland/tiles/%d.dds' % i, dds_slice(pk.read(pkg, e), 256), dict(path=e[0], pkg=pkg, crc=e[5], tile=i))
    # 22.12: what the game grows on the outland (flora.xml: the far forest and houses) - the file, the models whose ground
    # tile the outland has (flora_models) whole and their pictures from 256 px down; placed by the page (mapbuild9.js farFlora)
    pkg, e = get(sp + 'flora.xml', False) if tiles else (None, None)
    b = pk.read(pkg, e) if e else None
    models, pics = flora_models(b, tiles) if e else [], []
    if models:
        out('flora.xml', b, dict(path=e[0], pkg=pkg, crc=e[5]))
    for i, name in enumerate(models):
        yield
        pkg, e = get(name, False)
        if not e:
            continue
        b = pk.read(pkg, e)
        out('outland/flora/%d.srt' % i, b, dict(path=e[0], pkg=pkg, crc=e[5]))
        for n in srt_pictures(b):
            p = name.rsplit('/', 1)[0] + '/' + n
            pkg, e = get(p, False) if p not in pics else (None, None)
            if e:
                out('outland/flora/t%d.dds' % len(pics), dds_slice(pk.read(pkg, e), 256), dict(path=e[0], pkg=pkg, crc=e[5]))
                pics.append(p)
    # 22.12: the colour textures of the static decals lying on the terrain (puddles, tracks, paving, leaves), cut to DECAL_TEX
    for i, name in enumerate(decal_textures(secs.get('WGSD', b''), st)):
        pkg, e = get(name, False)
        if e:
            b = read_cut(pk, pkg, e, DECAL_TEX)
            out('decals/%d.dds' % i, dds_slice(pk.read(pkg, e), DECAL_TEX) if b is None else b, dict(path=e[0], pkg=pkg, crc=e[5]))
            yield
    # the arena definition (bases, control point, spawns per gameplay)
    pkg, e = get('scripts/arena_defs/%s.xml' % arena)
    out('arena_defs.xml', pk.read(pkg, e), dict(path=e[0], pkg=pkg, crc=e[5]))
    yield
    # global colour map: header + the levels from GLOBAL_TOP down (a DDS of its own: width, height, mip count rewritten),
    # of a DXT5 picture the colour half alone, as DXT1 (22.12: 11 MB a map instead of 22)
    pkg, e = get(sp + 'global_am.dds')
    hdr = bytearray(pk.read(pkg, e, 0, 128))
    h, w = struct.unpack_from('<2I', hdr, 12)
    mips = max(1, struct.unpack_from('<I', hdr, 28)[0])
    four = bytes(hdr[84:88])
    bs = 8 if four == b'DXT1' else 16
    p, ww, hh, first, lv = 128, w, h, None, 0
    for level in range(mips):
        nb = max(1, (ww + 3) // 4) * max(1, (hh + 3) // 4) * bs
        if first is None and max(ww, hh) <= GLOBAL_TOP:
            first, fw, fh, start = level, ww, hh, p
        if first is not None and lv < GLOBAL_LEVELS:
            lv += 1; end = p + nb
        p += nb; ww, hh = max(1, ww // 2), max(1, hh // 2)
    struct.pack_into('<2I', hdr, 12, fh, fw)
    struct.pack_into('<I', hdr, 28, lv)
    yield
    blocks = pk.read(pkg, e, start, end - start)
    if four == b'DXT5':
        hdr[84:88] = b'DXT1'
        blocks = colour_half(blocks)
    out('global_am.dds', bytes(hdr) + blocks,
        dict(path=e[0], pkg=pkg, crc=e[5], sourceSize=w, firstLevel=first, levels=lv))
    if minimap:
        pkg, e = get(sp + 'mmap.dds')
        out('mmap.dds', pk.read(pkg, e), dict(path=e[0], pkg=pkg, crc=e[5]))


def write_bytes(path, data):
    """The file replaced whole: written beside it, then moved over it (a reader never sees half of it)."""
    temp = path + '.tmp'
    with open(temp, 'wb') as f: f.write(data)
    if os.path.exists(path): os.remove(path)
    os.rename(temp, path)


def write_text(path, text):
    write_bytes(path, text if isinstance(text, bytes) else text.encode('utf-8'))


def read_text(path):
    with open(path, 'rb') as f: return f.read().decode('utf-8')


def manifest_path(root, arena):
    return os.path.join(root, arena, 'manifest.js')


def manifest_head(arena, sig=None):
    """The manifest's first text; `sig` (21.12, backlog 223): the packages' signature the set was made or checked under."""
    return ('MapRaw.manifest({"arena":%s,"version":%d,' % (json.dumps(arena), MANIFEST_VERSION)
            + ('"sig":%s,' % json.dumps(sig) if sig else ''))


def manifest_text(arena, sig, manifest):
    # not sort_keys: Python 2 then writes it by its Python encoder, ten times the time of the C one
    return (manifest_head(arena, sig) + json.dumps(manifest, separators=(',', ':'))[1:] + ');\n').encode('utf-8')


def manifest_current(root, arena, sig=None):
    """True when the arena's raw set is there in this module's format (its manifest's first bytes say so) and, with `sig`
    given, was made or checked under those packages."""
    path = manifest_path(root, arena)
    try:
        with open(path, 'rb') as f: head = f.read(256)
    except (IOError, OSError):
        return False
    if sig: return head.startswith(manifest_head(arena, sig).encode('ascii'))
    return head.startswith(b'MapRaw.manifest({"arena":') and (b'"version":%d,' % MANIFEST_VERSION) in head


CHUNK_FILE = re.compile(r'^spaces/[^/]+/[0-9a-f]{8}o\.cdata_processed\Z')


def chunk_list(paths):
    """A recipe's '?chunks/<arena>' value: the terrain chunks among `paths` (map-store.js chunkList, the same text)."""
    return u'|'.join(sorted(p for p in (q.lower() for q in paths) if CHUNK_FILE.match(p)))


def recipe_of(man):
    """What a raw set was copied from: {client path: CRC, or None for one looked for and not there}, with its terrain
    chunks' list (map-store.js recipe, the same). scenario.json has no package: it is made from space.bin and the prefabs
    `lookups` names (21.12; a set copied before has none)."""
    out = dict((e['path'].lower(), e['crc']) for e in man.get('files') or [] if e.get('pkg'))
    out.update((e['path'].lower(), e['crc']) for e in man.get('res') or [])
    if not out: return {}
    out['?chunks/' + man['arena']] = chunk_list(out)
    out.update(man.get('lookups') or {})
    return out


def recipe_matches(pk, arena, recipe):
    """THE rule of what is stored of a map - its raw set and its built map in the shared store alike (21.12, backlog 221;
    the page's: map-store.js fresh): True when every file of `recipe` ({path: CRC or None} or its pairs) is what the
    packages hold now and the arena has the same terrain chunks."""
    want = dict(recipe or ())
    if not want: return False
    chunks = want.pop('?chunks/' + arena, None)
    if chunks is None: chunks = chunk_list(want)
    if chunks != chunk_list(pk.chunks(arena)): return False
    for path, crc in want.items():
        found = pk.find(path)[1]
        if (found[5] if found is not None else None) != crc: return False
    return True


def argument(text):
    """The value a data script hands its function: Name.call({...});"""
    return json.loads(text[text.index('(') + 1:text.rindex(')')])


def set_matches(pk, root, arena):
    """True when every file the arena's raw set was copied from (the held ones too) is what the packages hold now
    (recipe_matches)."""
    if not manifest_current(root, arena): return False
    try: man = argument(read_text(manifest_path(root, arena)))
    except ValueError: return False
    return recipe_matches(pk, arena, recipe_of(man))


def stamp_set(root, arena, sig):
    """The checked set's manifest marked with the packages' signature."""
    path = manifest_path(root, arena)
    text = read_text(path)
    write_text(path, re.sub(r'^MapRaw\.manifest\(\{"arena":"[^"]*","version":\d+,(?:"sig":"[^"]*",)?',
                            lambda m: manifest_head(arena, sig), text, count=1))


OLD_RES = 'res'                         # 1.11's per-resource files (<hash>-<name>.js + .size): parts replaced them in 1.12
# in index/: 1.11's per-package text index, and the references as they were kept before deps3.txt (21.12)
OLD_INDEX = ('.pkg.idx', 'deps.json', 'deps2.json')


def stale_sets(root):
    """What under `root` (CFG/mapraw) is never read again, as paths relative to it: the arenas whose raw set has a
    manifest of another format (a request copies the set anew), and the leftovers of 1.11's format (21.12, BACKLOG 140):
    the whole res/ folder and, in index/, the per-package <pkg>.pkg.idx files, deps.json and deps2.json - index/'s own
    files (entries.bin, packages.json, chunks.txt, deps3.txt) are today's package table and references and stay."""
    try: names = os.listdir(root)
    except OSError: return []
    out = [n for n in names if n not in (OLD_RES, 'index') and not n.endswith('.tmp')
           and os.path.isfile(manifest_path(root, n)) and not manifest_current(root, n)]
    if os.path.isdir(os.path.join(root, OLD_RES)): out.append(OLD_RES)
    try: old = os.listdir(os.path.join(root, 'index'))
    except OSError: old = []
    out.extend(os.path.join('index', n) for n in old if n.endswith(OLD_INDEX[0]) or n in OLD_INDEX[1:])
    return sorted(out)


OWN_FOLDERS = ('mapraw', 'mapstore')    # CFG/<these>: the only folders anything of a map is deleted in


def remove_inside(root, path):
    """One file under `root` (CFG/mapraw or CFG/mapstore) deleted for good -> its bytes (the user's word 21.12: files of
    maps that will never be used are not kept in recycle/). Raises ValueError, nothing deleted, for another root, a path
    that is not a file, or one that resolves outside `root` ('..', a link)."""
    root, full = os.path.abspath(root), os.path.abspath(path)
    base, real = os.path.normcase(os.path.realpath(root)), os.path.normcase(os.path.realpath(full))
    if (os.path.basename(root) not in OWN_FOLDERS or not os.path.isfile(full) or not real.startswith(base + os.sep)
            or not os.path.normcase(full).startswith(os.path.normcase(root) + os.sep)):
        raise ValueError('not a file of the stored maps: %s' % path)
    size = os.path.getsize(full)
    os.remove(full)
    return size


SET_FILE = re.compile(r'^(manifest\.js|part-\d+\.js|[0-9a-f]{8}-[0-9a-f]{8}-.+\.js(\.size)?)(\.tmp)?\Z')


def remove_set(root, arena):
    """The arena's raw set (or 1.11's res/) deleted for good: the files the mod writes there, one folder deep and no
    deeper, then the folder; anything else in it stays, with its folder. -> bytes, 0 when there was none."""
    path = os.path.join(root, arena)
    if not os.path.isdir(path): return 0
    size, names = 0, os.listdir(path)
    # the manifest first: a deletion stopped half way leaves no set that looks whole
    for name in sorted(names, key=lambda n: (n != 'manifest.js', n)):
        if SET_FILE.match(name): size += remove_inside(root, os.path.join(path, name))
    if os.listdir(path): LOG.warning('Map raw files: %s keeps files that are not the mod\'s', path)
    else: os.rmdir(path)
    return size


def copy_steps(client, root, arena, report, held=None, resv=None, whole=False, sig=None):
    """The whole copy of one arena into `root` (CFG/mapraw): the package table, the arena's own inputs, the resources of
    its objects and plants the page does not hold (`held`, `resv`: Resources), the parts and the manifest. A generator
    (the export thread's slices); `report` gets the counts, and while it runs 'stage' with 'done' and 'total' (the
    page's progress line). `whole`: every resource whole and none held back (the page's second asking, after its build
    needed one of them: MB.HeldMissing). `sig`: the packages' signature (store_signature) - a set already there whose files
    are still the packages' is kept and marked with it (report 'kept'), not copied (not `whole`)."""
    started = time.time()
    for key in COUNT: COUNT[key] = 0
    index_dir = os.path.join(root, 'index')
    target = os.path.join(root, arena)
    temp = target + '.tmp'
    remove_set(root, arena + '.tmp')
    report.update(stage='index', done=0, total=0)
    pk = Packages(client, index_dir, build=False)
    if not whole and manifest_current(root, arena):
        for _ in pk.scan_steps(): yield
        if set_matches(pk, root, arena):
            yield
            if sig: stamp_set(root, arena, sig)
            report.update(stage='ready', arena=arena, seconds=round(time.time() - started, 3), kept=True)
            return
        yield
    parts = Parts(temp)
    files = []

    def put(name, b, src):
        m = dict(name=name, size=len(b), part=parts.put(name, b))
        m.update(src)
        files.append(m)
    try:
        if pk.cols is None:
            for _ in pk.scan_steps(): yield
            yield
        found, pk.lookups = {}, {}
        report.update(stage='terrain')
        for _ in collect(pk, arena, arena in MINIMAP_RENDERED, put, found): yield
        R = Resources(pk, parts, index_dir, None if whole else held, resv, whole_only=whole, far=found.get('far') or (),
                      names=found.get('names'))
        report.update(stage='objects', done=0, total=len(found['objects']) + len(found['plants']))
        for _ in collect_resources(R, found['objects'], found['plants']):
            report['done'] += 1
            yield
        R.save()
    finally:
        pk.close()
    report.update(stage='writing')
    parts.flush()
    yield
    manifest = dict(files=files, parts=parts.names,
                    res=[e for k, e in sorted(R.entries.items()) if e], own=R.own, made=time.strftime('%Y-%m-%d %H:%M:%S'))
    # what was looked up besides: files not there, the scenarios' prefabs - a change in them is the map's too
    known = recipe_of(dict(manifest, arena=arena))
    manifest['lookups'] = dict((p, crc) for p, crc in pk.lookups.items() if p not in known)
    yield
    js = manifest_text(arena, sig, manifest)
    write_bytes(os.path.join(temp, 'manifest.js'), js)
    yield
    remove_set(root, arena)
    if os.path.isdir(target):   # something in it is not the mod's: the set goes in beside it, its manifest last
        for name in sorted(os.listdir(temp), key=lambda n: (n == 'manifest.js', n)):
            replace_file(os.path.join(temp, name), os.path.join(target, name))
        os.rmdir(temp)
    else: os.rename(temp, target)
    report.update(stage='ready', arena=arena, seconds=round(time.time() - started, 3), files=len(files),
                  parts=len(parts.names), written=parts.written + len(js), resources=dict(R.count),
                  rawBytes=sum(f['size'] for f in files), counts=dict(COUNT), scenarios=found.get('scenarios') or {})


def add_steps(client, root, arena, report, paths, sig):
    """The resources `paths` of the arena's set, held back or copied in part, copied whole after all: into parts after the
    set's own, the manifest replaced last (21.12, BACKLOG 225: the page's build needed them - only they are asked for, not
    the whole map again). Raises ValueError when the set is not of these packages or names no such resource: the page then
    asks for the whole. A texture gets every level the builder could read of it (VIS_TEX_MAX)."""
    started = time.time()
    if not manifest_current(root, arena, sig): raise ValueError('no map files of these packages to add to')
    man = argument(read_text(manifest_path(root, arena)))
    entries = dict((e['path'], e) for e in man['res'])
    report.update(stage='objects', done=0, total=len(paths))
    pk = Packages(client, os.path.join(root, 'index'), build=False)
    try:
        for _ in pk.scan_steps(): yield
        parts = Parts(os.path.join(root, arena), man['parts'])
        R = Resources(pk, parts, os.path.join(root, 'index'), whole_only=True)
        yield
        for path in paths:
            old = entries.get(path.lower())
            px = BACKDROP_TEX if path.lower().startswith(BACKDROP_OWN) else VIS_TEX_MAX
            new = R.add(path, texture=px if path.lower().endswith('.dds') else False) if old else None
            if new is None or new['crc'] != old['crc']: raise ValueError('not a resource of the set: %s' % path)
            prim = old.get('prim')
            old.clear()
            old.update(new, **(dict(prim=prim) if prim else {}))
            report['done'] += 1
            yield
    finally:
        pk.close()
    report.update(stage='writing')
    parts.flush()
    man['parts'] = parts.names
    for key in ('arena', 'version', 'sig'): man.pop(key, None)
    js = manifest_text(arena, sig, man)
    write_bytes(manifest_path(root, arena), js)
    report.update(stage='ready', arena=arena, seconds=round(time.time() - started, 3), added=len(paths),
                  parts=len(parts.names), written=parts.written + len(js), resources=dict(R.count), counts=dict(COUNT))


# ---- the shared store of prepared maps (18.12.2026, web/map-store.js; outputs/shared-map-store-design-2026-12-18.md) ----
STORE_FOLDER = 'mapstore'      # CFG/mapstore/: packs/<id>.js, maps/<arena>.js (the pages'), packages.js (this module's)


def _fnv(text, h):
    for c in text:
        h = ((h ^ ord(c)) * 0x01000193) & 0xffffffff
    return h


def store_signature(client):
    """The packages' signature (map-store.js signature: the same text, the same two FNV-1a 32): every res/packages/*.pkg
    as 'name:size:whole seconds', lower case, sorted, one a line. None when there is no package."""
    folder = os.path.join(client, 'res', 'packages')
    try: names = os.listdir(folder)
    except OSError: return None
    lines = []
    for name in names:
        if not name.lower().endswith('.pkg'): continue
        try: st = os.stat(os.path.join(folder, name))
        except OSError: continue
        lines.append('%s:%d:%d' % (name.lower(), st.st_size, int(math.floor(st.st_mtime))))
    if not lines: return None
    text = '\n'.join(sorted(lines))
    return '%08x%08x' % (_fnv(text, 0x811c9dc5), _fnv(text, 0x1234567))


# The store's documents and packages.js are written by two threads of the mod (page_upload's own, the export thread).
STORE_LOCK = threading.RLock()


def write_packages(cfg, **more):
    """CFG/mapstore/packages.js: MapStore.packages({sig, client, at, maps, checked}) - `sig` the packages' signature, by
    which the game's page tells a stored map of these packages (it cannot read them); `maps` the arenas with a document
    (the page cannot list the folder either); `checked` the signature check_steps went through everything under. `more`
    over what the file says already."""
    folder = os.path.join(cfg, STORE_FOLDER)
    path = os.path.join(folder, 'packages.js')
    with STORE_LOCK:
        if not os.path.isdir(folder): os.makedirs(folder)
        try: info = argument(read_text(path))
        except (IOError, OSError, ValueError): info = {}
        info.update(more, at=int(time.time()), maps=stored_maps(cfg))
        temp = path + '.tmp'
        with open(temp, 'wb') as f: f.write(('MapStore.packages(%s);\n' % json.dumps(info, sort_keys=True)).encode('ascii'))
        replace_file(temp, path)


def stored_maps(cfg):
    """The arenas that have a document in the shared store."""
    try: names = os.listdir(os.path.join(cfg, STORE_FOLDER, 'maps'))
    except OSError: return []
    return sorted(n[:-3] for n in names if re.match(r'^[0-9a-z_]{1,80}\.js\Z', n))


def write_store_packages(client, cfg, version=None):
    """packages.js of this game session (write_packages), off the game thread -> the packages' signature."""
    sig = store_signature(client)
    write_packages(cfg, sig=sig, client=version)
    return sig


def check_due(cfg, sig):
    """Has check_steps something to do: the packages are not those it last went through everything under, or a set of an
    older format lies there. An ordinary start has nothing: what was stored since was made or checked under `sig`."""
    try: checked = argument(read_text(os.path.join(cfg, STORE_FOLDER, 'packages.js'))).get('checked')
    except (IOError, OSError, ValueError): checked = None
    return checked != sig or bool(stale_sets(os.path.join(cfg, 'mapraw')))


def doc_path(cfg, arena):
    return os.path.join(cfg, STORE_FOLDER, 'maps', arena + '.js')


def check_document(pk, cfg, arena, sig):
    """One stored map against the packages (recipe_matches): a variant whose files are still the game's is marked with
    `sig` - the page's mark and an opening both go by it (map-store.js fresh) -, one whose files changed, or whose pack is
    gone, leaves the document with the packs only it needs; a document with none left is deleted. -> (variants marked,
    variants taken out)"""
    path = doc_path(cfg, arena)
    with STORE_LOCK:
        doc = argument(read_text(path))
        packs, variants, recipes = doc.get('packs') or {}, doc.get('variants') or {}, doc.get('recipes') or {}
        for pid in list(packs):
            if not os.path.isfile(os.path.join(cfg, STORE_FOLDER, 'packs', pid + '.js')): del packs[pid]
        held = set(k for p in packs.values() for k in p['keys'])
        matched, marked, out, need = {}, 0, 0, set()
        for name, v in list(variants.items()):
            whole = [k for k in (v['keys'].get('arena'), v['keys'].get('map'), v['keys'].get('fit')) if k] + (v.get('kinds') or [])
            ok = all(k in held for k in whole)
            if ok and v.get('sig') != sig:
                rid = v.get('recipe')
                if not isinstance(rid, list): rid, recipe = rid, recipes.get(rid)
                else: rid, recipe = name, rid
                if rid not in matched: matched[rid] = recipe_matches(pk, arena, recipe)
                ok = matched[rid]
                if ok: v['sig'] = sig; marked += 1
            if ok: need.update(whole + (v.get('res') or []))
            else: del variants[name]; out += 1
        if not variants: remove_inside(os.path.join(cfg, STORE_FOLDER), path)
        elif marked or out:
            for pid in list(packs):
                if not need.intersection(packs[pid]['keys']): del packs[pid]
            for rid in list(recipes):
                if not any(v.get('recipe') == rid for v in variants.values()): del recipes[rid]
            doc['gen'] = (doc.get('gen') or 0) + 1
            temp = path + '.tmp'
            write_bytes(temp, ('MapStore.arena(%s);\n' % json.dumps(doc, separators=(',', ':'))).encode('ascii'))
            replace_file(temp, path)
    return marked, out


def check_steps(client, cfg, sig, report):
    """Everything stored of the maps against the game's files, once a session (21.12, backlog 221): each document of the
    shared store (check_document) and each raw set (set_matches: marked or deleted), the sets of an older format
    (stale_sets) deleted, then the packs no document names (page_upload.sweep_packs). Nothing stored of a map whose files
    changed is kept: no page would take it. A generator (a map or a set a step); `report` gets the counts."""
    from .page_upload import sweep_packs
    root = os.path.join(cfg, 'mapraw')
    report.update(stage='check', marked=0, removed=[], bytes=0, packs=0)
    for name in stale_sets(root):
        path = os.path.join(root, name)
        report['bytes'] += remove_set(root, name) if os.path.isdir(path) else remove_inside(root, path)
        report['removed'].append(name.replace(os.sep, '/'))
        yield
    pk = Packages(client, os.path.join(root, 'index'), build=False)
    try:
        for _ in pk.scan_steps(): yield
        for arena in stored_maps(cfg):
            try:
                marked, out = check_document(pk, cfg, arena, sig)
                report['marked'] += marked
                if out: report['removed'].append('%s (built, %d)' % (arena, out))
            except Exception:
                LOG.warning('Map store: the document of %s not checked; left as it is', arena, exc_info=True)
            yield
        for arena in sorted(os.listdir(root)):
            if not manifest_current(root, arena) or manifest_current(root, arena, sig): continue
            if set_matches(pk, root, arena):
                yield
                stamp_set(root, arena, sig)
                report['marked'] += 1
            else:
                report['bytes'] += remove_set(root, arena)
                report['removed'].append(arena + ' (files)')
            yield
    finally:
        pk.close()
    packs, size = sweep_packs(os.path.join(cfg, STORE_FOLDER))
    report['packs'] = packs
    report['bytes'] += size
    write_packages(cfg, checked=sig)
    report.update(stage='ready')


def replace_file(temp, path):
    """temp becomes path: os.replace where there is one; else (the client's Python 2 on Windows) the old file moved aside,
    the new one renamed in, the old one put back on a failure. A reader meanwhile finds the old file, or for a moment none
    (the page then takes the map as not stored) - never a part of one."""
    if hasattr(os, 'replace'):
        os.replace(temp, path)
        return
    previous = path + '.previous'
    had = os.path.isfile(path)
    if had:
        if os.path.isfile(previous): os.remove(previous)
        os.rename(path, previous)
    try:
        os.rename(temp, path)
    except Exception:
        if had and not os.path.isfile(path) and os.path.isfile(previous): os.rename(previous, path)
        raise
    if had and os.path.isfile(previous): os.remove(previous)
