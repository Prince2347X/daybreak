(() => {
  'use strict';

  function history({shift, rows, events}) {
    const notices = [];
    function add(id, time, title, text, target, action, row) {
      notices.push({id, time, title, text, target, action, row});
    }
    const close = events.findLast(event => event.label === 'Shift closed');
    if (shift.exported) {
      add('export', shift.exported.time, 'Review export ready',
        shift.exported.count + ' tests exported after a passing Sonar check. Nothing was merged.', 'queue', 'Review tests');
    }
    if (shift.finished) {
      const failures = rows.filter(row => row.status === 'error').length;
      add('finish', close?.time ?? shift.updated, 'Shift complete',
        rows.length + ' cases reported. ' + failures + ' failed.', 'log', 'View event log');
    }
    for (const row of rows) {
      if (row.status === 'error' || row.status === 'review') {
        add(row.status + '/' + row.id, row.time, row.status === 'error' ? 'Check failed' : 'Test needs investigation',
          row.title || row.id, 'row', 'Inspect case', row);
      }
    }
    const tests = rows.filter(row => row.status === 'protected');
    if (tests.length) {
      add('tests/' + tests.length, tests.at(-1).time, tests.length === 1 ? '1 proposed test' : tests.length + ' proposed tests',
        'Verified against the original and simulated rules. Nothing was merged.', 'queue', 'Review tests');
    }
    if (shift.mode === 'live' && rows.length) {
      const failed = rows.find(row => row.gate?.status === 'FAIL');
      const missing = rows.filter(row => row.gate?.status !== 'PASS');
      const state = failed ? 'failed' : missing.length || !shift.finished ? 'pending' : 'passed';
      const reason = failed?.gate.reason || missing[0]?.gate?.reason || '';
      add('gate/' + state + '/' + missing.length, rows.at(-1).time,
        missing.length && !failed ? 'Incomplete case checks' : 'Sonar checks ' + state, (rows.length - missing.length) + ' of ' + rows.length + ' reported a pass. ' + reason,
        'decision', 'View gate');
    }
    for (const event of events) {
      if (event.label === 'Process restarted') {
        add('restart/' + event.time, event.time, 'Process restarted', 'Check the workflow history for recovery details.', 'log', 'View event log');
      }
    }
    if (shift.started) add('start', shift.started, 'Shift started', shift.total + ' cases scheduled.', 'timeline', 'View timeline');
    const priority = item => item.row?.status === 'error' || item.id.startsWith('gate/failed') ? 0 : item.row ? 1 : 2;
    return notices.sort((a,b) => priority(a) - priority(b) || Date.parse(b.time) - Date.parse(a.time));
  }

  window.mountAlerts = function mountAlerts(context) {
    const {shift, run, openEvidence} = context;
    const items = history(context);
    const key = ['daybreak.read.v1',shift.mode,shift.started].join('/');
    const $ = id => document.getElementById(id);
    const dialog = $('alerts');
    const list = $('alert-list');
    const read = new Set();
    let unreadOnly = false;
    try {
      const stored = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(stored)) for (const id of stored) read.add(id);
    } catch { $('storage-note').hidden = false; }

    function save() {
      try { localStorage.setItem(key, JSON.stringify([...read])); }
      catch { $('storage-note').hidden = false; }
      render();
    }

    function go(item) {
      read.add(item.id);
      save();
      dialog.close();
      if (item.row) return openEvidence(item.row);
      const target = $(item.target);
      if (target.id === 'log') target.open = true;
      target.tabIndex = -1;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'start'});
    }

    function entry(item) {
      const line = document.createElement('li');
      line.className = read.has(item.id) ? 'seen' : 'fresh';
      if (item.row) line.classList.add('attention');
      const link = document.createElement('button');
      link.className = 'alert-link';
      for (const [tag,text] of [['strong',item.title],['time',item.time],['span',item.row ? context.followUp(item.row) : item.text],['b',item.action]]) {
        const part = document.createElement(tag);
        if (tag === 'time' && Number.isFinite(Date.parse(text))) {
          part.dateTime = text;
          part.textContent = new Date(text).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
        } else part.textContent = text;
        link.append(part);
      }
      link.onclick = () => go(item);
      const mark = document.createElement('button');
      mark.className = 'mark';
      mark.textContent = read.has(item.id) ? 'Mark unread' : 'Mark read';
      mark.setAttribute('aria-label', mark.textContent + ' — ' + item.title);
      mark.onclick = () => {
        const index = [...list.children].indexOf(line);
        if (read.has(item.id)) read.delete(item.id);
        else read.add(item.id);
        save();
        (list.children[index]?.querySelector('.mark') ?? $('unread-alerts')).focus();
      };
      line.append(link,mark);
      return line;
    }

    function render() {
      const count = items.filter(item => !read.has(item.id)).length;
      $('badge').hidden = !count;
      $('badge').textContent = count;
      $('bell').setAttribute('aria-label', 'Notifications, ' + count + ' unread');
      $('alerts-meta').textContent = run + ' history · ' + count + ' unread · Local time';
      $('all-alerts').setAttribute('aria-pressed', String(!unreadOnly));
      $('unread-alerts').setAttribute('aria-pressed', String(unreadOnly));
      $('read-all').disabled = !count;
      const shown = items.filter(item => !unreadOnly || !read.has(item.id));
      list.replaceChildren(...shown.map(entry));
      $('alert-empty').hidden = shown.length !== 0;
      $('alert-empty').textContent = unreadOnly ? 'No unread notifications. Review items stay open.' : 'No shift activity yet.';
    }
    $('bell').onclick = () => dialog.showModal();
    $('dismiss').onclick = () => dialog.close();
    $('all-alerts').onclick = () => { unreadOnly = false; render(); };
    $('unread-alerts').onclick = () => { unreadOnly = true; render(); };
    $('read-all').onclick = () => {
      for (const item of items) read.add(item.id);
      save();
      $('all-alerts').focus();
    };
    render();
  };
})();
