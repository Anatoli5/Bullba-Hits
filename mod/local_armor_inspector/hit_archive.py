# -*- coding: utf-8 -*-
"""The hit archive (BACKLOG 139, 25.11): every hit that can tell where a vehicle's modules sit, kept for good.

What is kept: a hit whose last point pierced (codes 0, 4, 5, 6; a ricochet followed by a penetration is one), a not
pierced HE hit (code 3, the spalls may still reach modules and crew), and any other hit the crit ties marked (a crit code
5/6, a crit mask, a damaged module or injured crew). A hit that ends in a ricochet (codes 1, 2) is never kept: it cannot
crit. HE spall damage and a penetration are stored as recorded; the reader separates them.

The store, outside the replay limit, never pruned by code: `<folder>/hits.bin` - an 8-byte header and fixed 32-byte
records (RECORD, FIELDS) - and `<folder>/tables.json` - the side tables the records index: battles, target
configurations (compact descriptors), shells, module names. Records are appended first, the tables written after
(atomically); on load a record past the tables' last battle is the tail of an interrupted append and is cut, so a
battle is either archived whole or not at all, and archiving it again adds nothing (a battle id or arena already in the
tables is skipped).

Input: a published battle (Exporter.publish's result, as read_data_file expands it): hits with `points` (part-local
position and direction), `crits` (crit_tie.attach_crits), `shellCandidates`/`shellStatus`, the target's compact
descriptor. Pure Python 2.7/3: no client import.
"""
from __future__ import absolute_import
import json
import math
import numbers
import os
import struct

FORMAT = 1
MAGIC = b'BHHA'
HEADER = struct.Struct('<4sHH')   # magic, format, record size
RECORD = struct.Struct('<HHhhhhhBBHHIBBBBHH')
FIELDS = ('battle', 'config', 'x', 'y', 'z', 'u', 'v', 'part', 'outcome', 'shell', 'damage', 'mask', 'flags', 'source',
          'extra1', 'extra2', 'range', 'time')
BINARY = 'hits.bin'
TABLES = 'tables.json'

PIERCED = (0, 4, 5, 6)
RICOCHETS = (1, 2)
NOT_PIERCED = 3
# The game's crit mask (crits_mask_parser): devices critical bits 0-11, destroyed 12-23, crew 24-31.
DEVICES = ('engine', 'ammoBay', 'fuelTank', 'radio', 'track', 'gun', 'turretRotator', 'surveyingDevice',
           'STUN_PLACEHOLDER', 'wheel')
CREW = ('commander', 'driver', 'radioman', 'gunner', 'loader')
STUN = 256
ALIASES = {'chassis':'track'}
CRIT_STATES = ('critical', 'destroyed', 'injured', 'damaged')

# flags
F_MASK = 1          # the game's own crit mask of the hit (the own vehicle's hit indicator)
F_SHOT_FLAGS = 2    # the own shot's result flags (a category: chassis, gun, some device)
F_COUNT = 4         # a crit count of the battle feedback only
F_FIRE = 8          # a fire it started
F_AMMO_BAY = 16     # the ammo-bay effect
F_TIME_ONLY = 32    # an item tied by time only (tracks and wheels from the public state)
F_SHELL_EXACT = 64  # the fired shell is known (one candidate matched by the effects index); else the candidates
F_WEAK = 128        # an item tied to the nearest of several hits
# source: the low two bits; bit 2 KILLED; the other bits are reserved (0)
OWN_VEHICLE, OWN_SHOT, OTHERS, UNKNOWN = 0, 1, 2, 3
KILLED = 4          # this hit destroyed its target (it dealt only the HP left, so its damage reads low)
NONE = 255
try: TEXT = (str, unicode)   # Python 2.7: JSON text is unicode
except NameError: TEXT = (str,)

SHELL_FIELDS = ('name', 'gun', 'kind', 'caliber', 'alpha', 'alphaFar', 'penetration100', 'penetration500', 'deviceDamage',
                'spallDamage', 'spallRadius', 'spallAbsorption', 'explosionRadius', 'maxDamage', 'normalization',
                'ricochetCos', 'mechanics', 'effectsIndex', 'gunInstallation', 'typeIndex', 'speed')


def number(value):
    return float(value) if isinstance(value, numbers.Real) and not isinstance(value, bool) else None


def clamp(value, low, high):
    return max(low, min(high, int(round(value))))


def sign(value):
    return -1.0 if value < 0 else 1.0


def octa_encode(direction):
    """A direction as two int16 (octahedral mapping): under 0.01 degree off."""
    x, y, z = [float(c) for c in direction]
    s = abs(x) + abs(y) + abs(z)
    if s <= 0: return 0, 0
    x, y, z = x / s, y / s, z / s
    if z < 0: x, y = (1.0 - abs(y)) * sign(x), (1.0 - abs(x)) * sign(y)
    return clamp(x * 32767, -32767, 32767), clamp(y * 32767, -32767, 32767)


def octa_decode(u, v):
    x, y = u / 32767.0, v / 32767.0
    z = 1.0 - abs(x) - abs(y)
    if z < 0: x, y = (1.0 - abs(y)) * sign(x), (1.0 - abs(x)) * sign(y)
    n = math.sqrt(x * x + y * y + z * z) or 1.0
    return [x / n, y / n, z / n]


def pack(fields):
    return RECORD.pack(*[fields[name] for name in FIELDS])


def unpack(data, offset=0):
    """One record as a dict of FIELDS plus the decoded point (m) and direction."""
    record = dict(zip(FIELDS, RECORD.unpack_from(data, offset)))
    record['point'] = [record['x'] / 100.0, record['y'] / 100.0, record['z'] / 100.0]
    record['direction'] = octa_decode(record['u'], record['v'])
    record['effect'] = record['outcome'] & 15
    record['points'] = record['outcome'] >> 4
    return record


def key(fields):
    """A record's identity inside the archive: battle, target configuration, time and point, damage."""
    return (fields['battle'], fields['config'], fields['time'], fields['x'], fields['y'], fields['z'], fields['damage'])


def read_records(path):
    """Every whole record of a hits.bin, as unpack gives them."""
    with open(path, 'rb') as stream:
        data = stream.read()
    if len(data) < HEADER.size: return []
    magic, version, size = HEADER.unpack_from(data, 0)
    if magic != MAGIC or version != FORMAT or size != RECORD.size: raise ValueError('Not a hit archive of format %d' % FORMAT)
    count = (len(data) - HEADER.size) // RECORD.size
    return [unpack(data, HEADER.size + i * RECORD.size) for i in range(count)]


def crit_items(crits):
    return [i for i in (crits or {}).get('items') or () if isinstance(i, dict)
            and (i.get('kind') in ('fire', 'ammoBay') or (i.get('kind') in ('device', 'crew') and i.get('state') in CRIT_STATES))]


def last_point(hit):
    points = [p for p in hit.get('points') or () if isinstance(p, dict)]
    return points[-1] if points else None


def shell_kind(hit, point):
    kind = point.get('shellKind') if point else None
    if kind: return kind
    shells = hit.get('shellCandidates') or ()
    kinds = set(s.get('kind') for s in shells if isinstance(s, dict))
    return kinds.pop() if len(kinds) == 1 else None


def selected(hit):
    """True when the hit is one the archive keeps (module docstring)."""
    point = last_point(hit)
    if point is None: return False
    effect = point.get('effect')
    if effect in RICOCHETS: return False
    if effect in PIERCED: return True
    crits = hit.get('crits') or {}
    if crit_items(crits) or crits.get('code') in (5, 6) or int(crits.get('mask') or 0) & ~STUN: return True
    return effect == NOT_PIERCED and shell_kind(hit, point) == 'HIGH_EXPLOSIVE'


def descriptor_of(hit):
    """The target's compact descriptor and type name: the hit's target block, else its replay scene's."""
    target = hit.get('target') or {}
    scene = (hit.get('replayScene') or {}).get('target') or {}
    descr = target.get('compactDescriptor') or scene.get('compactDescriptor')
    if not descr and isinstance(target.get('vehicleRef'), TEXT) and ':' in target['vehicleRef']:
        descr = target['vehicleRef'].split(':')[0]
    return (str(descr) if descr else None), (target.get('type') or scene.get('type'))


def shell_entry(hit, point):
    """The side table's shell: the fired one when one candidate matched the hit's effects index, else the candidates."""
    shells = [s for s in hit.get('shellCandidates') or () if isinstance(s, dict)]
    exact = hit.get('shellStatus') == 'matched' and len(shells) == 1
    entry = {'exact':exact, 'shells':[dict((k, s[k]) for k in SHELL_FIELDS if k in s) for s in shells]}
    if not shells: entry.update({'kind':point.get('shellKind'), 'caliber':point.get('caliber')})
    return entry


def crit_fields(crits):
    """(mask, flags without the shell's, module names) of a hit's crit ties."""
    crits = crits or {}
    mask = int(crits.get('mask') or 0) & ~STUN if crits.get('mask') is not None else 0
    flags = F_MASK if crits.get('mask') is not None else 0
    if crits.get('flags'): flags |= F_SHOT_FLAGS
    if crits.get('count'): flags |= F_COUNT
    names = []
    for item in crit_items(crits):
        kind, kind_type, state = item.get('kind'), ALIASES.get(item.get('type'), item.get('type')), item.get('state')
        if kind == 'fire': flags |= F_FIRE
        elif kind == 'ammoBay': flags |= F_AMMO_BAY
        elif kind_type in CREW: mask |= 1 << (24 + CREW.index(kind_type))
        elif kind_type in DEVICES: mask |= 1 << (DEVICES.index(kind_type) + (12 if state == 'destroyed' else 0))
        if item.get('tie') == 'time-only': flags |= F_TIME_ONLY
        if item.get('tie') in ('nearest', 'shared'): flags |= F_WEAK
        if kind in ('device', 'crew') and item.get('extra') and str(item['extra']) not in names: names.append(str(item['extra']))
    return mask & 0xFFFFFFFF, flags, sorted(names)


def killing_hits(battle):
    """Indexes into battle['hits'] of the hits that destroyed their target: the target's HP followed from its roster
    maximum through its damaging hits and the damage log's other episodes (a ram's or fire's healthAfter re-anchors it);
    the hit after which it reaches 0. A respawn mode's next life starts from the maximum again."""
    maximum = {}
    for row in battle.get('roster') or ():
        if isinstance(row, dict) and number(row.get('maxHealth')) and row.get('id') not in maximum:
            maximum[row.get('id')] = number(row['maxHealth'])
    timeline = {}
    for i, hit in enumerate(battle.get('hits') or ()):
        if not isinstance(hit, dict): continue
        when, damage = number(hit.get('gameTime')), number(hit.get('damage'))
        if when is not None and damage: timeline.setdefault(hit.get('targetId'), []).append((when, 0, i, damage, None))
    for event in battle.get('damageEvents') or ():
        if not isinstance(event, dict): continue
        when = number(event.get('end')) if number(event.get('end')) is not None else number(event.get('gameTime'))
        if when is not None:
            timeline.setdefault(event.get('targetId'), []).append(
                (when, 1, None, number(event.get('damage')) or 0, number(event.get('healthAfter'))))
    killed = set()
    for target, items in timeline.items():
        top = maximum.get(target)
        if top is None: continue
        hp = top
        for when, kind, index, damage, after in sorted(items, key=lambda r: (r[0], r[1])):
            hp = after if after is not None else hp - damage
            if hp <= 0:
                if index is not None: killed.add(index)
                hp = top
    return killed


class Archive(object):
    """The archive in `folder`. Raises ValueError on load when its files do not agree (nothing is then written)."""

    def __init__(self, folder):
        self.folder = folder
        self.bin_path = os.path.join(folder, BINARY)
        self.tables_path = os.path.join(folder, TABLES)
        self.unsaved = 0
        self.load()

    def load(self):
        tables = None
        for path in (self.tables_path, self.tables_path + '.bak'):
            if os.path.isfile(path):
                with open(path, 'rb') as stream:
                    tables = json.loads(stream.read().decode('utf-8'))
                break
        if tables is None: tables = {'format':FORMAT, 'battles':[], 'configs':[], 'shells':[], 'extras':[]}
        if tables.get('format') != FORMAT: raise ValueError('Hit archive tables of format %r' % tables.get('format'))
        self.tables = tables
        self.battle_ids = set(b.get('id') for b in tables['battles'])
        self.arenas = set(b.get('arena') for b in tables['battles'] if b.get('arena') is not None)
        self.config_index = dict((c['descriptor'], i) for i, c in enumerate(tables['configs']))
        self.shell_index = dict((json.dumps(s, sort_keys=True), i) for i, s in enumerate(tables['shells']))
        self.extra_index = dict((name, i) for i, name in enumerate(tables['extras']))
        self.records = sum(int(b.get('count') or 0) for b in tables['battles'])
        if not os.path.isfile(self.bin_path):
            if self.records: raise ValueError('Hit archive records missing: %s' % self.bin_path)
            return
        size = os.path.getsize(self.bin_path)
        if size:
            with open(self.bin_path, 'rb') as stream:
                head = stream.read(HEADER.size)
            if len(head) < HEADER.size or HEADER.unpack(head) != (MAGIC, FORMAT, RECORD.size):
                raise ValueError('Not a hit archive of format %d: %s' % (FORMAT, self.bin_path))
        whole = max(0, size - HEADER.size) // RECORD.size
        if whole < self.records: raise ValueError('Hit archive holds %d records, its tables %d' % (whole, self.records))
        wanted = HEADER.size + self.records * RECORD.size
        if size > wanted:   # the tail of an append whose tables were never written: that battle comes again
            with open(self.bin_path, 'r+b') as stream:
                stream.truncate(wanted)
        self.cut = size - wanted if size > wanted else 0

    def has(self, battle_id):
        return battle_id in self.battle_ids

    def index(self, table, lookup, name, value):
        found = lookup.get(name)
        if found is None:
            if len(self.tables[table]) >= 65535: raise ValueError('Hit archive table %s is full' % table)
            found = lookup[name] = len(self.tables[table])
            self.tables[table].append(value)
        return found

    def extra(self, name):
        if name not in self.extra_index and len(self.tables['extras']) >= NONE: return NONE
        return self.index('extras', self.extra_index, name, name)

    def add_battle(self, battle):
        """Append the battle's kept hits (published form). Returns (records added, counts of the hits left out); an
        archived battle id or arena adds nothing. The tables are written by save()."""
        battle_id = battle.get('id')
        if not battle_id: raise ValueError('A battle without an id')
        if battle_id in self.battle_ids: return 0, {'archived':1}
        arena = battle.get('arenaId')
        hits = list(battle.get('hits') or ())
        times = [number(h.get('gameTime')) for h in hits if isinstance(h, dict)]
        times = [t for t in times if t is not None]
        start = min(times) if times else 0.0
        entry = {'id':battle_id, 'arena':arena, 'client':battle.get('clientVersion'), 'startedAt':battle.get('startedAt'),
                 'mode':battle.get('mode'), 'source':battle.get('source') or 'live', 'player':battle.get('playerVehicleId'),
                 't0':start, 'first':self.records, 'count':0}
        skipped, rows, seen = {}, [], set()

        def skip(reason):
            skipped[reason] = skipped.get(reason, 0) + 1

        if arena is not None and arena in self.arenas:
            entry['sameArena'] = True
            hits = []
        battle_index = len(self.tables['battles'])
        if battle_index >= 65535: raise ValueError('Hit archive battle table is full')
        player = battle.get('playerVehicleId')
        tables_before = dict((k, len(self.tables[k])) for k in ('configs', 'shells', 'extras'))
        killed = killing_hits(battle) if hits else set()
        for at, hit in enumerate(hits):
            if not isinstance(hit, dict): continue
            if not selected(hit):
                skip('notKept')
                continue
            point = last_point(hit)
            position, direction = point.get('position'), point.get('direction')
            if not (isinstance(position, list) and len(position) == 3 and isinstance(direction, list) and len(direction) == 3):
                skip('noPoint')
                continue
            descr, type_name = descriptor_of(hit)
            if not descr:
                skip('noDescriptor')
                continue
            config = self.index('configs', self.config_index, descr, {'descriptor':descr, 'type':type_name})
            shell = shell_entry(hit, point)
            shell_at = self.index('shells', self.shell_index, json.dumps(shell, sort_keys=True), shell)
            mask, flags, names = crit_fields(hit.get('crits'))
            if shell['exact']: flags |= F_SHELL_EXACT
            extras = [self.extra(n) for n in names[:2]] + [NONE, NONE]
            part = point.get('part')
            part = part if isinstance(part, numbers.Integral) and not isinstance(part, bool) and 0 <= part < NONE else NONE
            effect = point.get('effect')
            effect = effect if isinstance(effect, numbers.Integral) and 0 <= effect < 16 else 15
            count = len([p for p in hit.get('points') or () if isinstance(p, dict)])
            if player is None: source = UNKNOWN
            elif hit.get('targetId') == player: source = OWN_VEHICLE
            elif hit.get('attackerId') == player: source = OWN_SHOT
            else: source = OTHERS
            if at in killed: source |= KILLED
            when = number(hit.get('gameTime'))
            u, v = octa_encode(direction)
            fields = {'battle':battle_index, 'config':config, 'x':clamp(position[0] * 100, -32768, 32767),
                      'y':clamp(position[1] * 100, -32768, 32767), 'z':clamp(position[2] * 100, -32768, 32767),
                      'u':u, 'v':v, 'part':part, 'outcome':effect | (min(count, 15) << 4), 'shell':shell_at,
                      'damage':clamp(number(hit.get('damage')) or 0, 0, 65535), 'mask':mask, 'flags':flags, 'source':source,
                      'extra1':extras[0], 'extra2':extras[1],
                      'range':clamp((number(hit.get('rangeAtImpact')) or 0) * 10, 0, 65535),
                      'time':clamp(((when if when is not None else start) - start) * 10, 0, 65535)}
            identity = key(fields)
            if identity in seen:
                skip('duplicate')
                continue
            seen.add(identity)
            rows.append(pack(fields))
        try:
            if rows:
                new = not os.path.isfile(self.bin_path) or os.path.getsize(self.bin_path) == 0
                if not os.path.isdir(self.folder): os.makedirs(self.folder)
                with open(self.bin_path, 'ab') as stream:
                    if new: stream.write(HEADER.pack(MAGIC, FORMAT, RECORD.size))
                    stream.write(b''.join(rows))
                    stream.flush()
                    os.fsync(stream.fileno())
        except Exception:
            # Nothing of this battle stays in the tables: the next load cuts what reached the file.
            for name, length in tables_before.items(): del self.tables[name][length:]
            self.load_indexes()
            raise
        entry['count'] = len(rows)
        if skipped: entry['skipped'] = skipped
        self.tables['battles'].append(entry)
        self.battle_ids.add(battle_id)
        if arena is not None: self.arenas.add(arena)
        self.records += len(rows)
        self.unsaved += 1
        return len(rows), skipped

    def load_indexes(self):
        self.config_index = dict((c['descriptor'], i) for i, c in enumerate(self.tables['configs']))
        self.shell_index = dict((json.dumps(s, sort_keys=True), i) for i, s in enumerate(self.tables['shells']))
        self.extra_index = dict((name, i) for i, name in enumerate(self.tables['extras']))

    def save(self):
        """The tables, written whole: a temporary file, the old one kept as .bak until the new one stands."""
        if not os.path.isdir(self.folder): os.makedirs(self.folder)
        temporary, backup = self.tables_path + '.tmp', self.tables_path + '.bak'
        data = json.dumps(self.tables, separators=(',', ':'), sort_keys=True).encode('utf-8')
        with open(temporary, 'wb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        replace = getattr(os, 'replace', None)
        if replace is not None:
            replace(temporary, self.tables_path)
        else:
            if os.path.isfile(self.tables_path):
                if os.path.isfile(backup): os.remove(backup)
                os.rename(self.tables_path, backup)
            os.rename(temporary, self.tables_path)
            if os.path.isfile(backup): os.remove(backup)
        self.unsaved = 0
