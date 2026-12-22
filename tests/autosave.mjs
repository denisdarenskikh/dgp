import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { createContext, runInContext } from 'node:vm';
import test from 'node:test';

// Pass a previous index.html to reproduce the original failure. No credentials or external I/O.
const html = readFileSync(process.argv[2] || new URL('../index.html', import.meta.url), 'utf8');
function section(from, to) {
  const start = html.indexOf(from);
  const end = html.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, 'Missing app section: ' + from);
  return html.slice(start, end);
}
function fn(name) {
  const start = html.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  const lineEnd = html.indexOf('\n', start);
  if (html.slice(start, lineEnd).trimEnd().endsWith('}')) return html.slice(start, lineEnd);
  return html.slice(start, html.indexOf('\n}', lineEnd) + 2);
}

class Clock {
  now = 0;
  nextId = 0;
  pending = new Map();
  setTimeout = (cb, delay = 0) => {
    const id = ++this.nextId;
    this.pending.set(id, { at: this.now + delay, cb });
    return id;
  };
  clearTimeout = id => this.pending.delete(id);
  async advance(ms) {
    const until = this.now + ms;
    await nextTurn();
    for (;;) {
      const job = [...this.pending.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!job || job[1].at > until) break;
      this.now = job[1].at;
      this.pending.delete(job[0]);
      job[1].cb();
      await nextTurn();
    }
    this.now = until;
  }
}
const firstCad = '77:99:9999999:101';
const secondCad = '77:99:9999999:102';
function ledger() {
  const card = { uid: 'in10001', num: 10001, rev: 2, number: '10001', employee: 'Тестовый оператор',
    received: 10, start: 20, saved: null, checked: null, end: null, rejected: null,
    stageLog: [{ stage: 1, at: 20 }], id: '', applicant: 'Синтетический заявитель',
    incoming: 'QA-1', object: 'Тестовый объект', resource: 'Водоснабжение',
    cad: firstCad, cads: [firstCad], packageId: 'a'.repeat(64), serviceNumber: 'QA-XML-1' };
  return { cases: [card], counters: {}, resources: [card.resource], roles: { [card.employee]: 'Оператор' } };
}
const logoutHandler = section("document.addEventListener('click',async e=>{\n const b=e.target.closest?.('[data-staff-login]", 'const recordFields');
const operations = section('function editableFields(c)', "document.addEventListener('change',async e=>");
const model = ['phase', 'cadRows', 'changeCadRows', 'setCads', 'syncField', 'onlineCheck', 'onlineText',
  'onlineAssignFields', 'xmlServiceNumber', 'applicationNumber', 'defaultDocumentBasis', 'onlineOperate', 'onlineVisible', 'validate3', 'validForm', 'act', 'drainChecksBeforeLogout'].map(fn).join('\n');
function tab({ state = ledger(), clock = new Clock(), delay = 300 } = {}) {
  const card = structuredClone(state.cases[0]);
  const calls = [], notices = [], dialogs = [], logout = [], events = {}, windowEvents = {};
  const draws = [];
  const elements = new Map();
  const element = () => ({ inert: false, disabled: false, focus() {}, addEventListener() {}, removeEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; } });
  const $ = sel => { if (!elements.has(sel)) elements.set(sel, element()); return elements.get(sel); };
  const form = $('#form');
  const submit = { type: 'submit', dataset: {}, disabled: false };
  form.elements = [submit];
  form.reportValidity = () => true;
  const button = { ...element(), hasAttribute: v => v === 'data-staff-logout' };
  const bag = { failures: 0, loseAckFor: null, active: 0, maxActive: 0 };
  let lastSaved;
  const ctx = createContext({
    current: card, db: { cases: [card] }, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    structuredClone, onlineClock: () => 100 + Math.floor(clock.now / 1000), day: () => '20.12.2026',
    ownCase: () => true, roleMayHandle: () => true, canInvoke: () => true, accessAction: () => false, geoActions: () => false,
    requireOperator() {}, catalogReady: () => true, draw: () => draws.push({ time: clock.now, saved: card.saved }), go() {}, blankFilters: () => ({}), isOnlineWorkspace: () => true,
    document: { addEventListener(type, cb) { events[type] = cb; }, querySelectorAll: () => [] },
    window: { addEventListener(type, cb) { windowEvents[type] = cb; } }, main: element(), dlg: element(), toast: msg => notices.push(msg),
    modal: (title, body) => dialogs.push({ title, body }), button: () => '', esc: String, $, $$: () => [],
    cadKey: s => s.replace(/:/g, ''), toText: String, renderCadInputs: () => '', cadLineId: () => 'cad',
    intakeExample: () => false, onlineMode: () => true, refreshState: async () => {},
    staffAccount: { logout: false }, staffNow: () => ({ name: card.employee, role: 'Оператор', token: 'test-fixture' }),
    staffFetch: async (path, method) => logout.push([path, method, clock.now]),
    staffSaveSession() {}, location: { reload() {} }, getCase: () => card,
    recordEditor: () => true, archiveLocalInspections: async () => {}, archiveFlush: async () => {},
    onlineTransaction: async (keys, write, cb) => cb({ outbox: {} }), archiveRecordKey: 'outbox',
    archiveCache: new Map(), archiveMutations: 0,
    onlineStage1: ['incoming', 'object', 'address', 'applicant', 'resource', 'rso', 'category', 'cad'],
    onlineStage3: ['kind', 'basis', 'actions', 'act', 'sheets', 'border', 'result', 'note'],
    routes: ['Вернуть в РСО', 'Направить в проектный офис'],
    borders: ['Не определено'], findings: ['Не определено'],
  });
  // The actual queue, event handlers, and revision-checked model run here. The fake transport
  // separates a transactional operation from its delayed acknowledgment, as the online API does.
  ctx.api = async (path, body) => {
    assert.equal(path, '/case');
    calls.push(structuredClone(body));
    bag.maxActive = Math.max(bag.maxActive, ++bag.active);
    try {
      if (bag.failures) {
        bag.failures--;
        await new Promise(resolve => clock.setTimeout(resolve, delay));
        throw Error('Тест: временно нет сети');
      }
      // A retry matching the acknowledged request key returns the original snapshot.
      // Changed fields on a stale revision must go through the normal conflict check.
      const key = JSON.stringify(body);
      if (lastSaved?.key !== key) {
        const transaction = structuredClone(state);
        const snapshot = ctx.onlineOperate(transaction, card.employee, body, {});
        Object.assign(state, transaction);
        lastSaved = { key, snapshot: structuredClone(snapshot) };
      }
      const result = structuredClone(lastSaved.snapshot);
      await new Promise(resolve => clock.setTimeout(resolve, delay));
      if (bag.loseAckFor === body.op) {
        bag.loseAckFor = null;
        const error = Object.assign(Error('Тест: подтверждение не доставлено'), { status: 503 });
        if (body.op === 'register' || body.op === 'issue') error.pendingTransition = body.op;
        throw error;
      }
      return result;
    } finally { bag.active--; }
  };
  // Use the globals from the same app version as its event handlers.
  const globals = section('let operation=', 'function roleMayHandle');
  runInContext([globals, 'let filters={};', operations, model, logoutHandler, section("window.addEventListener('hashchange',async ()=>{", 'function timer(')].join('\n'), ctx);
  return { card, calls, state, clock, bag, notices, dialogs, form, submit,
    edit(field, value, index = 0) {
      let input = form.elements.find(el => el.dataset.caseField === field && el.dataset.cadIndex === String(index));
      if (!input) {
        input = { type: 'text', disabled: false, dataset: { caseField: field, cadIndex: String(index) }, setCustomValidity() {} };
        form.elements.push(input);
      }
      input.value = value;
      ctx.syncField(card, input);
      ctx.queueDraft(card);
    },
    act: ctx.act, flush: ctx.flushDrafts,
    signOut: () => events.click({ target: { closest: () => button } }), logout,
    navigate: () => windowEvents.hashchange(), draws,
    pending: () => runInContext('Boolean(draft || writing)', ctx),
  };
}
async function complete(t, pending) { await t.clock.advance(15_000); await pending; }
function assertRegistered(t) {
  assert.deepEqual(t.dialogs, [], 'Single-tab save must not report a conflict');
  assert.equal(t.card.id, '2026/000001');
  assert.ok(t.card.saved, 'Application must reach identification');
  assert.equal(t.calls.filter(call => call.op === 'register').length, 1);
  assert.equal(t.state.counters['2026'], 1);
  assert.equal(t.card.rev, t.state.cases[0].rev);
  assert.equal(t.bag.maxActive, 1, 'There must be only one in-flight write');
}

test('click immediately after typing drains the debounce before registering', async () => {
  const t = tab();
  t.edit('applicant', 'Новый заявитель');
  await complete(t, t.act('register'));
  assertRegistered(t);
  assert.equal(t.state.cases[0].applicant, 'Новый заявитель');
});
test('registration accepts a historical XML number without overwriting the old incoming field', async () => {
  for (const incoming of ['', 'LEGACY-INTERNAL']) {
    const state = ledger();
    state.cases[0].incoming = incoming;
    const t = tab({ state });
    t.edit('applicant', 'Обновлённый заявитель');
    await complete(t, t.act('register'));
    assertRegistered(t);
    assert.equal(state.cases[0].incoming, incoming);
    assert.equal(state.cases[0].basis, state.cases[0].serviceNumber);
  }
});

for (const delay of [300, 1000, 2000]) {
  test('draft response delayed ' + delay + ' ms, type a second cad at 450 ms and click twice', async () => {
    const t = tab({ delay });
    t.edit('applicant', 'Новый заявитель');
    await t.act('cadAdd');
    await t.clock.advance(450);
    assert.deepEqual(t.calls.map(c => c.op), ['draft']);
    t.edit('cads', secondCad, 1);
    const first = t.act('register'), repeated = t.act('register');
    await complete(t, Promise.all([first, repeated]));
    assertRegistered(t);
    const stored = t.state.cases[0];
    assert.deepEqual(stored.cads, [firstCad, secondCad]);
    assert.equal(stored.applicant, 'Новый заявитель');
    assert.equal(stored.packageId, 'a'.repeat(64));
    assert.equal(stored.serviceNumber, 'QA-XML-1');
    assert.equal(stored.basis, 'QA-XML-1');
    assert.ok(!t.pending());
  });
}
test('more edits during the second draft and multiple flush callers preserve the latest data', async () => {
  const t = tab({ delay: 1000 });
  t.edit('applicant', 'Черновик 1');
  await t.clock.advance(400);
  t.edit('applicant', 'Черновик 2');
  const flushA = t.flush(), flushB = t.flush();
  await t.clock.advance(1100);
  assert.equal(t.calls.length, 2);
  t.edit('applicant', 'Последняя редакция');
  await complete(t, Promise.all([flushA, flushB, t.act('register')]));
  assertRegistered(t);
  assert.equal(t.state.cases[0].applicant, 'Последняя редакция');
});
test('network failure retains the latest fields, blocks logout and permits explicit retry', async () => {
  const t = tab();
  t.bag.failures = 1;
  t.edit('applicant', 'Введено до обрыва');
  await t.clock.advance(400);
  t.edit('applicant', 'Последняя версия без сети');
  await complete(t, t.signOut());
  assert.equal(t.logout.length, 0, 'No logout request while save has failed');
  assert.ok(t.pending(), 'Retain the dirty draft for retry');
  assert.equal(t.form.inert, false);
  assert.ok(t.form.elements.every(el => !el.disabled), 'A draft rejected before commit must remain editable');
  assert.equal(t.card.applicant, 'Последняя версия без сети');
  await complete(t, t.act('register'));
  assertRegistered(t);
  assert.equal(t.state.cases[0].applicant, t.card.applicant);
});
test('issue immediately while a conclusion draft is in flight preserves the final input and document number', async () => {
  const state = ledger();
  Object.assign(state.cases[0], { id: '2026/000038', saved: 31, checked: 32, kind: 'Ручной', basis: 'QA-XML-1',
    border: 'Не определено', result: 'Не определено' });
  const t = tab({ state, delay: 2000 });
  t.edit('note', 'Первый текст');
  await t.clock.advance(450);
  t.edit('note', 'Согласованный текст');
  await complete(t, Promise.all([t.act('issue'), t.act('issue')]));
  assert.deepEqual(t.dialogs, []);
  assert.equal(t.calls.filter(x => x.op === 'issue').length, 1);
  assert.equal(t.state.cases[0].docNo, 'Z 2026/000038');
  assert.equal(t.card.note, 'Согласованный текст');
  assert.equal(t.bag.maxActive, 1);
});
test('logout waits for the last acknowledgement including an explicit registration', async () => {
  const t = tab({ delay: 2000 });
  t.edit('applicant', 'К выходу');
  await t.clock.advance(450);
  t.edit('applicant', 'К выходу, подтверждено');
  const registering = t.act('register'), signingOut = t.signOut();
  await t.clock.advance(1950);
  assert.equal(t.logout.length, 0);
  await complete(t, Promise.all([registering, signingOut]));
  assertRegistered(t);
  assert.equal(t.logout.length, 1);
  assert.equal(t.logout[0][0], '/api/staff/logout');
  assert.equal(t.state.cases[0].applicant, 'К выходу, подтверждено');
});
test('two independent editing contexts retain the genuine revision conflict', async () => {
  const state = ledger(), clock = new Clock();
  const one = tab({ state, clock }), two = tab({ state, clock });
  one.edit('applicant', 'Успешная запись');
  await complete(one, one.act('register'));
  two.edit('applicant', 'Устаревшая редакция');
  await complete(two, two.act('register'));
  assert.equal(two.dialogs.length, 1);
  assert.match(two.dialogs[0].body, /Заявка уже изменена/);
  assert.equal(state.cases[0].applicant, 'Успешная запись');
  assert.equal(state.counters['2026'], 1);
});

test('lost draft acknowledgement followed by further typing replays the original write, then the new fields', async () => {
  const t = tab({ delay: 1000 });
  t.bag.loseAckFor = 'draft';
  t.edit('applicant', 'Первая редакция');
  await t.clock.advance(450);
  t.edit('applicant', 'Последняя редакция после обрыва');
  const firstAttempt = t.act('register');
  await complete(t, firstAttempt);
  assert.equal(t.card.saved, null);
  assert.ok(t.pending());
  assert.equal(t.form.inert, false);
  assert.ok(t.form.elements.every(el => !el.disabled), 'A failed draft must not lock field editing');
  await complete(t, t.act('register'));
  assertRegistered(t);
  assert.equal(t.state.cases[0].applicant, 'Последняя редакция после обрыва');
});
for (const op of ['register', 'issue']) {
  test('lost ' + op + ' acknowledgement locks committed fields, allows retry and restores the accepted result', async () => {
    const state = ledger();
    if (op === 'issue') {
      Object.assign(state.cases[0], { id: '2026/000038', saved: 31, checked: 32, kind: 'Ручной', basis: 'QA-XML-1',
        border: 'Не определено', result: 'Не определено', docNo: '' });
    }
    const t = tab({ state });
    t.bag.loseAckFor = op;
    t.edit(op === 'register' ? 'applicant' : 'note', 'Проверка подтверждения');
    await complete(t, t.act(op));
    const versionAfterCommit = state.cases[0].rev;
    if (op === 'register') {
      assert.equal(t.card.saved, null);
      assert.ok(state.cases[0].saved);
    } else {
      assert.equal(t.card.docNo, '');
      assert.equal(state.cases[0].docNo, 'Z 2026/000038');
    }
    assert.equal(t.form.inert, false);
    assert.equal(t.submit.disabled, false, 'Allow retry while awaiting confirmation');
    const editable = t.form.elements.filter(el => el.dataset.caseField);
    assert.ok(editable.length > 0 && editable.every(el => el.disabled), 'Freeze the pending payload until retry');
    await complete(t, t.act(op));
    assert.deepEqual(t.dialogs, []);
    assert.deepEqual(t.calls.filter(call => call.op === op).map(call => call.rev), [versionAfterCommit-1, versionAfterCommit-1]);
    assert.equal(t.card.rev, versionAfterCommit);
    assert.equal(state.cases[0].rev, versionAfterCommit);
    if (op === 'register') {
      assert.equal(t.card.id, '2026/000001');
      assert.equal(state.counters['2026'], 1);
    } else {
      assert.equal(t.card.docNo, 'Z 2026/000038');
      assert.equal(t.card.note, 'Проверка подтверждения');
    }
  });
}

test('single cadastral number: navigation during an autosave and registration waits for confirmation', async () => {
  const t = tab({ delay: 1000 });
  t.edit('applicant', 'В работе с одним участком');
  await t.clock.advance(450);
  assert.deepEqual(t.calls.map(c => c.op), ['draft']);
  const register = t.act('register'), navigate = t.navigate();
  await t.clock.advance(1000);
  assert.equal(t.draws.length, 0, 'No route redraw while the registration is awaiting its acknowledgement');
  await complete(t, Promise.all([register, navigate]));
  assertRegistered(t);
  assert.deepEqual(t.state.cases[0].cads, [firstCad]);
  assert.ok(t.draws.length > 0 && t.draws.every(d => d.saved));
});

test('a full refresh expires deleted acknowledged cards while retaining pending and concurrently saved work',()=>{
  const make=(num,revision=3,savedRevision=revision)=>({num,id:'case-'+num,revision,savedRevision,work:{base:2}});
  const entries={1:make(1),2:make(2,4,3),3:make(3,4),4:make(4)};
  const cases=Object.values(entries).map(e=>({num:e.num,serviceNumber:'OLD-'+e.num}));
  const values={state:{cases,version:1,counters:{}},outbox:entries},cache=new Map(cases.map(c=>[c.num,{}]));
  const context=createContext({archiveRecordKey:'outbox',archiveCache:cache});
  runInContext(fn('mergeRegistry'),context);
  const snapshot=new Map([['case-1',3],['case-2',3],['case-3',3]]);
  context.mergeRegistry([],{cases:[]},values,{put(){}},snapshot);
  assert.deepEqual(values.state.cases.map(c=>c.num),[2,3,4]);
  assert.deepEqual(Object.keys(entries),['2','3','4']);
  assert.equal(cache.has(1),false);
});
