const $ = id => document.getElementById(id);

function until(moves, cursor) {
  let lo = 0, hi = moves.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (moves[mid].at <= cursor) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function moveLabel(move) {
  if (!move.from) return 'Entered';
  if (move.invocation > 1) return move.kind === 'return' ? 'Unwind' : 'Recurse';
  return move.kind === 'return' ? 'Returned' : 'Called';
}

export class CallFlow {
  constructor(map, icon, jump, openSource, inspectStack) {
    Object.assign(this, {map, icon, jump, openSource});
    $('flowMeta').onclick = () => inspectStack(this.map.callTransition);
    $('moveBack').onclick = () => this.jump(this.back);
    $('moveNext').onclick = () => this.jump(this.next);
    $('moveFilter').onchange = () => { if (this.position) this.render(...this.position); };
  }
  roomButton(id, line) {
    const room = this.map.rooms.get(id);
    const b = document.createElement('button');
    b.className = 'flow-room';
    const title = document.createElement('strong'), site = document.createElement('small');
    title.textContent = (room.label || room.name) + '()';
    site.textContent = (this.map.fileLabels.get(room.file) || '') + (line ? ':' + line : '');
    b.append(this.icon(room.design.landmark ? this.map.atlas?.animations?.[room.design.landmark]?.frames[0] || room.design.landmark : 'arch'), title, site);
    b.title = room.file + ':' + (line || room.start);
    b.onclick = () => this.openSource(id, line);
    return b;
  }
  render(index, cursor, thread, canSeek, hasTrace) {
    this.position = [index, cursor, thread, canSeek, hasTrace];
    const {map} = this;
    const room = map.rooms.get(map.selected);
    $('callFlow').hidden = !room;
    if (!room) { map.callTransition = null; return; }
    const moves = index.moves.get(thread) || [];
    const n = until(moves, cursor);
    const move = moves[n - 1];
    map.callTransition = move || null;
    const filter = $('moveFilter').value;
    // An unchanged instruction within the same call needs no DOM changes.
    const key = [thread, n, move?.at === cursor, moves.length, canSeek, filter, hasTrace, move ? '' : room.name].join('|');
    if (this.lastIndex === index && this.key === key && this.lastRooms === map.rooms) return;
    this.lastIndex = index; this.key = key; this.lastRooms = map.rooms;
    this.back = this.next = null;
    if (canSeek) {
      let matching = moves;
      if (filter !== 'all') {
        const cached = this.filtered;
        if (cached?.moves !== moves || cached.filter !== filter || cached.length !== moves.length || cached.rooms !== map.rooms) {
          matching = moves.filter(m => filter === 'recursive' ? m.invocation > 1 :
            m.from && map.rooms.get(m.from)?.file !== map.rooms.get(m.to)?.file);
          this.filtered = {moves, length:moves.length, filter, rooms:map.rooms, matching};
        } else matching = cached.matching;
      }
      this.back = matching[until(matching, cursor - 1) - 1];
      this.next = matching[until(matching, cursor)];
    }
    $('moveBack').disabled = !this.back;
    $('moveNext').disabled = !this.next;
    $('flowSteps').hidden = !canSeek || !moves.length;
    const route = $('flowRoute');
    route.replaceChildren();
    const addRoom = (id, line) => {
      if (map.rooms.has(id)) route.append(this.roomButton(id, line));
    };
    if (!move) {
      $('flowKind').textContent = hasTrace ? 'Call path' : 'Source calls';
      $('flowMeta').textContent = hasTrace ? 'No call yet' : '';
      $('flowMeta').hidden = !hasTrace;
      $('flowMeta').disabled = true;
      $('callFlow').dataset.kind = 'source';
      if (!hasTrace) {
        addRoom(room.name);
        const calls = [...new Set(room.calls)].filter(id => map.rooms.has(id));
        if (calls.length) {
          route.append('→');
          for (const id of calls) addRoom(id);
        } else {
          const end = document.createElement('small');
          end.textContent = 'No project calls';
          route.append(end);
        }
      }
      return;
    }
    const cross = move.from && map.rooms.get(move.from)?.file !== map.rooms.get(move.to)?.file;
    $('flowKind').textContent = moveLabel(move) + (cross ? ' · cross-file' : '');
    $('callFlow').dataset.kind = move.kind;
    $('flowMeta').textContent = '#' + move.at + ' · depth ' + move.depth;
    $('flowMeta').hidden = false;
    $('flowMeta').disabled = !canSeek && !this.map.paused;
    if (move.from) {
      addRoom(move.from);
      route.append(move.from === move.to ? '↻' : '→');
    }
    addRoom(move.to, move.line);
  }
}
