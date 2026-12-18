/* THE REPLAY LIMIT ON THE PAGES (BACKLOG 107; 20.11.2026, NOTEBOOK S3: moved out of web/app.js, shared with the replay
   viewer; 20.11 the one store: ON by default, the game's file copied and left alone, kept forever = the bh_ mark removed
   from the name, nothing under the game's "all"). The mod owns the mode and the files (mod replay_library.Library; the
   page's view of it is data/replays.js: {enabled, limit, gameSetting (0 none, 1 last battle, 2 all, null unknown),
   battles {Hits battle id: 'kept'|'rolling'|'game'}, removed [id], streams [id]}); a page only shows it and
   sends a change: 'replayLimit' {on, limit} and 'replayKeep' {battleId (the HITS battle id, never a replay file's 'f-'
   id), keep}. One owner of the rules and the words for Bullba Hits (Settings > Replay limit, the battle list's star) and
   the replay viewer (Settings > Replays, the star beside the battle choice).
   kind(view, asked, id, fileOnly) -> 'kept' | 'rolling' | 'game' | 'stream' | 'removed' | 'none' | '' (the mod's word unknown);
     asked {id: {keep, at}}: a press shown at once for WAIT ms until the mod's file agrees (fileOnly: the file's word alone)
   limit(view), on(view); limitTip(view, live), keepTip(kind, n, live), offTip(reason, n, live) -> lines [title, sentence,
     point...] with the points unmarked: join(lines, mark) makes the tooltip with the page's own point mark
   paint(els, view, live, mark) shows the mode on the controls els {on, number, label}; asked(els, view) -> {on, limit}
     the controls ask for (clamped), null when that is the mode already; assume(view, want) -> the view showing it.
   review / marked / paintReview: the removed game modes' block under the limit (below). */
(function (root) {
  'use strict';
  var WAIT = 10000, MIN = 1, MAX = 100, DEFAULT = 100;
  var HERE_KEEP = 'Here: shown only; it works in the game';
  function limit(v) { var n = v ? Math.round(Number(v.limit)) : NaN; return n >= MIN && n <= MAX ? n : DEFAULT; }
  function on(v) { return !!(v && v.enabled === true); }
  // the game's own replay setting keeps every replay: the limit does not apply
  function all(v) { return !!(v && v.gameSetting === 2); }
  function kind(v, asked, id, fileOnly) {
    if (!v) return '';
    var a = !fileOnly && asked && asked[id];
    if (a && Date.now() - a.at < WAIT) return a.keep ? 'kept' : 'rolling';
    var s = v.battles && v.battles[id]; if (s === 'kept' || s === 'rolling' || s === 'game') return s;
    if ((v.streams || []).indexOf(id) >= 0) return 'stream';
    if ((v.removed || []).indexOf(id) >= 0) return 'removed';
    return 'none';
  }
  // the title, its sentence, then the points, each with the page's mark ('• ' in Bullba Hits, '- ' in the replay viewer)
  function join(lines, mark) {
    return lines.filter(function (l) { return !!l; }).map(function (l, i) { return i < 2 ? l : (mark || '') + l; }).join('\n');
  }
  function limitTip(v, live) {
    var n = limit(v);
    return ['Replay limit', 'Keeps the replays of your last battles in the game’s replays folder, older ones removed: a third replay mode beside the game’s “last battle” and “all”.',
      'On (by default): after each battle a copy of its replay is saved as bh_date_time_vehicle_map in the game’s replays folder; the game’s own file stays as the game wrote it',
      'The oldest bh_ replays beyond the number (1 … 100, 100 by default) are removed when the next battle’s replay is added',
      'Kept forever (★): the bh_ mark is removed from the name; the replay stays in the replays folder and is never removed',
      'Replays without the bh_ name: never counted, never touched',
      'The game set to keep all replays: the limit does nothing, the game keeps every replay',
      'Off: the game’s own replay setting alone decides which replays are kept',
      live ? null : 'Here: shown only; set it in the game',
      !v ? 'Now: not known - the mod has not written its replay state yet'
        : on(v) && all(v) ? 'Now: on, but inactive - the game keeps all replays itself'
          : on(v) ? 'Now: on - the mod keeps the replays of your last ' + n + ' battles and removes older bh_ replays'
            : 'Now: off - the mod saves and removes no replays; the game’s own setting decides'];
  }
  // the battle list's star of a battle whose replay the mod holds (Bullba Hits' row; the viewer's star when it can act)
  function keepTip(k, n, live) {
    var here = live ? null : HERE_KEEP;
    if (k === 'rolling') return ['Keep this replay forever', 'Removes the bh_ mark from this battle’s replay file: it stays in the replays folder and the limit never removes it.',
      'Now: one of the last ' + n + ' replays the mod keeps', here];
    if (k === 'kept') return ['Replay kept forever', 'This battle’s replay is in the replays folder without the bh_ mark and is never removed.',
      'Click: the bh_ mark back, under the limit of the last ' + n + ' replays', 'A replay older than the last ' + n + ' then goes when the next battle’s replay is added', here];
    if (k === 'game') return ['Kept by the game', 'The game keeps all replays itself, so this battle’s replay is the game’s own file.',
      'The replay limit does not touch it'];
    if (k === 'removed') return ['Replay removed', 'The replay limit keeps the replays of the last ' + n + ' battles, and this battle is older.',
      'The battle still opens with its hits', '3D replay: only if it was prepared before'];
    return null;
  }
  // the replay viewer's star when it cannot act on the open battle: why, in the player's words
  function offTip(reason, n, live) {
    var here = live ? null : HERE_KEEP;
    if (reason === 'noBattle') return ['Keep forever', 'Choose a replay in the battle list first.', '★ in the list: kept forever by the replay limit'];
    if (reason === 'unknown') return ['Keep forever', live ? 'The mod has not told yet which replays it keeps; this button wakes up when it does.'
      : 'Which replays the mod keeps is written in the game; it has not been written here.', here];
    if (reason === 'removed') return ['Replay removed', 'The replay limit kept the replays of the last ' + n + ' battles, and this battle is older: its replay file is gone.',
      'It plays here because it was prepared before'];
    if (reason === 'keptFile') return ['Kept forever', 'This replay file was kept forever, but it belongs to no battle Bullba Hits recorded, so it cannot be put back under the limit from here.',
      'The replay limit never removes it', 'To let it go, move or delete the file by hand'];
    if (reason === 'game') return ['Kept by the game', 'The game keeps all replays itself, so this battle’s replay is the game’s own file.',
      'The replay limit does not touch it'];
    if (reason === 'file') return ['Not under the replay limit', 'This replay was not saved by the replay limit, so the mod does not move or remove it.',
      'It stays in the game’s replays folder under its own name, as the game or you left it',
      'The limit takes only the replays of your own battles that Bullba Hits recorded while the limit was on'];
    if (reason === 'stream') return ['No replay file kept', 'The replay limit holds no replay file of this battle, so there is nothing to keep.',
      'It plays here from the copy of the battle the mod made at the time'];
    return ['No replay file kept', 'The replay limit holds no replay file of this battle, so there is nothing to keep.',
      'The limit was off for this battle, or its replay file was moved or removed'];
  }
  function paint(els, v, live, mark) {
    var n = limit(v), enabled = on(v);
    if (document.activeElement !== els.number) els.number.value = String(n);
    els.on.checked = enabled; els.on.disabled = !live; els.number.disabled = !live || !enabled;
    if (els.label) els.label.title = join(limitTip(v, live), mark);
  }
  function asked(els, v) {
    var n = Math.round(Number(els.number.value)), enabled = !!els.on.checked;
    if (!isFinite(n) || els.number.value === '') n = limit(v);
    n = Math.max(MIN, Math.min(MAX, n)); els.number.value = String(n);
    if (n === limit(v) && enabled === on(v)) return null;
    return { on: enabled, limit: n };
  }
  // shown at once; the mod's file says it again
  function assume(v, want) { v = v || { battles: {}, removed: [], streams: [] }; v.limit = want.limit; v.enabled = want.on; return v; }

  /* REMOVED GAME MODES (brief 2026-12-18 section 5; the owner 18.12: nothing is removed by default - a mode the game update
     removed is offered here, its files go to the mod's recycle folder only at the player's word, at any later time).
     The mod judges and moves (mode_retirement.py); data/replays.js carries view.review: [{transition, key, name, status
     'pending'|'kept'|'moving'|'partial'|'done', mark, counts {replays, battles, maps, starred, own}, bytes {replays,
     battles, maps, starred}, own [files], failed [paths], moved {files, bytes}}]. The page sends 'replayRetire'
     {transition, group, answer 'move'|'keep', includeKept}. Not answering is "later": the group stays offered and marked.
     review(view, asked, live) -> [{id, transition, key, name, state, mark, head, size, own, failed, tick, note, here,
       actions [{answer, label, tip}]}] - the block's words, no DOM (tests/test_replay_review.cjs);
     marked(view) -> whether the top line's mark asks; paintReview(box, view, live, mark, asked, onAnswer) paints them. */
  var HERE_REVIEW = 'Here: shown only; the clean-up is done in the game';
  var RECYCLE_NOTE = 'Files go to the mod’s recycle folder; disk space is freed when you empty it.';
  function mb(bytes) { var n = Number(bytes) || 0; return n <= 0 ? '0 MB' : n < 1e6 ? '< 1 MB' : Math.round(n / 1e6) + ' MB'; }
  function count(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function base(path) { return String(path || '').split(/[\\/]/).pop(); }
  function list(names, most) {
    most = most || 5; names = (names || []).map(base);
    return names.length <= most ? names.join(', ') : names.slice(0, most).join(', ') + ' and ' + (names.length - most) + ' more';
  }
  function reviewId(g) { return String(g.transition) + '|' + String(g.key); }
  function groupsOf(v) { return v && Array.isArray(v.review) ? v.review.filter(function (g) { return g && g.key != null; }) : []; }
  function marked(v) { return groupsOf(v).some(function (g) { return g.mark === true; }); }
  function sizeLine(c, b, withStarred) {
    c = c || {}; b = b || {};
    var parts = [], bytes = (b.replays || 0) + (b.battles || 0) + (b.maps || 0) + (withStarred ? b.starred || 0 : 0);
    if (c.replays) parts.push(count(c.replays, 'replay', 'replays'));
    if (c.battles) parts.push(count(c.battles, 'battle’s data', 'battles’ data'));
    if (c.maps) parts.push(count(c.maps, 'prepared map', 'prepared maps'));
    return (parts.length ? parts.join(', ') : 'nothing of the rolling replays') + ' · ' + mb(bytes);
  }
  function review(v, asked, live) {
    return groupsOf(v).map(function (g) {
      var id = reviewId(g), a = asked && asked[id], state = g.status, c = g.counts || {}, b = g.bytes || {};
      // a press shown at once for WAIT ms, until the mod's file agrees
      if (a && Date.now() - a.at < WAIT && (state === 'pending' || state === 'kept' || state === 'partial'))
        state = a.answer === 'move' ? 'moving' : a.answer === 'keep' ? 'kept' : state;
      var name = String(g.name || ('battle type ' + g.key)), out = { id: id, transition: g.transition, key: g.key, name: name,
        state: state, mark: g.mark === true && state !== 'kept', own: null, failed: null, tick: null, note: null, actions: [],
        here: live ? null : HERE_REVIEW };
      if ((c.own || 0) > 0) out.own = 'Your own replays, never moved: ' + list(g.own);
      var tick = (c.starred || 0) > 0 && (state === 'pending' || state === 'kept')
        ? { n: c.starred, size: mb(b.starred), label: 'also ' + count(c.starred, 'replay', 'replays') + ' kept forever (★), ' + mb(b.starred),
          tip: ['Kept forever too', 'Moves this mode’s replays kept forever (★) and their battles’ data with the rest.',
            'Off (default): they stay where they are', 'On: they go to the recycle folder too, as the rest'] } : null;
      var move = { answer: 'move', label: 'Move to recycle', tip: ['Move to recycle', 'Moves this mode’s rolling replays, their battles’ data and the maps prepared for it to the mod’s recycle folder.',
        sizeLine(c, b) + ' (measured)', 'Kept forever (★): only with the tick', 'Your own replays and anything another mode or map still uses: never moved',
        'Hit and critical-hit statistics: kept', 'Disk space is freed when you empty the recycle folder'] };
      var keep = { answer: 'keep', label: 'Keep all', tip: ['Keep all', 'Leaves every file of this mode where it is and stops asking.',
        'The mark in the top line goes', 'This block still offers the move, at any time'] };
      if (state === 'pending') {
        out.head = name + ': removed by the game update'; out.size = sizeLine(c, b); out.tick = tick; out.note = RECYCLE_NOTE; out.actions = [move, keep];
      } else if (state === 'kept') {
        out.head = name + ': removed by the game update, kept at your word'; out.size = sizeLine(c, b); out.tick = tick; out.note = RECYCLE_NOTE; out.actions = [move];
      } else if (state === 'moving') {
        out.head = name + ': moving to the recycle folder…'; out.size = sizeLine(c, b);
      } else if (state === 'partial') {
        var f = g.failed || [];
        out.head = name + ': ' + count(f.length, 'file', 'files') + ' not moved'; out.size = g.moved ? 'Moved: ' + count(g.moved.files || 0, 'file', 'files') + ', ' + mb(g.moved.bytes) : null;
        out.failed = 'Still in place (in use, or refused): ' + list(f);
        out.actions = [{ answer: 'move', label: 'Try again', tip: ['Try again', 'Moves the files that did not move last time to the recycle folder.',
          'A file in use: close the game’s replay or the program holding it first'] }];
      } else if (state === 'done') {
        var m = g.moved || {};
        out.head = name + ': moved to the recycle folder'; out.size = count(m.files || 0, 'file', 'files') + ' · ' + mb(m.bytes);
        out.note = 'Disk space is freed when you empty the mod’s recycle folder.';
      } else {
        out.head = name; out.size = null;
      }
      if (!live) out.actions = out.actions.map(function (x) { return { answer: x.answer, label: x.label, tip: x.tip.concat([HERE_REVIEW]), off: true }; });
      return out;
    });
  }
  // the block: one .srow per group (the head, its size, the tick, the player's own files, the failed ones, the buttons)
  function paintReview(box, v, live, mark, asked, onAnswer) {
    var rows = review(v, asked, live), doc = box.ownerDocument || document;
    function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    box.replaceChildren(); box.hidden = !rows.length;
    if (!rows.length) return rows;
    var title = el('div', 'srow rv-title', 'Removed game modes');
    title.title = join(['Removed game modes', 'Modes the game update removed: their replays, battle data and prepared maps, moved to the recycle folder only at your word.',
      'Not answering: offered here and marked in the top line', 'Keep all: not asked again, still offered here', 'Your own replays and kept-forever (★) ones stay unless you tick them',
      live ? null : HERE_REVIEW], mark);
    box.appendChild(title);
    rows.forEach(function (r) {
      var row = el('div', 'srow rv-group'); row.setAttribute('data-review', r.id); row.setAttribute('data-state', r.state);
      row.appendChild(el('div', 'rv-head' + (r.mark ? ' rv-mark' : ''), r.head));
      if (r.size) row.appendChild(el('div', 'rv-size dim', r.size));
      var tick = null;
      if (r.tick) {
        var lab = el('label', 'rv-tick'); tick = el('input'); tick.type = 'checkbox'; tick.disabled = !live;
        lab.appendChild(tick); lab.appendChild(doc.createTextNode(' ' + r.tick.label)); lab.title = join(r.tick.tip.concat(live ? [] : [HERE_REVIEW]), mark);
        row.appendChild(lab);
      }
      if (r.own) row.appendChild(el('div', 'rv-own dim', r.own));
      if (r.failed) row.appendChild(el('div', 'rv-failed', r.failed));
      if (r.note) row.appendChild(el('div', 'rv-note dim', r.note));
      if (r.here) row.appendChild(el('div', 'rv-here dim', r.here));
      if (r.actions.length) {
        var bar = el('div', 'rv-actions');
        r.actions.forEach(function (x) {
          var b = el('button', null, x.label); b.type = 'button'; b.disabled = !!x.off; b.title = join(x.tip, mark);
          b.onclick = function () { if (onAnswer) onAnswer({ transition: r.transition, group: r.key, answer: x.answer, includeKept: !!(tick && tick.checked) }, r.id); };
          bar.appendChild(b);
        });
        row.appendChild(bar);
      }
      box.appendChild(row);
    });
    return rows;
  }
  root.BullbaReplayLimit = { WAIT: WAIT, kind: kind, limit: limit, on: on, all: all, join: join, limitTip: limitTip, keepTip: keepTip, offTip: offTip,
    paint: paint, asked: asked, assume: assume, review: review, marked: marked, paintReview: paintReview, reviewId: reviewId, mb: mb };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.BullbaReplayLimit;
})(typeof window !== 'undefined' ? window : globalThis);
