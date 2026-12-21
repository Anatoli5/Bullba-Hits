# -*- coding: utf-8 -*-
"""The scene of a hit rebuilt from the replay: a second scene beside the in-game snapshot (11.11.2026).

The user (docs/PRODUCT.md «Лог боя из реплея, снимки и реконструкция»): every hit of a replay-made battle keeps the
recorder's snapshot as its main scene AND gets a scene rebuilt from the replay; both are kept and compared per hit, the
page switches between them. A hit the recorder never saw (the death camera) has no snapshot: the rebuilt scene is its
only one. The method is the one measured on 11.11 (outputs/replay-scene-recompute-2026-11-11.md):

- What needs no pose. DamageFromShotDecoder.parseHitPoint decodes the hit point's segment in the HIT PART'S OWN frame on
  the part's client bounding box (helpers_common.decodeSegment), collideHitPoint collides it with that one part's model
  (on a miss: the segment shifted by 1/256 of the box along -y, +y, -x, +x, -z, +z; the nearest-point fallback is not
  reproduced - never needed on 199 points). Point, direction, plate, incidence and nominal armour come from the raw
  segment, the part's model and its box alone.
- The box (model_assembler.setupCollisions: hitTester.bbox = collisions.getBoundingBox(part)) is the collision
  component's, native; for 25 of 79 measured models it is NOT the box of the model's vertices (up to 0.81 m: a turret's
  lower y bound, a hull's upper one). Taken, in this order: the client's own value on the part's hit tester
  ('client', statics 'bounds'), a box the recorder wrote for the part ('record', partBounds), the box recovered exactly
  from the live record's decoded start/end of the same model in this battle (decodeSegment is linear in the box:
  'recovered', residual <= BOX_RESIDUAL), else the vertex box - then the part is marked approximate.
- The pose, at the moments the SERVER collided the shell (20.11, outputs/shot-reconstruction-2026-11-20.md; it was the
  moment the client draws until then): position and hull angles SERVER_POSE_DELAY before the hit packet, turret yaw and
  gun pitch SERVER_ANGLES_DELAY before it - measured on 6 036 hits of 276 replays: the server's stop lands on the contact
  and the tracer runs along the segment at these two moments, not at one (the client draws both ~0.2 s back, so its
  turret lags the server's by ~0.1 s). Position and hull yaw/pitch/roll linear between the packets, world = T(pos)
  Ry(yaw) Rx(pitch) Rz(roll); turret yaw and gun pitch linear between the gunAnglesPacked samples (yaw 2pi k/1024 - pi
  in steps of 0.35 degrees, pitch on 63 steps of the gun's absolute limits), for the own vehicle too; its turret_yaw /
  gun_pitch floats only where it has no packed angles. The hull sits at rest on the chassis: the replay has no
  suspension tilt. Parts stacked as the client does: hull T(hullPosition), turret hull T(turretPosition)
  Rx(turretPitch) Ry(yaw), gun turret T(gunPosition) Rx(pitch).
- The contact (20.11): the server sends each segment ending CONTACT_PAST metres past its own contact (81 366 contacts:
  end - contact 0.507 m median, 0.495-0.518 p10-p90, the 1 % push included). The client re-collides the segment with
  ITS model, which is not the server's (collisionModelServer is another file): where its contact is more than
  CONTACT_TOLERANCE from the server's, the point is re-read at the server's contact (contact 'server': the client model
  has armour there) or, failing that, on the plate the tracer's line meets in the server's pose (contact 'tracer': an
  estimate, said so); 'segment' where the two agree (90 % of contacts).
- The vehicle at the hit (20.11): the descriptor of the target's life at that moment - Steel Hunter and Onslaught change
  a vehicle's descriptor within one life (hull and turret upgrades); a hit with a snapshot takes the snapshot's own
  descriptor (the client's at the hit: stores written before the lives kept such changes have only the last one).
- Wheels and armoured prefabs (12.11), as the snapshot carries them: a wheel part -k at its rest place with its
  procedural body, a prefab at its default layer on its parent (statics 'wheels', 'prefabs': exporter.scene_extras).
- The range: the two vehicles' packet positions at the target's drawn moment (none when the shooter is not in view, as
  live; each at its own drawn moment was measured no closer to the snapshot's range).

The block is the hit's SECOND_SCENE ('replayScene'): the snapshot's field names (target: type, compactDescriptor,
worldTransform, parts with transform, resource, modelKey, armor; points with start, end, position, direction, normal,
status; rangeAtImpact, attackerPositionAtImpact) plus its own: how it was made and where it is weaker ('limits'), each
point's material, nominal armour, incidence and box source, and, where the hit has a snapshot, 'comparison' with it.

Pure: no game module, no file. The client's Python 2.7 and CPython 3. Inputs come through a `source` object
(Exporter.scene_source in the game; a fixture table in the tests): statics(compact descriptor) and model(resource).
Tracks collects the replay's poses inside replay_records.Converter (poses=True) into one in-memory 'poses' record.
"""
from __future__ import absolute_import, division
import array
import base64
import bisect
import json
import math

FORMAT = 3
# The pose of a hit: the moments the SERVER collided the shell (20.11, outputs/shot-reconstruction-2026-11-20.md; WoT-Base
# KNOWLEDGE-client). Scanned 0..0.5 s on 6 036 hits of 276 replays: |contact - server stop| is least with the position
# packets 0.2 s before the hit packet (0.12 m median, 0.90 at 0 s) for every flight time - the moment belongs to the hit
# packet, not to the shot -, and the tracer runs along the segment with the turret and gun angles 0.1 s before it (turret
# and gun hits: 0.45 degrees median against 0.97 at 0.2 s; turning turrets 0.67 against 3.28). Until 20.11 the pose was
# the client's DRAWN moment (12.11: two packet intervals back for all four): that matches the recorder's snapshot, and
# the snapshot's turret lags the server's.
SERVER_POSE_DELAY = 0.2
SERVER_ANGLES_DELAY = 0.1
# The segment's end lies CONTACT_PAST (+ the decoder's 1 % push) past the server's contact; a client contact further than
# CONTACT_TOLERANCE from it is not the server's; the server's contact is looked for on the client model within
# CONTACT_PROBE of it along the segment.
CONTACT_PAST = 0.5
CONTACT_TOLERANCE = 0.02
CONTACT_PROBE = 0.03
# The tracer's line is cast from this far before the server's stop to this far past it; the plate it meets stands for the
# server's contact only within LINE_REACH of it (in the vehicle's frame). Measured on the 305 contacts of 276 replays the
# client model has no armour at (outputs/shot-reconstruction-2026-11-20.md): within 0.15 m the reading agreed with the
# server's outcome more often than the game's own point (contradictions 6 -> 4 of 106), farther less often (7 -> 15 of 199)
# - the server pose stands 0.12 m (median) from the server's stop, so a plate farther off is another plate.
LINE_BEFORE = 8.0
LINE_AFTER = 3.0
LINE_REACH = 0.15
# Two angle samples further apart than this are not interpolated (the earlier one holds).
ANGLE_GAP = 0.5
# Two packets further apart than this are not interpolated; a pose further than this from any packet is not taken.
PACKET_GAP = 0.5
# A shot's stop (Avatar.stopTracer) belongs to a hit of the same shooter within this many seconds.
STOP_WINDOW = 0.15
# A recovered box must reproduce every live start/end of its model within this (m); the measured fit was 7.6e-7.
BOX_RESIDUAL = 1e-5
# collideHitPoint's retries: the segment shifted by 1/256 of the box along these axes (client order).
NUDGES = ((1, -1), (1, 1), (0, -1), (0, 1), (2, -1), (2, 1))
YAW_STEP = 360.0 / 1024.0
# The scene's own words for what the replay cannot give (the block says it rather than hiding it).
# The hull's tilt (12.11, docs/KNOWLEDGE.md 18): the replay's orientation is the chassis's (the hull's for a
# hydropneumatic vehicle); the game sets the chassis on the map's terrain and sways the hull on it after shots and hits
# (a native SwingingAnimator) - neither the terrain nor the sway is in the replay.
LIMIT_HULL = 'hull at rest on the chassis, both at the replay\'s orientation: the game\'s placing on the terrain and the hull\'s sway after shots are not in the replay'
LIMIT_PACKED = ('turret yaw and gun pitch from the packed angles (steps of %.2f and %.2f degrees), interpolated to '
                '%.2f s before the hit, the server\'s moment')
LIMIT_OWN = 'turret yaw and gun pitch from the own vehicle\'s recorded angles (no packed angles), %.2f s before the hit'
LIMIT_TRACER = 'contact estimated: the client model has no armour where the server hit; the plate the tracer\'s line meets'
LIMIT_BOX = 'part %s: the client box is unknown, the box of the model vertices is taken - its points are approximate'
LIMIT_EXTRAS = 'wheels and armoured prefabs left out: the vehicle XML was not read (%s)'
LIMIT_PREFAB = 'prefab %s at its default position: the replay has no state of it'
STATIC_PARTS = 4
# cgf_network.C_INVALID_NETWORK_OBJECT_ID as the replay carries it: every contact on a static part or a wheel has 0
# (measured on the 2 625 contacts of the 33 battles of 11.11).
INVALID_NETWORK_ID = 0
WHEEL_SIDES = 16


def wheel_document(wheel, material):
    """A wheel's procedural collision body as a model file's value - the very prism the page builds
    (ArmorInspectorData.wheelModel, exporter.wheel_shapes): `sides` faces with their corners on `radius`, one of them on
    +y, `width` along the axle (x), centred on the part's frame, outward winding."""
    r, h, n = float(wheel['radius']), float(wheel['width']) / 2.0, int(round(float(wheel.get('sides') or WHEEL_SIDES)))
    vertices, indices = [], []
    for side in (-h, h):
        for k in range(n):
            a = 2.0 * math.pi * k / n
            vertices.append([side, r * math.cos(a), r * math.sin(a)])
    for k in range(n):
        b = (k + 1) % n
        indices.extend((k, n + b, n + k, k, b, n + b))
    for k in range(1, n - 1):
        indices.extend((n, n + k, n + k + 1, 0, k + 1, k))
    return {'groups':[{'material':material, 'vertices':vertices, 'indices':indices}]}


def wheel_model(spec):
    """(Model, box) of a wheel part, or (None, None): the box is the client's for that collision - [-w/2, -r, -r] to
    [w/2, r, r] (the partBounds the recorder wrote on 1 081 wheel contacts, 7 types)."""
    wheel, material = spec.get('wheel'), spec.get('material')
    try:
        r, h = float(wheel['radius']), float(wheel['width']) / 2.0
        if not (r > 0 and h > 0 and material): return None, None
        return Model(wheel_document(wheel, material), None), ([-h, -r, -r], [h, r, r])
    except (TypeError, KeyError, ValueError):
        return None, None


# ---- the replay's poses, collected while the replay is converted -----------------------------------------------------
class Tracks(object):
    """Per vehicle: position packets (time, x, y, z, yaw, pitch, roll), gunAnglesPacked (time, code), the own turret
    yaw / gun pitch floats, the publicInfo compact descriptor. Kept in arrays of 32-bit floats - the packets' own width
    (clock, position and angles are float32 in 0x0a): 28 bytes a packet, 1.7 MB for the 60 000 packets of a 15-minute
    battle."""

    def __init__(self):
        self.times, self.values = {}, {}
        self.gun_times, self.gun_codes = {}, {}
        self.own = {'yaw':(array.array('f'), array.array('f')), 'pitch':(array.array('f'), array.array('f'))}
        self.compact = {}
        self.lives = {}

    def position(self, vid, t, pos, yaw, pitch, roll):
        if vid not in self.times:
            self.times[vid], self.values[vid] = array.array('f'), array.array('f')
        self.times[vid].append(t)
        self.values[vid].extend((pos[0], pos[1], pos[2], yaw, pitch, roll))

    def gun(self, vid, t, code):
        if code is None: return
        if vid not in self.gun_times:
            self.gun_times[vid], self.gun_codes[vid] = array.array('f'), array.array('l')
        self.gun_times[vid].append(t)
        self.gun_codes[vid].append(int(code))

    def own_angle(self, which, t, value):
        times, values = self.own[which]
        times.append(t)
        values.append(value)

    def public(self, vid, compact, t=None, vehicle=None, listed=False):
        """A vehicle's descriptor at replay clock t: the entity's publicInfo (listed=False) or the arena list's vehiclesInfo
        row (listed=True); `vehicle` its (nation, type id) when known. A respawn mode (Fort Rush, like Frontline) brings a
        player back in ANOTHER vehicle under the same vehicle id (BACKLOG 97, measured 13.11: 11 ids of one battle), so
        each id keeps its lives, (t, descriptor) at each change of vehicle. The arena list changes at the respawn (the
        vehicle is in the battle from then on); the entity comes only when it enters the area of interest, maybe a minute
        later (measured: 1820451 listed as the Centurion at 290.7 s, firing at 319 s, created at 350.9 s) - so a life starts
        at the first of the two, and the entity's descriptor, when it comes, replaces the list's for that life (the
        publicInfo one wins, as measured)."""
        text = compact_text(compact) if compact else None
        if not text: return
        if not listed: self.compact[vid] = text
        lives = self.lives.setdefault(vid, [])
        same = lives and (lives[-1][2] == vehicle if vehicle is not None and lives[-1][2] is not None else lives[-1][1] == text)
        if not same: lives.append([float(t or 0.0), text, vehicle, not listed])
        elif not listed:
            # The same vehicle with another entity descriptor (20.11): Steel Hunter and Onslaught upgrade the hull, turret or
            # gun within one life - kept from its moment, so a hit takes the vehicle as it was then (until 20.11 the last
            # descriptor overwrote the life's: 2 153 contacts decoded on another hull's box). The arena list's row is still
            # replaced by the entity's first descriptor (the publicInfo one wins).
            if lives[-1][3] and lives[-1][1] != text: lives.append([float(t or 0.0), text, vehicle, True])
            else: lives[-1][1], lives[-1][3] = text, True

    def record(self, player, server_start, info=None):
        """The one 'poses' record of a battle (in memory only: its arrays are not JSON). `info` the vehiclesInfo list:
        a vehicle never created keeps its compact descriptor from there (the publicInfo one wins, as measured)."""
        compact = dict(self.compact)
        for row in info or ():
            try:
                vid = int(row.get('vehicleID'))
                if vid not in compact and row.get('compDescr'): compact[vid] = compact_text(row['compDescr'])
            except Exception:
                continue
        return {'type':'poses', 'format':FORMAT, 'playerVehicleId':player, 'serverTimeAtStart':server_start,
                'positions':dict((k, (self.times[k], self.values[k])) for k in self.times),
                'guns':dict((k, (self.gun_times[k], self.gun_codes[k])) for k in self.gun_times),
                'ownYaw':self.own['yaw'], 'ownPitch':self.own['pitch'], 'compact':compact,
                'lives':dict((k, [(when, text) for when, text, _, _ in v]) for k, v in self.lives.items())}


def lives_of(poses, vid):
    """[(replay clock, descriptor text)] of a vehicle id: its lives (Tracks.public), else its one descriptor (a store written
    before 13.11, or a vehicle never created: from vehiclesInfo)."""
    lives = (poses.get('lives') or {}).get(vid)
    if lives: return lives
    compact = (poses.get('compact') or {}).get(vid)
    return [(0.0, compact)] if compact else []


def compact_at(poses, vid, t):
    """The descriptor of the vehicle the id was at replay clock t: the life begun last at or before t (a moment before
    the first one: the first life)."""
    lives = lives_of(poses, vid)
    if not lives: return None
    i = bisect.bisect_right([float(when) for when, _ in lives], float(t) + 1e-6)
    return lives[max(i - 1, 0)][1]


# The shooter's motion around his shot from the replay (BACKLOG 138, 03.12.2026): the fields of the recorder's sampler
# (motion.FIELDS) so the page reads one shape; MOTION_BEFORE / MOTION_AFTER seconds of the replay's packets around the hit.
MOTION_FIELDS = ['gameTime', 'x', 'y', 'z', 'speed', 'hullYawRate', 'hullYaw', 'turretYaw', 'gunPitch']
MOTION_BEFORE = 4.0
MOTION_AFTER = 0.5
MOTION_FROM = 'replay'


def motion_of(poses, vid, t, limits):
    """The vehicle's motion around replay clock t in the recorder's shape ({'fields', 'samples', 'from'}), or None: one sample
    per position packet (0x0a: the SERVER's place and hull yaw, ~10 a second) from t - MOTION_BEFORE to t + MOTION_AFTER;
    speed and hull yaw rate the differences to the packet before (the recorder's are the client's instantaneous ones);
    turret yaw and gun pitch the packed angles (gunAnglesPacked on `limits`, the gun's absolute pitch limits) at the
    packet's time, the own vehicle's floats where it has no packed angles; gameTime on the server clock. A sample without
    angles is left out (nothing is defaulted), as the recorder leaves out a vehicle that does not answer."""
    start = poses.get('serverTimeAtStart')
    track = (poses.get('positions') or {}).get(vid)
    if start is None or not track or not len(track[0]): return None
    times, values = track
    lo = bisect.bisect_left(times, t - MOTION_BEFORE)
    hi = bisect.bisect_right(times, t + MOTION_AFTER)
    if hi <= lo: return None
    guns = (poses.get('guns') or {}).get(vid)
    own = vid == poses.get('playerVehicleId')
    samples = []
    for k in range(max(lo, 1), hi):
        tk = float(times[k])
        row = [float(values[k * 6 + j]) for j in range(6)]
        angles = None
        if guns and len(guns[0]) and limits:
            i = bisect.bisect_right(guns[0], tk + 1e-6)
            if i:
                near = guns[0][max(0, i - 1):i + 1]
                decoded = [packed_angles(int(code), limits) for code in guns[1][max(0, i - 1):i + 1]]
                y, p = sample_at(near, [a[0] for a in decoded], tk, True), sample_at(near, [a[1] for a in decoded], tk)
                if y is not None and p is not None: angles = (y[0], p[0])
        if angles is None and own and len(poses['ownYaw'][0]) and len(poses['ownPitch'][0]):
            y = sample_at(poses['ownYaw'][0], poses['ownYaw'][1], tk, True)
            p = sample_at(poses['ownPitch'][0], poses['ownPitch'][1], tk)
            if y is not None and p is not None: angles = (y[0], p[0])
        if angles is None: continue
        tp = float(times[k - 1])
        before = [float(values[(k - 1) * 6 + j]) for j in range(6)]
        dt = tk - tp
        if not dt > 0: continue
        speed = length(sub(row[:3], before[:3])) / dt
        samples.append([round(float(start) + tk, 3), round(row[0], 2), round(row[1], 2), round(row[2], 2), round(speed, 3),
                        round(wrap(row[3] - before[3]) / dt, 4), round(wrap(row[3]), 4), round(wrap(angles[0]), 4),
                        round(angles[1], 4)])
    if not samples: return None
    return {'fields':list(MOTION_FIELDS), 'samples':samples, 'from':MOTION_FROM}


def snapshot_compact(hit):
    """The target's compact descriptor in the hit's snapshot (the client's at the hit), or None: its compactDescriptor, or
    the configuration in front of its vehicleRef (records.config_key: '<descriptor>[#mode]:<hash>')."""
    target = hit.get('target')
    if not isinstance(target, dict): return None
    value = target.get('compactDescriptor')
    if not value:
        ref = target.get('vehicleRef')
        value = ref.split(':')[0].split('#')[0] if isinstance(ref, (str, type(u''))) and ':' in ref else None
    return str(value) if value else None


def flight_time(origin, velocity, gravity, stop):
    """The flight time at which the tracer's parabola X(t) = origin + velocity t - (0, gravity t^2 / 2, 0) comes closest to
    the server's stop (Newton from the straight-line guess, as viewer.js shellPath), or None."""
    vv = dot(velocity, velocity)
    if not vv > 1e-9: return None
    t = max(0.0, dot(sub(stop, origin), velocity) / vv)
    for _ in range(30):
        x = [origin[0] + velocity[0] * t, origin[1] + velocity[1] * t - 0.5 * gravity * t * t, origin[2] + velocity[2] * t]
        w = [velocity[0], velocity[1] - gravity * t, velocity[2]]
        r = sub(x, stop)
        df = dot(w, w) - r[1] * gravity
        if not abs(df) > 1e-12: break
        dt = -dot(r, w) / df
        t = max(0.0, t + dt)
        if abs(dt) < 1e-10: break
    return t


def compact_text(value):
    """A compact descriptor as the records keep it: base64 text (exporter.vehicle_descr's input)."""
    if isinstance(value, bytearray): value = bytes(value)
    if not isinstance(value, bytes):
        try: value = value.encode('latin-1')
        except Exception: return None
    return base64.b64encode(value).decode('ascii')


# ---- small linear algebra: column-major 4x4 as the records and three.js ------------------------------------------------
def mm(a, b):
    out = [0.0] * 16
    for c in range(4):
        for r in range(4):
            out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]
    return out


def T(x, y, z):
    return [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, float(x), float(y), float(z), 1.0]


def RX(a):
    c, s = math.cos(a), math.sin(a)
    return [1.0, 0.0, 0.0, 0.0, 0.0, c, s, 0.0, 0.0, -s, c, 0.0, 0.0, 0.0, 0.0, 1.0]


def RY(a):
    c, s = math.cos(a), math.sin(a)
    return [c, 0.0, -s, 0.0, 0.0, 1.0, 0.0, 0.0, s, 0.0, c, 0.0, 0.0, 0.0, 0.0, 1.0]


def RZ(a):
    c, s = math.cos(a), math.sin(a)
    return [c, s, 0.0, 0.0, -s, c, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0]


def rigid_inverse(m):
    o = [0.0] * 15 + [1.0]
    for r in range(3):
        for c in range(3): o[c * 4 + r] = m[r * 4 + c]
    for r in range(3): o[12 + r] = -(m[r * 4] * m[12] + m[r * 4 + 1] * m[13] + m[r * 4 + 2] * m[14])
    return o


def apply(m, p):
    return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
            m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]


def rotation_angle(a, b):
    """Degrees of the rotation between two rigid matrices."""
    r = mm(rigid_inverse(a), b)
    # atan2 of the axis part and the trace part: well conditioned for small angles (acos of the trace is not - a
    # 1e-6 rounding of the matrices moved a 0.25-degree angle by 0.002 degrees).
    s = math.sqrt((r[6] - r[9]) ** 2 + (r[8] - r[2]) ** 2 + (r[1] - r[4]) ** 2) / 2.0
    return math.degrees(math.atan2(s, (r[0] + r[5] + r[10] - 1.0) / 2.0))


def sub(a, b): return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def length(a): return math.sqrt(dot(a, a))


def unit(a):
    n = length(a)
    return [a[0] / n, a[1] / n, a[2] / n]


def angle(a, b):
    return math.degrees(math.acos(max(-1.0, min(1.0, dot(unit(a), unit(b))))))


def wrap(a):
    while a > math.pi: a -= 2.0 * math.pi
    while a < -math.pi: a += 2.0 * math.pi
    return a


def rounded(values, digits=6):
    return [round(float(v), digits) for v in values]


# ---- the replay's tracks at a moment -----------------------------------------------------------------------------------
def pose_at(track, t):
    """(row [x, y, z, yaw, pitch, roll], gap): linear between the two packets around t (angles the short way); the
    nearer packet and its distance in time when t is outside the track or the two packets are PACKET_GAP apart."""
    if not track: return None, None
    times, values = track
    n = len(times)
    if not n: return None, None
    i = bisect.bisect_right(times, t)
    row = lambda k: [float(values[k * 6 + j]) for j in range(6)]
    if i == 0: return row(0), float(times[0]) - t
    if i == n: return row(n - 1), t - float(times[n - 1])
    ta, tb = float(times[i - 1]), float(times[i])
    if tb - ta > PACKET_GAP: return row(i - 1), t - ta
    f = (t - ta) / (tb - ta) if tb > ta else 0.0
    a, b = row(i - 1), row(i)
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f,
            a[3] + wrap(b[3] - a[3]) * f, a[4] + wrap(b[4] - a[4]) * f, a[5] + wrap(b[5] - a[5]) * f], 0.0


def last_at(track, t):
    """(time, value) of the last sample at or before t, or None."""
    if not track: return None
    times, values = track
    i = bisect.bisect_right(times, t + 1e-6)
    return (float(times[i - 1]), values[i - 1]) if i else None


def sample_at(times, values, t, angle=False):
    """(value, time of the earlier sample) linear between the two samples around t (an angle the short way); the earlier
    sample alone when they are ANGLE_GAP apart or t is after the last; None before the first."""
    i = bisect.bisect_right(times, t + 1e-6)
    if not i: return None
    a, ta = float(values[i - 1]), float(times[i - 1])
    if i == len(times): return a, ta
    tb = float(times[i])
    if tb - ta > ANGLE_GAP or not tb > ta: return a, ta
    d = float(values[i]) - a
    if angle: d = wrap(d)
    return a + d * min(1.0, max(0.0, (t - ta) / (tb - ta))), ta


def world_of(row):
    return mm(mm(mm(T(row[0], row[1], row[2]), RY(row[3])), RX(row[4])), RZ(row[5]))


def packed_angles(code, limits):
    """Vehicle.gunAnglesPacked: yaw = 2pi k/1024 - pi (k = code >> 6, 10 bits), pitch on 63 steps of the gun's absolute
    limits (client sign, + down)."""
    yaw = 2.0 * math.pi * ((code >> 6) & 1023) / 1024.0 - math.pi
    return yaw, limits[0] + (code & 63) / 63.0 * (limits[1] - limits[0])


# ---- part models -------------------------------------------------------------------------------------------------------
class Model(object):
    """One part's collision model (a model file's value: groups of vertices, indices, material), in its own frame."""

    def __init__(self, document, key=None):
        self.key = key
        self.resource = document.get('resource')
        tris = []
        lo, hi = [float('inf')] * 3, [float('-inf')] * 3
        for group in document.get('groups') or ():
            vertices, indices, material = group['vertices'], group['indices'], group.get('material')
            for v in vertices:
                for i in range(3):
                    if v[i] < lo[i]: lo[i] = v[i]
                    if v[i] > hi[i]: hi[i] = v[i]
            for k in range(0, len(indices) - 2, 3):
                a, b, c = vertices[indices[k]], vertices[indices[k + 1]], vertices[indices[k + 2]]
                e1, e2 = sub(b, a), sub(c, a)
                n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
                ln = length(n)
                if not ln > 0: continue
                tris.append((a[0], a[1], a[2], e1[0], e1[1], e1[2], e2[0], e2[1], e2[2],
                             n[0] / ln, n[1] / ln, n[2] / ln, material))
        self.tris = tris
        self.vertex_box = (lo, hi)

    def collide(self, s, e):
        """collideLocal: the nearest triangle the segment s -> e meets, both sides: (distance along it, triangle)."""
        dx, dy, dz = e[0] - s[0], e[1] - s[1], e[2] - s[2]
        span = math.sqrt(dx * dx + dy * dy + dz * dz)
        if not span > 0: return None
        ux, uy, uz = dx / span, dy / span, dz / span
        sx, sy, sz = s
        best, found = span, None
        for tri in self.tris:
            ax, ay, az, e1x, e1y, e1z, e2x, e2y, e2z = tri[:9]
            px, py, pz = uy * e2z - uz * e2y, uz * e2x - ux * e2z, ux * e2y - uy * e2x
            det = e1x * px + e1y * py + e1z * pz
            if -1e-12 < det < 1e-12: continue
            inv = 1.0 / det
            tx, ty, tz = sx - ax, sy - ay, sz - az
            u = (tx * px + ty * py + tz * pz) * inv
            if u < 0.0 or u > 1.0: continue
            qx, qy, qz = ty * e1z - tz * e1y, tz * e1x - tx * e1z, tx * e1y - ty * e1x
            v = (ux * qx + uy * qy + uz * qz) * inv
            if v < 0.0 or u + v > 1.0: continue
            d = (e2x * qx + e2y * qy + e2z * qz) * inv
            if d < 0.0 or d > best: continue
            best, found = d, tri
        return None if found is None else (best, found)

    def material_at(self, p, gap=0.02):
        """The triangle under a point: nearest plane within `gap`, the point's projection inside it (1e-3 slack)."""
        found = None
        for tri in self.tris:
            ax, ay, az, e1x, e1y, e1z, e2x, e2y, e2z, nx, ny, nz = tri[:12]
            x = (p[0] - ax, p[1] - ay, p[2] - az)
            off = abs(x[0] * nx + x[1] * ny + x[2] * nz)
            if not off < gap: continue
            d11 = e1x * e1x + e1y * e1y + e1z * e1z
            d12 = e1x * e2x + e1y * e2y + e1z * e2z
            d22 = e2x * e2x + e2y * e2y + e2z * e2z
            det = d11 * d22 - d12 * d12
            if not det: continue
            p1 = x[0] * e1x + x[1] * e1y + x[2] * e1z
            p2 = x[0] * e2x + x[1] * e2y + x[2] * e2z
            u, v = (d22 * p1 - d12 * p2) / det, (d11 * p2 - d12 * p1) / det
            if u < -0.001 or v < -0.001 or u + v > 1.001: continue
            found, gap = tri, off
        return found


def decode_segment(segment, box):
    """helpers_common.decodeSegment on the part's box: start/end on its 1/255 grid, each pushed 1 % outwards."""
    lo, hi = box
    s, e = [], []
    for i in range(3):
        step = (hi[i] - lo[i]) / 255.0
        s.append(lo[i] + step * ((segment >> (16 + 8 * i)) & 255))
        e.append(lo[i] + step * ((segment >> (40 + 8 * i)) & 255))
    off = [(e[i] - s[i]) * 0.01 for i in range(3)]
    return [s[i] - off[i] for i in range(3)], [e[i] + off[i] for i in range(3)]


def collide_hit_point(model, box, s, e):
    """DamageFromShotDecoder.collideHitPoint in the part's own frame: (position, direction, triangle, how) or None."""
    hit, how = model.collide(s, e), 'direct'
    if hit is None:
        size = [(box[1][i] - box[0][i]) / 256.0 for i in range(3)]
        for axis, sign in NUDGES:
            shift = [0.0, 0.0, 0.0]
            shift[axis] = sign * size[axis]
            s2, e2 = [s[i] + shift[i] for i in range(3)], [e[i] + shift[i] for i in range(3)]
            hit = model.collide(s2, e2)
            if hit is not None:
                s, e, how = s2, e2, 'nudged'
                break
    if hit is None: return None
    direction = unit(sub(e, s))
    distance, tri = hit
    return [s[i] + direction[i] * distance for i in range(3)], direction, tri, how


def facing(tri, direction):
    """The plate's normal turned against the shell (the client's normal faces the shell: 241 of 241 measured)."""
    n = [tri[9], tri[10], tri[11]]
    return [-n[0], -n[1], -n[2]] if dot(n, direction) > 0 else n


def nominal(armor, material):
    entry = (armor or {}).get(material) if material is not None else None
    try: return float(entry['armor']) if entry is not None else None
    except (TypeError, KeyError, ValueError): return None


# ---- the client's part box ---------------------------------------------------------------------------------------------
def recover_boxes(live_hits):
    """{resource: (lo, hi, source, residual)} of every static part model the live hits decoded points on: the box the
    recorder wrote (partBounds), else the one the client's own start/end give (decodeSegment is linear in the box:
    start = lo + (hi - lo)/255 (qs - 0.01 (qe - qs)), end likewise with qe + 0.01 (qe - qs); least squares per axis, at
    least two grid values seen). An axis seen at one grid value only stays None."""
    observed, written = {}, {}
    for hit in live_hits or ():
        target = hit.get('target') if isinstance(hit, dict) else None
        if not isinstance(target, dict): continue
        resources = dict((p.get('id'), p.get('resource')) for p in target.get('parts') or () if isinstance(p, dict))
        for raw, point in zip(hit.get('rawHitPoints') or (), hit.get('points') or ()):
            if not isinstance(point, dict): continue
            part = point.get('part')
            resource = resources.get(part)
            if not (isinstance(part, int) and 0 <= part and resource): continue
            bounds = point.get('partBounds')
            if bounds and resource not in written: written[resource] = bounds
            if 'start' not in point or 'end' not in point: continue
            try: seg = int(raw['segment'])
            except (TypeError, KeyError, ValueError): continue
            rows = observed.setdefault(resource, ([], [], []))
            for i in range(3):
                qs, qe = (seg >> (16 + 8 * i)) & 255, (seg >> (40 + 8 * i)) & 255
                rows[i].append((qs - 0.01 * (qe - qs), float(point['start'][i])))
                rows[i].append((qe + 0.01 * (qe - qs), float(point['end'][i])))
    out = {}
    for resource, bounds in written.items():
        out[resource] = ([float(x) for x in bounds[0]], [float(x) for x in bounds[1]], 'record', 0.0)
    for resource, rows in observed.items():
        if resource in out: continue
        lo, hi, worst = [None] * 3, [None] * 3, 0.0
        for i, pts in enumerate(rows):
            xs = [p[0] for p in pts]
            n = len(pts)
            mx, my = sum(xs) / n, sum(p[1] for p in pts) / n
            sxx = sum((x - mx) ** 2 for x in xs)
            if sxx < 1e-9: continue
            slope = sum((x - mx) * (y - my) for x, y in pts) / sxx
            base = my - slope * mx
            residual = max(abs(base + slope * x - y) for x, y in pts)
            if residual > BOX_RESIDUAL: continue
            lo[i], hi[i], worst = base, base + 255.0 * slope, max(worst, residual)
        out[resource] = (lo, hi, 'recovered', worst)
    return out


def part_box(part, model, recovered):
    """(box, source): the client's (statics 'bounds'), the record's or the recovered one; a box recovered on some axes
    only takes the vertex box on the others ('recovered+vertices', approximate); else the vertex box ('vertices')."""
    bounds = part.get('bounds')
    if bounds: return ([float(x) for x in bounds[0]], [float(x) for x in bounds[1]]), 'client'
    known = recovered.get(part.get('resource'))
    vlo, vhi = model.vertex_box
    if known is not None:
        lo, hi, source = known[0], known[1], known[2]
        if None not in lo and None not in hi: return (list(lo), list(hi)), source
        if any(x is not None for x in lo):
            return ([vlo[i] if lo[i] is None else lo[i] for i in range(3)],
                    [vhi[i] if hi[i] is None else hi[i] for i in range(3)]), 'recovered+vertices'
    return (list(vlo), list(vhi)), 'vertices'


APPROXIMATE_BOXES = ('vertices', 'recovered+vertices')


# ---- one battle ----------------------------------------------------------------------------------------------------------
class Scenes(object):
    """The scenes of one replay-made battle: its poses record, the live battle (boxes) and a source of statics and
    models. scene(hit) -> the block, or (None, reason)."""

    def __init__(self, poses, live, source, shot_events=()):
        self.poses, self.source = poses, source
        self.player = poses.get('playerVehicleId')
        self.start = poses.get('serverTimeAtStart')
        self.recovered = recover_boxes((live or {}).get('hits'))
        self.statics, self.models = {}, {}
        self.stops, self.tracers, self.stops_of = {}, {}, {}
        for s in shot_events or ():
            if s.get('event') == 'stop' and s.get('position') is not None and s.get('gameTime') is not None:
                self.stops.setdefault(s.get('shooterId'), []).append((float(s['gameTime']), s['position']))
                if s.get('tracerId') is not None: self.stops_of[s['tracerId']] = s
            elif s.get('event') == 'tracer' and s.get('id') is not None:
                self.tracers[s['id']] = s

    def static(self, compact):
        if compact not in self.statics:
            try: self.statics[compact] = (self.source.statics(compact), None)
            except Exception as exc: self.statics[compact] = (None, 'vehicle descriptor unavailable: %s' % exc)
        return self.statics[compact]

    def model(self, resource):
        if resource not in self.models:
            try:
                key, document = self.source.model(resource)
                self.models[resource] = (Model(document, key), None)
            except Exception as exc:
                self.models[resource] = (None, 'part model unavailable: %s' % exc)
        return self.models[resource]

    def scene(self, hit):
        if self.start is None: return None, 'no server time at start in the replay'
        when = hit.get('gameTime')
        if when is None: return None, 'hit without gameTime'
        t_hit = float(when) - float(self.start)
        tid, aid = hit.get('targetId'), hit.get('attackerId')
        # The vehicle the target id was AT THE HIT (BACKLOG 97: a respawn mode changes it under the same id; 20.11: an
        # upgrade within a life changes its descriptor) - the snapshot's own when the hit has one: the client's at the hit.
        compact, statics, error = None, None, None
        for candidate in (snapshot_compact(hit), compact_at(self.poses, tid, t_hit)):
            if not candidate or statics is not None: continue
            compact = candidate
            statics, error = self.static(compact)
        if not compact: return None, 'no compact descriptor of the target in the replay'
        if statics is None: return None, error
        track = self.poses['positions'].get(tid)
        out = {'format':FORMAT, 'source':'replay', 'poseDelay':SERVER_POSE_DELAY, 'anglesDelay':SERVER_ANGLES_DELAY,
               'limits':[LIMIT_HULL], 'problems':[]}
        t_pose = t_hit - SERVER_POSE_DELAY
        out['poseTime'] = round(float(self.start) + t_pose, 4)
        row, gap = pose_at(track, t_pose)
        world = None
        if row is None: out['problems'].append('no position of the target in the replay')
        elif gap > PACKET_GAP: out['problems'].append('no position of the target within %.1f s of the hit (%.1f s)' % (PACKET_GAP, gap))
        else: world = world_of(row)
        yaw, pitch = self.angles_at(tid, statics, t_hit - SERVER_ANGLES_DELAY, out)
        if yaw is None:
            out['problems'].append('no turret and gun angles of the target in the replay: turret and gun at 0')
            yaw = pitch = 0.0
        hull = T(*statics['hullPosition'])
        turret = mm(mm(mm(hull, T(*statics['turretPosition'])), RX(statics.get('turretPitch') or 0.0)), RY(yaw))
        gun = mm(mm(turret, T(*statics['gunPosition'])), RX(pitch))
        poses = [T(0, 0, 0), hull, turret, gun]
        target = {'type':statics.get('type'), 'compactDescriptor':compact, 'turretYaw':round(yaw, 6),
                  'gunPitch':round(pitch, 6), 'parts':[]}
        if world is not None: target['worldTransform'] = rounded(world)
        snapshot_parts = dict((p.get('id'), p) for p in ((hit.get('target') or {}).get('parts') or ()) if isinstance(p, dict))
        parts = {}
        for spec in statics.get('parts') or ():
            pid = spec.get('id')
            # A static part after the four (the outer track pair) sits in the chassis frame, as the client connects it.
            part = {'id':pid, 'name':spec.get('name'), 'transform':rounded(poses[pid] if pid < len(poses) else poses[0])}
            if spec.get('resource'): part['resource'] = spec['resource']
            armor = spec.get('armor')
            same = snapshot_parts.get(pid)
            if armor is not None and same is not None and same.get('armor') == armor: part['armorFrom'] = 'snapshot'
            elif armor is not None: part['armor'] = armor
            model, error = self.model(spec['resource']) if spec.get('resource') else (None, 'no part model resource')
            if model is not None:
                part['modelKey'] = model.key
                box, box_from = part_box(spec, model, self.recovered)
                part['bounds'], part['boundsFrom'] = [rounded(box[0], 7), rounded(box[1], 7)], box_from
                if box_from in APPROXIMATE_BOXES: part['approximate'] = True
                parts[pid] = (part, model, box, armor if armor is not None else (same or {}).get('armor'))
            else:
                part['modelError'] = error
            target['parts'].append(part)
        self.extra_parts(statics, poses, snapshot_parts, target, parts, out)
        out['target'] = target
        self.part_ids = set(spec.get('id') for spec in statics.get('parts') or ())
        self.max_static = max(self.part_ids or [3])
        self.prefab_ids = [p['id'] for p in target['parts'] if p.get('prefab') and p['id'] in parts]
        out['points'] = []
        for raw in hit.get('rawHitPoints') or ():
            out['points'].append(self.point(raw, parts))
        # A part without its client box matters where a point lies on it (its other parts only draw).
        for pid in sorted(set(p.get('part') for p in out['points'] if p.get('approximate'))):
            out['limits'].append(LIMIT_BOX % parts[pid][0]['name'])
        flight = self.flight_of(hit, float(when))
        if flight is not None: out['flight'] = {'tracer':flight[0].get('id'), 'stop':flight[1].get('id')}
        self.server_contacts(out, parts, world, flight)
        # range and the shooter's place at the pose time, as live (none when the shooter is not in view)
        a_track = self.poses['positions'].get(aid)
        a_row, a_gap = pose_at(a_track, t_pose)
        if world is not None and a_row is not None and a_gap <= PACKET_GAP:
            out['attackerPositionAtImpact'] = rounded(a_row[:3])
            out['rangeAtImpact'] = round(length(sub(row[:3], a_row[:3])), 4)
        stop = self.stop_of(aid, float(when))
        if stop is not None and world is not None:
            gaps = [length(sub(apply(mm(world, parts[p['part']][0]['transform']), p['position']), stop))
                    for p in out['points'] if p.get('status') == 'resolved' and p.get('part') in parts]
            if gaps: out['stopDistance'] = round(min(gaps), 4)
        if not out['problems']: del out['problems']
        return out, None

    def angles_at(self, tid, statics, t, out):
        """(turret yaw, gun pitch) of vehicle tid at replay clock t to its hull (client sign: pitch + down), linear between
        the gunAnglesPacked samples around t - the server's own angles, for the own vehicle too; the own vehicle's
        turret_yaw / gun_pitch floats where it has no packed angles. (None, None) when neither is there."""
        limits = statics.get('pitchLimits')
        guns = self.poses['guns'].get(tid)
        if guns and len(guns[0]) and limits:
            # only the two samples around the moment are decoded (a battle has thousands)
            i = bisect.bisect_right(guns[0], t + 1e-6)
            if i:
                lo = max(0, i - 1)
                decoded = [packed_angles(int(code), limits) for code in guns[1][lo:i + 1]]
                near = guns[0][lo:i + 1]
                y = sample_at(near, [a[0] for a in decoded], t, True)
                p = sample_at(near, [a[1] for a in decoded], t)
                pitch_step = math.degrees(limits[1] - limits[0]) / 63.0
                out['angles'] = {'from':'gunAnglesPacked', 'time':round(float(self.start) + t, 4), 'interpolated':True,
                                 'sampleTime':round(float(self.start) + y[1], 4),
                                 'yawStep':round(YAW_STEP, 4), 'pitchStep':round(pitch_step, 4)}
                out['limits'].append(LIMIT_PACKED % (YAW_STEP, pitch_step, SERVER_ANGLES_DELAY))
                return y[0], p[0]
        if tid == self.player and self.poses['ownYaw'][0] and self.poses['ownPitch'][0]:
            y = sample_at(self.poses['ownYaw'][0], self.poses['ownYaw'][1], t, True)
            p = sample_at(self.poses['ownPitch'][0], self.poses['ownPitch'][1], t)
            if y is not None and p is not None:
                out['angles'] = {'from':'own turret_yaw / gun_pitch', 'time':round(float(self.start) + t, 4), 'interpolated':True}
                out['limits'].append(LIMIT_OWN % SERVER_ANGLES_DELAY)
                return y[0], p[0]
        return None, None

    def flight_of(self, hit, when):
        """(tracer, stop) of the hit's shell: its one tracer candidate that has a server stop within STOP_WINDOW of the hit,
        else None (several candidates, none, or no stop - a burst or an explosion)."""
        found = []
        for tid in hit.get('traceCandidates') or ():
            tracer, stop = self.tracers.get(tid), self.stops_of.get(tid)
            if tracer is None or stop is None or stop.get('gameTime') is None: continue
            if abs(float(stop['gameTime']) - when) < STOP_WINDOW: found.append((tracer, stop))
        return found[0] if len(found) == 1 else None

    def server_contacts(self, out, parts, world, flight):
        """Each resolved point read at the SERVER's contact (20.11): the segment ends CONTACT_PAST past it (+ the decoder's
        1 % push). 'contact' says where the point now stands: 'segment' - the client's re-collision is the server's contact
        (within CONTACT_TOLERANCE); 'server' - the client model has armour at the server's contact (within CONTACT_PROBE
        along the segment): the point there, the segment's direction; 'tracer' - it has none there, and this is the hit's
        first point: the plate the tracer's line meets in the server's pose, along the tracer, when it lies within LINE_REACH of
        the server's contact (an estimate); 'client' - none
        of these: the client's point kept. contactGap: the client's point from the server's contact (m)."""
        first = True
        for p in out['points']:
            if p.get('status') != 'resolved' or not p.get('start') or p.get('part') not in parts: continue
            anchor, first = first, False
            s, e = p['start'], p['end']
            span = length(sub(e, s))
            if not span > 0: continue
            d = unit(sub(e, s))
            past = CONTACT_PAST + 0.01 * span / 1.02
            c = [e[i] - d[i] * past for i in range(3)]
            gap = length(sub(p['position'], c))
            p['contactGap'] = round(gap, 4)
            if gap <= CONTACT_TOLERANCE:
                p['contact'] = 'segment'
                continue
            part, model, box, armor = parts[p['part']]
            found = model.collide([c[i] - d[i] * CONTACT_PROBE for i in range(3)], [c[i] + d[i] * CONTACT_PROBE for i in range(3)])
            if found is not None:
                distance, tri = found
                position = [c[i] - d[i] * CONTACT_PROBE + d[i] * distance for i in range(3)]
                self.place(p, position, d, tri, armor, 'server')
                continue
            line = self.tracer_line(parts, world, flight) if anchor else None
            if line is not None:
                server = apply(part['transform'], c)
                if length(sub(apply(parts[line[0]][0]['transform'], line[1]), server)) > LINE_REACH: line = None
            if line is None:
                p['contact'] = 'client'
                continue
            pid, position, direction, tri = line
            p['segmentPart'] = p['part']
            p['part'] = pid
            self.place(p, position, direction, tri, parts[pid][3], 'tracer')
            out['limits'].append(LIMIT_TRACER)

    @staticmethod
    def place(p, position, direction, tri, armor, contact):
        normal = facing(tri, direction)
        # the game's own re-collision, kept for the comparison with the snapshot (compare) and for what it was
        p['client'] = dict((k, p[k]) for k in ('part', 'position', 'direction', 'normal', 'material', 'incidence', 'nominal') if k in p)
        p.update({'position':rounded(position), 'direction':rounded(direction), 'normal':rounded(normal), 'material':tri[12],
                  'incidence':round(math.degrees(math.acos(max(-1.0, min(1.0, -dot(direction, normal))))), 4),
                  'contact':contact})
        armor_mm = nominal(armor, tri[12])
        if armor_mm is not None: p['nominal'] = armor_mm
        else: p.pop('nominal', None)

    @staticmethod
    def tracer_line(parts, world, flight):
        """(part id, position, direction, triangle) where the tracer's line - its tangent at the server's stop - first meets
        a part of the target posed at the server's moment, or None."""
        if world is None or flight is None: return None
        tracer, stop = flight
        try:
            o, v, S = [float(x) for x in tracer['origin']], [float(x) for x in tracer['velocity']], [float(x) for x in stop['position']]
            g = float(tracer.get('gravity') or 0.0)
        except (KeyError, TypeError, ValueError):
            return None
        t = flight_time(o, v, g, S)
        if t is None: return None
        u = unit([v[0], v[1] - g * t, v[2]])
        a, b = [S[i] - u[i] * LINE_BEFORE for i in range(3)], [S[i] + u[i] * LINE_AFTER for i in range(3)]
        best = None
        for pid, (part, model, box, armor) in parts.items():
            inverse = rigid_inverse(mm(world, part['transform']))
            s, e = apply(inverse, a), apply(inverse, b)
            found = model.collide(s, e)
            if found is not None and (best is None or found[0] < best[0]):
                d = unit(sub(e, s))
                best = (found[0], pid, [s[i] + d[i] * found[0] for i in range(3)], d, found[1])
        return None if best is None else best[1:]

    def extra_parts(self, statics, poses, snapshot_parts, target, parts, out):
        """The wheels and armoured prefabs (12.11) as the snapshot carries them: a wheel (part -k, the wheel of XML index
        k-1) at its rest place in the chassis frame with its procedural body (poseFrom 'rest', as exporter.fill_wheels
        gives the snapshot's), a prefab at its default layer on its parent part (poseFrom 'default', as a vehicle export:
        the replay has no prefab state). Statics without them (the vehicle XML not read) leave them out, said in limits."""
        if 'wheels' not in statics and 'prefabs' not in statics:
            if statics.get('extrasError') or statics.get('wheelsExpected'):
                out['limits'].append(LIMIT_EXTRAS % (statics.get('extrasError') or 'not read'))
            return
        for spec in statics.get('wheels') or ():
            if not (isinstance(spec.get('id'), int) and spec['id'] < 0 and spec.get('wheel') and spec.get('transform')): continue
            part = dict((k, spec[k]) for k in ('id', 'name', 'material', 'wheel') if k in spec)
            part['transform'] = rounded(spec['transform'])
            part['poseFrom'] = 'rest'
            same = snapshot_parts.get(spec['id'])
            armor = spec.get('armor')
            if armor is not None and same is not None and same.get('armor') == armor: part['armorFrom'] = 'snapshot'
            elif armor is not None: part['armor'] = armor
            model, box = wheel_model(spec)
            if model is not None:
                part['bounds'], part['boundsFrom'] = [rounded(box[0], 7), rounded(box[1], 7)], 'wheel'
                parts[spec['id']] = (part, model, box, armor if armor is not None else (same or {}).get('armor'))
            target['parts'].append(part)
        number = max([p['id'] for p in target['parts']] + [3]) + 1
        for spec in statics.get('prefabs') or ():
            parent = spec.get('parentPart')
            if not (isinstance(parent, int) and 0 <= parent < len(poses) and spec.get('prefabBase')): continue
            part = {'id':number}
            number += 1
            part.update(spec)
            part['poseFrom'] = 'default'
            part['transform'] = rounded(mm(poses[parent], spec['prefabBase']))
            model, error = self.model(spec['resource']) if spec.get('resource') else (None, 'no part model resource')
            if model is not None:
                part['modelKey'] = model.key
                box, box_from = part_box(spec, model, self.recovered)
                part['bounds'], part['boundsFrom'] = [rounded(box[0], 7), rounded(box[1], 7)], box_from
                if box_from in APPROXIMATE_BOXES: part['approximate'] = True
                parts[part['id']] = (part, model, box, spec.get('armor'))
            else:
                part['modelError'] = error
            target['parts'].append(part)
            out['limits'].append(LIMIT_PREFAB % (spec.get('name') or 'prefab'))

    def point(self, raw, parts):
        try: seg = int(raw['segment'])
        except (TypeError, KeyError, ValueError): return {'status':'unresolved', 'why':'no segment'}
        params = int(raw.get('params') or 0)
        pid = (seg >> 8) & 255
        try: network = int(raw.get('networkID') or 0)
        except (TypeError, ValueError): network = 0
        # The client's part index (DamageFromShotDecoder.parseHitPoint): a contact with a network id is on a dynamic
        # collision (an armoured prefab: the vehicle's one, when it has exactly one); an index above the static parts is a
        # wheel, maxStaticPartIndex - index (convertComponentIndex).
        if network and network != INVALID_NETWORK_ID:
            pid = self.prefab_ids[0] if len(self.prefab_ids) == 1 else pid
        elif pid > self.max_static:
            pid = self.max_static - pid
        p = {'part':pid, 'effect':seg & 255, 'hitType':params & 15, 'shellType':(params >> 4) & 15,
             'caliber':((params >> 8) & 0xffff) * 0.1, 'status':'unresolved'}
        if pid not in parts:
            # A part the scene does not have (a wheel or a prefab whose vehicle XML was not read): not rebuilt.
            p['status'] = 'unresolved' if pid in self.part_ids else 'unsupported-part'
            p['why'] = 'no model of this part' if pid in self.part_ids else 'a wheel or prefab the scene does not have'
            return p
        part, model, box, armor = parts[pid]
        s, e = decode_segment(seg, box)
        p['start'], p['end'], p['boxFrom'] = rounded(s), rounded(e), part['boundsFrom']
        if s == e:
            p['why'] = 'empty segment'
            return p
        found = collide_hit_point(model, box, s, e)
        if found is None:
            p['why'] = 'no collision (the client then takes the nearest point within its fallback distance)'
            return p
        position, direction, tri, how = found
        normal = facing(tri, direction)
        p.update({'position':rounded(position), 'direction':rounded(direction), 'normal':rounded(normal),
                  'status':'resolved', 'collision':how, 'material':tri[12],
                  'incidence':round(math.degrees(math.acos(max(-1.0, min(1.0, -dot(direction, normal))))), 4)})
        armor_mm = nominal(armor, tri[12])
        if armor_mm is not None: p['nominal'] = armor_mm
        if part.get('approximate'): p['approximate'] = True
        return p

    def stop_of(self, shooter, when):
        best = None
        for t, position in self.stops.get(shooter, ()):
            if abs(t - when) < STOP_WINDOW and (best is None or abs(t - when) < best[0]): best = (abs(t - when), position)
        return None if best is None else best[1]

    # ---- the comparison with the snapshot ---------------------------------------------------------------------------
    def compare(self, hit, scene):
        """Per hit where both scenes exist: the two resolved points (part frame), their incidence and nominal armour,
        turret yaw and gun pitch, the world position and rotation, the range, the server stop's distance - replay minus
        snapshot. The page's verdict is the page's."""
        target = hit.get('target')
        if not isinstance(target, dict) or not target.get('parts'): return None
        snap = dict((p.get('id'), p) for p in target['parts'] if isinstance(p, dict))
        statics = self.static(scene['target']['compactDescriptor'])[0] or {}
        out = {}
        scene_parts = dict((p['id'], p) for p in scene['target']['parts'])
        try:
            hull, turret, gun = snap[1]['transform'], snap[2]['transform'], snap[3]['transform']
            rel = mm(RX(-(statics.get('turretPitch') or 0.0)), mm(rigid_inverse(hull), turret))
            yaw = math.atan2(rel[8], rel[10])
            relg = mm(rigid_inverse(turret), gun)
            pitch = math.atan2(relg[6], relg[5])
            out['turretYawDiff'] = round(math.degrees(wrap(scene['target']['turretYaw'] - yaw)), 4)
            out['gunPitchDiff'] = round(math.degrees(scene['target']['gunPitch'] - pitch), 4)
            out['hullFromRest'] = {'rotation':round(rotation_angle(scene_parts[1]['transform'], hull), 4),
                                   'shift':round(length(sub(hull[12:15], scene_parts[1]['transform'][12:15])), 4)}
        except Exception:
            pass
        world_s, world_r = target.get('worldTransform'), scene['target'].get('worldTransform')
        if world_s and world_r:
            out['worldShift'] = round(length(sub(world_s[12:15], world_r[12:15])), 4)
            out['worldRotation'] = round(rotation_angle(world_s, world_r), 4)
            # The hull in the world (12.11): the packet's orientation is the CHASSIS's for most vehicles and the HULL's for
            # a hydropneumatic one (the client sets its chassis on the ground and tilts the hull to it), so the hull's own
            # place in the world is the fair measure of the two scenes' hulls; hullFromRest only says how the snapshot's
            # hull sits on its chassis.
            try:
                hs, hr = mm(world_s, snap[1]['transform']), mm(world_r, scene_parts[1]['transform'])
                out['hullWorld'] = {'rotation':round(rotation_angle(hs, hr), 4), 'shift':round(length(sub(hs[12:15], hr[12:15])), 4)}
            except Exception:
                pass
        if hit.get('rangeAtImpact') is not None and scene.get('rangeAtImpact') is not None:
            out['rangeDiff'] = round(scene['rangeAtImpact'] - float(hit['rangeAtImpact']), 4)
        rows = []
        live_points = hit.get('points') or ()
        for k, rp in enumerate(scene['points']):
            # the game's re-collision against the snapshot's (the same decode); a point moved to the server's contact keeps
            # it under 'client' (server_contacts), its move is said by 'contact' and 'contactGap'
            if isinstance(rp.get('client'), dict): rp = dict(rp, **rp['client'])
            lp = live_points[k] if k < len(live_points) else None
            row = {}
            if not isinstance(lp, dict) or lp.get('part') != rp.get('part'):
                rows.append({'why':'no snapshot point'})
                continue
            if lp.get('position') is None or rp.get('position') is None:
                row['why'] = 'unresolved in the %s' % ('snapshot' if lp.get('position') is None else 'replay scene')
                rows.append(row)
                continue
            row['distance'] = round(length(sub(lp['position'], rp['position'])), 6)
            if lp.get('start') and rp.get('start'):
                row['segmentDistance'] = round(max(length(sub(lp['start'], rp['start'])), length(sub(lp['end'], rp['end']))), 6)
            model = self.models.get(scene_parts.get(rp['part'], {}).get('resource'), (None,))[0]
            tri = model.material_at(lp['position']) if model is not None else None
            if tri is not None:
                incidence = math.degrees(math.acos(max(-1.0, min(1.0, abs(dot(unit(lp['direction']), [tri[9], tri[10], tri[11]]))))))
                row['snapshotIncidence'] = round(incidence, 4)
                row['incidenceDiff'] = round(rp['incidence'] - incidence, 4)
                armor = snap.get(rp['part'], {}).get('armor')
                snap_mm = nominal(armor, tri[12])
                if snap_mm is not None:
                    row['snapshotNominal'] = snap_mm
                    if rp.get('nominal') is not None: row['nominalDiff'] = round(rp['nominal'] - snap_mm, 3)
            rows.append(row)
        out['points'] = rows
        stop = self.stop_of(hit.get('attackerId'), float(hit['gameTime']))
        if stop is not None and world_s:
            gaps = [length(sub(apply(mm(world_s, snap[p['part']]['transform']), p['position']), stop))
                    for p in live_points if isinstance(p, dict) and p.get('position') and p.get('part') in snap
                    and snap[p['part']].get('transform')]
            if gaps: out['stopDistance'] = {'snapshot':round(min(gaps), 4), 'replay':scene.get('stopDistance')}
        return out


def attach(battle, poses, live, source, key='replayScene'):
    """Put the rebuilt scene on every hit of a replay-made battle that can be rebuilt (matched and replay-only), with the
    comparison where the hit has its snapshot. Returns the counts for the battle's 'replay' block."""
    report = {}
    for _ in attaching(battle, poses, live, source, key, report): pass
    return report


def attaching(battle, poses, live, source, key, report):
    """attach() one hit a step (the export thread's slices, Exporter.replay_assemble_steps): yields after each hit; the
    counts are put in `report` at the end."""
    scenes = Scenes(poses, live, source, battle.get('shotEvents') or ())
    made = compared = 0
    without, approximate, unresolved = {}, 0, 0
    for hit in battle.get('hits') or ():
        if not isinstance(hit, dict): continue
        try:
            scene, why = scenes.scene(hit)
        except Exception as exc:
            scene, why = None, 'failed: %s' % exc
        if scene is None:
            without[why] = without.get(why, 0) + 1
            yield
            continue
        if isinstance(hit.get('target'), dict):
            try: comparison = scenes.compare(hit, scene)
            except Exception as exc: comparison = {'why':'failed: %s' % exc}
            if comparison is not None:
                scene['comparison'] = comparison
                compared += 1
        hit[key] = scene
        made += 1
        approximate += sum(1 for p in scene['points'] if p.get('approximate'))
        unresolved += sum(1 for p in scene['points'] if p.get('status') != 'resolved')
        yield
    report.update({'format':FORMAT, 'made':made, 'compared':compared, 'pointsApproximate':approximate,
                   'pointsUnresolved':unresolved})
    if without: report['without'] = without
    sources = {}
    for hit in battle.get('hits') or ():
        for part in ((hit.get(key) or {}).get('target') or {}).get('parts') or () if isinstance(hit, dict) else ():
            if part.get('boundsFrom'): sources[part['boundsFrom']] = sources.get(part['boundsFrom'], 0) + 1
    if sources: report['partBoxes'] = sources


# ---- the vehicles near the own crosshair at a shot (21.12.2026, BACKLOG 165) -----------------------------------------------
# The user: a shot that hit no vehicle shows the vehicle that was under the crosshair at the shot as a hit vehicle is shown
# (named, outlined, the camera's focus, its armour painted) - also behind an obstacle. The replay names no aimed vehicle;
# its 0x1a cursor point at the press (replay_aim: the own tracer's replayAim.desiredPoint and press.gameTime) is the
# client's own ray hit, vehicles included (outputs/replay-aim-target-and-player-view-2026-12-12.md Q1). The page decides
# whether that point lies ON a vehicle's collision model (web/local-data.js aimedOn, B22: computation in the page);
# this gives it, for each own main-gun tracer, the block of every vehicle whose place at the press is within AIM_NEAR of
# the point - the same block a hit's scene has (Scenes.scene with no contact point: the target's parts, armour and pose,
# the pose at the server's moments before the press as a hit's before its packet), nothing about a hit. A vehicle the
# tracer hit is left out (its hit's scene shows it). Not stored with the hits' scenes (replay_run.battle_scenes): built
# again at every assembly, a few blocks a battle.
AIM_KEY = 'aimedScenes'
AIM_ARMOR = 'aimedArmor'
AIM_NEAR = 8.0   # metres from a vehicle's place to the cursor point: a candidate only (a 10 m hull, its turret on top)


def aimed_candidates(scenes, tracer, hit_targets):
    """[block] of the vehicles near the cursor point of one own tracer (see AIM_KEY); [] when it has no point or press."""
    aim = tracer.get('replayAim') if isinstance(tracer.get('replayAim'), dict) else {}
    point, press = aim.get('desiredPoint'), (aim.get('press') or {}).get('gameTime')
    if scenes.start is None or press is None or not isinstance(point, list) or len(point) != 3: return []
    t_pose = float(press) - float(scenes.start) - SERVER_POSE_DELAY
    out = []
    for vid in sorted(scenes.poses['positions'].keys()):
        if vid == scenes.player or vid in hit_targets: continue
        row, gap = pose_at(scenes.poses['positions'][vid], t_pose)
        if row is None or gap > PACKET_GAP or length(sub(row[:3], point)) > AIM_NEAR: continue
        scene, why = scenes.scene({'gameTime':press, 'targetId':vid, 'attackerId':scenes.player})
        if scene is None: continue
        scene['aimedId'] = vid
        scene['aimPoint'] = rounded(point)
        out.append(scene)
    return out


def aiming(battle, poses, source, report):
    """Each own main-gun tracer of the battle with vehicles near its cursor point gets their blocks under AIM_KEY; yields
    after each tracer. The counts go into `report`."""
    scenes = Scenes(poses, None, source, battle.get('shotEvents') or ())
    targets, own_hits = {}, []
    for hit in battle.get('hits') or ():
        if not isinstance(hit, dict): continue
        for tid in hit.get('traceCandidates') or ():
            targets.setdefault(tid, set()).add(hit.get('targetId'))
        if hit.get('attackerId') == scenes.player and hit.get('gameTime') is not None:
            own_hits.append((float(hit['gameTime']), hit.get('targetId')))
    tracers = made = 0
    for s in battle.get('shotEvents') or ():
        if not (isinstance(s, dict) and s.get('event') == 'tracer' and s.get('own') and not s.get('isRicochet')
                and not s.get('gunInstallationIndex')): continue
        tracers += 1
        hit_targets = set(targets.get(s.get('id'), ()))
        # a replay hit has no tracer candidates: the vehicles the player hit while this shell flew (tracer to its stop)
        stop = scenes.stops_of.get(s.get('id'))
        if s.get('gameTime') is not None and stop is not None:
            t0, t1 = float(s['gameTime']), float(stop['gameTime'])
            hit_targets.update(tid for t, tid in own_hits if t0 - STOP_WINDOW <= t <= t1 + STOP_WINDOW)
        try: blocks = aimed_candidates(scenes, s, hit_targets)
        except Exception: blocks = []
        if blocks:
            s[AIM_KEY] = blocks
            made += len(blocks)
        yield
    # One copy of each armour table of the battle's blocks (a vehicle is aimed at again and again; a table is ~12 KB a
    # part): battle[AIM_ARMOR] lists them, a part says which by 'armorAt' (web/local-data.js aimedHit puts it back).
    tables, index = [], {}
    for s in battle.get('shotEvents') or ():
        for block in (s.get(AIM_KEY) or ()) if isinstance(s, dict) else ():
            for part in block['target']['parts']:
                if 'armor' not in part: continue
                key = json.dumps(part['armor'], sort_keys=True)
                if key not in index:
                    index[key] = len(tables)
                    tables.append(part['armor'])
                part['armorAt'] = index[key]
                del part['armor']
    if tables: battle[AIM_ARMOR] = tables
    else: battle.pop(AIM_ARMOR, None)
    report.update({'tracers':tracers, 'blocks':made, 'armorTables':len(tables)})


def attach_aimed(battle, poses, source):
    report = {}
    for _ in aiming(battle, poses, source, report): pass
    return report
