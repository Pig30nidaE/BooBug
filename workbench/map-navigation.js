export function navigation(map, select, setFollow) {
  const $ = (id) => document.getElementById(id);
  let districtFilter = null;
  function close() {
    $('roomPicker').hidden = true;
    $('findRoom').setAttribute('aria-expanded', 'false');
  }
  function focus(id) {
    select(id);
    setFollow(false);
    map.focusRoom(id);
    close();
  }
  function results() {
    const query = $('functionQuery').value.trim().toLowerCase();
    const rows = [];
    for (const r of map.rooms.values()) {
      if (
        districtFilter != null &&
        !query &&
        map.plan?.membership.get(r.name) !== districtFilter
      )
        continue;
      const file = r.file?.split('/').at(-1) || '';
      if (!(r.label + ' ' + r.name + ' ' + file).toLowerCase().includes(query))
        continue;
      const b = document.createElement('button'),
        name = document.createElement('span'),
        source = document.createElement('small');
      name.textContent = r.label || r.name;
      source.textContent = file + ':' + r.start;
      b.dataset.fn = r.name;
      b.append(name, source);
      b.title = r.file + ':' + r.start;
      b.onclick = () => {
        focus(r.name);
        map.actions.definition(r.name);
      };
      rows.push(b);
    }
    $('functionResults').replaceChildren(...rows);
    if (!rows.length)
      $('functionResults').textContent = 'No matching functions';
  }
  function open(i) {
    districtFilter = i;
    $('roomPicker').hidden = false;
    $('findRoom').setAttribute('aria-expanded', 'true');
    $('functionQuery').value = '';
    results();
    $('functionQuery').focus();
  }
  $('findRoom').onclick = () => ($('roomPicker').hidden ? open(null) : close());
  $('functionQuery').oninput = results;
  $('roomPicker').onkeydown = (e) => {
    const buttons = [...$('functionResults').querySelectorAll('button')];
    const i = buttons.indexOf(document.activeElement);
    if (e.key === 'Enter' && i < 0) buttons[0]?.click();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      buttons[
        Math.max(
          0,
          Math.min(buttons.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)),
        )
      ]?.focus();
    }
    if (e.key === 'Escape') {
      close();
      $('findRoom').focus();
    }
  };
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#mapNav')) close();
  });
  $('mapHome').onclick = () => {
    close();
    $('overview').click();
  };
  $('districtCrumb').onclick = () => {
    const i = map.atlasView.expanded;
    if (i == null) return;
    setFollow(false);
    map.focusDistrict(i);
    open(i);
  };
  $('focusRoom').onclick = () => focus(map.selected);
  return {
    district() {
      setFollow(false);
      close();
    },
    update(level, i) {
      $('mapNav').hidden = !map.rooms.size;
      const group = map.plan?.groups[i],
        r = map.rooms.get(map.selected);
      $('districtCrumb').hidden = !group || level === 'overview';
      $('districtCrumb').textContent = group
        ? group.label + ' · ' + group.count + ' fn'
        : '';
      $('districtCrumb').title = group
        ? 'Browse all ' + group.count + ' functions in ' + group.label
        : '';
      $('focusRoom').textContent =
        level === 'detail' && r ? r.label || r.name : 'Focus';
      $('focusRoom').title = 'Focus ' + (r?.label || 'selected room');
    },
    close,
  };
}
