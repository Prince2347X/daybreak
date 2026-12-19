(function () {
  'use strict';

  const reviewed = new WeakSet();
  const statusOrder = { error: 0, review: 1, protected: 2 };

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(text, onClick) {
    const node = element('button', text);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  function status(row) {
    return row.status === 'errors' ? 'error' : row.status;
  }

  function format(value) {
    if (value === undefined) return 'Unavailable';
    if (typeof value === 'string') return value === '' ? '""' : value;
    try {
      return JSON.stringify(value) ?? 'Unavailable';
    } catch {
      return 'Unavailable';
    }
  }

  function appendEvidence(panel, row) {
    const candidate = row.candidate ?? {};
    const details = row.details ?? {};
    panel.append(element('h4', 'Rule change'),
      element('p', format(row.change ?? row.ruleChange)));

    const error = row.error ?? details.error;
    if (error != null) {
      panel.append(element('p', 'Error: ' + format(error.message ?? error)));
    } else if (status(row) === 'error') {
      panel.append(element('p', row.brief || 'Error details are unavailable.'));
    }

    if (window.SHIFT?.mode === 'repository') {
      panel.append(element('p',row.proof),element('p',row.advice));
      return;
    }
    const trials = Array.isArray(details.proof?.trials) ? details.proof.trials : [];
    panel.append(element('p', trials.length + (trials.length === 1 ? ' trial' : ' trials')));
    const first = trials[0];
    if (first == null) { panel.append(element('p', 'No trial evidence is available.')); return; }

    const table = element('table');
    table.append(element('caption', 'First trial comparison'));
    const header = table.createTHead().insertRow();
    for (const label of ['Input', 'Expected', 'Original', 'Simulated']) {
      const cell = element('th', label);
      cell.scope = 'col';
      header.append(cell);
    }
    const values = table.createTBody().insertRow();
    for (const value of [candidate.args, candidate.expected, first?.original, first?.mutant]) {
      values.insertCell().textContent = format(value);
    }
    panel.append(table);
  }

  function tryBoundary(panel) {
    const demo = element('fieldset', undefined, 'boundary');
    const result = element('p');
    result.setAttribute('role', 'status');
    demo.append(element('legend', 'Try the trial rule'));
    const controls = [13, 14, 15].map(day => button('Day ' + day, () => {
      controls.forEach((control, index) => control.setAttribute('aria-pressed', String(index === day - 13)));
      const original = day < 14;
      const simulated = day <= 14;
      result.textContent = original === simulated
        ? 'Both rules ' + (original ? 'allow' : 'deny') + ' access. The change slips through.'
        : 'Original denies access. Simulation allows it. This test catches the extra day.';
    }));
    demo.append(...controls, result);
    panel.append(demo);
    controls[1].click();
  }

  window.mountQueue = function mountQueue({ rows, open, followUp } = {}) {
    const queue = document.getElementById('queue');
    if (!queue) return;

    const inbox = [];
    let skipped = 0;
    for (const row of Array.isArray(rows) ? rows : []) {
      if (!row || typeof row !== 'object') continue;
      const state = status(row);
      if (state === 'caught') {
        skipped += 1;
      } else if (Object.prototype.hasOwnProperty.call(statusOrder, state)) {
        inbox.push(row);
      }
    }
    inbox.sort((a, b) => statusOrder[status(a)] - statusOrder[status(b)]);

    const heading = element('h2', 'Review queue');
    heading.id = 'queue-heading';
    queue.setAttribute('aria-labelledby', heading.id);
    const count = element('p', '', 'queue-count');
    count.setAttribute('role', 'status');
    const skippedNote = element('p', 'Already covered: ' + skipped +
      '. Existing baseline coverage already caught these cases, so they are not queued for review.');
    const note = element('p', 'Marks clear on reload. They do not approve or merge changes.');
    queue.replaceChildren(heading, count, skippedNote, note);

    function updateCount() {
      const pending = inbox.filter(row => !reviewed.has(row)).length;
      count.textContent = pending + ' pending review';
    }
    updateCount();
    if (!inbox.length) {
      queue.append(element('p', 'No items in the review queue.'));
      return;
    }

    const layout = element('div', undefined, 'queue-layout');
    const list = element('ul', undefined, 'queue-list');
    list.setAttribute('aria-label', 'Review items');
    const panel = element('article', undefined, 'queue-panel');
    panel.id = 'queue-evidence';
    panel.setAttribute('aria-labelledby', 'queue-evidence-heading');
    layout.append(list, panel);
    queue.append(layout);

    const buttons = inbox.map((row, index) => {
      const item = element('li');
      const control = button('', () => select(index));
      control.setAttribute('aria-controls', panel.id);
      item.append(control);
      list.append(item);
      return control;
    });

    function updateButtons(selected) {
      buttons.forEach((control, index) => {
        const row = inbox[index];
        control.textContent = (row.title ?? 'Untitled item') + ' — ' + status(row) +
          (reviewed.has(row) ? ' (marked reviewed)' : '');
        if (index === selected) control.setAttribute('aria-current', 'true');
        else control.removeAttribute('aria-current');
      });
    }

    function select(index) {
      const row = inbox[index];
      updateButtons(index);
      const title = element('h3', row.title ?? 'Untitled item');
      title.id = 'queue-evidence-heading';
      panel.replaceChildren(title, element('p', 'Status: ' + status(row)));
      if (row.status === 'error' && row.id === 'overage-alert' && followUp) {
        panel.append(element('h4', 'Next step'), element('p', followUp(row)));
      } else {
        appendEvidence(panel, row);
      }
      if (row.id === 'trial-expiry' && row.change === '(elapsedDays < 14) → (elapsedDays <= 14)') tryBoundary(panel);

      const actions = element('div', undefined, 'queue-actions');
      const openEvidence = button('Open evidence', () => open(row));
      openEvidence.disabled = typeof open !== 'function';
      const mark = button('', () => {
        if (reviewed.has(row)) reviewed.delete(row);
        else reviewed.add(row);
        updateMark();
        updateButtons(index);
        updateCount();
      });
      function updateMark() {
        mark.textContent = reviewed.has(row) ? 'Undo mark reviewed' : 'Mark reviewed';
      }
      updateMark();
      actions.append(openEvidence, mark);
      panel.append(actions);
    }

    select(0);
  };
}());
