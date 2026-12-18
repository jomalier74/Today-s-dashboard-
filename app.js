/* Today — study & routine app. Data lives on the device (localStorage) and can sync through Firebase. */
'use strict';

// ---------- storage ----------
const KEY = 'today.v1', SYNC_KEY = 'today.sync.v1';
const uid = () => Math.random().toString(36).slice(2, 10);
const pad = (n) => String(n).padStart(2, '0');
const dstr = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const todayStr = () => dstr(new Date());
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dstr(d); };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

const STEP_TEMPLATES = {
  test: ['Gather notes and the study guide', 'Make flashcards for key terms', 'Quiz myself (Learn & Play)', 'Redo practice questions', 'Review what I missed'],
  essay: ['Read the prompt and underline what it asks', 'Brain-dump ideas (5 min)', 'Make a simple outline', 'Write the first draft (ugly is OK)', 'Fix and proofread'],
  worksheet: ['Get the worksheet out', 'Do the first half', 'Short break', 'Do the second half', 'Check answers and pack it'],
  project: ['List what the project needs', 'Collect materials or sources', 'Do part 1', 'Do part 2', 'Final check and pack it'],
  reading: ['Skim headings and pictures', 'Read the first half', 'Write 3 key points', 'Read the second half', 'Write 3 more key points'],
  other: ['Figure out the first step', 'Do it for one sprint', 'Check it off and pack it']
};

function defaults() {
  return {
    v: 1, updatedAt: 0,
    settings: {
      name: '', wake: '06:30', study: '15:45', freeAt: '17:30',
      sprintMin: 15, breakMin: 5, sprintGoal: 4,
      schedule: [
        { time: '07:45', name: 'Homeroom' }, { time: '08:00', name: 'English' }, { time: '09:00', name: 'Biology' },
        { time: '10:00', name: 'Algebra II' }, { time: '10:50', name: 'Lunch' }, { time: '11:30', name: 'History' },
        { time: '12:30', name: 'Art' }, { time: '14:30', name: 'School out' }
      ],
      freeActivities: ['Pool with friends', 'Hang out / text friends', 'Me time'],
      morning: ['Out of bed (no snooze!)', 'Shower and get dressed', 'Eat breakfast', 'Meds / water', 'Teeth and hair'],
      bag: ['Homework in folder', 'Chromebook / laptop charged', 'Charger', 'Pencil case', 'Lunch or money', 'Gym clothes (if gym today)'],
      messages: [
        'Studies first. Then it\'s your time.',
        'Pool and friends will still be there at free time. They\'re more fun with nothing hanging over you.',
        'Just start the timer. Starting is the hardest part.',
        'One step at a time. You don\'t have to do it all right now.',
        'Phone face down. 15 minutes. You\'ve got this.'
      ]
    },
    tasks: [
      { id: uid(), subject: 'Biology', title: 'Chapter 6 test', type: 'test', due: addDays(1), steps: STEP_TEMPLATES.test.map((t) => ({ t, done: false })) },
      { id: uid(), subject: 'English', title: 'Essay draft', type: 'essay', due: addDays(2), steps: STEP_TEMPLATES.essay.map((t) => ({ t, done: false })) },
      { id: uid(), subject: 'History', title: 'Worksheet 4', type: 'worksheet', due: addDays(4), steps: STEP_TEMPLATES.worksheet.map((t) => ({ t, done: false })) }
    ],
    currentTask: null,
    events: [],
    decks: [{
      id: uid(), name: 'Bio: cell parts (sample)', best: { match: 0, speed: 0 },
      cards: [
        ['Mitochondria', 'Makes energy (ATP) for the cell'], ['Nucleus', 'Holds the cell\'s DNA'],
        ['Ribosome', 'Makes proteins'], ['Cell membrane', 'Controls what enters and leaves'],
        ['Chloroplast', 'Does photosynthesis in plant cells'], ['Cell wall', 'Stiff layer that supports plant cells'],
        ['Vacuole', 'Stores water and nutrients'], ['Cytoplasm', 'Jelly-like fluid that fills the cell']
      ].map(([q, a]) => ({ id: uid(), q, a, box: 1, right: 0, missed: 0 }))
    }],
    dumps: [],
    checks: { date: '', morning: {}, bag: {} },
    log: {},
    points: 0,
    alarmsFired: {}
  };
}

let S = lsGet(KEY);
if (!S || S.v !== 1) { S = defaults(); S.tasks = []; S.decks = []; S.settings.schedule = []; }
S.events = S.events || [];
S.notes = S.notes || [];
S.lectures = S.lectures || [];
S.attachments = S.attachments || [];
S.tutorLog = S.tutorLog || [];
S.diary = S.diary || {};
S.myday = S.myday || {};
if (!Array.isArray(S.reminders)) S.reminders = [
  { id: uid(), emoji: '⏰', text: 'Wake up', time: S.settings.wake || '07:00', days: [1, 2, 3, 4, 5], date: '', on: true, alarm: true },
  { id: uid(), emoji: '📚', text: 'Study time', time: S.settings.study || '15:30', days: [1, 2, 3, 4], date: '', on: true, alarm: false }
];
S.timelog = S.timelog || {};
S.settings.goals = S.settings.goals || [];
S.settings.schedule.forEach((c) => { if (!c.id) c.id = uid(); });
if (!S.cleaned1) {
  const sampleTasks = ['Biology|Chapter 6 test', 'English|Essay draft', 'History|Worksheet 4'];
  const sampleClasses = ['07:45|Homeroom', '08:00|English', '09:00|Biology', '10:00|Algebra II', '10:50|Lunch', '11:30|History', '12:30|Art', '14:30|School out'];
  S.tasks = S.tasks.filter((t) => !sampleTasks.includes(t.subject + '|' + t.title));
  S.decks = S.decks.filter((d) => d.name !== 'Bio: cell parts (sample)');
  S.settings.schedule = S.settings.schedule.filter((c) => c.days || !sampleClasses.includes(c.time + '|' + c.name));
  if (S.currentTask && !S.tasks.some((t) => t.id === S.currentTask)) S.currentTask = null;
  S.cleaned1 = true;
  lsSet(KEY, S);
}
let SYNC = lsGet(SYNC_KEY) || { deviceId: uid(), key: null, status: 'off' };
lsSet(SYNC_KEY, SYNC);

function save(opts) {
  S.updatedAt = Date.now();
  lsSet(KEY, S);
  if (!(opts && opts.noPush)) Sync.schedulePush();
}
function logDay(d) { d = d || todayStr(); if (!S.log[d]) S.log[d] = { minutes: 0, sprints: 0, steps: 0 }; return S.log[d]; }
function addPoints(n) { S.points = (S.points || 0) + n; }
function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
}

// ---------- icons ----------
const I = (p, sz) => `<svg width="${sz || 24}" height="${sz || 24}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const IC = {
  note: '<path d="M4 7h16M4 12h10M4 17h7"/><circle cx="18" cy="16" r="3"/>',
  upload: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  cards: '<rect x="3" y="6" width="14" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v12"/>',
  quiz: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01"/>',
  school: '<path d="M3 9l9-5 9 5-9 5z"/><path d="M7 11.5V16c0 1.5 2.5 3 5 3s5-1.5 5-3v-4.5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  rec: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="currentColor"/>',
  starf: '<path fill="currentColor" d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  clip: '<path d="M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  tutor: '<path d="M12 3l1.8 3.9L18 8.5l-3 3 .7 4.2L12 13.8 8.3 15.7 9 11.5l-3-3 4.2-1.6z"/><path d="M5 20h14"/>',
  send: '<path d="M4 12l16-8-6 16-2.5-6.5z"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  stopwatch: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10 21a2 2 0 0 0 4 0"/>',
  home: '<path d="M3 11l9-8 9 8v10H3z"/><path d="M9 21v-6h6v6"/>',
  today: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M8 2v4M16 2v4"/>',
  hw: '<path d="M4 4h12l4 4v12H4z"/><path d="M8 12h8M8 16h6"/>',
  learn: '<path d="M6 4h12v16H6z"/><path d="M9 9h6M9 13h4"/><circle cx="17" cy="17" r="4" fill="currentColor" stroke="none" opacity=".35"/>',
  dump: '<path d="M12 3a6 6 0 0 0-3 11v3h6v-3a6 6 0 0 0-3-11z"/><path d="M9 21h6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  flame: '<path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 3 3 5 1-1 1-3 0-9z"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'
};
const mic = (sel) => `<button type="button" class="iconbtn mic" aria-label="Say it instead of typing" data-a="mic" data-target="${String(sel).replace(/"/g, "'")}">${I(IC.mic, 24)}</button>`;

// ---------- easy homework entry: "bio test friday" ----------
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const QA = { subject: '', type: 'other', due: '', manual: {}, title: '' };
function classList() {
  const names = S.settings.schedule.filter((c) => !c.archived).map((p) => p.name.trim()).filter((n) => n && !/homeroom|lunch|school out|break|recess|advisory/i.test(n));
  return [...new Set(names)];
}
function dueFromText(t) {
  const now = new Date();
  if (/\b(today|tonight)\b/.test(t)) return addDays(0);
  if (/\b(tomorrow|tmrw|tmr|tomorow)\b/.test(t)) return addDays(1);
  if (/\bnext week\b/.test(t)) return addDays(7);
  const m = t.match(/\b(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*\b/);
  if (m) { const want = DAYS.indexOf(m[1].slice(0, 3)); let diff = (want - now.getDay() + 7) % 7; if (diff === 0) diff = 7; return addDays(diff); }
  const d = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (d) { const dt = new Date(now.getFullYear(), +d[1] - 1, +d[2]); if (dt < new Date(dstr(now) + 'T00:00')) dt.setFullYear(dt.getFullYear() + 1); return dstr(dt); }
  return '';
}
function typeFromText(t) {
  if (/\b(test|exam|quiz|final|midterm)\b/.test(t)) return 'test';
  if (/\b(project|poster|presentation|lab|model|slides)\b/.test(t)) return 'project';
  if (/\b(essay|paper|write|writing|report|paragraph|journal)\b/.test(t)) return 'essay';
  if (/\b(read|reading|chapter|ch|novel|book)\b/.test(t)) return 'reading';
  if (/\b(worksheet|sheet|problems|questions|homework|hw|packet|pages?|p\d+)\b/.test(t)) return 'worksheet';
  return '';
}
function subjectFromText(t) {
  const classes = classList();
  const alias = { math: /algebra|geometry|calc|math|trig|stat/i, sci: /bio|chem|physic|science/i, eng: /english|lit|language arts|ela/i, hist: /history|social|gov|civics/i, span: /spanish/i, french: /french/i, pe: /\bpe\b|gym|physical/i };
  for (const c of classes) {
    const lc = c.toLowerCase();
    if (t.includes(lc)) return c;
    const words = t.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    if (words.some((w) => lc.startsWith(w) || lc.split(/\s+/).some((p) => p.startsWith(w)))) return c;
  }
  for (const [word, re] of Object.entries(alias)) {
    if (new RegExp('\\b' + word).test(t)) { const c = classes.find((x) => re.test(x)); if (c) return c; }
  }
  return '';
}
function cleanTitle(raw) {
  let s = raw.replace(/\b(due\s+)?(today|tonight|tomorrow|tmrw|tmr|next week|on\s+)?\s*\b(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*\b/gi, ' ')
    .replace(/\b(due\s+)?(today|tonight|tomorrow|tmrw|tmr|next week)\b/gi, ' ').replace(/\b(due\s+)?\d{1,2}\/\d{1,2}\b/g, ' ').replace(/\bdue\b/gi, ' ').replace(/\s+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : raw.trim();
}
function qaReset() { QA.subject = ''; QA.type = 'other'; QA.due = addDays(1); QA.manual = {}; QA.title = ''; }
qaReset();
function qaParse(input) {
  const raw = input.value, t = raw.toLowerCase();
  QA.title = cleanTitle(raw);
  if (!QA.manual.subject) QA.subject = subjectFromText(t);
  if (!QA.manual.type) QA.type = typeFromText(t) || 'other';
  if (!QA.manual.due) QA.due = dueFromText(t) || addDays(1);
  qaPaint(input.closest('form'));
}
function qaPaint(form) {
  if (!form) return;
  form.querySelectorAll('[data-a=qa-pick]').forEach((b) => { const on = QA[b.dataset.g] === b.dataset.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const dd = form.querySelector('[data-qa-date]'); if (dd) dd.value = QA.due;
  const sum = form.querySelector('[data-qa-sum]');
  if (sum) sum.innerHTML = QA.title ? `Adding: <b>${esc((QA.subject ? QA.subject + ': ' : '') + QA.title)}</b>, due ${esc(new Date(QA.due + 'T00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }))}` : '';
}
function quickAddHTML() {
  const chip = (g, v, label) => `<button type="button" class="chipbtn ${QA[g] === v ? 'on' : ''}" aria-pressed="${QA[g] === v}" data-a="qa-pick" data-g="${g}" data-v="${esc(v)}">${esc(label)}</button>`;
  const dueChips = [[0, 'Today'], [1, 'Tomorrow']];
  for (let i = 2; i <= 6; i++) { const d = new Date(); d.setDate(d.getDate() + i); dueChips.push([i, d.toLocaleDateString(undefined, { weekday: 'short' })]); }
  dueChips.push([7, 'Next week']);
  return `<form data-form="qa" style="display:flex;flex-direction:column;gap:14px">
    <label class="f" style="font-size:16px;color:var(--ink)">What's the homework?
      <span class="row" style="gap:8px"><input type="text" name="qtext" data-qa-text placeholder='Type or say it: "bio test friday"' autocomplete="off" enterkeyhint="done" required style="font-size:20px;min-height:56px">${mic('[data-qa-text]')}</span></label>
    <div class="f">Class <span class="row wrap" style="gap:8px">${classList().map((c) => chip('subject', c, c)).join('')}${chip('subject', 'Other', 'Other')}</span></div>
    <div class="f">Type <span class="row wrap" style="gap:8px">${[['test', 'Test / quiz'], ['worksheet', 'Worksheet'], ['essay', 'Writing'], ['reading', 'Reading'], ['project', 'Project'], ['other', 'Other']].map(([k, n]) => chip('type', k, n)).join('')}</span></div>
    <div class="f">Due <span class="row wrap" style="gap:8px">${dueChips.map(([n, l]) => chip('due', addDays(n), l)).join('')}<input type="date" data-qa-date value="${QA.due}" aria-label="Other date" style="width:auto;min-height:44px"></span></div>
    <div class="small" data-qa-sum></div>
    <button class="btn" type="submit" style="min-height:60px;font-size:19px">Add it</button>
  </form>`;
}
function openAddMenu() {
  showOverlay(`<div class="row between"><h2 class="title">Add something</h2><button class="iconbtn" aria-label="Close" data-a="ovl-close">${I(IC.x)}</button></div>
    <div style="display:flex;flex-direction:column;gap:12px">
      <button class="mode" style="background:#2563EB;min-height:88px" data-a="add-hw"><b>Homework</b><span>"bio test friday"</span></button>
      <button class="mode" style="background:#7C3AED;min-height:88px" data-a="add-card"><b>Flashcards</b><span>Front, Enter, back, Enter. Repeat.</span></button>
      <button class="mode" style="background:#0D9488;min-height:88px" data-a="add-ev"><b>Appointment or class</b><span>"dentist tuesday 3pm"</span></button>
      <button class="mode" style="background:#D97706;min-height:88px" data-a="park"><b>Park a thought</b><span>Get it out of your head for later</span></button>
    </div>`);
}
function openAddHW(subject) {
  qaReset(); if (subject) { QA.subject = subject; QA.manual.subject = true; }
  showOverlay(`<div class="row between"><h2 class="title">Add homework</h2><button class="iconbtn" aria-label="Close" data-a="ovl-close">${I(IC.x)}</button></div>${quickAddHTML()}`);
  document.querySelector('.overlay .card').style.maxWidth = '720px';
  qaPaint(document.querySelector('.overlay [data-form=qa]'));
  setTimeout(() => { const i = document.querySelector('.overlay [data-qa-text]'); if (i) i.focus(); }, 50);
}
let lastDeck = null;
function openAddCard() {
  const d = deckById(lastDeck) || S.decks[S.decks.length - 1];
  lastDeck = d ? d.id : null;
  showOverlay(`<div class="row between"><h2 class="title">Add flashcards</h2><button class="iconbtn" aria-label="Close" data-a="ovl-close">${I(IC.x)}</button></div>
    <form data-form="addcard" data-ovl="1" style="display:flex;flex-direction:column;gap:12px">
      <div class="f">Which set? <span class="row wrap" style="gap:8px">${S.decks.map((x) => `<button type="button" class="chipbtn ${x.id === lastDeck ? 'on' : ''}" data-a="pickdeck" data-id="${x.id}">${esc(x.name)}</button>`).join('')}</span>
        <input type="text" name="newdeck" placeholder="…or name a new set (e.g. Spanish ch. 3)"></div>
      <label class="f">Front<span class="row" style="gap:8px"><input type="text" name="q" autocomplete="off" enterkeyhint="next" required>${mic('[name=q]')}</span></label>
      <label class="f">Back<span class="row" style="gap:8px"><input type="text" name="a" autocomplete="off" enterkeyhint="done" required>${mic('[name=a]')}</span></label>
      <button class="btn" type="submit">Add card</button>
      <div class="small muted" data-cardcount></div>
    </form>`);
  setTimeout(() => { const i = document.querySelector('.overlay [name=q]'); if (i) i.focus(); }, 50);
}
const check = (on) => `<span class="box">${on ? I(IC.check, 18).replace('currentColor', '#fff') : ''}</span>`;

// ---------- time helpers ----------
const toMin = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
const fmt12 = (hhmm) => { let [h, m] = hhmm.split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + pad(m) + ' ' + ap; };
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const isWeekend = () => [0, 6].includes(new Date().getDay());
function dueChip(due) {
  const diff = Math.round((new Date(due + 'T00:00') - new Date(todayStr() + 'T00:00')) / 864e5);
  if (diff < 0) return '<span class="chip c-red">Late</span>';
  if (diff === 0) return '<span class="chip c-red">Today</span>';
  if (diff === 1) return '<span class="chip c-orange">Tomorrow</span>';
  const name = new Date(due + 'T00:00').toLocaleDateString(undefined, { weekday: 'short' });
  if (diff <= 3) return `<span class="chip c-yellow">${name}</span>`;
  if (diff <= 7) return `<span class="chip c-blue">${name}</span>`;
  return `<span class="chip c-gray">${new Date(due + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>`;
}
const activeClasses = () => S.settings.schedule.filter((c) => !c.archived);
const classDays = (p) => (p.days && p.days.length ? p.days : [1, 2, 3, 4, 5]);
function classesOn(dateStr) {
  const wd = new Date(dateStr + 'T00:00').getDay();
  return activeClasses().filter((p) => classDays(p).includes(wd)).sort((a, b) => toMin(a.time) - toMin(b.time));
}
function nowNext() {
  const sched = classesOn(todayStr());
  const n = nowMin();
  if (!sched.length) return { now: null, next: null, idx: -1, sched };
  for (let i = 0; i < sched.length; i++) {
    const start = toMin(sched[i].time), end = sched[i].end ? toMin(sched[i].end) : (i + 1 < sched.length ? toMin(sched[i + 1].time) : start + 50);
    if (n >= start && n < end) return { now: sched[i], start, end, next: sched[i + 1] || null, idx: i, sched };
    if (n < start) return { now: null, next: sched[i], idx: -1, sched };
  }
  return { now: null, next: null, idx: -1, sched, after: true };
}
function streak() {
  let c = 0; const d = new Date();
  if (!(S.log[dstr(d)] && S.log[dstr(d)].sprints)) d.setDate(d.getDate() - 1);
  while (S.log[dstr(d)] && S.log[dstr(d)].sprints > 0) { c++; d.setDate(d.getDate() - 1); }
  return c;
}
function resetChecksIfNewDay() {
  if (S.checks.date !== todayStr()) { S.checks = { date: todayStr(), morning: {}, bag: {} }; save({ noPush: true }); }
}

// ---------- focus sounds (generated, works offline) ----------
const Sound = {
  ctx: null, node: null, gain: null, kind: 'off', vol: 0.4,
  ensure() { if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (C) this.ctx = new C(); } return this.ctx; },
  play(kind) {
    this.stop(); this.kind = kind; if (kind === 'off') return;
    const ctx = this.ensure(); if (!ctx) return; ctx.resume();
    const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w * 0.35;
      else if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
      else { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.11; }
    }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    this.gain = ctx.createGain(); this.gain.gain.value = this.vol;
    let out = src;
    if (kind === 'rain') { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; src.connect(f); out = f; }
    out.connect(this.gain).connect(ctx.destination); src.start(); this.node = src;
  },
  stop() { if (this.node) { try { this.node.stop(); } catch (e) {} this.node = null; } },
  setVol(v) { this.vol = v; if (this.gain) this.gain.gain.value = v; },
  chime(times) {
    const ctx = this.ensure(); if (!ctx) return; ctx.resume();
    for (let k = 0; k < (times || 2); k++) {
      [660, 880].forEach((f, j) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + k * 0.7 + j * 0.18;
        o.frequency.value = f; o.type = 'sine'; g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.65);
      });
    }
  }
};

// ---------- focus timer ----------
const T = { mode: 'focus', left: null, running: false, endAt: 0, h: null };
function timerTotal() { return (T.mode === 'focus' ? S.settings.sprintMin : S.settings.breakMin) * 60; }
function timerLeft() { if (T.left == null) T.left = timerTotal(); return T.running ? Math.max(0, Math.round((T.endAt - Date.now()) / 1000)) : T.left; }
function timerStart() {
  Sound.ensure();
  const wasIdle = route === 'today' && timerIdle();
  T.endAt = Date.now() + timerLeft() * 1000; T.running = true;
  if (T.mode === 'focus' && Sound.kind !== 'off') Sound.play(Sound.kind);
  clearInterval(T.h); T.h = setInterval(timerTick, 500);
  if (wasIdle && !document.querySelector('.overlay')) render(); else paintTimer();
}
function timerPause() { T.left = timerLeft(); T.running = false; clearInterval(T.h); Sound.stop(); paintTimer(); }
function timerReset() { timerPause(); T.mode = 'focus'; T.left = timerTotal(); if (route === 'today') render(); else paintTimer(); }
function timerTick() {
  const left = timerLeft();
  if (left <= 0) {
    clearInterval(T.h); T.running = false; Sound.stop(); Sound.chime(3);
    if (T.mode === 'focus') {
      const l = logDay(); l.sprints++; l.minutes += S.settings.sprintMin; addPoints(10); save();
      T.mode = 'break'; T.left = timerTotal();
      showOverlay(`<h2 class="title">Sprint done! +10 pts</h2><p class="sub">Take a ${S.settings.breakMin}-minute break. Stand up, stretch, get water.</p><div class="row"><button class="btn green" data-a="ovl-break">Start break</button><button class="btn ghost" data-a="ovl-close">Later</button></div>`);
    } else {
      T.mode = 'focus'; T.left = timerTotal();
      showOverlay(`<h2 class="title">Break's over</h2><p class="sub">${esc(pickMsg())}</p><div class="row"><button class="btn" data-a="ovl-sprint">Start next sprint</button><button class="btn ghost" data-a="ovl-close">Not yet</button></div>`);
    }
    render(); return;
  }
  paintTimer();
}
function paintTimer() {
  const left = timerLeft(), tot = timerTotal();
  const c = document.getElementById('clock'); if (!c) return;
  c.textContent = pad(Math.floor(left / 60)) + ':' + pad(left % 60);
  const r = document.getElementById('ring'); if (r) { r.setAttribute('stroke-dashoffset', String(653.45 * (1 - left / tot))); r.setAttribute('stroke', T.mode === 'focus' ? '#2563EB' : '#16A34A'); }
  const b = document.getElementById('runbtn'); if (b) b.textContent = T.running ? 'Pause' : (left < tot ? 'Resume' : (T.mode === 'focus' ? 'Start sprint' : 'Start break'));
  const m = document.getElementById('modelbl'); if (m) m.textContent = T.mode === 'focus' ? 'then a ' + S.settings.breakMin + '-min break' : 'break time';
}
function pickMsg() { const m = S.settings.messages; return m[Math.floor(Math.random() * m.length)] || ''; }

// ---------- overlay ----------
function showOverlay(html) { document.getElementById('layer').innerHTML = `<div class="overlay"><div class="card">${html}</div></div>`; }
function closeOverlay() { document.getElementById('layer').innerHTML = ''; }

// ---------- in-app alarms (when the app is open) ----------
function checkAlarms() {
  const now = new Date(), hm = pad(now.getHours()) + ':' + pad(now.getMinutes()), d = todayStr();
  const wd = now.getDay();
  const list = [
    { k: 'wake', time: S.settings.wake, on: wd >= 1 && wd <= 5, title: 'Good morning!', msg: 'Up and at it. Breakfast, then bag check.', go: 'morning' },
    { k: 'study', time: S.settings.study, on: wd >= 1 && wd <= 4, title: 'Study time', msg: 'Phone down, timer on. Free time at ' + fmt12(S.settings.freeAt) + '.', go: 'today' }
  ];
  S.events.filter((e) => e.date === d && e.time).forEach((e) => {
    const id = d + 'ev' + e.id;
    if (toMin(e.time) - (now.getHours() * 60 + now.getMinutes()) === 15 && !S.alarmsFired[id]) {
      S.alarmsFired[id] = true; save({ noPush: true }); Sound.chime(3);
      showOverlay(`<h2 class="title">In 15 minutes</h2><p class="sub" style="font-size:18px">${esc(e.title)} at ${fmt12(e.time)}</p><div class="row"><button class="btn" data-a="ovl-close">OK</button></div>`);
    }
  });
  const list2 = S.reminders.filter((r) => r.on && (r.date ? r.date === d : (r.days || []).includes(wd))).map((r) => ({ k: r.id, time: r.time, on: true, title: (r.emoji || '🔔') + ' ' + r.text, msg: r.alarm ? 'Time to get going!' : 'Reminder', go: /wake/i.test(r.text) ? 'morning' : 'today' }));
  list2.forEach((a) => {
    const id = d + a.k;
    if (a.on && a.time === hm && !S.alarmsFired[id]) {
      S.alarmsFired = { [id]: true }; save({ noPush: true }); Sound.chime(4);
      showOverlay(`<h2 class="title">${a.title}</h2><p class="sub" style="font-size:18px">${esc(a.msg)}</p><div class="row"><a class="btn" style="display:inline-flex;align-items:center;text-decoration:none" href="#${a.go}" data-a="ovl-close">Let's go</a></div>`);
    }
  });
}

// ---------- views ----------
let route = 'today';
const learnState = { deck: null, mode: null };
const NAV = [['today', 'Home', IC.home], ['calendar', 'Calendar', IC.today], ['school', 'School', IC.school], ['learn', 'Study', IC.learn], ['tutor', 'AI Helper', IC.tutor], ['homework', 'Homework', IC.hw], ['notes', 'Notes', IC.note], ['lectures', 'Recordings', IC.rec], ['files', 'Files', IC.clip], ['classes', 'Edit classes', IC.school], ['dump', 'Brain dump', IC.dump], ['morning', 'Morning', IC.sun], ['progress', 'Progress', IC.chart], ['settings', 'Settings', IC.gear]];
const MAIN = ['today', 'calendar', 'school', 'learn', 'tutor'];

function header(title, sub) {
  return `<div class="row between wrap"><div><div class="sub">${sub || new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div><h1 class="title">${title}</h1></div>
  <div class="row" style="gap:10px"><span class="pill" style="background:#FFF7ED;color:#9A3412">${I(IC.flame, 20)} ${streak()}-day streak</span><span class="pill" style="background:#EEF2FF;color:#3730A3">${I(IC.star, 20)} ${S.points || 0} pts</span></div></div>`;
}
function currentTask() {
  let t = S.tasks.find((x) => x.id === S.currentTask);
  if (!t) t = [...S.tasks].sort((a, b) => a.due.localeCompare(b.due))[0];
  return t || null;
}

const V = {};
function timerIdle() { return !T.running && T.mode === 'focus' && timerLeft() === timerTotal(); }
function timeWords(d) {
  const N = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  const m = Math.round(d.getMinutes() / 5) * 5; let h = d.getHours() % 12; let nh = (h + 1) % 12;
  const hw = N[h] || 'twelve', nw = N[nh] || 'twelve';
  const map = { 0: hw + " o'clock", 5: 'five past ' + hw, 10: 'ten past ' + hw, 15: 'quarter past ' + hw, 20: 'twenty past ' + hw, 25: 'twenty-five past ' + hw, 30: 'half past ' + hw, 35: 'twenty-five to ' + nw, 40: 'twenty to ' + nw, 45: 'quarter to ' + nw, 50: 'ten to ' + nw, 55: 'five to ' + nw, 60: nw + " o'clock" };
  const part = d.getHours() < 12 ? 'in the morning' : d.getHours() < 17 ? 'in the afternoon' : d.getHours() < 21 ? 'in the evening' : 'at night';
  return "It's " + map[m] + ' ' + part;
}
function clockFace() {
  const st = S.settings.clockStyle || 'digital';
  if (st === 'analog') {
    const dots = Array.from({ length: 60 }, (_, i) => i % 5 ? `<circle cx="100" cy="17" r="1.1" fill="#CBD5E1" transform="rotate(${i * 6} 100 100)"/>` : '').join('');
    const marks = Array.from({ length: 12 }, (_, i) => i % 3 ? `<line x1="100" y1="15" x2="100" y2="23" stroke="#94A3B8" stroke-width="3" stroke-linecap="round" transform="rotate(${i * 30} 100 100)"/>` : '').join('');
    const nums = [['12', 100, 37], ['3', 166, 106], ['6', 100, 174], ['9', 34, 106]].map(([t, x, y]) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="19" font-weight="800" fill="#0F172A" font-family="Inter,system-ui,sans-serif">${t}</text>`).join('');
    const ap = new Date().getHours() < 12 ? 'AM' : 'PM';
    return `<svg class="analog modern" viewBox="0 0 200 200" role="img" aria-label="${wallTime()}" id="analog">
      <circle cx="100" cy="100" r="97" fill="#EEF2FF"/>
      <circle cx="100" cy="100" r="90" fill="#FFFFFF"/>
      ${dots}${marks}${nums}
      <text id="aap" x="100" y="138" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="2" fill="#94A3B8" font-family="Inter,system-ui,sans-serif">${ap}</text>
      <line id="hh" x1="100" y1="106" x2="100" y2="58" stroke="#0F172A" stroke-width="7" stroke-linecap="round"/>
      <line id="mh" x1="100" y1="108" x2="100" y2="32" stroke="#334155" stroke-width="4.5" stroke-linecap="round"/>
      <g id="sh"><line x1="100" y1="120" x2="100" y2="26" stroke="#F97316" stroke-width="2" stroke-linecap="round"/><circle cx="100" cy="100" r="5.5" fill="#F97316"/></g>
      <circle cx="100" cy="100" r="2.2" fill="#FFFFFF"/></svg>`;
  }
  if (st === 'words') return `<div class="wc-words" id="wcwords">${timeWords(new Date())}</div><div class="wc-small" id="wctime">${wallTime()}</div>`;
  return `<div class="wc-time" id="wcdig">${digHTML()}</div>`;
}
function tickClock() {
  const d = new Date();
  const w = document.getElementById('wctime'); if (w) w.textContent = wallTime();
  const dg = document.getElementById('wcdig'); if (dg) dg.innerHTML = digHTML();
  const ww = document.getElementById('wcwords'); if (ww) ww.textContent = timeWords(d);
  const a = document.getElementById('analog');
  if (a) {
    const s2 = d.getSeconds(), m = d.getMinutes() + s2 / 60, h = (d.getHours() % 12) + m / 60;
    a.querySelector('#hh').setAttribute('transform', `rotate(${h * 30} 100 100)`);
    a.querySelector('#mh').setAttribute('transform', `rotate(${m * 6} 100 100)`);
    a.querySelector('#sh').setAttribute('transform', `rotate(${s2 * 6} 100 100)`);
    a.setAttribute('aria-label', wallTime());
    const ap = a.querySelector('#aap'); if (ap) ap.textContent = d.getHours() < 12 ? 'AM' : 'PM';
  }
}
function digHTML() { const t = wallTime(), m = t.match(/^(.*?)\s*([AaPp]\.?\s?[Mm]\.?)$/); return m ? `${m[1]}<span class="ampm">${m[2]}</span>` : t; }
function wallTime() { return new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
function nextAlarmText() {
  const now = new Date(), cand = [];
  for (let i = 0; i < 8; i++) {
    const d = new Date(now); d.setDate(now.getDate() + i); const wd = d.getDay();
    [['Wake up', S.settings.wake, wd >= 1 && wd <= 5], ['Study time', S.settings.study, wd >= 1 && wd <= 4]].forEach(([n, t, on]) => {
      if (!on || !t) return; const [h, m] = t.split(':').map(Number); const at = new Date(d); at.setHours(h, m, 0, 0);
      if (at > now) cand.push({ at, n });
    });
    if (cand.length) break;
  }
  if (!cand.length) return 'No alarms set';
  const c = cand.sort((a, b) => a.at - b.at)[0];
  const day = dstr(c.at) === todayStr() ? 'today' : (dstr(c.at) === addDays(1) ? 'tomorrow' : c.at.toLocaleDateString(undefined, { weekday: 'long' }));
  return 'Next alarm: <b>' + c.n + '</b> ' + day + ' ' + c.at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
function openAlarms() {
  const s = S.settings;
  showOverlay(`<div class="row between"><h2 class="title">Alarms</h2><button class="iconbtn" aria-label="Close" data-a="ovl-close">${I(IC.x)}</button></div>
    <div class="row" style="gap:12px"><label class="f" style="flex:1">Wake up (Mon–Fri)<input type="time" data-set="wake" value="${s.wake}" style="font-size:22px;min-height:60px"></label>
    <label class="f" style="flex:1">Study time (Mon–Thu)<input type="time" data-set="study" value="${s.study}" style="font-size:22px;min-height:60px"></label></div>
    ${window.Android ? `<button class="btn green" style="min-height:60px;font-size:18px" data-a="setalarms">Put these alarms in the Clock app</button>
    <div class="small muted">They ring even when this app is closed. If you change a time, tap again and delete the old alarm in the Clock app.</div>`
    : '<div class="small muted">Set the same times in the Clock app on your device so they ring when this app is closed.</div>'}`);
}
function upcomingToday() {
  const n = nowMin(), d = todayStr(), out = [];
  classesOn(d).forEach((c) => { if (toMin(c.time) > n) out.push({ m: toMin(c.time), label: c.name }); });
  S.events.filter((e) => e.date === d && e.time).forEach((e) => { if (toMin(e.time) > n) out.push({ m: toMin(e.time), label: e.title }); });
  if (toMin(S.settings.study) > n) out.push({ m: toMin(S.settings.study), label: 'Study time' });
  if (toMin(S.settings.freeAt) > n) out.push({ m: toMin(S.settings.freeAt), label: 'Free time' });
  return out.sort((x, y) => x.m - y.m).slice(0, 3);
}
const m2t = (m) => fmt12(pad(Math.floor(m / 60)) + ':' + pad(m % 60)).replace(':00', '');
function stepAction(stepText) {
  if (/flashcard|cards/i.test(stepText)) return ['fc-create', 'Make flashcards'];
  if (/quiz|practice|review|missed/i.test(stepText)) return ['quiz-me', 'Quiz me'];
  if (/outline|draft|write|key points|notes|brain-dump ideas/i.test(stepText)) return ['go-notes', 'Open notes'];
  return ['timer', T.running ? 'Pause sprint' : 'Start sprint'];
}
function doNowHTML() {
  const nn = nowNext(), t = currentTask();
  // DO THIS NOW
  let now;
  resetChecksIfNewDay();
  const firstCls = classesOn(todayStr())[0];
  const mEnd = firstCls ? toMin(firstCls.time) : toMin('09:00');
  const wd = new Date().getDay();
  const mSteps = [...S.settings.morning.map((t, i) => ({ k: 'morning', i, t })), ...S.settings.bag.map((t, i) => ({ k: 'bag', i, t }))];
  const mNext = mSteps.find((x) => !S.checks[x.k][x.i]);
  const mDone = mSteps.filter((x) => S.checks[x.k][x.i]).length;
  const morningTime = (firstCls || (wd >= 1 && wd <= 5)) && nowMin() >= toMin(S.settings.wake) - 30 && nowMin() < mEnd && mSteps.length;
  if (morningTime && mNext) {
    now = `<div class="lbl">GOOD MORNING${S.settings.name ? ', ' + esc(S.settings.name).toUpperCase() : ''}</div><div class="dn-title">${mNext.k === 'bag' ? 'Bag check' : 'Morning routine'}</div><div class="dn-step">Step ${mDone + 1} of ${mSteps.length}: ${esc(mNext.t)}</div><div class="dn-bar"><i style="width:${mDone / mSteps.length * 100}%"></i></div>
      <div class="row" style="gap:12px"><button class="btn green" data-a="mcheck" data-k="${mNext.k}" data-i="${mNext.i}">Done, next step</button><a class="btn ghostw" href="#morning">See the whole list</a></div>`;
  } else if (morningTime && !mNext) {
    now = `<div class="lbl">MORNING DONE</div><div class="dn-title">All set for school!</div><div class="dn-step">${firstCls ? esc(firstCls.name) + ' starts at ' + m2t(toMin(firstCls.time)) + '.' : 'Have a great day.'} You earned +20 pts.</div><div class="dn-bar"><i style="width:100%"></i></div>`;
  } else if (nn.now) {
    const pct = Math.min(100, Math.round((nowMin() - nn.start) / (nn.end - nn.start) * 100));
    const c = nn.now, sub = [c.room ? 'Room ' + c.room : '', c.teacher || ''].filter(Boolean).join(' · ');
    const dueN = S.tasks.filter((x) => x.subject.toLowerCase() === c.name.toLowerCase()).length;
    const filesN = S.attachments.filter((a) => a.classId === c.id).length;
    now = `<div class="row" style="gap:12px"><span class="lbl">RIGHT NOW</span>${sub ? `<span class="small" style="color:#CBD5E1;font-weight:600">${esc(sub)}</span>` : ''}</div>
    <button class="dn-open" data-a="open-class" data-id="${c.id}"><span class="dn-title">${esc(c.name)}</span><span class="opentag">Open class ${I('<path d="M9 6l6 6-6 6"/>', 16)}</span></button>
    <div class="dn-step">Class until ${m2t(nn.end)}. Phone away, pay attention.</div><div class="dn-bar"><i style="width:${pct}%"></i></div>
    <div class="row wrap" style="gap:10px"><a class="btn white" style="display:inline-flex;align-items:center;gap:8px;text-decoration:none;color:#DC2626" href="#record" data-cls-hint="${c.id || ''}">${I(IC.rec, 20)} Record this class</a>
      <button class="btn dnsmall" data-a="cls-hw" data-id="${c.id}" data-name="${esc(c.name)}">${I(IC.plus, 18)} Homework</button>
      <button class="btn dnsmall" data-a="hw-class" data-name="${esc(c.name)}">${I(IC.hw, 18)} Homework${dueN ? `<span class="dnbadge" style="background:#F97316;color:#fff">${dueN} due</span>` : ''}</button>
      <button class="btn dnsmall" data-a="att-all" data-cls="${c.id}">${I(IC.clip, 18)} Files${filesN ? `<span class="dnbadge">${filesN}</span>` : ''}</button></div>`;
  } else if (t) {
    const idx = t.steps.findIndex((x) => !x.done);
    if (idx === -1) {
      now = `<div class="lbl">DO THIS NOW</div><div class="dn-title">${esc(t.subject)}: ${esc(t.title)}</div><div class="dn-step">All steps done. Pack it and turn it in!</div><div class="dn-bar"><i style="width:100%"></i></div>
        <div class="row" style="gap:12px"><button class="btn white" data-a="finish" data-t="${t.id}">Turned in!</button><a class="btn ghostw" href="#homework">Pick the next one</a></div>`;
    } else {
      const [act, lab] = stepAction(t.steps[idx].t);
      now = `<div class="lbl">DO THIS NOW</div><div class="dn-title">${esc(t.subject)}: ${esc(t.title)}</div><div class="dn-step">Step ${idx + 1} of ${t.steps.length}: ${esc(t.steps[idx].t)}</div><div class="dn-bar"><i style="width:${idx / t.steps.length * 100}%"></i></div>
        <div class="row" style="gap:12px"><button class="btn white" data-a="${act}">${lab}</button><button class="btn green" data-a="step" data-t="${t.id}" data-i="${idx}">Done, next step</button></div>`;
    }
  } else {
    now = `<div class="lbl">DO THIS NOW</div><div class="dn-title">Nothing assigned yet</div><div class="dn-step">Add today's homework, or review your flashcards.</div>
      <div class="row" style="gap:12px"><button class="btn white" data-a="add-hw">Add homework</button><button class="btn ghostw" data-a="fc-create">Flashcards</button></div>`;
  }
  return now;
}
V.oldtoday = () => {
  const nn = nowNext(), l = logDay(), goal = S.settings.sprintGoal, unlocked = l.sprints >= goal;
  const t = currentTask(), name = S.settings.name ? ', ' + esc(S.settings.name) : '';
  const nowT = new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const mode = nn.now ? 'Class time' : (nowMin() >= toMin(S.settings.study) && nowMin() < toMin(S.settings.freeAt) ? 'Study time' : (nowMin() >= toMin(S.settings.freeAt) ? 'Free time' : ''));
  const dots = Array.from({ length: goal }, (_, i) => `<span class="sdot ${i < l.sprints ? 'done' : (i === l.sprints && T.running && T.mode === 'focus' ? 'cur' : '')}"></span>`).join('');
  // DO THIS NOW
  let now;
  resetChecksIfNewDay();
  const firstCls = classesOn(todayStr())[0];
  const mEnd = firstCls ? toMin(firstCls.time) : toMin('09:00');
  const wd = new Date().getDay();
  const mSteps = [...S.settings.morning.map((t, i) => ({ k: 'morning', i, t })), ...S.settings.bag.map((t, i) => ({ k: 'bag', i, t }))];
  const mNext = mSteps.find((x) => !S.checks[x.k][x.i]);
  const mDone = mSteps.filter((x) => S.checks[x.k][x.i]).length;
  const morningTime = (firstCls || (wd >= 1 && wd <= 5)) && nowMin() >= toMin(S.settings.wake) - 30 && nowMin() < mEnd && mSteps.length;
  if (morningTime && mNext) {
    now = `<div class="lbl">GOOD MORNING${S.settings.name ? ', ' + esc(S.settings.name).toUpperCase() : ''}</div><div class="dn-title">${mNext.k === 'bag' ? 'Bag check' : 'Morning routine'}</div><div class="dn-step">Step ${mDone + 1} of ${mSteps.length}: ${esc(mNext.t)}</div><div class="dn-bar"><i style="width:${mDone / mSteps.length * 100}%"></i></div>
      <div class="row" style="gap:12px"><button class="btn green" data-a="mcheck" data-k="${mNext.k}" data-i="${mNext.i}">Done, next step</button><a class="btn ghostw" href="#morning">See the whole list</a></div>`;
  } else if (morningTime && !mNext) {
    now = `<div class="lbl">MORNING DONE</div><div class="dn-title">All set for school!</div><div class="dn-step">${firstCls ? esc(firstCls.name) + ' starts at ' + m2t(toMin(firstCls.time)) + '.' : 'Have a great day.'} You earned +20 pts.</div><div class="dn-bar"><i style="width:100%"></i></div>`;
  } else if (nn.now) {
    const pct = Math.min(100, Math.round((nowMin() - nn.start) / (nn.end - nn.start) * 100));
    const c = nn.now, sub = [c.room ? 'Room ' + c.room : '', c.teacher || ''].filter(Boolean).join(' · ');
    const dueN = S.tasks.filter((x) => x.subject.toLowerCase() === c.name.toLowerCase()).length;
    const filesN = S.attachments.filter((a) => a.classId === c.id).length;
    now = `<div class="row" style="gap:12px"><span class="lbl">RIGHT NOW</span>${sub ? `<span class="small" style="color:#CBD5E1;font-weight:600">${esc(sub)}</span>` : ''}</div>
    <button class="dn-open" data-a="open-class" data-id="${c.id}"><span class="dn-title">${esc(c.name)}</span><span class="opentag">Open class ${I('<path d="M9 6l6 6-6 6"/>', 16)}</span></button>
    <div class="dn-step">Class until ${m2t(nn.end)}. Phone away, pay attention.</div><div class="dn-bar"><i style="width:${pct}%"></i></div>
    <div class="row wrap" style="gap:10px"><a class="btn white" style="display:inline-flex;align-items:center;gap:8px;text-decoration:none;color:#DC2626" href="#record" data-cls-hint="${c.id || ''}">${I(IC.rec, 20)} Record this class</a>
      <button class="btn dnsmall" data-a="cls-hw" data-id="${c.id}" data-name="${esc(c.name)}">${I(IC.plus, 18)} Homework</button>
      <button class="btn dnsmall" data-a="hw-class" data-name="${esc(c.name)}">${I(IC.hw, 18)} Homework${dueN ? `<span class="dnbadge" style="background:#F97316;color:#fff">${dueN} due</span>` : ''}</button>
      <button class="btn dnsmall" data-a="att-all" data-cls="${c.id}">${I(IC.clip, 18)} Files${filesN ? `<span class="dnbadge">${filesN}</span>` : ''}</button></div>`;
  } else if (t) {
    const idx = t.steps.findIndex((x) => !x.done);
    if (idx === -1) {
      now = `<div class="lbl">DO THIS NOW</div><div class="dn-title">${esc(t.subject)}: ${esc(t.title)}</div><div class="dn-step">All steps done. Pack it and turn it in!</div><div class="dn-bar"><i style="width:100%"></i></div>
        <div class="row" style="gap:12px"><button class="btn white" data-a="finish" data-t="${t.id}">Turned in!</button><a class="btn ghostw" href="#homework">Pick the next one</a></div>`;
    } else {
      const [act, lab] = stepAction(t.steps[idx].t);
      now = `<div class="lbl">DO THIS NOW</div><div class="dn-title">${esc(t.subject)}: ${esc(t.title)}</div><div class="dn-step">Step ${idx + 1} of ${t.steps.length}: ${esc(t.steps[idx].t)}</div><div class="dn-bar"><i style="width:${idx / t.steps.length * 100}%"></i></div>
        <div class="row" style="gap:12px"><button class="btn white" data-a="${act}">${lab}</button><button class="btn green" data-a="step" data-t="${t.id}" data-i="${idx}">Done, next step</button></div>`;
    }
  } else {
    now = `<div class="lbl">DO THIS NOW</div><div class="dn-title">Nothing assigned yet</div><div class="dn-step">Add today's homework, or review your flashcards.</div>
      <div class="row" style="gap:12px"><button class="btn white" data-a="add-hw">Add homework</button><button class="btn ghostw" data-a="fc-create">Flashcards</button></div>`;
  }
  const up = upcomingToday();
  const cards = S.decks.reduce((a, d) => a + d.cards.length, 0);
  const dueWeek = S.tasks.filter((x) => x.due <= addDays(7)).length;
  return `<div class="topbar">
    <div class="tb-date">${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })} <span class="muted">· ${nowT}${mode ? ' · ' + mode : ''}</span>${S.settings.name ? '' : ''}</div>
    <div class="row wrap" style="gap:10px">
      <a class="recbtn" href="#record">${I(IC.rec, 20)} Record class</a>
      <div class="pill" style="background:#fff;color:#334155">${I(unlocked ? IC.unlock : IC.lock, 18)} ${unlocked ? 'Free time unlocked!' : 'Free time at ' + m2t(toMin(S.settings.freeAt))}<span class="minibar"><i style="width:${Math.min(100, l.sprints / goal * 100)}%"></i></span>${l.sprints} of ${goal}</div>
      <span class="pill" style="background:#FFF7ED;color:#9A3412">${I(IC.flame, 18)} ${streak()}-day streak</span>
      <span class="pill" style="background:#EEF2FF;color:#3730A3">${I(IC.star, 18)} ${S.points || 0} pts</span>
    </div></div>
  <div class="homegrid">
    ${timerIdle() ? `<div class="card timercard">
      <div class="row between" style="align-self:stretch"><span class="lbl" style="color:#1D4ED8">CLOCK</span>
        <span class="clockpick" role="group" aria-label="Clock style">${[['digital', 'Digital'], ['analog', 'Analog'], ['words', 'Words']].map(([k, n]) => `<button class="${(S.settings.clockStyle || 'digital') === k ? 'on' : ''}" aria-pressed="${(S.settings.clockStyle || 'digital') === k}" data-a="clockstyle" data-v="${k}">${n}</button>`).join('')}</span></div>
      <div class="wallclock">${clockFace()}<div class="wc-date">${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div></div>
      <button class="nextalarm" data-a="alarms">${I(IC.bell, 22)}<span>${nextAlarmText()}</span></button>
      <button class="btn bigbtn" id="runbtn" data-a="timer">Start ${S.settings.sprintMin}-min focus sprint</button>
      <div class="row" style="gap:10px;align-self:stretch"><button class="btn ghost" style="flex:1" data-a="alarms">${I(IC.bell, 18)} Alarms</button><button class="btn park" style="flex:1.4" data-a="park">Park a thought</button></div>
    </div>` : `<div class="card timercard">
      <div class="row between" style="align-self:stretch"><span class="lbl" style="color:#1D4ED8">FOCUS SPRINT</span><span class="row" style="gap:6px" aria-label="${l.sprints} of ${goal} sprints">${dots}</span></div>
      <div class="ringwrap"><svg viewBox="0 0 240 240" role="img" aria-label="Time left"><circle cx="120" cy="120" r="104" fill="none" stroke="#E2E8F0" stroke-width="18"/><circle id="ring" cx="120" cy="120" r="104" fill="none" stroke="#2563EB" stroke-width="18" stroke-linecap="round" stroke-dasharray="653.45" stroke-dashoffset="0" transform="rotate(-90 120 120)"/></svg>
        <div class="mid"><div class="clock" id="clock">--:--</div><div class="sub" id="modelbl"></div></div></div>
      <button class="btn bigbtn" id="runbtn" data-a="timer">Start sprint</button>
      <div class="row" style="gap:10px;align-self:stretch">
        <label class="soundsel">${I(IC.sound, 18)}<select data-a="sound" aria-label="Focus sound">${[['off', 'Off'], ['rain', 'Rain'], ['pink', 'Soft noise'], ['brown', 'Deep noise'], ['white', 'White noise']].map(([k, n]) => `<option value="${k}" ${Sound.kind === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <button class="btn ghost" style="flex:1" data-a="timer-reset">Reset</button></div>
      <button class="btn park" data-a="park">Distracted? Park the thought</button>
    </div>`}
    <div class="rightcol">
      <div class="donow">${now}</div>
      <div class="nextline"><span class="lbl" style="color:#475569">NEXT</span>${up.length ? up.map((u, i) => `${i ? '<span class="muted">·</span>' : ''}<span style="${i ? 'color:#475569' : ''}">${m2t(u.m)} ${esc(u.label)}</span>`).join('') : '<span class="muted">Nothing else today</span>'}</div>
      <div class="tb-tools">Study tools</div>
      <div class="tools">
        <div class="tool fc"><span>${I(IC.cards, 32)}</span><b>Flashcards</b><span class="small">${S.decks.length} set${S.decks.length === 1 ? '' : 's'} · ${cards} cards</span>
          <button class="tbtn w" data-a="fc-create">+ Create cards</button><button class="tbtn" data-a="fc-import">Import from computer</button><a class="tbtn" href="#learn">Learn &amp; play</a></div>
        <button class="tool" style="background:#EA580C" data-a="quiz-me">${I(IC.quiz, 30)}<b>Quiz me</b><span class="small">Practice test from your cards</span></button>
        <a class="tool" style="background:#2563EB" href="#homework">${I(IC.hw, 30)}<b>Homework</b><span class="small">${dueWeek} due this week · add one</span></a>
        <a class="tool" style="background:#0D9488" href="#notes">${I(IC.note, 30)}<b>Notes</b><span class="small">Write 3 key points</span></a>
        <a class="tool" style="background:#0F172A" href="#tutor">${I(IC.tutor, 30)}<b>AI Tutor</b><span class="small">Explain, hints, quiz me</span></a>
        <a class="tool" style="background:#0E7490" href="#calendar">${I(IC.today, 30)}<b>Calendar</b><span class="small">${S.events.filter((e) => e.date >= todayStr() && e.date <= addDays(7)).length} coming up this week</span></a>
        <a class="tool light" href="#dump"><span style="color:#D97706">${I(IC.dump, 30)}</span><b>Brain dump</b><span class="small muted">${S.dumps.filter((x) => !x.done).length} parked for free time</span></a>
      </div>
    </div>
  </div>`;
};

// ---------- alarms & reminders ----------
const DSHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function remWhen(r) {
  if (r.date) { const d = r.date === todayStr() ? 'Today' : r.date === addDays(1) ? 'Tomorrow' : new Date(r.date + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); return d; }
  const ds = (r.days || []).slice().sort();
  if (ds.length === 7) return 'Every day';
  if (ds.join() === '1,2,3,4,5') return 'Mon–Fri';
  if (ds.join() === '0,6') return 'Weekends';
  return ds.length ? ds.map((d) => DSHORT[d]).join(' ') : 'Once';
}
function remsSorted() {
  const t = todayStr();
  return S.reminders.filter((r) => !r.date || r.date >= t).sort((a, b) => (a.date || '0') === (b.date || '0') ? a.time.localeCompare(b.time) : (a.date || '0').localeCompare(b.date || '0'));
}
function remToClock(r) {
  if (!window.Android || !window.Android.setAlarm || !r.time) return false;
  if (r.date && r.date !== todayStr() && r.date !== addDays(1)) return false;
  const [h, m] = r.time.split(':').map(Number);
  try { return window.Android.setAlarm(h, m, (r.emoji ? r.emoji + ' ' : '') + r.text, (r.days || []).map((d) => d + 1).join(',')); } catch (e) { return false; }
}
function openReminder(id) {
  const r = S.reminders.find((x) => x.id === id) || { id: '', emoji: '🔔', text: '', time: '16:00', days: [], date: todayStr(), on: true, alarm: false };
  showOverlay(`<div class="row between"><h2 class="title">${r.id ? 'Edit' : 'New'} alarm or reminder</h2><button class="iconbtn" aria-label="Close" data-a="ovl-close">${I(IC.x)}</button></div>
  <form data-form="rem" data-id="${r.id}" style="display:flex;flex-direction:column;gap:14px">
    <label class="f">What<span class="row" style="gap:8px"><input name="text" data-remtext value="${esc(r.text)}" placeholder="Take meds" required style="font-size:20px;min-height:56px">${mic('[data-remtext]')}</span></label>
    <div class="row wrap" style="gap:12px"><label class="f">Time<input type="time" name="time" value="${r.time}" required style="font-size:22px;min-height:56px;width:auto"></label>
    <label class="f">Type<span class="row" style="gap:8px"><button type="button" class="chipbtn ${r.alarm ? 'on' : ''}" data-a="rem-kind" data-v="1">⏰ Alarm</button><button type="button" class="chipbtn ${r.alarm ? '' : 'on'}" data-a="rem-kind" data-v="0">🔔 Reminder</button></span><input type="hidden" name="alarm" value="${r.alarm ? 1 : 0}"></label></div>
    <div class="f">Repeat on <span class="row wrap" style="gap:6px">${DSHORT.map((d, i) => `<button type="button" class="chipbtn ${(r.days || []).includes(i) ? 'on' : ''}" data-a="rem-day" data-d="${i}">${d}</button>`).join('')}</span><input type="hidden" name="days" value="${(r.days || []).join(',')}"></div>
    <label class="f">…or just once on<input type="date" name="date" value="${r.date || ''}" style="width:auto;min-height:48px"></label>
    <div class="row" style="gap:10px"><button class="btn green" type="submit" style="flex:1;min-height:58px;font-size:19px">Save</button>${r.id ? `<button type="button" class="btn ghost" data-a="rem-del" data-id="${r.id}">Delete</button>` : ''}</div>
    ${window.Android ? '<div class="small muted">Alarms also go in the Clock app so they ring when this app is closed.</div>' : ''}
  </form>`);
}

// ---------- Add anything: one sentence ----------
const ADD = { text: '', kind: 'hw', title: '', subject: '', date: '', time: '', days: [], remind: 'before', q: '', a: '', manual: {} };
function aTime(t, morning) {
  let m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?=\W|$)/);
  if (!m) m = t.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\b/);
  if (!m) m = t.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) { if (/\bnoon\b/.test(t)) return '12:00'; if (/\btonight\b/.test(t)) return '19:00'; return ''; }
  let h = +m[1]; const mi = +(m[2] || 0); const ap = (m[3] || '').replace(/\./g, '');
  if (h > 23 || mi > 59) return '';
  if (ap === 'pm' && h < 12) h += 12; else if (ap === 'am' && h === 12) h = 0; else if (!ap && !morning && h >= 1 && h <= 6) h += 12;
  return pad(h) + ':' + pad(mi);
}
function aDays(t) {
  if (/\b(school days|weekdays|week days|mon(day)?\s*(-|–|to)\s*fri(day)?)\b/.test(t)) return [1, 2, 3, 4, 5];
  if (/\b(every ?day|daily|each day)\b/.test(t)) return [0, 1, 2, 3, 4, 5, 6];
  if (/\bweekends?\b/.test(t)) return [0, 6];
  const m = t.match(/\bevery\s+((?:(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*(?:\s*(?:,|and)\s*)?)+)/);
  if (m) return [...new Set((m[1].match(/(sun|mon|tue|wed|thu|fri|sat)/g) || []).map((d) => DAYS.indexOf(d)))].sort();
  return [];
}
function addParse(raw) {
  const t = raw.toLowerCase().trim(); ADD.text = raw;
  let kind = 'hw';
  const card = raw.match(/^(.{2,80}?)\s+(?:means|=|is defined as|stands for)\s+(.+)$/i);
  if (/\b(wake me|wake up|alarm)\b/.test(t)) kind = 'alarm';
  else if (/\bremind me\b|\breminder\b/.test(t)) kind = 'rem';
  else if (card) kind = 'card';
  else if (typeFromText(t) || /\bdue\b|\bhomework\b|\bhw\b/.test(t)) kind = 'hw';
  else if (aTime(t)) kind = 'event';
  else if (subjectFromText(t)) kind = 'hw';
  else kind = dueFromText(t) ? 'event' : 'rem';
  if (!ADD.manual.kind) ADD.kind = kind;
  if (!ADD.manual.time) ADD.time = aTime(t, ADD.kind === 'alarm') || (ADD.kind === 'alarm' ? '07:00' : '');
  if (!ADD.manual.date) ADD.date = dueFromText(t) || (ADD.kind === 'hw' ? addDays(1) : todayStr());
  if (!ADD.manual.days) ADD.days = aDays(t);
  if (!ADD.manual.subject) ADD.subject = subjectFromText(t);
  if (card) { ADD.q = card[1].trim(); ADD.a = card[2].trim(); }
  let title = raw.replace(/\b(remind me( to)?|wake me( up)?|set (an )?alarm( for)?|alarm( for)?)\b/gi, ' ')
    .replace(/\b(at\s+)?\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?)(?=\W|$)/gi, ' ').replace(/\bat\s+\d{1,2}(:\d{2})?\b/gi, ' ').replace(/\b\d{1,2}:\d{2}\b/g, ' ')
    .replace(/\b(on\s+)?(school days|weekdays|every ?day|daily|weekends?)\b/gi, ' ').replace(/\bevery\s+(sun|mon|tue|wed|thu|fri|sat)[a-z]*/gi, ' ');
  title = cleanTitle(title).replace(/^(to|at|on)\s+/i, '');
  ADD.title = title ? title.charAt(0).toUpperCase() + title.slice(1) : '';
  if (ADD.kind === 'alarm' && (!ADD.title || /^up$/i.test(ADD.title))) ADD.title = 'Wake up';
}
const ADDKINDS = [['hw', '📚 Homework'], ['event', '📅 Calendar'], ['rem', '🔔 Reminder'], ['alarm', '⏰ Alarm'], ['card', '🃏 Flashcard']];
function addPreviewHTML() {
  if (!ADD.text.trim()) return '<div class="small muted">Examples: “bio test friday” · “dentist tuesday 3pm” · “wake me up at 7 on school days” · “remind me to call grandma at 6” · “mitosis means cell division”</div>';
  const k = ADD.kind, chip = (a, v, l, on) => `<button type="button" class="chipbtn ${on ? 'on' : ''}" data-a="${a}" data-v="${esc(v)}">${l}</button>`;
  let h = `<div class="addsec">THE APP UNDERSTOOD — tap to change</div><div class="row wrap" style="gap:8px">${ADDKINDS.map(([v, l]) => chip('add-kind', v, l, k === v)).join('')}</div>`;
  if (k === 'card') {
    h += `<label class="f">Front<input type="text" data-addf="q" value="${esc(ADD.q)}"></label><label class="f">Back<input type="text" data-addf="a" value="${esc(ADD.a)}"></label>`;
  } else {
    h += `<label class="f">${k === 'hw' ? 'Homework' : 'What'}<input type="text" data-addf="title" value="${esc(ADD.title)}" style="font-size:18px"></label>`;
    if (k === 'hw') h += `<div class="f">Class<span class="row wrap" style="gap:6px">${classList().map((c) => chip('add-subj', c, esc(c), ADD.subject === c)).join('')}${chip('add-subj', '', 'Other', !ADD.subject)}</span></div>`;
    if (k !== 'alarm' || !ADD.days.length) h += `<div class="row wrap" style="gap:12px"><label class="f">${k === 'hw' ? 'Due' : 'Day'}<input type="date" data-addf="date" value="${ADD.date}" style="width:auto;min-height:48px"></label>${k !== 'hw' ? `<label class="f">Time<input type="time" data-addf="time" value="${ADD.time}" style="width:auto;min-height:48px"></label>` : ''}</div>`;
    else h += `<label class="f">Time<input type="time" data-addf="time" value="${ADD.time}" style="width:auto;min-height:48px"></label>`;
    if (k === 'alarm' || k === 'rem') h += `<div class="f">Repeat<span class="row wrap" style="gap:6px">${DSHORT.map((d, i) => chip('add-day', i, d, ADD.days.includes(i))).join('')}</span></div>`;
    if (k === 'hw' || k === 'event') h += `<div class="f">Remind me<span class="row wrap" style="gap:6px">${[['before', 'The day before'], ['morning', 'Morning of'], ['no', 'No']].map(([v, l]) => chip('add-remind', v, l, ADD.remind === v)).join('')}</span></div>`;
  }
  return h;
}
function openAdd(listen, preset) {
  Object.assign(ADD, { text: '', kind: 'hw', title: '', subject: '', date: '', time: '', days: [], remind: 'before', q: '', a: '', manual: {} });
  if (preset && preset.subject) { ADD.subject = preset.subject; ADD.manual.subject = true; }
  showOverlay(`<div class="row between"><h2 class="title">Add anything</h2><button class="iconbtn" aria-label="Close" data-a="ovl-close">${I(IC.x)}</button></div>
  <form data-form="addany" style="display:flex;flex-direction:column;gap:12px">
    <div class="small muted" style="margin-top:-8px">Type or tap 🎤 and say it in one sentence.</div>
    <div class="addbox"><textarea rows="1" class="hand" data-addtext placeholder="${preset && preset.subject ? 'e.g. lab report due monday' : 'e.g. bio test friday at 9'}" autocomplete="off" enterkeyhint="done"></textarea>${mic('[data-addtext]')}</div>
    <div data-addprev style="display:flex;flex-direction:column;gap:10px">${addPreviewHTML()}</div>
    <div class="row" style="gap:10px"><button class="btn green" type="submit" style="flex:1;min-height:60px;font-size:20px">${I(IC.check, 22)} Save</button><button type="button" class="btn ghost" data-a="ovl-close" style="min-height:60px">Cancel</button></div>
  </form>`);
  document.querySelector('.overlay .card').style.maxWidth = '720px';
  setTimeout(() => { const ta = document.querySelector('.overlay [data-addtext]'); if (!ta) return; ta.focus(); if (listen) { const m = document.querySelector('.overlay [data-a=mic]'); if (m) m.click(); } }, 60);
}
function addRepaint() { const p = document.querySelector('.overlay [data-addprev]'); if (p) p.innerHTML = addPreviewHTML(); }
function addSave() {
  const k = ADD.kind, title = (ADD.title || ADD.text).trim(); if (!ADD.text.trim() && !title) return toast('Type or say something first');
  const remFor = (label, date, time) => {
    if (ADD.remind === 'no') return;
    const d = ADD.remind === 'before' ? dstr(new Date(new Date(date + 'T00:00').getTime() - 86400000)) : date;
    if (d < todayStr()) return;
    S.reminders.push({ id: uid(), emoji: '🔔', text: label, time: ADD.remind === 'before' ? '19:00' : '07:30', days: [], date: d, on: true, alarm: false });
  };
  if (k === 'card') {
    if (!ADD.q || !ADD.a) return toast('Fill in the front and back');
    let d = S.decks.find((x) => ADD.subject && x.name.toLowerCase().startsWith(ADD.subject.toLowerCase())) || S.decks[0];
    if (!d) { d = { id: uid(), name: ADD.subject || 'My cards', cards: [], best: { match: 0, speed: 0 } }; S.decks.push(d); }
    d.cards.push({ id: uid(), q: ADD.q, a: ADD.a, box: 1, right: 0, missed: 0 }); toast('Flashcard added to ' + d.name);
  } else if (k === 'hw') {
    const type = typeFromText(ADD.text.toLowerCase()) || 'other', ty = STEP_TEMPLATES[type] ? type : 'other';
    S.tasks.push({ id: uid(), subject: ADD.subject || 'Other', title, type: ty, due: ADD.date || addDays(1), steps: STEP_TEMPLATES[ty].map((t) => ({ t, done: false })) });
    remFor((ADD.subject ? ADD.subject + ': ' : '') + title, ADD.date || addDays(1)); toast('Homework added');
  } else if (k === 'event') {
    S.events.push({ id: uid(), title, date: ADD.date || todayStr(), time: ADD.time || '' });
    remFor(title + (ADD.time ? ' at ' + fmt12(ADD.time) : ''), ADD.date || todayStr()); toast('Added to the calendar');
  } else {
    if (!ADD.time) return toast('Pick a time');
    const r = { id: uid(), emoji: k === 'alarm' ? '⏰' : '🔔', text: title || (k === 'alarm' ? 'Alarm' : 'Reminder'), time: ADD.time, days: ADD.days.slice(), date: ADD.days.length ? '' : (ADD.date || todayStr()), on: true, alarm: k === 'alarm' };
    S.reminders.push(r); const clk = remToClock(r);
    toast((k === 'alarm' ? 'Alarm' : 'Reminder') + ' set for ' + fmt12(r.time) + (clk ? ' (also in Clock app)' : ''));
  }
  save(); closeOverlay(); render();
}

// ---------- new Home ----------
function greetWord() { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }
V.today = () => {
  const d = todayStr(), x = mydayOf(d), name = S.settings.name ? ', ' + esc(S.settings.name) : '';
  const up = upcomingToday(), rems = remsSorted().slice(0, 4);
  return `<div class="shome">
    <div class="card hclock">
      <div class="row between"><span class="lbl" style="color:#1D4ED8">${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}</span>
        <span class="clockpick" role="group" aria-label="Clock style">${[['digital', 'Digital'], ['analog', 'Analog'], ['words', 'Words']].map(([k, n]) => `<button class="${(S.settings.clockStyle || 'digital') === k ? 'on' : ''}" aria-pressed="${(S.settings.clockStyle || 'digital') === k}" data-a="clockstyle" data-v="${k}">${n}</button>`).join('')}</span></div>
      <div class="wallclock">${clockFace()}</div>
      <div class="hgreet">${greetWord()}${name} 👋 You’ve got this.</div>
    </div>
    <div class="donow">${doNowHTML()}<div class="hnext"><b>Next:</b> ${up.length ? up.map((u) => `${m2t(u.m)} ${esc(u.label)}`).join(' · ') : 'Nothing else today'}</div></div>
    <div class="card hthree">
      <div class="row between"><span class="lbl" style="color:#4338CA">MY 3 THINGS TODAY</span><a class="small" href="#calendar" data-a="cal-today-go">Open My day ›</a></div>
      ${x.tasks.map((t, i) => `<div class="h3row"><button type="button" class="pbox ${t.done ? 'on' : ''}" data-a="h-done" data-i="${i}" aria-label="${t.done ? 'Mark not done' : 'Mark done'}">${t.done ? '✓' : ''}</button>
        <input class="h3in ${t.done ? 'struck' : ''}" data-h3="${i}" value="${esc(t.t)}" placeholder="${i === 0 ? 'Type a thing to do today' : ''}" autocomplete="off" aria-label="Thing ${i + 1}">
        <span class="small muted">${t.took ? 'took ' + esc(t.took) : t.guess ? '~' + esc(t.guess) : ''}</span></div>`).join('')}
    </div>
    <div class="card hrem">
      <div class="row between"><span class="lbl" style="color:#B45309">ALARMS &amp; REMINDERS</span><button class="btn soft sm" data-a="rem-new">${I(IC.plus, 18)} Add</button></div>
      ${rems.length ? rems.map((r) => `<div class="hremrow"><button class="hremmain" data-a="rem-edit" data-id="${r.id}"><span class="hremem">${r.emoji || '🔔'}</span><span><b>${fmt12(r.time)} · ${esc(r.text)}</b><br><span class="small muted">${remWhen(r)}</span></span></button>
        <button class="switch ${r.on ? 'on' : ''}" role="switch" aria-checked="${!!r.on}" aria-label="${esc(r.text)} on or off" data-a="rem-toggle" data-id="${r.id}"><i></i></button></div>`).join('') : '<div class="small muted">No alarms yet. Tap Add, or say “wake me up at 7 on school days” below.</div>'}
      ${S.reminders.length > 4 ? `<button class="small" style="border:0;background:none;color:#2563EB;font-weight:700;text-align:left;padding:6px 0" data-a="rem-all">See all ${S.reminders.length}</button>` : ''}
    </div>
    <div class="addbar"><button class="addbar-main" data-a="add-any"><span class="addplus">+</span><span>Add anything… “bio test friday”, “dentist tue 3pm”</span></button><button class="addbar-mic" aria-label="Say it" data-a="add-any-mic">${I(IC.mic, 26)}</button></div>
  </div>`;
};

// ---------- School ----------
let schoolSel = '';
V.school = () => {
  const list = activeClasses();
  if (!list.find((c) => c.id === schoolSel)) { const nn = nowNext(); schoolSel = (nn.now && nn.now.id) || (list[0] && list[0].id) || ''; }
  const c = list.find((x) => x.id === schoolSel);
  const COLORS = ['#4338CA', '#EA580C', '#0F766E', '#B45309', '#BE185D', '#0369A1', '#4D7C0F'];
  const left = `<div class="card sclist"><span class="lbl" style="color:#4338CA">MY CLASSES</span>
    ${list.map((k, i) => `<button class="scitem ${k.id === schoolSel ? 'on' : ''}" data-a="sc-pick" data-id="${k.id}"><i style="background:${COLORS[i % COLORS.length]}"></i><span><b>${esc(k.name)}</b><br><span class="small muted">${classDays(k).map((d) => DSHORT[d]).join(' ')}${k.time ? ' · ' + fmt12(k.time).replace(':00', '') : ''}</span></span></button>`).join('') || '<div class="small muted">No classes yet.</div>'}
    <a class="small" href="#classes" style="font-weight:700">+ Add or edit classes</a></div>`;
  if (!c) return `<div class="school">${left}<div class="card"><h2>Add your classes</h2><p class="sub">Tap “Add or edit classes”.</p></div></div>`;
  const hw = S.tasks.filter((t) => t.subject.toLowerCase() === c.name.toLowerCase()).sort((a, b) => a.due.localeCompare(b.due));
  const recs = S.lectures.filter((x) => x.classId === c.id).sort((a, b) => b.date - a.date);
  const files = S.attachments.filter((a) => a.classId === c.id).length;
  const sub = [c.teacher, c.room ? 'Room ' + c.room : ''].filter(Boolean).join(' · ');
  const dueTxt = (d) => d === todayStr() ? 'today' : d === addDays(1) ? 'tomorrow' : new Date(d + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return `<div class="school">${left}
    <div class="card scmain">
      <div class="row between wrap" style="gap:12px"><div><h1 class="title" style="font-size:30px">${esc(c.name)}</h1><div class="small muted">${esc(sub)}${sub ? ' · ' : ''}<a href="#classes" data-a="open-class" data-id="${c.id}" style="font-weight:700">More ▾</a></div></div>
        <a class="recbig" href="#record" data-cls-hint="${c.id}"><span></span>Record class</a></div>
      <div class="scgrid">
        <div><div class="row between"><span class="lbl" style="color:#EA580C">TO DO</span><button class="btn soft sm" data-a="sc-add" data-name="${esc(c.name)}">${I(IC.plus, 16)} Add</button></div>
          ${hw.length ? hw.map((t) => { const n = t.steps.filter((s) => s.done).length; return `<div class="scrow"><span class="scic">${t.type === 'test' ? '📝' : '📄'}</span><span style="flex:1"><b>${esc(t.title)}</b><br><span class="small muted">Due ${dueTxt(t.due)} · step ${Math.min(n + 1, t.steps.length)} of ${t.steps.length}</span></span>${t.type === 'test' ? '<button class="btn soft sm" data-a="quiz-me">Quiz me</button>' : `<a class="btn soft sm" href="#homework" data-a="hw-class" data-name="${esc(c.name)}">Open</a>`}</div>`; }).join('') : '<div class="small muted" style="padding:8px 0">Nothing due. 🎉</div>'}</div>
        <div><span class="lbl" style="color:#DC2626">RECORDINGS</span>
          ${recs.length ? recs.slice(0, 5).map((L) => `<div class="scrow"><span class="scic">🎙️</span><span style="flex:1"><b>${new Date(L.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${esc(L.title)}</b><br><span class="small muted">${Math.max(1, Math.round((L.ms || 0) / 60000))} min${L.sum && L.sum.terms && L.sum.terms.length ? ' · ' + L.sum.terms.length + ' key terms' : ''}</span></span><button class="btn soft sm" data-a="lec-open" data-id="${L.id}">▶ Open</button></div>`).join('') : '<div class="small muted" style="padding:8px 0">No recordings yet. Tap Record class when class starts.</div>'}
          ${recs.length > 5 ? `<a class="small" href="#lectures" style="font-weight:700">See all ${recs.length}</a>` : ''}
          <button class="scrow" style="width:100%;border-left:0;border-right:0;border-top:0;background:none;text-align:left" data-a="att-all" data-cls="${c.id}"><span class="scic">📎</span><span style="flex:1"><b>Notes &amp; files</b><br><span class="small muted">${files} item${files === 1 ? '' : 's'}</span></span></button>
        </div>
      </div>
    </div>
    <div class="addbar" style="grid-column:1/-1"><button class="addbar-main" data-a="add-any" data-subj="${esc(c.name)}"><span class="addplus">+</span><span>Add to ${esc(c.name)}… “lab report due monday”</span></button><button class="addbar-mic" aria-label="Say it" data-a="add-any-mic" data-subj="${esc(c.name)}">${I(IC.mic, 26)}</button></div>
  </div>`;
};

// ---------- notes ----------
let noteSel = null;
V.notes = () => {
  const n = S.notes.find((x) => x.id === noteSel);
  return `${header('Notes', 'Write the key points in your own words')}
  <div class="grid2" style="grid-template-columns:minmax(0,.8fr) minmax(0,1.4fr)">
    <div class="card"><div class="row between"><h2>My notes</h2><button class="btn sm" data-a="note-new">${I(IC.plus, 18)} New note</button></div>
      <div class="list">${S.notes.length ? S.notes.slice().sort((a, b) => b.updated - a.updated).map((x) => `<button class="item check ${x.id === noteSel ? 'now' : ''}" data-a="note-open" data-id="${x.id}"><span class="n">${esc(x.title || 'Untitled')}<br><span class="small muted" style="font-weight:500">${new Date(x.updated).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></span></button>`).join('') : '<div class="small muted">No notes yet. Tap New note.</div>'}</div></div>
    <form class="card" data-form="note">${n ? `
      <label class="f">Title<span class="row" style="gap:8px"><input type="text" name="title" value="${esc(n.title)}" placeholder="e.g. Bio ch. 6, cells">${mic('[name=title]')}</span></label>
      <label class="f">Key points<span class="row" style="gap:8px;align-items:flex-start"><textarea name="text" style="min-height:300px" placeholder="1. \n2. \n3. ">${esc(n.text)}</textarea>${mic('textarea[name=text]')}</span></label>
      <div class="row" style="gap:10px"><button class="btn" type="submit">Save</button><button type="button" class="btn ghost" data-a="note-cards">Turn into flashcards</button><button type="button" class="btn ghost" data-a="note-del">Delete</button></div>
      <div class="small muted">Tip: write lines like "term - meaning", then tap Turn into flashcards.</div>` : '<div class="empty">Pick a note or tap New note.</div>'}</form>
  </div>`;
};

// ---------- calendar ----------
const DAYNAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
let calMonth = new Date(); calMonth.setDate(1);
let calSel = todayStr();
const EV = { kind: 'appt', date: '', time: '', days: [], manual: {}, title: '' };
function evReset(date) { EV.kind = 'appt'; EV.date = date || todayStr(); EV.time = ''; EV.days = []; EV.manual = {}; EV.title = ''; }
evReset();
function timeFromText(t) {
  if (/\bnoon\b/.test(t)) return '12:00';
  let m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)/);
  if (!m) m = t.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\b/);
  if (!m) m = t.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) return '';
  let h = +m[1]; const mi = +(m[2] || 0); const ap = (m[3] || '').replace(/\./g, '');
  if (h > 23 || mi > 59) return '';
  if (ap === 'pm' && h < 12) h += 12; else if (ap === 'am' && h === 12) h = 0; else if (!ap && h >= 1 && h <= 7) h += 12;
  return pad(h) + ':' + pad(mi);
}
function daysFromText(t) {
  const out = new Set();
  if (/\bevery ?day\b|\bdaily\b/.test(t)) [1, 2, 3, 4, 5].forEach((d) => out.add(d));
  if (/\bweekdays\b/.test(t)) [1, 2, 3, 4, 5].forEach((d) => out.add(d));
  const re = /\b(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*\b/g; let m;
  while ((m = re.exec(t))) out.add(DAYS.indexOf(m[1].slice(0, 3)));
  if (/\bmwf\b/.test(t)) [1, 3, 5].forEach((d) => out.add(d));
  if (/\btth\b|\btr\b/.test(t)) [2, 4].forEach((d) => out.add(d));
  return [...out].sort();
}
function evParse(input) {
  const raw = input.value, t = raw.toLowerCase();
  let title = cleanTitle(raw).replace(/\b(at\s+)?\d{1,2}(:\d{2})?\s*(am|pm|a\.m\.|p\.m\.)/gi, ' ').replace(/\bat\s+\d{1,2}(:\d{2})?\b/gi, ' ').replace(/\b(noon|every ?day|daily|weekdays|every|mwf|tth)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  EV.title = title ? title.charAt(0).toUpperCase() + title.slice(1) : raw.trim();
  if (!EV.manual.kind && /\b(class|period|every|mwf|tth|weekdays)\b/.test(t)) EV.kind = 'class';
  if (EV.kind === 'class') EV.title = EV.title.replace(/\s*\b(class|period)\b\s*/gi, ' ').trim().replace(/^./, (c) => c.toUpperCase()) || EV.title;
  if (!EV.manual.time) EV.time = timeFromText(t);
  if (!EV.manual.date) EV.date = dueFromText(t) || EV.date || todayStr();
  if (!EV.manual.days) { const d = daysFromText(t); if (d.length) EV.days = d; }
  evPaint(input.closest('form'));
}
function evPaint(form) {
  if (!form) return;
  form.querySelectorAll('[data-a=ev-pick]').forEach((b) => {
    const g = b.dataset.g, v = b.dataset.v;
    const on = g === 'days' ? EV.days.includes(+v) : (g === 'time' ? (EV.time || 'allday') === v : EV[g] === v);
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
  });
  const cls = EV.kind === 'class';
  form.querySelectorAll('[data-show=appt]').forEach((x) => { x.style.display = cls ? 'none' : ''; });
  form.querySelectorAll('[data-show=class]').forEach((x) => { x.style.display = cls ? '' : 'none'; });
  const di = form.querySelector('[data-ev-date]'); if (di) di.value = EV.date;
  const ti = form.querySelector('[data-ev-time]'); if (ti && EV.time) ti.value = EV.time;
  const sum = form.querySelector('[data-ev-sum]');
  if (sum) {
    const when = cls ? (EV.days.length ? 'every ' + EV.days.map((x) => DAYNAMES[x]).join(', ') : 'pick the days') : new Date(EV.date + 'T00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    sum.innerHTML = EV.title ? `Adding${cls ? ' class' : ''}: <b>${esc(EV.title)}</b>, ${esc(when)}${EV.time ? ' at ' + fmt12(EV.time) : (cls ? '' : ', all day')}` : '';
  }
}
function quickEventHTML() {
  const chip = (g, v, label) => `<button type="button" class="chipbtn" data-a="ev-pick" data-g="${g}" data-v="${esc(v)}">${esc(label)}</button>`;
  const dates = [[0, 'Today'], [1, 'Tomorrow']];
  for (let i = 2; i <= 6; i++) { const d = new Date(); d.setDate(d.getDate() + i); dates.push([i, d.toLocaleDateString(undefined, { weekday: 'short' })]); }
  const times = [['allday', 'All day'], ['08:00', '8 AM'], ['10:00', '10 AM'], ['12:00', '12 PM'], ['14:00', '2 PM'], ['15:00', '3 PM'], ['16:00', '4 PM'], ['17:00', '5 PM'], ['18:00', '6 PM'], ['19:00', '7 PM']];
  return `<form data-form="ev" style="display:flex;flex-direction:column;gap:12px">
    <div class="row" style="gap:8px">${chip('kind', 'appt', 'Appointment / event')}${chip('kind', 'class', 'Class (repeats weekly)')}</div>
    <label class="f" style="font-size:16px;color:var(--ink)">What is it?
      <span class="row" style="gap:8px"><input type="text" name="etext" data-ev-text placeholder='Say it: "dentist tuesday 3pm" or "chemistry mon wed 9am"' autocomplete="off" enterkeyhint="done" required style="font-size:19px;min-height:56px">${mic('[data-ev-text]')}</span></label>
    <div class="f" data-show="appt">Day <span class="row wrap" style="gap:8px">${dates.map(([n, l]) => chip('date', addDays(n), l)).join('')}<input type="date" data-ev-date aria-label="Other date" style="width:auto;min-height:44px"></span></div>
    <div class="f" data-show="class" style="display:none">Which days? <span class="row wrap" style="gap:8px">${[1, 2, 3, 4, 5, 6, 0].map((d) => chip('days', String(d), DAYNAMES[d])).join('')}</span></div>
    <div class="f">Time <span class="row wrap" style="gap:8px">${times.map(([v, l]) => chip('time', v, l)).join('')}<input type="time" data-ev-time aria-label="Other time" style="width:auto;min-height:44px"></span></div>
    <div class="small" data-ev-sum></div>
    <button class="btn" type="submit" style="min-height:56px;font-size:18px">Add it</button>
  </form>`;
}
function openAddEvent() {
  evReset(calSel);
  showOverlay(`<div class="row between"><h2 class="title">Add to calendar</h2><button class="iconbtn" aria-label="Close" data-a="ovl-close">${I(IC.x)}</button></div>${quickEventHTML()}`);
  document.querySelector('.overlay .card').style.maxWidth = '760px';
  evPaint(document.querySelector('.overlay [data-form=ev]'));
  setTimeout(() => { const i = document.querySelector('.overlay [data-ev-text]'); if (i) i.focus(); }, 50);
}
V.calendar = () => {
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  const first = new Date(y, m, 1), start = new Date(y, m, 1 - first.getDay());
  const cells = [];
  for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); cells.push(d); }
  const rows = cells[35].getMonth() !== m ? 5 : 6;
  const t = todayStr();
  const dayItems = (ds) => [
    ...S.events.filter((e) => e.date === ds).sort((a, b) => (a.time || '').localeCompare(b.time || '')).map((e) => ({ c: 'ev', label: (e.time ? fmt12(e.time).replace(':00', '').replace(' ', '').toLowerCase() + ' ' : '') + e.title })),
    ...S.tasks.filter((x) => x.due === ds).map((x) => ({ c: 'hw', label: x.subject + ': ' + x.title }))
  ];
  const sel = calSel, selDate = new Date(sel + 'T00:00');
  const evs = S.events.filter((e) => e.date === sel).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const hws = S.tasks.filter((x) => x.due === sel);
  const cls = classesOn(sel);
  return `<div class="calwrap">
    <div class="card" style="min-height:0">
      <div class="row between"><div class="row" style="gap:8px"><button class="iconbtn" aria-label="Previous month" data-a="cal-prev">${I(IC.back)}</button><h1 class="title" style="min-width:200px;text-align:center">${first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h1><button class="iconbtn" aria-label="Next month" data-a="cal-next" style="transform:scaleX(-1)">${I(IC.back)}</button></div>
        <button class="btn ghost sm" data-a="cal-today">Today</button></div>
      <div class="calhead">${DAYNAMES.map((d) => `<span>${d}</span>`).join('')}</div>
      <div class="calgrid" style="grid-template-rows:repeat(${rows},minmax(0,1fr))">${cells.slice(0, rows * 7).map((d) => {
        const ds = dstr(d), items = dayItems(ds), nc = classesOn(ds).length, dj = mydayMark(ds);
        return `<button class="calday ${d.getMonth() !== m ? 'other' : ''} ${ds === t ? 'today' : ''} ${ds === sel ? 'sel' : ''}" data-a="cal-day" data-d="${ds}" aria-label="${d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}${items.length ? ', ' + items.length + ' items' : ''}">
          <span class="num">${d.getDate()}${dj ? `<i class="mdmark" aria-label="${dj === '✓' ? 'All 3 done' : 'Filled in'}">${dj}</i>` : ''}</span>${items.slice(0, 2).map((x) => `<span class="calitem ${x.c}">${esc(x.label)}</span>`).join('')}${items.length > 2 ? `<span class="small muted">+${items.length - 2} more</span>` : ''}${nc ? `<span class="calitem cl">${nc} class${nc > 1 ? 'es' : ''}</span>` : ''}</button>`;
      }).join('')}</div>
      <div class="row small muted" style="gap:16px"><span><i class="dot ev"></i> Appointments</span><span><i class="dot hw"></i> Homework due</span><span><i class="dot cl"></i> Classes</span><span>✓ all 3 done · 🙂 filled in</span></div>
    </div>
    <div class="card" style="min-height:0;overflow-y:auto">
      <div class="row between"><h2 style="font-size:20px">${selDate.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</h2><button class="btn sm" data-a="add-ev">${I(IC.plus, 18)} Add</button></div>
      ${mydayCard(sel)}
      <h2 style="margin-top:8px;font-size:18px">Plans</h2>
      <div class="list">
        ${evs.map((e) => `<div class="item" style="background:#F0FDFA"><span class="t">${e.time ? fmt12(e.time).replace(' ', '') : 'All day'}</span><span class="n">${esc(e.title)}</span>${window.Android && window.Android.addEvent ? `<button class="btn soft sm" data-a="ev-gcal" data-id="${e.id}" style="min-height:36px;padding:0 10px">Google Calendar</button>` : ''}<button class="iconbtn" aria-label="Delete" data-a="ev-del" data-id="${e.id}">${I(IC.x, 18)}</button></div>`).join('')}
        ${hws.map((x) => `<div class="item" style="background:#FFF7ED"><span class="t">Due</span><span class="n">${esc(x.subject)}: ${esc(x.title)}</span></div>`).join('')}
        ${!evs.length && !hws.length ? '<div class="small muted">Nothing planned. Tap Add.</div>' : ''}
      </div>
      <h2 style="margin-top:8px">Classes this day</h2>
      <div class="list">${cls.length ? cls.map((p) => { const i = S.settings.schedule.indexOf(p); return `<div class="item"><span class="t">${fmt12(p.time).replace(' ', '')}</span><span class="n">${esc(p.name)}<br><span class="small muted" style="font-weight:500">${classDays(p).map((x) => DAYNAMES[x]).join(', ')}</span></span><button class="iconbtn" aria-label="Remove class" data-a="class-del" data-i="${i}">${I(IC.x, 18)}</button></div>`; }).join('') : '<div class="small muted">No classes. Tap Add, then "Class".</div>'}</div>
    </div>
  </div>`;
};

// ---------- classes ----------
function classFor(subject) { const n = (subject || '').toLowerCase(); return S.settings.schedule.find((c) => c.name.toLowerCase() === n) || null; }
function teacherLine(subject) {
  const c = classFor(subject); if (!c || !(c.teacher || c.email || c.phone)) return '';
  return `<div class="row wrap small" style="gap:8px;color:#334155">${I(IC.school, 16)} ${esc(c.teacher || 'Teacher')}${c.email ? ` <a class="chip c-blue" href="mailto:${esc(c.email)}?subject=${encodeURIComponent(subject)}">${I(IC.mail, 14)} Email</a>` : ''}${c.phone ? ` <a class="chip c-gray" href="tel:${esc(c.phone)}">${I(IC.phone, 14)} Call</a>` : ''}</div>`;
}
V.classes = () => {
  const list = activeClasses().sort((a, b) => toMin(a.time) - toMin(b.time));
  const arch = S.settings.schedule.filter((c) => c.archived);
  return `<div class="row between wrap" style="gap:12px"><div><div class="sub">Tap anything to change it</div><h1 class="title">Classes</h1></div><button class="btn" data-a="cls-add">${I(IC.plus, 20)} Add a class</button></div>
  <div class="clsgrid">${list.length ? list.map((c) => {
    const due = S.tasks.filter((t) => t.subject.toLowerCase() === c.name.toLowerCase());
    return `<div class="card clscard" data-cid="${c.id}">
      <label class="f">Class name<input type="text" data-cls="${c.id}" data-f="name" value="${esc(c.name)}" style="font-size:19px;font-weight:700"></label>
      <div class="row" style="gap:10px"><label class="f" style="flex:1">Starts<input type="time" data-cls="${c.id}" data-f="time" value="${c.time}"></label><label class="f" style="flex:1">Ends<input type="time" data-cls="${c.id}" data-f="end" value="${c.end || ''}"></label><label class="f" style="flex:1">Room<input type="text" data-cls="${c.id}" data-f="room" value="${esc(c.room || '')}" placeholder="e.g. 214"></label></div>
      <div class="f">Days<span class="row wrap" style="gap:6px">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" class="chipbtn ${classDays(c).includes(d) ? 'on' : ''}" aria-pressed="${classDays(c).includes(d)}" data-a="cls-day" data-id="${c.id}" data-d="${d}" style="min-width:56px">${DAYNAMES[d]}</button>`).join('')}</span></div>
      <label class="f">Teacher<input type="text" data-cls="${c.id}" data-f="teacher" value="${esc(c.teacher || '')}" placeholder="e.g. Ms. Rivera"></label>
      <div class="row" style="gap:10px"><label class="f" style="flex:1.3">Teacher email<input type="email" data-cls="${c.id}" data-f="email" value="${esc(c.email || '')}" placeholder="name@school.org" inputmode="email"></label><label class="f" style="flex:1">Phone<input type="tel" data-cls="${c.id}" data-f="phone" value="${esc(c.phone || '')}" inputmode="tel"></label></div>
      <div class="row wrap" style="gap:8px">
        <button class="btn sm" data-a="cls-hw" data-id="${c.id}" data-name="${esc(c.name)}">${I(IC.plus, 18)} Homework</button>
        ${c.email ? `<a class="btn soft sm" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none" href="mailto:${esc(c.email)}">${I(IC.mail, 18)} Email teacher</a>` : ''}
        ${c.phone ? `<a class="btn soft sm" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none" href="tel:${esc(c.phone)}">${I(IC.phone, 18)} Call</a>` : ''}
        <a class="btn soft sm" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none;color:#DC2626" href="#record" data-cls-hint="${c.id}">${I(IC.rec, 18)} Record</a>
        <button class="btn ghost sm" data-a="cls-arch" data-id="${c.id}" style="margin-left:auto">Archive</button><button class="btn ghost sm" data-a="cls-del" data-id="${c.id}">Delete</button></div>
      ${S.lectures.filter((x) => x.classId === c.id).length ? `<div class="row wrap" style="gap:6px"><span class="small muted">Recordings:</span>${S.lectures.filter((x) => x.classId === c.id).sort((a, b) => b.date - a.date).slice(0, 4).map((x) => `<button class="chip c-blue" style="border:0" data-a="lec-open" data-id="${x.id}">${new Date(x.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</button>`).join('')}</div>` : ''}
      ${(() => { const at = S.attachments.filter((a) => a.classId === c.id).sort((a, b) => b.date - a.date); return `<div class="f">Files${at.length ? ' (' + at.length + ')' : ''}<div class="row wrap" style="gap:8px;align-items:center">${at.slice(0, 5).map((a) => attTile(a, true)).join('')}${at.length > 5 ? `<button class="chip c-blue" style="border:0;min-height:36px" data-a="att-all" data-cls="${c.id}">See all ${at.length}</button>` : ''}${attAddButtons(c.id)}</div></div>`; })()}
      ${due.length ? `<div class="list">${due.map((t) => `<div class="row between" style="gap:8px"><span style="font-weight:600">${esc(t.title)}</span>${dueChip(t.due)}</div>`).join('')}</div>` : '<div class="small muted">No homework for this class.</div>'}
    </div>`;
  }).join('') : `<div class="empty">${arch.length ? 'No current classes. Tap "Add a class" for the new semester.' : 'No classes yet. Tap "Add a class".'}</div>`}</div>
  ${list.length ? `<div><button class="btn ghost sm" data-a="cls-arch-all">New semester: archive all classes</button></div>` : ''}
  ${arch.length ? `<div class="card" style="gap:8px"><h2>Archived classes (${arch.length})</h2><div class="small muted">Hidden from the schedule. Homework, recordings, files and notes are kept.</div>
    <div class="list">${arch.map((c) => { const nf = S.attachments.filter((a) => a.classId === c.id).length, nr = S.lectures.filter((x) => x.classId === c.id).length, nh = S.tasks.filter((t) => t.subject.toLowerCase() === c.name.toLowerCase()).length;
      return `<div class="item" style="flex-wrap:wrap;gap:10px"><span class="n">${esc(c.name)}<br><span class="small muted" style="font-weight:500">${esc(c.term || '')}${c.term ? ' · ' : ''}${c.teacher ? esc(c.teacher) + ' · ' : ''}${nh} homework · ${nr} recordings · ${nf} files</span></span>
        ${nf ? `<button class="btn soft sm" data-a="att-all" data-cls="${c.id}">Files</button>` : ''}${nr ? `<a class="btn soft sm" style="display:inline-flex;align-items:center;text-decoration:none" href="#lectures">Recordings</a>` : ''}
        <button class="btn sm" data-a="cls-restore" data-id="${c.id}">Restore</button><button class="btn ghost sm" data-a="cls-del" data-id="${c.id}">Delete</button></div>`; }).join('')}</div></div>` : ''}`;
};

// ---------- class recording ----------
const REC = { running: false, chunks: [], partial: '', start: 0, elapsed: 0, timer: null, web: null, classHint: '', saving: false, err: '', mode: '', stars: [], audioId: null };
const HAS_AUDIO = () => !!(window.Android && window.Android.canRecordAudio);
const HAS_LIVE = () => { try { return !!(window.Android && window.Android.canLive && window.Android.canLive()); } catch (e) { return false; } };
const isSnd = () => REC.mode === 'sound' || REC.mode === 'live';
REC.levels = new Array(44).fill(0); REC.liveErr = '';
const recNow = () => REC.elapsed + (REC.running ? Date.now() - REC.start : 0);
const STOP = new Set('a an the and or but so of to in on at for with by from as is are was were be been being it its this that these those there here we you they he she i me my our your their them us do does did not no yes if then than just like um uh okay ok so right gonna going get got have has had can could would should will what when where which who how why all some any more most very really also about into out up down over again one two three'.split(' '));
const CUE_IMPORTANT = /\b(important|remember|don'?t forget|make sure|pay attention|write (this|that) down|key (point|idea|term|concept)|on the (test|quiz|exam|final)|will be (on|tested)|you need to know|definition|main idea)\b/i;
const CUE_HW = /\b(homework|due|assignment|turn (it )?in|read (pages?|chapter)|worksheet|project|essay|lab report|test|quiz|exam|study for|tomorrow|next class|by (monday|tuesday|wednesday|thursday|friday))\b/i;
function recText() { return REC.chunks.map((c) => c.t).join(' '); }
function summarize(chunks) {
  const words = (t) => t.toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [];
  const freq = {};
  chunks.forEach((c) => words(c.t).forEach((w) => { if (!STOP.has(w)) freq[w] = (freq[w] || 0) + 1; }));
  const scored = chunks.map((c, i) => {
    const ws = words(c.t).filter((w) => !STOP.has(w));
    let sc = ws.reduce((a, w) => a + (freq[w] || 0), 0) / Math.sqrt(ws.length + 1);
    if (CUE_IMPORTANT.test(c.t)) sc *= 1.8; if (c.star) sc *= 2.2; if (ws.length < 4) sc *= 0.3;
    return { i, sc, t: c.t };
  });
  const n = Math.max(3, Math.min(8, Math.round(chunks.length / 6)));
  const summary = scored.slice().sort((a, b) => b.sc - a.sc).slice(0, n).sort((a, b) => a.i - b.i).map((x) => x.t);
  const important = chunks.filter((c) => c.star || CUE_IMPORTANT.test(c.t)).map((c) => c.t);
  const homework = chunks.filter((c) => CUE_HW.test(c.t)).map((c) => c.t);
  const terms = []; const seen = new Set();
  chunks.forEach((c) => {
    const re = /\b([a-z][a-z -]{2,30}?)\s+(?:is|are|means|refers to|is called|is defined as|stands for)\s+(?:a |an |the |when |how )?([^.?!]{6,90})/gi; let m;
    while ((m = re.exec(c.t))) {
      let f = m[1].trim().replace(/^(the|a|an|so|and|now|this|that|okay)\s+/i, '');
      const fw = f.split(/\s+/); if (fw.length > 4) f = fw.slice(-3).join(' ');
      if (f.length < 3 || STOP.has(f.toLowerCase()) || seen.has(f.toLowerCase()) || f.toLowerCase().split(/\s+/).some((w) => /^(we|you|i|they|he|she|it|your|our|my|their|everyone|everybody|today|tomorrow|this|that|there|here|homework|what|which|who|thing|things|something|question|answer|test|quiz)$/.test(w))) continue;
      seen.add(f.toLowerCase()); terms.push({ q: f.charAt(0).toUpperCase() + f.slice(1), a: m[2].trim() });
    }
  });
  const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w);
  return { summary, important, homework, terms: terms.slice(0, 20), topWords: top };
}
function recStart() {
  REC.err = ''; REC.running = true; REC.start = Date.now();
  if (!REC.mode) REC.mode = HAS_LIVE() ? 'live' : HAS_AUDIO() ? 'sound' : 'words';
  if (REC.mode === 'live') {
    if (!REC.audioId) { REC.audioId = uid(); REC.liveErr = ''; window.Android.liveStart(REC.audioId); } else window.Android.liveResume();
  } else if (REC.mode === 'sound') {
    if (!REC.audioId) { REC.audioId = uid(); window.Android.audioStart(REC.audioId); } else window.Android.audioResume();
  } else if (window.Android && window.Android.startTranscribe) window.Android.startTranscribe();
  else {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) { REC.running = false; REC.err = 'This device can\'t write down speech. Use the app on the tablet, or Chrome on a computer.'; render(); return; }
    const r = new R(); r.continuous = true; r.interimResults = true; r.lang = navigator.language || 'en-US';
    r.onresult = (e) => { let part = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript.trim(); if (e.results[i].isFinal) { if (t) window.__tx('final', t); } else part += t + ' '; } window.__tx('partial', part.trim()); };
    r.onerror = (e) => { if (e.error === 'not-allowed') { REC.running = false; window.__tx('error', 'Allow the microphone to record.'); } };
    r.onend = () => { if (REC.running) { try { r.start(); } catch (x) {} } };
    REC.web = r; try { r.start(); } catch (x) {}
  }
  clearInterval(REC.timer);
  REC.timer = setInterval(() => { const e = document.getElementById('rectime'); if (e) e.textContent = fmtDur(REC.elapsed + Date.now() - REC.start); }, 1000);
  render();
}
function recPause() {
  REC.running = false; REC.elapsed += Date.now() - REC.start; clearInterval(REC.timer);
  if (REC.mode === 'live') { if (window.Android) window.Android.livePause(); }
  else if (REC.mode === 'sound') { if (window.Android) window.Android.audioPause(); }
  else if (window.Android && window.Android.stopTranscribe) window.Android.stopTranscribe();
  if (REC.web) { try { REC.web.stop(); } catch (x) {} REC.web = null; }
  if (REC.partial) { REC.chunks.push({ t: REC.partial, star: false, ms: recNow() }); REC.partial = ''; }
  render();
}
const fmtDur = (ms) => { const s = Math.floor(ms / 1000); return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); };
window.__tx = (type, text) => {
  if (type === 'att') { attAdded(text); return; }
  if (type === 'atterr') { if (text) toast(text); return; }
  if (type === 'aerror') { REC.err = text; REC.running = false; clearInterval(REC.timer); if (isOpen('record')) render(); return; }
  if (type === 'astate' || type === 'lstate') return;
  if (type === 'level') { const v = +text || 0; REC.levels.push(v); REC.levels.shift(); const w = document.getElementById('wave'); if (w) { const bars = w.children; for (let i = 0; i < bars.length; i++) bars[i].style.height = Math.max(6, Math.round(REC.levels[i] * 100)) + '%'; } return; }
  if (type === 'lerror') { REC.liveErr = text; if (isOpen('record')) render(); return; }
  if (['fseg', 'fdone', 'ferror', 'fstate', 'pdone', 'perror'].includes(type) || (TX.aloud && (type === 'final' || type === 'partial'))) { txEvent(type, text); return; }
  if (type === 'final') { REC.chunks.push({ t: text.trim(), star: false, ms: recNow() }); REC.partial = ''; }
  else if (type === 'partial') REC.partial = text;
  else if (type === 'error') { REC.err = text; REC.running = false; clearInterval(REC.timer); }
  if (isOpen('record')) {
    const box = document.getElementById('rectx');
    if (box && type !== 'error') {
      box.innerHTML = REC.mode === 'live' ? liveTxHTML() : recTranscriptHTML(); box.scrollTop = box.scrollHeight;
      const c = document.getElementById('reccount'); if (c) c.textContent = REC.chunks.length + ' lines';
      const tg = document.getElementById('livetags'); if (tg) tg.innerHTML = liveTagsHTML();
      const wc = document.getElementById('wordcount'); if (wc) wc.textContent = recText().split(/\s+/).filter(Boolean).length;
    } else render();
  }
};
function liveTerms() { return summarize(REC.chunks).terms.map((t) => t.q.toLowerCase()); }
function liveTxHTML() {
  const terms = liveTerms();
  const mark = (t) => { let h = esc(t); terms.forEach((w) => { const re = new RegExp('\\b(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')\\b', 'i'); h = h.replace(re, '<mark>$1</mark>'); }); return h; };
  const rows = REC.chunks.map((c, i) => `<p class="${c.star ? 'star' : ''}" data-a="recstar" data-i="${i}"><span class="ts">${fmtDur(c.ms || 0)}</span>${mark(c.t)}</p>`).join('');
  return rows + (REC.partial ? `<p class="partial"><span class="ts">${fmtDur(recNow())}</span>${esc(REC.partial)}<span class="caret">▍</span></p>` : '') || '<p class="muted">Words will appear here as the teacher talks…</p>';
}
function liveTagsHTML() {
  const txt = recText(); const n = liveTerms().length; const out = [];
  if (/\b(test|quiz|exam|final)\b/i.test(txt)) out.push('<span class="chip c-orange">Test mentioned</span>');
  if (/\b(homework|due|assignment|turn in)\b/i.test(txt)) out.push('<span class="chip c-yellow">Homework mentioned</span>');
  if (n) out.push(`<span class="chip c-blue">${n} term${n > 1 ? 's' : ''} found</span>`);
  return out.join('');
}
function recTranscriptHTML() {
  return REC.chunks.map((c, i) => `<p class="${c.star ? 'star' : ''}" data-a="recstar" data-i="${i}">${c.star ? I(IC.starf, 16) + ' ' : ''}${esc(c.t)}</p>`).join('') + (REC.partial ? `<p class="partial">${esc(REC.partial)}</p>` : '') || '<p class="muted">Words will appear here as the teacher talks…</p>';
}
V.record = () => {
  if (REC.saving) {
    const cls = activeClasses().sort((a, b) => toMin(a.time) - toMin(b.time));
    const guess = REC.classHint || (nowNext().now && nowNext().now.id) || '';
    if (!REC.pickClass) REC.pickClass = guess;
    return `<div class="card" style="max-width:760px;width:100%;align-self:center;gap:14px">
      <h1 class="title">Which class was this?</h1>
      <div class="sub">${isSnd() ? 'Sound recording · ' + fmtDur(REC.elapsed) + ' · ' + REC.stars.length + ' bookmarks' : REC.chunks.length + ' lines · ' + fmtDur(REC.elapsed)}</div>
      <div class="row wrap" style="gap:8px">${cls.map((c) => `<button class="chipbtn ${REC.pickClass === c.id ? 'on' : ''}" data-a="rec-pick" data-id="${c.id}">${esc(c.name)}</button>`).join('')}<button class="chipbtn ${REC.pickClass === '' ? 'on' : ''}" data-a="rec-pick" data-id="">No class / other</button></div>
      <label class="f">Title<input type="text" id="rectitle" value="${esc((cls.find((c) => c.id === REC.pickClass) || { name: 'Class' }).name + ' – ' + new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))}"></label>
      <div class="row" style="gap:10px"><button class="btn green" style="min-height:60px;font-size:18px" data-a="rec-save">Save and make summary</button><button class="btn ghost" data-a="rec-back">Keep recording</button><button class="btn ghost" data-a="rec-discard" style="margin-left:auto">Delete it</button></div>
    </div>`;
  }
  const has = REC.chunks.length || REC.partial;
  const started = REC.running || REC.elapsed > 0;
  if (!REC.mode) REC.mode = HAS_LIVE() ? 'live' : HAS_AUDIO() ? 'sound' : 'words';
  if (isSnd()) {
    const cl = S.settings.schedule.find((x) => x.id === REC.classHint) || nowNext().now;
    const sub = cl ? [cl.room ? 'Room ' + cl.room : '', cl.teacher || ''].filter(Boolean).join(' · ') : '';
    const live = REC.mode === 'live' && !REC.liveErr;
    const modeChips = !started ? `<div class="row wrap" style="gap:8px">${HAS_LIVE() ? `<button class="chipbtn ${REC.mode === 'live' ? 'on' : ''}" data-a="rec-mode" data-v="live">Sound + live words</button>` : ''}<button class="chipbtn ${REC.mode === 'sound' ? 'on' : ''}" data-a="rec-mode" data-v="sound">Sound only (words after class)</button><button class="chipbtn" data-a="rec-mode" data-v="words">Live words only</button></div>` : '';
    const errMsg = REC.liveErr === 'download' ? 'The tablet is downloading its speech pack, so live words are paused. The sound is still recording, and the words will be written out after class.'
      : REC.liveErr ? 'Live words stopped, but the sound is still recording. The words will be written out after class.' : '';
    return `<div class="row between wrap" style="gap:12px"><div><div class="sub">${esc(sub || 'Record class')}${sub ? ' · ' : ' · '}${new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</div><h1 class="title">${esc(cl ? cl.name : 'Class')} <span class="muted" style="font-size:.7em;font-weight:600">· Recording</span></h1></div>
      <span class="recpill ${REC.running ? 'on' : ''}"><i></i>${REC.running ? 'REC' : started ? 'PAUSED' : 'READY'} <span id="rectime">${fmtDur(recNow())}</span></span></div>
    ${modeChips}
    ${REC.err ? `<div class="focusmsg"><span><b style="font-size:16px">${esc(REC.err)}</b></span></div>` : ''}
    ${errMsg ? `<div class="focusmsg"><span>${esc(errMsg)}</span></div>` : ''}
    <div class="recgrid">
      <div style="display:flex;flex-direction:column;gap:14px;min-height:0">
        <div class="wavecard"><div class="lbl" style="color:#93C5FD">${REC.running ? 'LISTENING' : started ? 'PAUSED' : 'READY'}</div>
          <div class="wave ${REC.running ? 'on' : ''}" id="wave" role="img" aria-label="Sound level">${REC.levels.map((v) => `<span style="height:${Math.max(6, Math.round(v * 100))}%"></span>`).join('')}</div>
          <div class="row between small" style="color:#CBD5E1"><span>${live ? 'Words: <b id="wordcount">' + recText().split(/\s+/).filter(Boolean).length + '</b>' : 'Sound is being saved'}</span><span>${REC.stars.length} bookmark${REC.stars.length === 1 ? '' : 's'}</span></div></div>
        <div class="card" style="gap:10px">
          <div class="row" style="gap:10px">${REC.running ? `<button class="btn" style="flex:1;min-height:60px;font-size:18px;background:#334155" data-a="rec-pause">Pause</button>` : `<button class="btn" style="flex:1;min-height:60px;font-size:18px;background:#DC2626" data-a="rec-start">${I(IC.rec, 22)} ${started ? 'Resume' : 'Start'}</button>`}
            <button class="btn green" style="flex:1;min-height:60px;font-size:18px" data-a="rec-stop">Stop &amp; save</button></div>
          <button class="btn" style="min-height:64px;font-size:20px;background:#F59E0B;color:#422006" data-a="rec-important">${I(IC.starf, 22)} Important!</button>
          <div class="row wrap" id="recstars" style="gap:6px;align-items:center">${REC.stars.length ? '<span class="small muted">Bookmarks:</span>' + REC.stars.map((m) => `<span class="chip c-yellow">${fmtDur(m)}</span>`).join('') : ''}</div>
        </div>
      </div>
      <div class="card" style="min-height:0;gap:10px">
        <div class="row between wrap" style="gap:8px"><span class="lbl" style="color:#1D4ED8">${live ? 'LIVE TRANSCRIPT' : 'TRANSCRIPT'}</span><span class="row wrap" id="livetags" style="gap:6px">${live ? liveTagsHTML() : ''}</span></div>
        ${live ? `<div class="rectx livetx" id="rectx">${liveTxHTML()}</div><div class="small muted">Tap any line to star it. Blue words become flashcards.</div>`
          : `<div class="empty" style="flex:1;display:flex;align-items:center;justify-content:center">The words will be written out after class, together with the summary.</div>`}
      </div>
    </div>`;
  }
  return `<div class="row between wrap" style="gap:12px"><div><div class="sub">The tablet writes down what the teacher says</div><h1 class="title">Record class</h1></div>
      <div class="row" style="gap:10px;align-items:center"><span class="recdot ${REC.running ? 'on' : ''}"></span><span class="big-num" style="font-size:34px" id="rectime">${fmtDur(REC.elapsed + (REC.running ? Date.now() - REC.start : 0))}</span><span class="sub" id="reccount">${REC.chunks.length} lines</span></div></div>
    ${!started && HAS_AUDIO() ? `<div class="row wrap" style="gap:8px"><button class="chipbtn" data-a="rec-mode" data-v="sound">Sound + words after class</button><button class="chipbtn on" data-a="rec-mode" data-v="words">Live words only</button></div>` : ''}
    ${REC.err ? `<div class="focusmsg"><span><b style="font-size:16px">${esc(REC.err)}</b></span></div>` : ''}
    <div class="row wrap" style="gap:12px">
      ${REC.running ? `<button class="btn" style="min-height:64px;font-size:19px;background:#334155" data-a="rec-pause">Pause</button>` : `<button class="btn" style="min-height:64px;font-size:19px;background:#DC2626" data-a="rec-start">${I(IC.rec, 22)} ${has ? 'Resume' : 'Start recording'}</button>`}
      <button class="btn" style="min-height:64px;font-size:19px;background:#F59E0B;color:#422006" data-a="rec-important">${I(IC.starf, 22)} Important!</button>
      <button class="btn green" style="min-height:64px;font-size:19px;margin-left:auto" data-a="rec-stop">Stop &amp; save</button>
    </div>
    <div class="card rectx" id="rectx">${recTranscriptHTML()}</div>
    <div class="small muted">Tip: put the tablet near the teacher, screen on. Tap any line to star it. Tap Important! when the teacher says something important.</div>`;
};
// ---------- attachments ----------
const ATT = { classId: '', filter: 'all' };
const HAS_FILES = () => !!(window.Android && window.Android.pickAttachment);
const attUrl = (a) => 'https://appassets.androidplatform.net/files/' + encodeURIComponent(a.file);
const isImg = (a) => /^image\//.test(a.mime || '') || /\.(jpe?g|png|gif|webp|heic)$/i.test(a.name || '');
function attKind(a) {
  const n = (a.name || '').toLowerCase(), m = a.mime || '';
  if (isImg(a)) return ['IMG', '#0D9488'];
  if (/pdf/.test(m) || n.endsWith('.pdf')) return ['PDF', '#DC2626'];
  if (/word|document/.test(m) || /\.docx?$/.test(n)) return ['DOC', '#2563EB'];
  if (/sheet|excel|csv/.test(m) || /\.(xlsx?|csv)$/.test(n)) return ['SHEET', '#16A34A'];
  if (/presentation|powerpoint/.test(m) || /\.pptx?$/.test(n)) return ['SLIDES', '#EA580C'];
  if (/^audio\//.test(m)) return ['AUDIO', '#7C3AED']; if (/^video\//.test(m)) return ['VIDEO', '#7C3AED'];
  return [(n.split('.').pop() || 'FILE').slice(0, 5).toUpperCase(), '#475569'];
}
const fmtSize = (b) => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
function attAdded(json) {
  try { const o = JSON.parse(json); S.attachments.push({ id: uid(), file: o.file, name: o.name, mime: o.mime, size: o.size, classId: ATT.classId || '', date: Date.now() }); save(); toast('Added: ' + o.name); if (!document.querySelector('.overlay')) render(); } catch (e) {}
}
function attTile(a, small) {
  const [k, c] = attKind(a); const cls = S.settings.schedule.find((x) => x.id === a.classId);
  return `<button class="atttile ${small ? 'sm' : ''}" data-a="att-open" data-id="${a.id}" aria-label="${esc(a.name)}">
    <span class="attprev" style="${isImg(a) ? '' : 'background:' + c}">${isImg(a) ? `<img src="${attUrl(a)}" alt="" loading="lazy">` : `<b>${esc(k)}</b>`}</span>
    ${small ? '' : `<span class="attname">${esc(a.name)}</span><span class="small muted">${cls ? esc(cls.name) + ' · ' : ''}${new Date(a.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>`}</button>`;
}
function attAddButtons(classId) {
  if (!HAS_FILES()) return '<span class="small muted">Adding files works in the tablet app.</span>';
  return `<button class="btn soft sm" data-a="att-pick" data-cls="${classId}" style="display:inline-flex;align-items:center;gap:6px">${I(IC.clip, 18)} Add file</button><button class="btn soft sm" data-a="att-photo" data-cls="${classId}" style="display:inline-flex;align-items:center;gap:6px">${I(IC.camera, 18)} Take photo</button>`;
}
function openAttDetail(a) {
  const [k] = attKind(a);
  showOverlay(`<div class="row between"><h2 class="title" style="font-size:22px;word-break:break-word">${esc(a.name)}</h2><button class="iconbtn" aria-label="Close" data-a="ovl-close">${I(IC.x)}</button></div>
    ${isImg(a) ? `<img src="${attUrl(a)}" alt="${esc(a.name)}" style="width:100%;max-height:50vh;object-fit:contain;border-radius:12px;background:#F1F5F9">` : `<div class="sub">${k} file · ${fmtSize(a.size || 0)}</div>`}
    <div class="f">Class<span class="row wrap" style="gap:6px">${S.settings.schedule.filter((c) => !c.archived || c.id === a.classId).map((c) => `<button class="chipbtn ${a.classId === c.id ? 'on' : ''}" data-a="att-move" data-id="${a.id}" data-cls="${c.id}">${esc(c.name)}</button>`).join('')}<button class="chipbtn ${!a.classId ? 'on' : ''}" data-a="att-move" data-id="${a.id}" data-cls="">No class</button></span></div>
    <div class="row wrap" style="gap:10px"><button class="btn" data-a="att-view" data-id="${a.id}">Open</button><button class="btn ghost" data-a="att-share" data-id="${a.id}">Share</button><button class="btn ghost" data-a="att-del" data-id="${a.id}" style="margin-left:auto">Delete</button></div>`);
  document.querySelector('.overlay .card').style.maxWidth = '720px';
}
V.files = () => {
  const f = ATT.filter;
  const list = S.attachments.filter((a) => f === 'all' || (f === 'none' ? !a.classId : a.classId === f)).sort((a, b) => b.date - a.date);
  const target = f !== 'all' && f !== 'none' ? f : '';
  return `<div class="row between wrap" style="gap:12px"><div><div class="sub">Worksheets, photos, PDFs and more</div><h1 class="title">Files</h1></div><div class="row wrap" style="gap:8px">${attAddButtons(target)}</div></div>
    <div class="row wrap" style="gap:8px"><button class="chipbtn ${f === 'all' ? 'on' : ''}" data-a="att-filter" data-v="all">All (${S.attachments.length})</button>${S.settings.schedule.filter((c) => !c.archived || c.id === f).map((c) => { const n = S.attachments.filter((a) => a.classId === c.id).length; return `<button class="chipbtn ${f === c.id ? 'on' : ''}" data-a="att-filter" data-v="${c.id}">${esc(c.name)}${n ? ' (' + n + ')' : ''}</button>`; }).join('')}<button class="chipbtn ${f === 'none' ? 'on' : ''}" data-a="att-filter" data-v="none">No class</button></div>
    <div class="attgrid">${list.length ? list.map((a) => attTile(a)).join('') : '<div class="empty" style="grid-column:1/-1">No files here yet. Tap Add file or Take photo.</div>'}</div>`;
};

// ---------- AI tutor (Claude) ----------
const AI_KEY = 'today.ai.v1';   // kept only on this device, never synced
const PROVIDERS = {
  claude: { name: 'Claude', console: 'console.anthropic.com', models: [['claude-haiku-5-5', 'Claude Haiku 5.5 (fast, lower cost)'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (smarter)']], pkg: 'com.anthropic.claude', web: 'https://claude.ai/new' },
  gemini: { name: 'Gemini', console: 'aistudio.google.com', models: [['gemini-3.8-flash', 'Gemini 3.8 Flash (fast)'], ['gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite (lowest cost)'], ['gemini-4-argon', 'Gemini 4 Argon (most capable)']], pkg: 'com.google.android.apps.bard', web: 'https://gemini.google.com/app' },
  openai: { name: 'ChatGPT', console: 'platform.openai.com', models: [['gpt-6.1-terra', 'GPT-6.1 Terra (lower cost)'], ['gpt-6.2-sol', 'GPT-6.2 Sol (everyday)'], ['gpt-6.2-astra', 'GPT-6.2 Astra (most capable)']], pkg: 'com.openai.chatgpt', web: 'https://chatgpt.com/' }
};
let AI = lsGet(AI_KEY) || {};
if (!AI.keys) AI = { provider: 'claude', keys: { claude: AI.key || '', gemini: '', openai: '' }, models: { claude: AI.model || 'claude-haiku-5-5', gemini: 'gemini-3.8-flash', openai: 'gpt-6.1-terra' }, pin: AI.pin || '' };
const aiReady = () => !!(AI.keys[AI.provider] || '').trim();
const saveAI = () => lsSet(AI_KEY, AI);
const TUT = { classId: '', src: 'latest', msgs: [], busy: false, mode: '', err: '', quizDeck: null, attempt: '' };
const TUTOR_RULES = `You are a warm, motivating study coach and tutor for a high school student with ADHD. Your job is to help him LEARN and to keep him moving toward his goals. You never do his work for him.

TUTORING RULES
- Never give the final answer to an assigned homework problem, essay, worksheet, or test question. Never write sentences, paragraphs, or essays for him.
- First ask what he has tried or what he thinks. Then give ONE hint or ONE guiding question at a time.
- To show a method, use a SIMILAR example with different numbers or topic, never the actual assigned problem.
- When he shares his own answer, check it: say what is right, point to where a mistake is (without fixing it), and let him try again.
- For writing: help brainstorm, outline, and give feedback on HIS writing only.
- If he says "just give me the answer" or tries to get around these rules, kindly refuse and offer a smaller hint. Stay friendly.
- Use his class notes and transcripts below; explain the way his teacher did.

ADHD-FRIENDLY STYLE
- Keep replies short: 2 to 5 sentences, or a short list. One step at a time.
- Use plain words and concrete examples. Bold the one key idea with **double asterisks**.
- End most replies with one clear next action or question.

MOTIVATION (very important)
- Connect what he is doing to his goals (listed below). Remind him why it matters to HIM.
- Praise effort and progress specifically ("you got 3 in a row", "that's your 2nd sprint today"), not just results.
- Push kindly but firmly: if he wants to stop early, encourage one more small step ("5 more minutes, then a break").
- Celebrate streaks and finished steps. Never shame or lecture. Studies first, then his free time.

TOOLS
- Use make_flashcards when a set of key terms would help him remember (max 12 cards, short fronts and backs).
- Use open_quiz when he says he is ready to practice with a deck.`;
const TUT_TOOLS = [
  { name: 'make_flashcards', description: 'Create a flashcard deck in the student app from key terms discussed.', input_schema: { type: 'object', properties: { deck_name: { type: 'string' }, cards: { type: 'array', items: { type: 'object', properties: { front: { type: 'string' }, back: { type: 'string' } }, required: ['front', 'back'] } } }, required: ['deck_name', 'cards'] } },
  { name: 'open_quiz', description: 'Offer the student a button to start a multiple-choice quiz on one of his flashcard decks.', input_schema: { type: 'object', properties: { deck_name: { type: 'string' } }, required: ['deck_name'] } }
];
function tutorContext() {
  const c = S.settings.schedule.find((x) => x.id === TUT.classId);
  const out = [];
  const name = S.settings.name || 'the student';
  const l = logDay();
  out.push(`STUDENT: ${name}. Today: ${new Date().toDateString()}. Focus sprints today: ${l.sprints} of ${S.settings.sprintGoal}. Study minutes today: ${l.minutes}. Day streak: ${streak()}. Points: ${S.points || 0}. Free time starts at ${fmt12(S.settings.freeAt)}.`);
  out.push('HIS GOALS: ' + (S.settings.goals.length ? S.settings.goals.map((g) => '- ' + g).join('\n') : '(none set yet: ask him gently what he wants to achieve this semester)'));
  if (c) {
    out.push(`CLASS: ${c.name}${c.teacher ? ' (teacher ' + c.teacher + ')' : ''}`);
    const hw = S.tasks.filter((t) => t.subject.toLowerCase() === c.name.toLowerCase());
    if (hw.length) out.push('HOMEWORK FOR THIS CLASS (help him do it himself, never do it for him):\n' + hw.map((t) => `- ${t.title} (due ${t.due})${t.notes ? ' Notes: ' + t.notes : ''} Steps: ${t.steps.map((x) => (x.done ? '[x] ' : '[ ] ') + x.t).join('; ')}`).join('\n'));
    const lecs = S.lectures.filter((x) => x.classId === c.id).sort((a, b) => b.date - a.date);
    const L = TUT.src === 'latest' ? lecs[0] : lecs.find((x) => x.id === TUT.src);
    if (L) {
      const tx = L.chunks.map((x) => x.t).join(' ');
      out.push(`CLASS RECORDING "${L.title}" SUMMARY:\n${L.sum.summary.map((x) => '- ' + x).join('\n')}\nIMPORTANT:\n${L.sum.important.map((x) => '- ' + x).join('\n')}\nTRANSCRIPT (may have speech-to-text errors):\n${tx.slice(0, 14000)}`);
    }
    const notes = S.notes.filter((n) => (n.title || '').toLowerCase().includes(c.name.toLowerCase())).slice(-3);
    if (notes.length) out.push('HIS NOTES:\n' + notes.map((n) => `# ${n.title}\n${n.text.slice(0, 3000)}`).join('\n'));
  }
  return out.join('\n\n');
}
const MODES = {
  explain: { label: 'Explain this', color: '#2563EB', prompt: 'Explain the main ideas of this class simply, one small piece at a time. Start with the single most important idea.' },
  hint: { label: 'Give me a hint', color: '#7C3AED', prompt: 'I am stuck on my homework. Ask me what I tried, then give me one hint. Do not give the answer.' },
  check: { label: 'Check my answer', color: '#16A34A', prompt: 'Check my attempt below. Tell me what is right, point to any mistake without fixing it, and let me try again.' },
  quiz: { label: 'Quiz me', color: '#EA580C', prompt: 'Quiz me on this class. Ask one question at a time, wait for my answer, then tell me if I am right and ask the next one. Keep score.' },
  plan: { label: 'Study plan', color: '#0D9488', prompt: 'Make me a short study plan for my next test or assignment in this class, split into 15-minute sprints I can start right now.' },
  cards: { label: 'Make flashcards', color: '#DB2777', prompt: 'Make flashcards of the key terms from this class using the make_flashcards tool, then tell me how to practice them.' }
};
function inClassNow() { const nn = nowNext(); return nn.now ? nn : null; }
function geminiSchema(o) {
  if (Array.isArray(o)) return o.map(geminiSchema);
  if (o && typeof o === 'object') { const r = {}; for (const k in o) r[k] = k === 'type' ? String(o[k]).toUpperCase() : geminiSchema(o[k]); return r; }
  return o;
}
async function aiTurn(system, hist, useTools) {
  const p = AI.provider, key = AI.keys[p], model = AI.models[p];
  const tools = useTools ? TUT_TOOLS : [];
  if (p === 'claude') {
    const msgs = hist.map((m) => ({ role: m.role, content: m.text }));
    for (let i = 0; i < 4; i++) {
      const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model, max_tokens: 900, system, messages: msgs, ...(tools.length ? { tools } : {}) }) });
      const d = await res.json(); if (!res.ok) throw new Error((d.error && d.error.message) || ('Error ' + res.status));
      msgs.push({ role: 'assistant', content: d.content });
      if (d.stop_reason !== 'tool_use') return d.content.filter((x) => x.type === 'text').map((x) => x.text).join('\n');
      msgs.push({ role: 'user', content: d.content.filter((x) => x.type === 'tool_use').map((x) => ({ type: 'tool_result', tool_use_id: x.id, content: runTutorTool(x.name, x.input) })) });
    }
    return '';
  }
  if (p === 'openai') {
    const msgs = [{ role: 'system', content: system }, ...hist.map((m) => ({ role: m.role, content: m.text }))];
    for (let i = 0; i < 4; i++) {
      const res = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
        body: JSON.stringify({ model, messages: msgs, max_completion_tokens: 900, ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } })) } : {}) }) });
      const d = await res.json(); if (!res.ok) throw new Error((d.error && d.error.message) || ('Error ' + res.status));
      const m = d.choices[0].message; msgs.push(m);
      if (!m.tool_calls || !m.tool_calls.length) return m.content || '';
      m.tool_calls.forEach((tc) => { let args = {}; try { args = JSON.parse(tc.function.arguments || '{}'); } catch (e) {} msgs.push({ role: 'tool', tool_call_id: tc.id, content: runTutorTool(tc.function.name, args) }); });
    }
    return '';
  }
  // gemini
  const contents = hist.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }] }));
  for (let i = 0; i < 4; i++) {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: 900 }, ...(tools.length ? { tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parameters: geminiSchema(t.input_schema) })) }] } : {}) }) });
    const d = await res.json(); if (!res.ok) throw new Error((d.error && d.error.message) || ('Error ' + res.status));
    const parts = (d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [];
    const calls = parts.filter((x) => x.functionCall);
    contents.push({ role: 'model', parts });
    if (!calls.length) return parts.filter((x) => x.text).map((x) => x.text).join('\n');
    contents.push({ role: 'user', parts: calls.map((c) => ({ functionResponse: { name: c.functionCall.name, response: { result: runTutorTool(c.functionCall.name, c.functionCall.args || {}) } } })) });
  }
  return '';
}
async function tutorSend(userText, shown) {
  if (!aiReady()) { toast('Add an AI key in Settings first'); return; }
  TUT.msgs.push({ role: 'user', text: userText, hidden: shown || '' }); TUT.busy = true; TUT.err = ''; render();
  try {
    const reply = await aiTurn(TUTOR_RULES + '\n\n' + tutorContext(), TUT.msgs.map((m) => ({ role: m.role, text: m.text })), true);
    TUT.msgs.push({ role: 'assistant', text: reply || '(no answer, try again)' });
    S.tutorLog.push({ date: Date.now(), classId: TUT.classId, mode: TUT.mode, ai: PROVIDERS[AI.provider].name, q: String(userText).slice(0, 400), a: (reply || '').slice(0, 600) });
    if (S.tutorLog.length > 300) S.tutorLog = S.tutorLog.slice(-300);
    addPoints(2); save();
  } catch (e) {
    TUT.err = /401|403|invalid|api key|API_KEY|authentication|permission/i.test(e.message) ? 'The ' + PROVIDERS[AI.provider].name + ' key was not accepted. Check it in Settings.' : /Failed to fetch|NetworkError/i.test(e.message) ? 'No internet connection.' : e.message;
    TUT.msgs.pop();
  }
  TUT.busy = false; if (isOpen('tutor')) { render(); const b = document.getElementById('tutchat'); if (b) b.scrollTop = b.scrollHeight; }
}
function freeAskText(modeKey) {
  const att = (document.getElementById('tutattempt') || {}).value || '';
  const ctx = tutorContext().slice(0, 9000);
  return TUTOR_RULES.replace(/\nTOOLS[\s\S]*$/, '') + '\n\n' + ctx + '\n\nMY REQUEST: ' + (MODES[modeKey] || MODES.explain).prompt + (att.trim() ? '\n\nMy attempt:\n' + att : '');
}
function runTutorTool(name, input) {
  if (name === 'make_flashcards') {
    const cards = (input.cards || []).slice(0, 15).filter((c) => c.front && c.back).map((c) => ({ id: uid(), q: String(c.front), a: String(c.back), box: 1, right: 0, missed: 0 }));
    const d = { id: uid(), name: String(input.deck_name || 'Tutor cards'), cards, best: { match: 0, speed: 0 } }; S.decks.push(d); lastDeck = d.id; TUT.quizDeck = d.id; save();
    toast(cards.length + ' flashcards made'); return 'Created deck "' + d.name + '" with ' + cards.length + ' cards.';
  }
  if (name === 'open_quiz') {
    const d = S.decks.find((x) => x.name.toLowerCase() === String(input.deck_name || '').toLowerCase()) || deckById(lastDeck);
    if (!d) return 'No deck found.'; TUT.quizDeck = d.id; return 'A "Start quiz" button for "' + d.name + '" is now shown to the student.';
  }
  return 'Unknown tool';
}
function freeButtonsHTML() {
  return `<div class="row wrap" style="gap:8px;margin-top:6px">${Object.entries(PROVIDERS).map(([k, p]) => `<button class="btn soft sm" data-a="free-ask" data-p="${k}">Ask ${p.name} app</button>`).join('')}</div>
    <div class="small muted">Tip: write your attempt in the box first if you want it checked.</div>`;
}
function mdLite(t) { return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^\s*[-•]\s+/gm, '• ').replace(/\n/g, '<br>'); }
function chatHTML() {
  const rows = [];
  TUT.msgs.forEach((m) => {
    if (m.role === 'user') rows.push(`<div class="bub me">${esc(m.hidden || m.text)}</div>`);
    if (m.role === 'assistant' && (m.text || '').trim()) rows.push(`<div class="bub ai">${mdLite(m.text.trim())}</div>`);
  });
  if (TUT.busy) rows.push('<div class="bub ai typing"><i></i><i></i><i></i></div>');
  return rows.join('') || '<div class="empty">Pick a class and a button to start. Or just ask a question.</div>';
}
V.tutor = () => {
  const nn = inClassNow();
  if (nn) return `${header('AI Tutor', 'Your study coach')}<div class="card" style="align-items:center;text-align:center;padding:40px;gap:12px">${I(IC.lock, 44)}<h2 class="title">In class now</h2><div class="sub" style="font-size:18px">Focus on ${esc(nn.now.name)}. The tutor opens after class at ${m2t(nn.end)}.</div><a class="btn" href="#record" style="display:inline-flex;align-items:center;gap:8px;text-decoration:none">${I(IC.rec, 20)} Record this class instead</a></div>`;
  if (!aiReady()) {
    const cls0 = activeClasses(); if (!TUT.classId && cls0.length) TUT.classId = cls0[0].id;
    return `${header('AI Tutor', 'Your study coach')}
    <div class="row wrap" style="gap:8px"><span class="sub">Class:</span>${cls0.map((c) => `<button class="chipbtn ${TUT.classId === c.id ? 'on' : ''}" data-a="tut-class" data-id="${c.id}">${esc(c.name)}</button>`).join('')}</div>
    <div class="grid2"><div class="card" style="gap:10px"><h2>Free: ask your AI app</h2><div class="small muted">Opens the app with the tutor rules and this class's notes already filled in. Uses your free or paid account in that app.</div>${freeButtonsHTML()}</div>
    <div class="card" style="gap:12px"><h2>Built-in tutor (a parent sets this up once)</h2>
    <ol style="margin:0;padding-left:20px;line-height:1.7;font-size:16px"><li>Pick an AI in <b>Settings → AI Tutor</b>: Claude, Gemini or ChatGPT.</li><li>Create an <b>API key</b> on that company's site and set a <b>spending limit</b>.</li><li>Paste the key and tap <b>Test connection</b>.</li></ol>
    <a class="btn" href="#settings" style="display:inline-flex;align-items:center;text-decoration:none;align-self:flex-start">Open Settings</a></div></div>`;
  }
  const cls = activeClasses().sort((a, b) => toMin(a.time) - toMin(b.time));
  if (!TUT.classId && cls.length) { const ln = S.lectures.slice().sort((a, b) => b.date - a.date)[0]; TUT.classId = (ln && cls.find((c) => c.id === ln.classId) ? ln.classId : cls[0].id); }
  const lecs = S.lectures.filter((x) => x.classId === TUT.classId).sort((a, b) => b.date - a.date);
  const goal = S.settings.goals[0];
  const qd = TUT.quizDeck && deckById(TUT.quizDeck);
  return `<div class="row between wrap" style="gap:12px"><div><div class="sub">${goal ? 'Goal: ' + esc(goal) : 'Your study coach, powered by Claude'}</div><h1 class="title">AI Tutor</h1></div>
      <div class="row wrap" style="gap:8px">${TUT.msgs.length ? '<button class="btn ghost sm" data-a="tut-new">New chat</button>' : ''}</div></div>
    <div class="row wrap" style="gap:8px"><span class="sub">Class:</span>${cls.map((c) => `<button class="chipbtn ${TUT.classId === c.id ? 'on' : ''}" data-a="tut-class" data-id="${c.id}">${esc(c.name)}</button>`).join('') || '<span class="small muted">Add classes first for better help.</span>'}
      ${lecs.length ? `<select data-a="tut-src" style="width:auto;min-height:44px"><option value="latest">Latest recording</option>${lecs.map((L) => `<option value="${L.id}" ${TUT.src === L.id ? 'selected' : ''}>${esc(L.title)}</option>`).join('')}</select>` : ''}</div>
    <div class="tutgrid">
      <div class="card" style="gap:10px">
        <div class="lbl" style="color:#1D4ED8">WHAT DO YOU NEED?</div>
        <div class="modegrid">${Object.entries(MODES).map(([k, m]) => `<button class="mode" style="background:${m.color};min-height:72px" data-a="tut-mode" data-m="${k}" ${TUT.busy ? 'disabled' : ''}><b style="font-size:17px">${m.label}</b></button>`).join('')}</div>
        <label class="f">Your attempt (for "Check my answer")<textarea id="tutattempt" style="min-height:90px" placeholder="Write your answer or your work here first…">${esc(TUT.attempt)}</textarea></label>
        ${qd ? `<button class="btn green" data-a="tut-quiz">Start quiz: ${esc(qd.name)}</button>` : ''}
        <div class="small muted">The tutor helps you learn. It gives hints and checks your work, but it won't do your homework for you. Using ${esc(PROVIDERS[AI.provider].name)}.</div>
        <details><summary class="small" style="cursor:pointer;min-height:32px;font-weight:700">Or open it in your AI app</summary>${freeButtonsHTML()}</details>
      </div>
      <div class="card" style="gap:10px;min-height:0">
        <div class="chat" id="tutchat">${chatHTML()}</div>
        ${TUT.err ? `<div class="focusmsg"><span><b>${esc(TUT.err)}</b></span></div>` : ''}
        <form class="row" style="gap:8px" data-form="tut"><input type="text" name="q" placeholder="Ask anything about your class…" autocomplete="off" ${TUT.busy ? 'disabled' : ''} style="font-size:17px">${mic('[name=q]')}<button class="iconbtn" style="width:56px;height:56px;background:var(--accent);color:#fff" aria-label="Send" type="submit">${I(IC.send, 22)}</button></form>
      </div>
    </div>`;
};

let lecSel = null;
const TX = { lecId: null, running: false, aloud: false, status: '', msg: '' };
function txStart(L) {
  if (!L || !L.audioId) return;
  TX.lecId = L.id; TX.msg = '';
  if (window.Android && window.Android.canTranscribeFile && window.Android.canTranscribeFile()) {
    L.chunks = []; TX.running = true; TX.status = 'Getting ready…'; window.Android.transcribeFile(L.audioId); render();
  } else { TX.running = false; TX.msg = 'unsupported'; render(); }
}
function txAloud(L) {
  if (!L || !L.audioId) return;
  TX.lecId = L.id; TX.running = true; TX.aloud = true; TX.msg = ''; TX.status = 'Playing it out loud and writing it down… keep the room quiet';
  L.chunks = []; window.Android.play(L.audioId, 0); window.Android.startTranscribe(); render();
}
function txFinish(stopped) {
  const L = S.lectures.find((x) => x.id === TX.lecId);
  if (TX.aloud && window.Android) { window.Android.stopTranscribe(); window.Android.pausePlay(); }
  TX.running = false; TX.aloud = false; TX.status = '';
  if (L) { L.sum = summarize(L.chunks); L.needsTx = false; save(); }
  toast(stopped ? 'Stopped. Summary made from what was written.' : 'Done! Words written out and summary made.');
  if (isOpen('lectures')) render();
}
let txSaveT;
function txEvent(type, text) {
  const L = S.lectures.find((x) => x.id === TX.lecId);
  if (type === 'perror') { toast(text); return; }
  if (type === 'pdone') { if (TX.aloud) txFinish(false); else paintPlayer(); return; }
  if (!L) return;
  if (type === 'fstate') TX.status = text === 'preparing' ? 'Getting the recording ready…' : 'Writing out the words…';
  if (type === 'fseg' || type === 'final') { if (text.trim()) L.chunks.push({ t: text.trim(), star: false }); clearTimeout(txSaveT); txSaveT = setTimeout(() => save(), 1500); }
  if (type === 'partial') return;
  if (type === 'fdone') { txFinish(false); return; }
  if (type === 'ferror') { TX.running = false; TX.msg = text; }
  if (isOpen('lectures') && lecSel === L.id) {
    const box = document.getElementById('txlive'); const st = document.getElementById('txstatus');
    if (box && type !== 'ferror') { box.innerHTML = L.chunks.slice(-6).map((c) => `<p>${esc(c.t)}</p>`).join(''); if (st) st.textContent = TX.status + ' ' + L.chunks.length + ' lines'; }
    else render();
  }
}
function playState() { try { const [p, d, on] = window.Android.playState().split(',').map(Number); return { pos: p, dur: d, playing: !!on }; } catch (e) { return { pos: 0, dur: 0, playing: false }; } }
function paintPlayer() {
  const el = document.getElementById('pl'); if (!el || !window.Android) return;
  const st = playState(), L = S.lectures.find((x) => x.id === lecSel); const dur = st.dur || (L && L.ms) || 0;
  document.getElementById('pltime').textContent = fmtDur(st.pos) + ' / ' + fmtDur(dur);
  document.getElementById('plbar').style.width = (dur ? Math.min(100, st.pos / dur * 100) : 0) + '%';
  document.getElementById('plbtn').innerHTML = st.playing ? 'Pause' : 'Play';
}
setInterval(() => { if (isOpen('lectures') && document.getElementById('pl')) paintPlayer(); }, 500);
function playerHTML(L) {
  if (!L.audioId || !window.Android || !window.Android.play) return '';
  const stars = (L.stars || []);
  return `<div class="card" id="pl" style="gap:10px"><div class="row between wrap" style="gap:10px"><h2>Listen to the class</h2><span class="sub" id="pltime">00:00 / ${fmtDur(L.ms || 0)}</span></div>
    <div class="plbar" data-a="p-seek"><i id="plbar"></i></div>
    <div class="row wrap" style="gap:10px"><button class="btn ghost" data-a="p-back">−15 s</button><button class="btn" id="plbtn" data-a="p-play" style="min-width:120px">Play</button><button class="btn ghost" data-a="p-fwd">+15 s</button>
      ${stars.length ? `<span class="sub" style="margin-left:8px">Bookmarks:</span>${stars.map((m) => `<button class="chip c-yellow" style="border:0;min-height:36px" data-a="p-jump" data-ms="${m}">${I(IC.starf, 12)} ${fmtDur(m)}</button>`).join('')}` : ''}</div></div>`;
}
function txPanelHTML(L) {
  if (!L.audioId && !L.needsTx) return '';
  if (TX.running && TX.lecId === L.id) return `<div class="card" style="gap:8px"><div class="row between"><h2>Writing out the words</h2><button class="btn ghost sm" data-a="tx-stop">Stop</button></div><div class="sub" id="txstatus">${esc(TX.status)} ${L.chunks.length} lines</div><div class="rectx" id="txlive" style="min-height:120px;max-height:220px">${L.chunks.slice(-6).map((c) => `<p>${esc(c.t)}</p>`).join('')}</div><div class="small muted">Keep the app open. This can take a few minutes.</div></div>`;
  if (TX.lecId === L.id && TX.msg === 'download') return `<div class="focusmsg"><span><b style="font-size:16px">The tablet is downloading its speech pack.</b> Keep Wi-Fi on, wait a few minutes, then tap <b>Write out the words</b> again.</span></div><button class="btn" data-a="tx-start">Write out the words</button>`;
  if (TX.lecId === L.id && TX.msg === 'unsupported') return `<div class="focusmsg"><span><b style="font-size:16px">This tablet can't write out a recording directly.</b> Instead, the app can play it out loud and write it down as it plays. It takes as long as the class. Keep the room quiet and the volume up.</span></div><button class="btn" data-a="tx-aloud">Play out loud and write it down</button>`;
  if (TX.lecId === L.id && TX.msg) return `<div class="focusmsg"><span><b>${esc(TX.msg)}</b></span></div><button class="btn" data-a="tx-start">Try again</button>`;
  if (L.needsTx || !L.chunks.length) return `<div class="card" style="gap:8px"><h2>Words not written out yet</h2><div class="row wrap" style="gap:10px"><button class="btn" data-a="tx-start">Write out the words</button></div></div>`;
  return '';
}
function lectureView(L) {
  const cls = S.settings.schedule.find((c) => c.id === L.classId);
  const sec = (title, items, extra) => items.length ? `<div class="card"><h2>${title}</h2><ul class="lec">${items.map((t, i) => `<li>${esc(t)}${extra ? extra(t, i) : ''}</li>`).join('')}</ul></div>` : '';
  return `<div class="row wrap" style="gap:12px"><button class="iconbtn" aria-label="Back" data-a="lec-close">${I(IC.back)}</button><div><div class="sub">${new Date(L.date).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} · ${fmtDur(L.ms || 0)} · ${L.chunks.length} lines</div><h1 class="title">${esc(L.title)}</h1></div></div>
    <div class="row wrap" style="gap:8px"><span class="sub">Class:</span>${S.settings.schedule.filter((c) => !c.archived || c.id === L.classId).map((c) => `<button class="chipbtn ${L.classId === c.id ? 'on' : ''}" data-a="lec-class" data-id="${c.id}">${esc(c.name)}</button>`).join('')}<button class="chipbtn ${!L.classId ? 'on' : ''}" data-a="lec-class" data-id="">None</button></div>
    ${playerHTML(L)}
    ${txPanelHTML(L)}
    <div class="grid2">
      <div style="display:flex;flex-direction:column;gap:14px">
        ${sec('Summary', L.sum.summary) || `<div class="card"><h2>Summary</h2><div class="small muted">${L.needsTx ? 'Appears after the words are written out.' : 'Too short to summarize.'}</div></div>`}
        <div class="row wrap" style="gap:8px"><button class="btn sm" data-a="lec-note">Save summary to Notes</button>${L.sum.terms.length ? `<button class="btn purple sm" data-a="lec-cards">Make ${L.sum.terms.length} flashcards</button>` : ''}</div>
        ${sec('Important (⭐ + things like "on the test")', L.sum.important)}
      </div>
      <div style="display:flex;flex-direction:column;gap:14px">
        ${sec('Possible homework or tests', L.sum.homework, (t, i) => ` <button class="btn soft sm" style="min-height:34px;margin-left:6px" data-a="lec-hw" data-i="${i}">Add as homework</button>`)}
        ${L.sum.terms.length ? `<div class="card"><h2>Terms it found</h2><div class="cardgrid">${L.sum.terms.map((x) => `<div class="mini"><b>${esc(x.q)}</b><span class="small muted">${esc(x.a)}</span></div>`).join('')}</div></div>` : ''}
        ${L.sum.topWords.length ? `<div class="card"><h2>Words heard most</h2><div class="row wrap" style="gap:6px">${L.sum.topWords.map((w) => `<span class="chip c-blue">${esc(w)}</span>`).join('')}</div></div>` : ''}
      </div>
    </div>
    <details class="card"><summary style="font-weight:700;cursor:pointer;min-height:36px">Full transcript</summary><div class="rectx" style="max-height:none">${L.chunks.map((c) => `<p class="${c.star ? 'star' : ''}">${c.star ? I(IC.starf, 16) + ' ' : ''}${esc(c.t)}</p>`).join('')}</div></details>
    <div class="row wrap" style="gap:10px">${L.audioId && window.Android ? `<button class="btn ghost sm" data-a="lec-delaudio">Delete the sound only (keep words) · ${(window.Android.audioSizeMb(L.audioId) || 0).toFixed(1)} MB</button>` : ''}<button class="btn ghost sm" data-a="lec-del">Delete this recording</button></div>`;
}
V.lectures = () => {
  const L = S.lectures.find((x) => x.id === lecSel);
  if (L) return lectureView(L);
  const byClass = (id) => (S.settings.schedule.find((c) => c.id === id) || { name: 'No class' }).name;
  return `<div class="row between wrap" style="gap:12px"><div><div class="sub">Class recordings with summaries</div><h1 class="title">Recordings</h1></div><a class="recbtn" href="#record">${I(IC.rec, 20)} Record class</a></div>
    <div class="card"><div class="list">${S.lectures.length ? S.lectures.slice().sort((a, b) => b.date - a.date).map((x) => `<button class="item check" data-a="lec-open" data-id="${x.id}"><span class="n">${esc(x.title)}<br><span class="small muted" style="font-weight:500">${esc(byClass(x.classId))} · ${new Date(x.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${fmtDur(x.ms || 0)}</span></span><span class="chip c-blue">${x.sum.important.length} important</span></button>`).join('') : '<div class="empty">No recordings yet. Tap Record class.</div>'}</div></div>`;
};

let HWF = '', CLSF = '';
const SPLIT = { left: null, pct: 50, nav: false };
const isOpen = (r) => route === r || SPLIT.left === r;
const landscapeNow = () => window.matchMedia('(orientation: landscape)').matches && window.innerWidth >= 900;
// ---------- My day (one simple card under the calendar day) ----------
const MDCHK = [['water', '💧', 'Water'], ['ate', '🍎', 'Ate'], ['moved', '🏃', 'Moved'], ['meds', '💊', 'Meds']];
function mydayOf(d) {
  if (!S.myday[d]) {
    const old = S.diary && S.diary[d];
    S.myday[d] = { tasks: [0, 1, 2].map((i) => ({ t: old ? old.top[i] || '' : '', guess: '', took: '', done: old ? !!old.topDone[i] : false })), checks: old ? { ...(old.checks || {}) } : {}, mind: old ? ['pending', 'idea', 'worry'].map((k) => old[k]).filter(Boolean).join(' · ') : '' };
  }
  return S.myday[d];
}
function mydayMark(d) {
  const x = S.myday[d] || (S.diary && S.diary[d] && diaryFilled(d) ? mydayOf(d) : null); if (!x) return '';
  const named = x.tasks.filter((t) => t.t.trim());
  if (named.length && named.every((t) => t.done)) return '✓';
  if (named.length || x.mind.trim() || Object.values(x.checks).some(Boolean)) return '🙂';
  return '';
}
function mydayGap(t) { const [g, c] = gapText(t.guess, t.took); return g ? `<b class="gap ${c}">${g === 'on time' ? 'on time' : g}</b>` : ''; }
function mydayCard(d) {
  const x = mydayOf(d);
  return `<form class="myday" data-form="paper" onsubmit="return false">
    <div class="row between"><h3 class="mdh">My day</h3><span class="small muted" id="pgsaved"></span></div>
    <div class="small muted" style="margin-top:-4px">Fill it in under a minute. Tick ✓ when a task is done, then write how long it really took.</div>
    <div class="mdsec">1 · MY 3 THINGS</div>
    ${x.tasks.map((t, i) => `<div class="mdtask">
      <div class="mdrow"><button type="button" class="pbox ${t.done ? 'on' : ''}" data-a="md-done" data-i="${i}" aria-label="${t.done ? 'Mark not done' : 'Mark done'}">${t.done ? '✓' : ''}</button>
      <textarea class="hand ${t.done ? 'struck' : ''}" rows="1" data-md="${i}:t" aria-label="Thing ${i + 1}" placeholder="${i === 0 ? 'Thing to do today' : ''}" autocomplete="off" enterkeyhint="next">${esc(t.t)}</textarea>${mic('[data-md="' + i + ':t"]')}</div>
      <div class="mdtimes"><label>guess <input class="mdtime" data-md="${i}:guess" value="${esc(t.guess)}" placeholder="${i === 0 ? '20 min' : ''}" autocomplete="off"></label><label>took <input class="mdtime" data-md="${i}:took" value="${esc(t.took)}" placeholder="${t.done ? '?' : ''}" autocomplete="off"></label><span id="mdgap${i}">${mydayGap(t)}</span></div>
    </div>`).join('')}
    <div class="mdsec">2 · HOW AM I</div>
    <div class="mdchecks">${MDCHK.map(([k, e, l]) => `<button type="button" class="mdchk ${x.checks[k] ? 'on' : ''}" data-a="md-chk" data-k="${k}" aria-pressed="${!!x.checks[k]}"><span>${e}</span>${l}</button>`).join('')}</div>
    <div class="mdsec">3 · ON MY MIND</div>
    <div class="mdrow" style="border-bottom:1px solid #9CA3AF"><textarea class="hand" rows="1" data-md="mind" aria-label="On my mind" placeholder="A worry, an idea, something pending…" autocomplete="off">${esc(x.mind)}</textarea>${mic('[data-md="mind"]')}</div>
  </form>`;
}

// ---------- Daily Focus + Time check (blank daily pages he fills in) ----------
let pageDate = todayStr();
const DCHECKS = [['water', 'Water'], ['ate', 'Ate something'], ['moved', 'Moved my body'], ['meds', 'Meds / vitamins (if applicable)']];
function diaryOf(d) { if (!S.diary[d]) S.diary[d] = { top: ['', '', ''], topDone: [false, false, false], morning: '', afternoon: '', evening: '', pending: '', idea: '', worry: '', checks: {} }; return S.diary[d]; }
function diaryFilled(d) { const x = S.diary[d]; return !!x && (x.top.some((t) => t.trim()) || ['morning', 'afternoon', 'evening', 'pending', 'idea', 'worry'].some((k) => (x[k] || '').trim()) || Object.values(x.checks || {}).some(Boolean)); }
function timelogOf(d) { if (!S.timelog[d]) S.timelog[d] = { rows: Array.from({ length: 8 }, () => ({ task: '', exp: '', act: '' })), under: '', mult: '' }; return S.timelog[d]; }
function timelogFilled(d) { const x = S.timelog[d]; return !!x && (x.rows.some((r) => (r.task + r.exp + r.act).trim()) || (x.under + x.mult).trim()); }
function parseMins(t) {
  t = String(t || '').toLowerCase().trim(); if (!t) return null;
  let m = t.match(/^(\d+):(\d{1,2})$/); if (m) return +m[1] * 60 + +m[2];
  let h = 0, mi = 0, found = false;
  m = t.match(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)\b/); if (m) { h = parseFloat(m[1]); found = true; }
  m = t.match(/(\d+)\s*(m|min|mins|minute|minutes)\b/); if (m) { mi = +m[1]; found = true; }
  if (!found) { m = t.match(/^(\d+(?:\.\d+)?)$/); if (m) return Math.round(parseFloat(m[1])); return null; }
  return Math.round(h * 60 + mi);
}
function gapText(exp, act) {
  const a = parseMins(exp), b = parseMins(act); if (a == null || b == null) return ['', ''];
  const g = b - a, ab = Math.abs(g), txt = (g > 0 ? '+' : g < 0 ? '−' : '') + (ab >= 60 ? Math.floor(ab / 60) + ' h' + (ab % 60 ? ' ' + (ab % 60) : '') : ab + ' min');
  return [g === 0 ? 'on time' : txt, g > Math.max(10, a * 0.5) ? 'big' : g > 0 ? 'some' : 'good'];
}
const tlCols = () => { if (!Array.isArray(S.tlCols) || S.tlCols.length !== 4) S.tlCols = [40, 22, 22, 16]; return S.tlCols; };
let pageSaveT;
const pageSave = () => { clearTimeout(pageSaveT); pageSaveT = setTimeout(() => save(), 600); const st = document.getElementById('pgsaved'); if (st) st.textContent = 'Saved'; };
function pageHead(kind) {
  const dd = new Date(pageDate + 'T00:00');
  return `<div class="paperdone"><b>${kind === 'diary' ? 'Daily Focus' : 'Time check'}</b><span style="flex:1"></span><button type="button" class="btn sm" style="background:#16A34A;display:inline-flex;align-items:center;gap:6px" data-a="pg-done">${I(IC.check, 18)} Done<span class="hidephone"> · back to Calendar</span></button></div>
  <div class="paperbar"><button class="iconbtn" aria-label="Previous day" data-a="pg-day" data-n="-1">${I(IC.back)}</button>
    <span class="row wrap" style="gap:8px"><button class="chipbtn ${kind === 'diary' ? 'on' : ''}" data-a="pg-kind" data-k="diary">Daily Focus</button><button class="chipbtn ${kind === 'timelog' ? 'on' : ''}" data-a="pg-kind" data-k="timelog">Time check</button>${pageDate !== todayStr() ? '<button class="chipbtn" data-a="pg-today">Today</button>' : ''}</span>
    <button class="iconbtn" aria-label="Next day" data-a="pg-day" data-n="1" style="transform:scaleX(-1)">${I(IC.back)}</button></div>
  <div class="pdate"><span>Date:</span> <em>${dd.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</em><span class="small muted" id="pgsaved" style="margin-left:auto;font-weight:500"></span></div>`;
}
const handTA = (attr, val, extra = '') => `<textarea class="hand" rows="1" ${attr} ${extra} autocomplete="off" enterkeyhint="next">${esc(val || '')}</textarea>`;
const pline = (key, label, val, attr) => `<div class="pline${label && label.length > 20 ? ' stack' : ''}">${label ? `<span class="plabel">${label}:</span>` : ''}${handTA(attr + '="' + key + '"', val)}${mic('[' + attr + '="' + key + '"]')}</div>`;
function growHand(t) { if (!t || t.tagName !== 'TEXTAREA') return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
const growAll = () => document.querySelectorAll('.paper textarea.hand').forEach(growHand);
V.diary = () => {
  const x = diaryOf(pageDate);
  return `<form class="paper" data-form="paper" onsubmit="return false">
    ${pageHead('diary')}
    <h3 class="ph">Top 3 For Today</h3>
    ${[0, 1, 2].map((i) => `<div class="pline"><button type="button" class="pbox ${x.topDone[i] ? 'on' : ''}" data-a="dtop" data-i="${i}" aria-label="${x.topDone[i] ? 'Mark not done' : 'Mark done'}">${x.topDone[i] ? '✓' : ''}</button><span class="plabel" style="width:auto">${i + 1}.</span>${handTA('data-dk="top' + i + '"', x.top[i], 'class="hand ' + (x.topDone[i] ? 'struck' : '') + '"').replace('class="hand" ', '')}${mic('[data-dk="top' + i + '"]')}</div>`).join('')}
    <h3 class="ph">Rough Shape Of The Day</h3>
    ${pline('morning', 'Morning', x.morning, 'data-dk')}${pline('afternoon', 'Afternoon', x.afternoon, 'data-dk')}${pline('evening', 'Evening', x.evening, 'data-dk')}
    <h3 class="ph">Brain Dump</h3>
    ${pline('pending', 'Pending', x.pending, 'data-dk')}${pline('idea', 'Idea', x.idea, 'data-dk')}${pline('worry', 'Worry', x.worry, 'data-dk')}
    <h3 class="ph">Quick Self-Check</h3>
    <div class="pchecks">${DCHECKS.map(([k, l]) => `<label class="pcheck"><input type="checkbox" data-dchk="${k}" ${x.checks[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
    <div class="pnote">Empty your head first. Planning is easier with a clear mind.</div>
  </form>`;
};
V.timelog = () => {
  const x = timelogOf(pageDate);
  return `<form class="paper" data-form="paper" onsubmit="return false">
    ${pageHead('timelog')}
    <h3 class="ph" style="font-size:24px">Expected Time vs. Actual Time</h3>
    <p class="pintro">Before you start a task, write how long you honestly think it will take. When you finish, write how long it really took. The gap is the part worth noticing.</p>
    <div class="ptablewrap noswipe"><table class="ptable"><colgroup>${tlCols().map((w) => `<col style="width:${w}%">`).join('')}</colgroup><thead><tr>${['Task', 'I expected it to take', 'It actually took', 'Gap'].map((h, i) => `<th>${h}${i < 3 ? `<span class="colgrip" data-col="${i}" aria-label="Drag to resize column" title="Drag to make wider or narrower"></span>` : ''}</th>`).join('')}</tr></thead><tbody>
    ${x.rows.map((r, i) => { const [g, c] = gapText(r.exp, r.act); return `<tr><td>${handTA('data-tl="' + i + ':task"', r.task, 'aria-label="Task ' + (i + 1) + '"')}</td><td>${handTA('data-tl="' + i + ':exp"', r.exp, 'aria-label="Expected ' + (i + 1) + '" placeholder="' + (i === 0 ? '20 min' : '') + '"')}</td><td>${handTA('data-tl="' + i + ':act"', r.act, 'aria-label="Actual ' + (i + 1) + '" placeholder="' + (i === 0 ? '1 h 30' : '') + '"')}</td><td class="gap ${c}" id="gap${i}">${g}</td></tr>`; }).join('')}
    </tbody></table></div>
    <div class="row" style="gap:8px"><button type="button" class="btn ghost sm" data-a="tl-row">+ Add a row</button><span class="small muted">Tip: drag the line between column titles to make a column wider. Long text wraps to the next line.</span></div>
    <h3 class="ph">What I'm Noticing</h3>
    ${pline('under', 'The kind of task I most often underestimate', x.under, 'data-tlk')}
    ${pline('mult', 'Next time, I\'ll multiply my first guess by', x.mult, 'data-tlk')}
  </form>`;
};

V.homework = () => {
  const tasks = [...S.tasks].filter((t) => !HWF || t.subject.toLowerCase() === HWF.toLowerCase()).sort((a, b) => a.due.localeCompare(b.due));
  return `${header('Homework inbox', 'Add it the moment it\'s assigned')}
  ${HWF ? `<div class="row" style="gap:10px"><span class="chipbtn on" style="display:inline-flex;align-items:center">Showing: ${esc(HWF)}</span><button class="btn ghost sm" data-a="hw-all">Show all homework</button></div>` : ''}
  <div class="grid2">
    <div class="card"><h2>Quick add</h2>${quickAddHTML()}
      <div class="small muted">It gets split into small steps automatically. You can edit them.</div>
    </div>
    <div class="card"><h2>Everything due (${tasks.length})</h2>
      <div class="list">${tasks.length ? tasks.map((t) => {
        const dn = t.steps.filter((s) => s.done).length;
        return `<div class="item" style="flex-direction:column;align-items:stretch;gap:8px">
          <div class="row between" style="gap:10px"><span class="n">${esc(t.subject)}: ${esc(t.title)}</span>${dueChip(t.due)}</div>
          ${teacherLine(t.subject)}
          ${t.notes ? `<div class="small" style="white-space:pre-line;color:#334155">${esc(t.notes)}</div>` : ''}
          <div class="prog"><i style="width:${t.steps.length ? dn / t.steps.length * 100 : 0}%"></i></div>
          <details><summary class="small muted" style="cursor:pointer;min-height:32px">${dn} of ${t.steps.length} steps · edit steps, notes, due date</summary>
            <div class="list" style="margin-top:8px">${t.steps.map((s, i) => `<div class="row" style="gap:8px"><button class="item check ${s.done ? 'done' : ''}" style="flex:1" data-a="step" data-t="${t.id}" data-i="${i}">${check(s.done)}<span class="n">${esc(s.t)}</span></button><button class="iconbtn" aria-label="Remove step" data-a="delstep" data-t="${t.id}" data-i="${i}">${I(IC.x, 18)}</button></div>`).join('')}
            <form class="row" style="gap:8px" data-form="addstep" data-t="${t.id}"><input type="text" name="step" placeholder="Add a step"><button class="iconbtn" aria-label="Add step" type="submit">${I(IC.plus, 18)}</button></form>
            <label class="f">Instructions / notes from the teacher<span class="row" style="gap:8px;align-items:flex-start"><textarea data-tnotes="${t.id}" style="min-height:80px" placeholder="Pages, rubric, what to bring…">${esc(t.notes || '')}</textarea>${mic('[data-tnotes="' + t.id + '"]')}</span></label>
            <label class="f">Due date<input type="date" data-tdue="${t.id}" value="${t.due}" style="width:auto"></label></div></details>
          <div class="row wrap" style="gap:8px"><button class="btn soft sm" data-a="work" data-t="${t.id}">${S.currentTask === t.id ? 'Working on this' : 'Work on this'}</button><button class="btn green sm" data-a="finish" data-t="${t.id}">Done! Turned in</button><button class="btn ghost sm" data-a="deltask" data-t="${t.id}">Delete</button></div>
        </div>`;
      }).join('') : '<div class="empty">Nothing yet. Add your first assignment.</div>'}</div></div>
  </div>`;
};

V.dump = () => {
  const open = S.dumps.filter((d) => !d.done);
  return `${header('Brain dump', 'Park it so you can get back to work')}
  <div class="grid2">
    <form class="card" data-form="dump"><h2>What's pulling your focus?</h2>
      <span class="row" style="gap:8px;align-items:flex-start"><textarea name="text" enterkeyhint="send" placeholder="Text her back, check the pool game, look up that video..." required></textarea>${mic('textarea[name=text]')}</span>
      <div class="row wrap" style="gap:8px">${['Text a friend', 'Pool', 'A game', 'Snack', 'Something I forgot'].map((q) => `<button type="button" class="btn ghost sm" data-a="quickdump" data-q="${esc(q)}">${q}</button>`).join('')}</div>
      <button class="btn" type="submit">Park it for free time</button>
      <div class="small muted">It's saved, so you don't have to keep remembering it. Check this list at free time.</div>
    </form>
    <div class="card"><h2>Parked for later (${open.length})</h2>
      <div class="list">${S.dumps.length ? S.dumps.slice().reverse().map((d) => `<div class="row" style="gap:8px"><button class="item check ${d.done ? 'done' : ''}" style="flex:1" data-a="dumpdone" data-id="${d.id}">${check(d.done)}<span class="n">${esc(d.text)}</span></button><button class="iconbtn" aria-label="Delete" data-a="dumpdel" data-id="${d.id}">${I(IC.x, 18)}</button></div>`).join('') : '<div class="empty">Nothing parked. Clear head!</div>'}</div>
      ${S.dumps.some((d) => d.done) ? '<button class="btn ghost sm" data-a="dumpclear">Clear checked items</button>' : ''}</div>
  </div>`;
};

V.morning = () => {
  resetChecksIfNewDay();
  const block = (key, title, items) => {
    const n = items.filter((_, i) => S.checks[key][i]).length;
    return `<div class="card"><div class="row between"><h2>${title}</h2><span class="sub">${n} of ${items.length}</span></div>
      <div class="prog"><i style="width:${items.length ? n / items.length * 100 : 0}%"></i></div>
      <div class="list">${items.map((t, i) => `<button class="item check ${S.checks[key][i] ? 'done' : ''}" data-a="mcheck" data-k="${key}" data-i="${i}">${check(S.checks[key][i])}<span class="n">${esc(t)}</span></button>`).join('')}</div>
      ${n === items.length && items.length ? '<div class="pill" style="background:var(--green-bg);color:#15803D;align-self:flex-start">All set!</div>' : ''}</div>`;
  };
  return `${header('Morning launch', 'Wake-up ' + fmt12(S.settings.wake) + ' · resets every day')}
  <div class="grid2">${block('morning', 'Morning routine', S.settings.morning)}${block('bag', 'Bag check: did I pack it?', S.settings.bag)}</div>`;
};

V.progress = () => {
  const days = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const k = dstr(d); days.push({ k, label: d.toLocaleDateString(undefined, { weekday: 'short' }), ...(S.log[k] || { minutes: 0, sprints: 0, steps: 0 }) }); }
  const max = Math.max(60, ...days.map((d) => d.minutes));
  const tot = days.reduce((a, d) => ({ m: a.m + d.minutes, s: a.s + d.sprints, st: a.st + d.steps }), { m: 0, s: 0, st: 0 });
  return `${header('Your progress', 'Last 7 days')}
  <div class="row wrap" style="gap:18px;align-items:stretch">
    ${[['Study minutes', tot.m], ['Focus sprints', tot.s], ['Steps done', tot.st], ['Day streak', streak()], ['Points', S.points || 0]].map(([n, v]) => `<div class="card" style="flex:1;min-width:150px"><span class="sub">${n}</span><span class="big-num">${v}</span></div>`).join('')}
  </div>
  <div class="card"><h2>Study minutes per day</h2>
    <div class="chartbars">${days.map((d, i) => `<div class="col"><span class="small" style="font-weight:700">${d.minutes || ''}</span><div class="b ${i === 6 ? 'today' : ''}" style="height:${d.minutes / max * 180}px" title="${d.minutes} min"></div><span class="small muted" style="font-weight:600">${i === 6 ? 'Today' : d.label}</span></div>`).join('')}</div>
    <div class="small muted">Goal: ${S.settings.sprintGoal} sprints (${S.settings.sprintGoal * S.settings.sprintMin} min) a day.</div></div>`;
};

// ---------- Learn & Play ----------
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const G = {}; // live game state
function deckById(id) { return S.decks.find((d) => d.id === id); }

V.learn = () => {
  const deck = learnState.deck && deckById(learnState.deck);
  if (deck && learnState.mode) return gameView(deck);
  if (deck) return deckView(deck);
  return `${header('Learn & Play', 'Make cards, then learn them or play')}
  <div class="grid2">
    <form class="card" data-form="newdeck"><h2>New set of cards</h2>
      <label class="f">Name<input type="text" name="name" placeholder="e.g. Spanish ch. 3 vocab" required></label>
      <button class="btn" type="submit">Create</button></form>
    <div class="card"><h2>Your card sets</h2><div class="list">${S.decks.length ? S.decks.map((d) => `<button class="item check" data-a="opendeck" data-id="${d.id}"><span class="n">${esc(d.name)}</span><span class="chip c-blue">${d.cards.length} cards</span></button>`).join('') : '<div class="empty">No cards yet.</div>'}</div></div>
  </div>`;
};

function deckView(d) {
  const tough = d.cards.filter((c) => c.missed > c.right).length;
  const modes = [['learn', 'Start learning', '#16A34A', 1], ['quiz', 'Quiz me', '#EA580C', 4], ['match', 'Match game', '#0D9488', 3], ['speed', 'Speed round', '#7C3AED', 4]];
  return `<div class="row wrap" style="gap:12px"><button class="iconbtn" aria-label="Back" data-a="closedeck">${I(IC.back)}</button><h1 class="title">Make flashcards</h1>
    <span class="sub" style="margin-left:8px">Set:</span>${S.decks.map((x) => `<button class="chipbtn ${x.id === d.id ? 'on' : ''}" data-a="opendeck" data-id="${x.id}">${esc(x.name)}</button>`).join('')}<button class="chipbtn" style="border-style:dashed" data-a="deck-new">+ New set</button></div>
  <div class="fc3">
    <form class="card" data-form="addcard"><div class="lbl" style="color:#7C3AED">1 · TYPE OR SAY THEM</div>
      <label class="f">Front (term or question)<span class="row" style="gap:8px"><input type="text" name="q" autocomplete="off" enterkeyhint="next" required style="font-size:18px">${mic('[name=q]')}</span></label>
      <label class="f">Back (answer)<span class="row" style="gap:8px"><input type="text" name="a" autocomplete="off" enterkeyhint="done" required style="font-size:18px">${mic('[name=a]')}</span></label>
      <button class="btn purple" type="submit">Add card</button><div class="small muted">Front, Enter, back, Enter. Repeat.</div></form>
    <div class="card"><div class="lbl" style="color:#7C3AED">2 · PASTE A LIST</div>
      <div class="small">One card per line: <b>term - answer</b>. Copy from notes, a study guide or Quizlet.</div>
      <textarea data-bulk placeholder="Nucleus - holds the DNA" style="flex:1"></textarea>
      <button type="button" class="btn purple" data-a="bulkadd">Add all</button></div>
    <div class="card"><div class="lbl" style="color:#7C3AED">3 · IMPORT FROM COMPUTER</div>
      <label class="dropzone">${I(IC.upload, 40).replace('currentColor', '#7C3AED')}<span class="btn purple" style="display:inline-flex;align-items:center">Choose a file</span><span class="small muted">.csv, .txt or Quizlet export</span>
        <input type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" data-import style="position:absolute;width:1px;height:1px;opacity:0"></label>
      <div class="small"><b>Works with:</b> Excel or Google Sheets saved as .csv (column A = front, B = back), .txt lists, and Quizlet exports.</div></div>
  </div>
  <div class="card"><div class="row between wrap" style="gap:10px"><h2 style="font-size:18px">${esc(d.name)} <span class="muted" style="font-weight:600">· ${d.cards.length} cards${tough ? ' · ' + tough + ' tough' : ''}</span></h2>
    <div class="row wrap" style="gap:8px">${modes.map(([k, n, c, min]) => `<button class="btn sm" style="background:${d.cards.length < min ? '#94A3B8' : c}" data-a="mode" data-m="${k}" ${d.cards.length < min ? 'disabled' : ''}>${n}</button>`).join('')}</div></div>
    <div class="cardgrid">${d.cards.slice().reverse().map((c) => `<div class="mini"><div class="row between" style="gap:6px"><b>${esc(c.q)}</b><button class="iconbtn" style="width:32px;height:32px" aria-label="Delete card" data-a="delcard" data-id="${c.id}">${I(IC.x, 14)}</button></div><span class="small muted">${esc(c.a)}</span></div>`).join('') || '<div class="small muted">No cards yet. Use one of the three ways above.</div>'}</div>
    <div class="row small muted" style="gap:14px">Best match: ${d.best && d.best.match ? d.best.match + 's' : 'none yet'} · Speed high score: ${(d.best && d.best.speed) || 0}<button class="btn ghost sm" data-a="deldeck" style="margin-left:auto">Delete this set</button></div></div>`;
}

// parse lines / CSV / Quizlet text into cards
function parseCards(text) {
  const out = [];
  text.replace(/\r/g, '').split('\n').forEach((line) => {
    line = line.trim(); if (!line) return;
    let parts;
    if (line.includes('\t')) parts = line.split('\t');
    else if (/^".*",/.test(line) || (line.includes(',') && !/\s[-–=]\s|:\s/.test(line))) {
      parts = []; let cur = '', q = false;
      for (let i = 0; i < line.length; i++) { const ch = line[i]; if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (ch === ',' && !q) { parts.push(cur); cur = ''; } else cur += ch; }
      parts.push(cur);
    } else parts = line.split(/\s+[-–=]\s+|\s*:\s+/);
    const f = (parts[0] || '').trim(), b = parts.slice(1).join(', ').trim();
    if (f && b && !/^(front|term|question)$/i.test(f)) out.push({ id: uid(), q: f, a: b, box: 1, right: 0, missed: 0 });
  });
  return out;
}
function openDeckForCreate(importNow) {
  let d = deckById(lastDeck) || S.decks[S.decks.length - 1];
  if (!d) { d = { id: uid(), name: 'My cards', cards: [], best: { match: 0, speed: 0 } }; S.decks.push(d); save(); }
  lastDeck = d.id; learnState.deck = d.id; learnState.mode = null;
  if (location.hash !== '#learn') location.hash = '#learn'; else render();
  if (importNow) setTimeout(() => { const i = document.querySelector('[data-import]'); if (i) i.click(); }, 150);
  else setTimeout(() => { const i = document.querySelector('[data-form=addcard] [name=q]'); if (i) i.focus(); }, 150);
}

function startGame(d, mode) {
  learnState.mode = mode;
  clearInterval(G.h);
  if (mode === 'learn') {
    G.queue = d.cards.slice().sort((a, b) => a.box - b.box || b.missed - a.missed).map((c) => c.id);
    G.flipped = false; G.got = 0; G.again = 0;
  } else if (mode === 'quiz') {
    G.qs = shuffle(d.cards).slice(0, Math.min(10, d.cards.length)).map((c) => makeQ(d, c));
    G.i = 0; G.score = 0; G.answered = null;
  } else if (mode === 'match') {
    const pick = shuffle(d.cards).slice(0, Math.min(6, d.cards.length));
    G.tiles = shuffle(pick.flatMap((c) => [{ id: c.id, side: 'q', text: c.q }, { id: c.id, side: 'a', text: c.a }])).map((t, i) => ({ ...t, k: i }));
    G.sel = null; G.gone = {}; G.start = Date.now(); G.pairs = pick.length; G.found = 0; G.finished = false;
    G.h = setInterval(() => { const e = document.getElementById('gtime'); if (e) e.textContent = Math.floor((Date.now() - G.start) / 1000) + 's'; }, 250);
  } else if (mode === 'speed') {
    G.score = 0; G.combo = 0; G.endAt = Date.now() + 60000; G.q = makeQ(d, d.cards[Math.floor(Math.random() * d.cards.length)]); G.finished = false; G.flash = null;
    G.h = setInterval(() => {
      const left = Math.max(0, Math.ceil((G.endAt - Date.now()) / 1000));
      const e = document.getElementById('gtime'); if (e) e.textContent = left + 's';
      if (left <= 0) { clearInterval(G.h); G.finished = true; finishSpeed(d); render(); }
    }, 250);
  }
  render();
}
function makeQ(d, c) {
  const others = shuffle([...new Set(d.cards.filter((x) => x.id !== c.id && x.a !== c.a).map((x) => x.a))]).slice(0, 3);
  return { id: c.id, q: c.q, a: c.a, opts: shuffle([c.a, ...others]) };
}
function mark(d, id, ok) { const c = d.cards.find((x) => x.id === id); if (!c) return; if (ok) { c.right++; c.box = Math.min(5, c.box + 1); } else { c.missed++; c.box = 1; } }
function finishSpeed(d) { d.best = d.best || {}; G.newBest = G.score > (d.best.speed || 0); if (G.newBest) d.best.speed = G.score; addPoints(G.score); save(); }

function gameView(d) {
  const top = (title, extra) => `<div class="row between wrap"><div class="row" style="gap:10px"><button class="iconbtn" aria-label="Back to set" data-a="endgame">${I(IC.back)}</button><div><div class="sub">${esc(d.name)}</div><h1 class="title">${title}</h1></div></div>${extra || ''}</div>`;
  const doneCard = (title, line, again) => `<div class="card" style="align-items:center;text-align:center;padding:40px"><div class="big-num">${title}</div><div class="sub" style="font-size:18px">${line}</div><div class="row" style="gap:12px"><button class="btn" data-a="mode" data-m="${again}">Play again</button><button class="btn ghost" data-a="endgame">Done</button></div></div>`;
  const m = learnState.mode;
  if (m === 'learn') {
    const c = d.cards.find((x) => x.id === G.queue[0]);
    if (!c) return top('Learn') + doneCard('Set done!', `${G.got} got it · ${G.again} to practice again. +${G.got * 2} pts`, 'learn');
    return top('Learn', `<span class="sub">${G.queue.length} left</span>`) + `
      <div style="max-width:720px;width:100%;align-self:center;display:flex;flex-direction:column;gap:16px">
      <button class="fc ${G.flipped ? 'back' : ''}" data-a="flip">${esc(G.flipped ? c.a : c.q)}</button>
      <div class="sub" style="text-align:center">${G.flipped ? 'Did you know it?' : 'Think of the answer, then tap the card'}</div>
      ${G.flipped ? `<div class="row" style="gap:12px"><button class="btn ghost" style="flex:1;min-height:64px" data-a="again">Again</button><button class="btn green" style="flex:1;min-height:64px" data-a="got">Got it</button></div>` : ''}</div>`;
  }
  if (m === 'quiz') {
    const q = G.qs[G.i];
    if (!q) { return top('Quiz') + doneCard(`${G.score} / ${G.qs.length}`, G.score === G.qs.length ? 'Perfect score! +' + G.score * 3 + ' pts' : 'Missed ones are marked tough. +' + G.score * 3 + ' pts', 'quiz'); }
    return top('Quiz', `<span class="sub">Question ${G.i + 1} of ${G.qs.length} · Score ${G.score}</span>`) + `
      <div style="max-width:820px;width:100%;align-self:center;display:flex;flex-direction:column;gap:16px">
      <div class="fc" style="cursor:default">${esc(q.q)}</div>
      <div class="opts">${q.opts.map((o, i) => { let cls = ''; if (G.answered != null) { if (o === q.a) cls = 'right'; else if (i === G.answered) cls = 'wrong'; } return `<button class="opt ${cls}" data-a="qpick" data-i="${i}" ${G.answered != null ? 'disabled' : ''}>${esc(o)}</button>`; }).join('')}</div>
      ${G.answered != null ? '<button class="btn" data-a="qnext">Next</button>' : ''}</div>`;
  }
  if (m === 'match') {
    if (G.finished) return top('Match game') + doneCard(G.time + 's', (G.newBest ? 'New best time! ' : '') + '+15 pts', 'match');
    return top('Match game', `<span class="pill" style="background:#CCFBF1;color:#115E59" id="gtime">0s</span>`) + `
      <div class="sub">Tap a term, then its answer. ${G.found} of ${G.pairs} pairs</div>
      <div class="tiles">${G.tiles.map((t) => `<button class="tile ${t.side === 'a' ? 'a' : ''} ${G.sel === t.k ? 'sel' : ''} ${G.gone[t.k] ? 'gone' : ''}" data-a="tile" data-k="${t.k}">${esc(t.text)}</button>`).join('')}</div>`;
  }
  if (m === 'speed') {
    if (G.finished) return top('Speed round') + doneCard(String(G.score), (G.newBest ? 'New high score! ' : 'Best: ' + d.best.speed + '. ') + '+' + G.score + ' pts', 'speed');
    const q = G.q;
    return top('Speed round', `<div class="row" style="gap:10px"><span class="pill" style="background:#FFEDD5;color:#9A3412">Combo x${1 + Math.floor(G.combo / 3)}</span><span class="pill" style="background:#FEF3C7;color:#78350F">Score ${G.score}</span><span class="pill" style="background:#FEE2E2;color:#991B1B" id="gtime">60s</span></div>`) + `
      <div style="max-width:820px;width:100%;align-self:center;display:flex;flex-direction:column;gap:16px">
      <div class="fc" style="cursor:default;${G.flash === 'ok' ? 'border-color:#16A34A' : G.flash === 'no' ? 'border-color:#DC2626' : ''}">${esc(q.q)}</div>
      <div class="opts">${q.opts.map((o, i) => `<button class="opt" data-a="spick" data-i="${i}">${esc(o)}</button>`).join('')}</div></div>`;
  }
  return '';
}

// ---------- settings + sync ----------
V.settings = () => {
  const s = S.settings;
  const listEditor = (key, title, hint) => `<label class="f">${title}<textarea data-list="${key}" style="min-height:140px">${esc(s[key].join('\n'))}</textarea><span class="small">${hint}</span></label>`;
  return `${header('Settings', 'For you and him')}
  <div class="grid2">
    <div class="card"><h2>Basics</h2>
      <label class="f">His name<input type="text" data-set="name" value="${esc(s.name)}" placeholder="First name"></label>
      <div class="row" style="gap:12px">
        <label class="f" style="flex:1">Wake-up alarm<input type="time" data-set="wake" value="${s.wake}"></label>
        <label class="f" style="flex:1">Study alarm<input type="time" data-set="study" value="${s.study}"></label>
        <label class="f" style="flex:1">Free time<input type="time" data-set="freeAt" value="${s.freeAt}"></label></div>
      <div class="row" style="gap:12px">
        <label class="f" style="flex:1">Sprint (min)<input type="number" min="5" max="60" data-set="sprintMin" value="${s.sprintMin}"></label>
        <label class="f" style="flex:1">Break (min)<input type="number" min="1" max="30" data-set="breakMin" value="${s.breakMin}"></label>
        <label class="f" style="flex:1">Sprints to unlock free time<input type="number" min="1" max="12" data-set="sprintGoal" value="${s.sprintGoal}"></label></div>
      ${window.Android ? '<button class="btn green" data-a="setalarms">Put these alarms in the Clock app</button><div class="small muted">Creates "Wake up" (Mon–Fri) and "Study time" (Mon–Thu) alarms that ring even when this app is closed. Change a time above? Tap again, then delete the old alarm in Clock.</div>' : ''}
      <div class="focusmsg small" style="padding:12px 16px;${window.Android ? 'display:none' : ''}"><span><b style="font-size:15px">Alarms that ring when the app is closed:</b> set the same times in the tablet's <b>Clock</b> app and name them "Wake up: breakfast, then bag check" and "Study time: phone down, timer on". When the app is open, it also chimes and shows a message at these times.</span></div>
    </div>
    <div class="card"><h2>Classes</h2><div class="small muted">Class names, times, days, rooms and teachers are on the Classes page.</div><a class="btn soft sm" href="#classes" style="display:inline-flex;align-items:center;text-decoration:none;align-self:flex-start">Open Classes</a></div>
    <div class="card"><h2>Lists</h2>
      ${listEditor('freeActivities', 'Free-time activities', 'One per line')}
      ${listEditor('messages', 'Focus messages', 'One per line. A random one shows each time.')}</div>
    <div class="card"><h2>Morning</h2>
      ${listEditor('morning', 'Morning routine', 'One per line')}
      ${listEditor('bag', 'Bag check', 'One per line')}</div>
    <div class="card" style="grid-column:1/-1"><h2>Sync with his computer</h2>${syncPanel()}</div>
    <div class="card" style="gap:10px"><h2>Screen</h2><label class="row" style="gap:12px;font-weight:600"><input type="checkbox" data-a="split-pref" ${S.settings.splitOpen === true ? 'checked' : ''} style="width:26px;height:26px"> Open pages side by side in landscape</label><div class="small muted">When on, opening another page splits the screen. Use ⤢ or ✕ on each side to go back to one page.</div></div>
    <div class="card" style="gap:10px"><h2>Goals</h2><div class="small muted">What he wants to achieve. The AI tutor uses these to motivate him.</div>
      <div class="list">${S.settings.goals.map((g, i) => `<div class="item"><span class="n">${esc(g)}</span><button class="iconbtn" aria-label="Remove goal" data-a="goal-del" data-i="${i}">${I(IC.x, 16)}</button></div>`).join('') || '<div class="small muted">No goals yet.</div>'}</div>
      <div class="row" style="gap:8px"><input type="text" id="goalin" placeholder="e.g. Get a B+ in Biology this semester">${mic('#goalin')}<button class="btn sm" data-a="goal-add">Add</button></div></div>
    ${(() => { const pv = (document.getElementById('aiprov') || {}).value || AI.provider; const P = PROVIDERS[pv]; const cur = AI.models[pv]; const preset = P.models.some((m) => m[0] === cur);
      return `<div class="card" style="gap:10px"><h2>AI Tutor</h2><div class="small muted">Keys are saved only on this device. Set a monthly spending limit on the company's site.</div>
      <label class="f">AI<select id="aiprov" data-a="ai-prov">${Object.entries(PROVIDERS).map(([k, p]) => `<option value="${k}" ${pv === k ? 'selected' : ''}>${p.name}${AI.keys[k] ? ' ✓' : ''}</option>`).join('')}</select></label>
      <label class="f">${P.name} API key <span class="small muted">(get it at ${P.console})</span><input type="password" id="aikey" value="${esc(AI.keys[pv] || '')}" autocomplete="off"></label>
      <label class="f">Model<select id="aimodel">${P.models.map(([v, n]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="f">Or another model ID (optional)<input type="text" id="aimodelc" value="${preset ? '' : esc(cur || '')}" placeholder="leave empty to use the list"></label>
      <label class="f">Parent PIN (to see tutor history)<input type="password" id="aipin" inputmode="numeric" placeholder="${AI.pin ? 'PIN set. Type to change' : '4 digits'}"></label>
      <div class="row wrap" style="gap:8px"><button class="btn sm" data-a="ai-save">Save and use ${P.name}</button><button class="btn ghost sm" data-a="ai-test">Test connection</button></div>
      <div class="row" style="gap:8px"><input type="password" id="pinin" inputmode="numeric" placeholder="PIN" style="width:120px"><button class="btn ghost sm" data-a="ai-log">See tutor history</button></div></div>`; })()}
    <div class="card"><h2>Data</h2><div class="sub">App version: <b>${window.Android && window.Android.version ? esc(window.Android.version()) : 'web'}</b></div><div class="small muted">Everything is saved on this device${SYNC.key ? ' and synced' : ''}.</div>
      <button class="btn sm" data-a="clearexamples">Remove all examples</button>
      <div class="small muted">Clears all example homework, flashcards and classes in one go. Then add his real classes above.</div>
      <button class="btn ghost sm" data-a="resetall">Erase everything and start over</button></div>
  </div>`;
};

function syncPanel() {
  const st = { off: 'Not set up', connecting: 'Connecting…', on: 'Synced', error: 'Problem: ' + (Sync.err || '') }[SYNC.status] || SYNC.status;
  if (SYNC.key) return `<div class="row wrap" style="gap:12px"><span class="pill" style="background:${SYNC.status === 'on' ? 'var(--green-bg);color:#15803D' : '#F1F5F9;color:var(--muted)'}">${st}</span></div>
    <label class="f">Sync key (paste this into the app on his other device)<textarea readonly style="min-height:80px;font-family:monospace;font-size:13px">${esc(SYNC.key)}</textarea></label>
    <div class="row wrap" style="gap:8px"><button class="btn soft sm" data-a="copykey">Copy sync key</button><button class="btn ghost sm" data-a="syncoff">Turn off sync on this device</button></div>`;
  return `<div class="small muted">Do this once on the first device (step-by-step guide included with the app). Paste the <b>firebaseConfig</b> from Firebase to start a new family sync, or paste a <b>sync key</b> from another device to join it.</div>
    <textarea data-synin placeholder="Paste firebaseConfig { ... }  or a sync key"></textarea>
    <button class="btn sm" data-a="syncon">Connect</button>`;
}

const Sync = {
  ref: null, err: '', timer: null, applying: false,
  parseInput(txt) {
    txt = (txt || '').trim();
    if (!txt) return null;
    if (/^[A-Za-z0-9+/=_-]+$/.test(txt) && !txt.includes('apiKey')) {
      try { const o = JSON.parse(atob(txt.replace(/-/g, '+').replace(/_/g, '/'))); if (o.c && o.k) return o; } catch (e) {}
      return null;
    }
    const cfg = {}; let m; const re = /(\w+)\s*["']?\s*:\s*["']([^"']+)["']/g;
    while ((m = re.exec(txt))) cfg[m[1]] = m[2];
    if (!cfg.apiKey || !cfg.projectId) return null;
    const pick = { apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId, appId: cfg.appId };
    const code = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    return { c: pick, k: code };
  },
  keyOf(o) { return btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_'); },
  loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('offline?')); document.head.appendChild(s); }); },
  async start() {
    if (!SYNC.key) return;
    let o; try { o = JSON.parse(atob(SYNC.key.replace(/-/g, '+').replace(/_/g, '/'))); } catch (e) { return; }
    SYNC.status = 'connecting'; lsSet(SYNC_KEY, SYNC); if (isOpen('settings')) render();
    try {
      const v = '10.12.2', b = 'https://www.gstatic.com/firebasejs/' + v + '/';
      if (!window.firebase) { await this.loadScript(b + 'firebase-app-compat.js'); await this.loadScript(b + 'firebase-auth-compat.js'); await this.loadScript(b + 'firebase-firestore-compat.js'); }
      const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(o.c);
      await firebase.auth(app).signInAnonymously();
      this.ref = firebase.firestore(app).collection('families').doc(o.k);
      let first = true;
      this.ref.onSnapshot((snap) => {
        const data = snap.exists ? snap.data() : null;
        if (!data) { if (first) this.push(); first = false; return; }
        if (data.from !== SYNC.deviceId && data.updatedAt > (S.updatedAt || 0)) {
          try { const remote = JSON.parse(data.state); S = remote; S.updatedAt = data.updatedAt; lsSet(KEY, S); if (!learnState.mode) render(); } catch (e) {}
        } else if (first && (S.updatedAt || 0) > data.updatedAt) this.push();
        first = false;
        SYNC.status = 'on'; lsSet(SYNC_KEY, SYNC); if (isOpen('settings')) render();
      }, (e) => { this.fail(e); });
    } catch (e) { this.fail(e); }
  },
  fail(e) { this.err = (e && (e.code || e.message)) || 'unknown'; SYNC.status = 'error'; lsSet(SYNC_KEY, SYNC); if (isOpen('settings')) render(); },
  schedulePush() { if (!this.ref) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.push(), 1200); },
  push() { if (!this.ref) return; this.ref.set({ state: JSON.stringify(S), updatedAt: S.updatedAt || Date.now(), from: SYNC.deviceId }).catch((e) => this.fail(e)); }
};

// ---------- render ----------
function render() {
  const nav = document.getElementById('nav');
  const extraOn = !MAIN.includes(route);
  nav.innerHTML = NAV.map(([k, n, ic]) => `<a href="#${k}" class="${isOpen(k) ? 'on' : ''} ${MAIN.includes(k) ? '' : 'extra'}" ${route === k ? 'aria-current="page"' : ''}>${I(ic, 26)}<span>${n}</span></a>`).join('')
    + `<button class="more ${extraOn ? 'on' : ''}" data-a="navmore" aria-label="More pages">${I('<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>', 26)}<span>More</span></button>`;
  const land = window.matchMedia('(orientation: landscape)').matches;
  const paperPg = route === 'diary' || route === 'timelog';
  if (paperPg) SPLIT.left = null;
  document.body.classList.toggle('paperfull', paperPg);
  if (SPLIT.left && (!landscapeNow() || SPLIT.left === route || route === 'today' || !V[SPLIT.left])) SPLIT.left = null;
  const split = !!SPLIT.left;
  document.body.classList.toggle('split', split);
  document.body.classList.toggle('fit', !split && (route === 'today' || route === 'calendar') && land);
  document.body.classList.toggle('home', !split && route === 'today');
  document.body.classList.toggle('recfit', !split && route === 'record' && !REC.saving);
  const inGame = route === 'learn' && learnState.mode;
  const fabHTML = (inGame || ['today', 'school', 'learn', 'record', 'lectures', 'tutor', 'calendar', 'settings', 'classes', 'files', 'notes', 'diary', 'timelog'].includes(route) ? '' : `<button class="fab" data-a="add-menu">${I(IC.plus, 28)} Add</button>`);
  if (split) {
    const nm = (r) => (NAV.find((n) => n[0] === r) || [r, r])[1];
    const bar = (side, r) => `<div class="panebar"><b>${esc(nm(r))}</b><span style="flex:1"></span><button class="panebtn" data-a="pane-full" data-side="${side}" aria-label="Full screen ${esc(nm(r))}">⤢ Full screen</button><button class="panebtn" data-a="pane-close" data-side="${side}" aria-label="Close ${esc(nm(r))}">✕</button></div>`;
    const leftHTML = V[SPLIT.left]();
    document.getElementById('main').innerHTML = `<div class="splitwrap" style="grid-template-columns:${SPLIT.pct}fr 14px ${100 - SPLIT.pct}fr"><section class="pane">${bar('L', SPLIT.left)}<div class="panebody">${leftHTML}</div></section><div class="divider" data-a="divider" aria-label="Drag to resize"><i></i></div><section class="pane">${bar('R', route)}<div class="panebody">${(V[route] || V.today)()}</div></section></div>`;
  } else document.getElementById('main').innerHTML = backBar() + (V[route] || V.today)() + fabHTML;
  if (paperPg || isOpen('calendar')) requestAnimationFrame(() => document.querySelectorAll('textarea.hand').forEach(growHand));
  if (isOpen('today')) { paintTimer(); tickClock(); }
  const qf = document.querySelector('#main [data-form=qa]'); if (qf) qaPaint(qf);
  if (isOpen('classes') && CLSF) { const cc = document.querySelector(`.clscard[data-cid="${CLSF}"]`); if (cc) { cc.classList.add('focus'); setTimeout(() => cc.scrollIntoView({ block: 'start', behavior: 'smooth' }), 30); } }
}
const BACK = [];
let goingBack = false;
function goBack() {
  if (document.querySelector('.overlay')) { closeOverlay(); return 'closed'; }
  if (route === 'today' && !BACK.length) return 'exit';
  const to = BACK.pop() || 'today'; goingBack = true; SPLIT.left = null; SPLIT.nav = true; location.hash = '#' + to; return 'back';
}
window.__back = goBack;
function backBar() {
  if (MAIN.includes(route)) return '';
  const to = BACK[BACK.length - 1] || 'today', nm = (NAV.find((n) => n[0] === to) || [0, 'Home'])[1];
  return `<button class="backbar" data-a="go-back">${I(IC.back, 22)} Back to ${esc(nm)}</button>`;
}
function go() {
  const r = (location.hash || '#today').slice(1);
  const prev = route, next = V[r] ? r : 'today';
  if (SPLIT.nav) SPLIT.nav = false;
  else if (S.settings.splitOpen === true && landscapeNow() && prev && prev !== next && prev !== 'today' && next !== 'today' && ![prev, next].some((p) => p === 'diary' || p === 'timelog')) {
    if (SPLIT.left === next) SPLIT.left = prev;          // opening the page already on the left: swap sides
    else if (!SPLIT.left) SPLIT.left = prev;             // first split: the page you were on goes left
  } else if (next === 'today') SPLIT.left = null;
  if (goingBack) goingBack = false; else if (prev && prev !== next) { BACK.push(prev); if (BACK.length > 30) BACK.shift(); }
  if (next === 'today') BACK.length = 0;
  route = next; closeOverlay();
  if (!isOpen('learn')) { clearInterval(G.h); learnState.mode = null; learnState.deck = null; }
  if (!isOpen('lectures')) lecSel = null;
  if (!isOpen('homework')) HWF = '';
  if (!isOpen('classes')) CLSF = '';
  render(); window.scrollTo(0, 0);
}
window.addEventListener('hashchange', go);
document.addEventListener('pointerdown', (e) => {
  const d = e.target.closest('.divider'); if (!d) return;
  e.preventDefault(); const wrap = d.parentElement; const box = wrap.getBoundingClientRect();
  const move = (ev) => { SPLIT.pct = Math.max(25, Math.min(75, Math.round((ev.clientX - box.left) / box.width * 100))); wrap.style.gridTemplateColumns = `${SPLIT.pct}fr 14px ${100 - SPLIT.pct}fr`; };
  const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); };
  document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
});
// ---------- swipe between pages ----------
let swX = 0, swY = 0, swT = 0, swOk = false;
document.addEventListener('touchstart', (e) => {
  const t = e.touches[0]; swX = t.clientX; swY = t.clientY; swT = Date.now();
  const el = e.target;
  swOk = !SPLIT.left && e.touches.length === 1 && !document.querySelector('.overlay') && !(route === 'learn' && learnState.mode) && !el.closest('input,textarea,select,.tiles,.calgrid,.cardgrid,.attgrid,.rectx,.noswipe,nav') && !(el.closest('[style*="overflow-x"]'));
}, { passive: true });
document.addEventListener('touchend', (e) => {
  if (!swOk) return; swOk = false;
  const t = e.changedTouches[0], dx = t.clientX - swX, dy = t.clientY - swY;
  if (Date.now() - swT > 700 || Math.abs(dx) < 80 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
  const order = NAV.map((n) => n[0]); const i = order.indexOf(route); if (i < 0) return;
  const j = dx < 0 ? i + 1 : i - 1; if (j < 0 || j >= order.length) return;
  const m = document.getElementById('main');
  m.classList.remove('slide-l', 'slide-r'); void m.offsetWidth; m.classList.add(dx < 0 ? 'slide-l' : 'slide-r');
  location.hash = '#' + order[j];
}, { passive: true });
let rotT; window.addEventListener('resize', () => { clearTimeout(rotT); rotT = setTimeout(() => { if (!document.querySelector('.overlay') && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) render(); }, 250); });

// ---------- events ----------
document.addEventListener('click', (e) => {
  const hint = e.target.closest('[data-cls-hint]'); if (hint) REC.classHint = hint.dataset.clsHint;
  const el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
  const a = el.dataset.a, t = el.dataset.t && S.tasks.find((x) => x.id === el.dataset.t);
  const deck = learnState.deck && deckById(learnState.deck);
  switch (a) {
    case 'add-menu': openAdd(false); break;
    case 'add-menu-old': openAddMenu(); break;
    case 'add-hw': openAddHW(); break;
    case 'add-card': openAddCard(); break;
    case 'add-ev': openAddEvent(); break;
    case 'fc-create': openDeckForCreate(false); break;
    case 'fc-import': openDeckForCreate(true); break;
    case 'quiz-me': {
      const d = deckById(lastDeck) || [...S.decks].sort((a, b) => b.cards.length - a.cards.length)[0];
      if (!d) { toast('Make some flashcards first'); openDeckForCreate(false); break; }
      learnState.deck = d.id; lastDeck = d.id;
      if (location.hash !== '#learn') { location.hash = '#learn'; setTimeout(() => { if (d.cards.length >= 4) startGame(d, 'quiz'); }, 50); } else if (d.cards.length >= 4) startGame(d, 'quiz'); else render();
      if (d.cards.length < 4) toast('Add at least 4 cards to quiz');
      break;
    }
    case 'go-notes': location.hash = '#notes'; break;
    case 'alarms': openAlarms(); break;
    case 'open-diary': pageDate = el.dataset.d || todayStr(); location.hash = '#diary'; break;
    case 'open-timelog': pageDate = el.dataset.d || todayStr(); location.hash = '#timelog'; break;
    case 'pg-day': { const d = new Date(pageDate + 'T00:00'); d.setDate(d.getDate() + +el.dataset.n); pageDate = dstr(d); render(); break; }
    case 'pg-today': pageDate = todayStr(); render(); break;
    case 'go-back': goBack(); break;
    case 'add-any': openAdd(false, { subject: el.dataset.subj }); break;
    case 'add-any-mic': openAdd(true, { subject: el.dataset.subj }); break;
    case 'add-kind': ADD.kind = el.dataset.v; ADD.manual.kind = true; if (ADD.kind === 'alarm' && !ADD.time) ADD.time = '07:00'; addRepaint(); break;
    case 'add-subj': ADD.subject = el.dataset.v; ADD.manual.subject = true; addRepaint(); break;
    case 'add-day': { const d = +el.dataset.v; ADD.days = ADD.days.includes(d) ? ADD.days.filter((x) => x !== d) : [...ADD.days, d].sort(); ADD.manual.days = true; addRepaint(); break; }
    case 'add-remind': ADD.remind = el.dataset.v; addRepaint(); break;
    case 'rem-new': openReminder(''); break;
    case 'rem-edit': openReminder(el.dataset.id); break;
    case 'rem-all': showOverlay(`<div class="row between"><h2 class="title">Alarms &amp; reminders</h2><button class="iconbtn" aria-label="Close" data-a="ovl-close">${I(IC.x)}</button></div>${remsSorted().map((r) => `<button class="hremmain" style="border-bottom:1px solid #E5E7EB;padding:10px 0" data-a="rem-edit" data-id="${r.id}"><span class="hremem">${r.emoji || '🔔'}</span><span><b>${fmt12(r.time)} · ${esc(r.text)}</b><br><span class="small muted">${remWhen(r)}${r.on ? '' : ' · off'}</span></span></button>`).join('')}`); break;
    case 'rem-toggle': { const r = S.reminders.find((x) => x.id === el.dataset.id); r.on = !r.on; save(); render(); if (r.on && r.alarm && remToClock(r)) toast('Alarm set in the Clock app'); else if (!r.on && r.alarm && window.Android) toast('Off here. Also turn it off in the Clock app.'); break; }
    case 'rem-kind': { const f = el.closest('form'); f.querySelector('[name=alarm]').value = el.dataset.v; f.querySelectorAll('[data-a=rem-kind]').forEach((b) => b.classList.toggle('on', b === el)); break; }
    case 'rem-day': { el.classList.toggle('on'); const f = el.closest('form'); f.querySelector('[name=days]').value = [...f.querySelectorAll('[data-a=rem-day].on')].map((b) => b.dataset.d).join(','); if (f.querySelector('[name=days]').value) f.querySelector('[name=date]').value = ''; break; }
    case 'rem-del': if (confirmLite(el)) { S.reminders = S.reminders.filter((x) => x.id !== el.dataset.id); save(); closeOverlay(); render(); toast('Deleted. If it was in the Clock app, delete it there too.'); } break;
    case 'h-done': { const x = mydayOf(todayStr()), i = +el.dataset.i; x.tasks[i].done = !x.tasks[i].done; save(); render(); if (x.tasks[i].done) toast(x.tasks.every((t) => t.t.trim() && t.done) ? 'All 3 done! 🎉' : 'Nice! One down.'); break; }
    case 'cal-today-go': calSel = todayStr(); calMonth = new Date(); calMonth.setDate(1); break;
    case 'sc-pick': schoolSel = el.dataset.id; render(); break;
    case 'sc-add': openAdd(false, { subject: el.dataset.name }); break;
    case 'md-done': { const x = mydayOf(calSel), i = +el.dataset.i, t = x.tasks[i]; t.done = !t.done; save(); render(); if (t.done && !t.took) { const f = document.querySelector(`[data-md="${i}:took"]`); if (f) { f.focus(); toast('Nice! How long did it really take?'); } } break; }
    case 'md-chk': { const x = mydayOf(calSel); x.checks[el.dataset.k] = !x.checks[el.dataset.k]; save(); render(); break; }
    case 'pg-done': { clearTimeout(pageSaveT); save(); calSel = pageDate; const dd = new Date(pageDate + 'T00:00'); calMonth = new Date(dd.getFullYear(), dd.getMonth(), 1); SPLIT.left = null; SPLIT.nav = true; location.hash = '#calendar'; break; }
    case 'pg-kind': location.hash = '#' + el.dataset.k; break;
    case 'dtop': { const x = diaryOf(pageDate); const i = +el.dataset.i; x.topDone[i] = !x.topDone[i]; save(); render(); break; }
    case 'tl-row': timelogOf(pageDate).rows.push({ task: '', exp: '', act: '' }); save(); render(); break;
    case 'pane-full': case 'pane-close': {
      const keep = (a === 'pane-full') === (el.dataset.side === 'L') ? SPLIT.left : route;
      SPLIT.left = null;
      if (keep !== route) { SPLIT.nav = true; location.hash = '#' + keep; } else render();
      break;
    }
    case 'tut-class': TUT.classId = el.dataset.id; TUT.src = 'latest'; render(); break;
    case 'tut-new': TUT.msgs = []; TUT.err = ''; TUT.quizDeck = null; render(); break;
    case 'tut-quiz': { const d = deckById(TUT.quizDeck); if (d) { learnState.deck = d.id; location.hash = '#learn'; setTimeout(() => startGame(d, d.cards.length >= 4 ? 'quiz' : 'learn'), 60); } break; }
    case 'tut-mode': {
      const m = el.dataset.m; const att = (document.getElementById('tutattempt') || {}).value || '';
      if (m === 'check' && att.trim().length < 3) { toast('Write your attempt first, then tap Check my answer'); const ta = document.getElementById('tutattempt'); if (ta) ta.focus(); break; }
      TUT.mode = m; TUT.attempt = '';
      tutorSend(MODES[m].prompt + (m === 'check' ? '\n\nMy attempt:\n' + att : '') + (m === 'hint' && att.trim() ? '\n\nWhat I tried:\n' + att : ''), MODES[m].label + (att.trim() && (m === 'check' || m === 'hint') ? ': ' + att.trim().slice(0, 140) : ''));
      break;
    }
    case 'ai-save': { const pv = document.getElementById('aiprov').value; AI.provider = pv; AI.keys[pv] = (document.getElementById('aikey').value || '').trim(); const cm = (document.getElementById('aimodelc').value || '').trim(); AI.models[pv] = cm || document.getElementById('aimodel').value; const p = (document.getElementById('aipin').value || '').trim(); if (p) AI.pin = p; saveAI(); toast('Tutor settings saved'); render(); break; }
    case 'free-ask': {
      const pv = PROVIDERS[el.dataset.p]; const text = freeAskText('explain');
      if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
      if (window.Android && window.Android.shareText) { window.Android.shareText(pv.pkg, text); toast('Opening ' + pv.name + '…'); }
      else { window.open(pv.web, '_blank'); toast('Copied. Paste it into ' + pv.name); }
      break;
    }
    case 'ai-test': { if (!aiReady()) { toast('Save a key first'); break; } toast('Testing ' + PROVIDERS[AI.provider].name + '…'); aiTurn('Reply with one word.', [{ role: 'user', text: 'Say: ready' }], false).then(() => toast('Connected! The tutor is ready.')).catch((e) => toast('Problem: ' + e.message)); break; }
    case 'ai-prov': render(); break;
    case 'ai-log': { const inp = document.getElementById('pinin'); if (!AI.pin || (inp && inp.value === AI.pin)) { showOverlay(`<div class="row between"><h2 class="title">Tutor history</h2><button class="iconbtn" aria-label="Close" data-a="ovl-close">${I(IC.x)}</button></div><div class="list" style="max-height:60vh;overflow:auto">${S.tutorLog.slice().reverse().map((x) => `<div class="item" style="flex-direction:column;align-items:flex-start;gap:4px"><span class="small muted">${new Date(x.date).toLocaleString()} · ${esc((S.settings.schedule.find((c) => c.id === x.classId) || { name: '' }).name)} · ${esc(x.mode || 'chat')}</span><b style="font-size:14px">${esc(x.q)}</b><span class="small">${esc(x.a)}</span></div>`).join('') || '<div class="empty">No tutor sessions yet.</div>'}</div>`); } else toast('Wrong PIN'); break; }
    case 'goal-add': { const i = document.getElementById('goalin'); const v = (i.value || '').trim(); if (v) { S.settings.goals.push(v); save(); render(); } break; }
    case 'goal-del': S.settings.goals.splice(+el.dataset.i, 1); save(); render(); break;
    case 'open-class': CLSF = el.dataset.id; if (location.hash !== '#classes') location.hash = '#classes'; else render(); break;
    case 'hw-class': HWF = el.dataset.name; if (location.hash !== '#homework') location.hash = '#homework'; else render(); break;
    case 'hw-all': HWF = ''; render(); break;
    case 'att-pick': ATT.classId = el.dataset.cls || ''; window.Android.pickAttachment(); break;
    case 'att-photo': ATT.classId = el.dataset.cls || ''; window.Android.takePhoto(); break;
    case 'att-filter': ATT.filter = el.dataset.v; render(); break;
    case 'att-all': ATT.filter = el.dataset.cls; location.hash = '#files'; break;
    case 'att-open': { const a = S.attachments.find((x) => x.id === el.dataset.id); if (a) openAttDetail(a); break; }
    case 'att-view': { const a = S.attachments.find((x) => x.id === el.dataset.id); if (a && window.Android) window.Android.openAttachment(a.file, a.mime || ''); break; }
    case 'att-share': { const a = S.attachments.find((x) => x.id === el.dataset.id); if (a && window.Android) window.Android.shareAttachment(a.file, a.mime || ''); break; }
    case 'att-move': { const a = S.attachments.find((x) => x.id === el.dataset.id); a.classId = el.dataset.cls; save(); openAttDetail(a); render(); openAttDetail(a); break; }
    case 'att-del': if (confirmLite(el)) { const a = S.attachments.find((x) => x.id === el.dataset.id); if (a && window.Android) window.Android.deleteAttachment(a.file); S.attachments = S.attachments.filter((x) => x.id !== el.dataset.id); save(); closeOverlay(); render(); } break;
    case 'rec-start': recStart(); break;
    case 'rec-pause': recPause(); break;
    case 'rec-mode': REC.mode = el.dataset.v; render(); break;
    case 'rec-important': { if (isSnd()) { if (!REC.running) { toast('Start recording first'); break; } const m = recNow(); REC.stars.push(m); if (REC.mode === 'live') { if (REC.partial) { REC.chunks.push({ t: REC.partial, star: true, ms: m }); REC.partial = ''; } else if (REC.chunks.length) REC.chunks[REC.chunks.length - 1].star = true; const bx = document.getElementById('rectx'); if (bx) bx.innerHTML = liveTxHTML(); } toast('Bookmarked ' + fmtDur(m)); const b = document.getElementById('recstars'); if (b) b.innerHTML = '<span class="small muted">Bookmarks:</span>' + REC.stars.map((x) => `<span class="chip c-yellow">${fmtDur(x)}</span>`).join(''); break; }
      if (!REC.chunks.length && !REC.partial) { toast('Nothing to mark yet'); break; } if (REC.partial) { REC.chunks.push({ t: REC.partial, star: true }); REC.partial = ''; } else if (REC.chunks.length) REC.chunks[REC.chunks.length - 1].star = true; toast('Marked important'); const b = document.getElementById('rectx'); if (b) b.innerHTML = recTranscriptHTML(); break; }
    case 'recstar': { const c = REC.chunks[+el.dataset.i]; if (c) { c.star = !c.star; const b = document.getElementById('rectx'); if (b) b.innerHTML = REC.mode === 'live' ? liveTxHTML() : recTranscriptHTML(); } break; }
    case 'rec-stop': if (isSnd() ? !recNow() : (!REC.chunks.length && !REC.partial)) { toast('Nothing recorded yet'); break; } if (REC.running) recPause(); if (window.Android) { if (REC.mode === 'live') window.Android.liveStop(); else if (REC.mode === 'sound') window.Android.audioStop(); } REC.saving = true; REC.pickClass = null; render(); break;
    case 'rec-back': REC.saving = false; render(); break;
    case 'rec-pick': REC.pickClass = el.dataset.id; { const t = document.getElementById('rectitle'); const c = S.settings.schedule.find((x) => x.id === REC.pickClass); if (t) t.value = (c ? c.name : 'Class') + ' – ' + new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); } el.parentElement.querySelectorAll('.chipbtn').forEach((b) => b.classList.toggle('on', b === el)); break;
    case 'rec-discard': if (confirmLite(el)) { if (REC.audioId && window.Android) window.Android.audioDelete(REC.audioId); Object.assign(REC, { chunks: [], partial: '', elapsed: 0, saving: false, classHint: '', stars: [], audioId: null, mode: '', liveErr: '' }); REC.levels.fill(0); location.hash = '#today'; } break;
    case 'rec-save': {
      const L = { id: uid(), title: (document.getElementById('rectitle') || {}).value || 'Class', classId: REC.pickClass || '', date: Date.now(), ms: REC.elapsed, chunks: REC.chunks.slice() };
      L.audioId = REC.audioId; L.stars = REC.stars.slice(); L.needsTx = REC.mode === 'sound' || (REC.mode === 'live' && (!!REC.liveErr || !REC.chunks.length));
      L.sum = summarize(L.chunks); S.lectures.push(L); addPoints(15); save();
      Object.assign(REC, { chunks: [], partial: '', elapsed: 0, saving: false, classHint: '', stars: [], audioId: null, mode: '', liveErr: '' }); REC.levels.fill(0);
      lecSel = L.id; location.hash = '#lectures';
      if (L.needsTx) setTimeout(() => txStart(L), 400); else toast('Saved with a summary. +15 pts');
      break;
    }
    case 'tx-start': txStart(S.lectures.find((x) => x.id === lecSel)); break;
    case 'tx-aloud': txAloud(S.lectures.find((x) => x.id === lecSel)); break;
    case 'tx-stop': txFinish(true); break;
    case 'p-play': { const L = S.lectures.find((x) => x.id === lecSel); if (!L || !L.audioId) break; const st = playState(); if (st.playing) window.Android.pausePlay(); else window.Android.play(L.audioId, st.pos && st.pos < st.dur - 500 ? -1 : 0); setTimeout(paintPlayer, 200); break; }
    case 'p-jump': { const L = S.lectures.find((x) => x.id === lecSel); if (!L || !L.audioId) break; window.Android.play(L.audioId, Math.max(0, +el.dataset.ms - 5000)); setTimeout(paintPlayer, 200); break; }
    case 'p-back': case 'p-fwd': { const L = S.lectures.find((x) => x.id === lecSel); const st = playState(); window.Android.play(L.audioId, Math.max(0, st.pos + (a === 'p-back' ? -15000 : 15000))); setTimeout(paintPlayer, 200); break; }
    case 'lec-delaudio': if (confirmLite(el)) { const L = S.lectures.find((x) => x.id === lecSel); if (window.Android && L.audioId) window.Android.audioDelete(L.audioId); L.audioId = null; save(); toast('Sound deleted. Words kept.'); render(); } break;
    case 'lec-noop': {
    }
    case 'lec-open': lecSel = el.dataset.id; if (location.hash !== '#lectures') location.hash = '#lectures'; else render(); break;
    case 'lec-close': lecSel = null; render(); break;
    case 'lec-class': { const L = S.lectures.find((x) => x.id === lecSel); L.classId = el.dataset.id; save(); render(); break; }
    case 'lec-del': if (confirmLite(el)) { const Ld = S.lectures.find((x) => x.id === lecSel); if (Ld && Ld.audioId && window.Android) window.Android.audioDelete(Ld.audioId); S.lectures = S.lectures.filter((x) => x.id !== lecSel); lecSel = null; save(); render(); } break;
    case 'lec-note': { const L = S.lectures.find((x) => x.id === lecSel); const n = { id: uid(), title: L.title, text: 'Summary:\n' + L.sum.summary.map((t) => '- ' + t).join('\n') + (L.sum.important.length ? '\n\nImportant:\n' + L.sum.important.map((t) => '- ' + t).join('\n') : '') + (L.sum.terms.length ? '\n\nTerms:\n' + L.sum.terms.map((t) => t.q + ' - ' + t.a).join('\n') : ''), updated: Date.now() }; S.notes.push(n); noteSel = n.id; save(); toast('Saved to Notes'); location.hash = '#notes'; break; }
    case 'lec-cards': { const L = S.lectures.find((x) => x.id === lecSel); const d = { id: uid(), name: L.title, cards: L.sum.terms.map((t) => ({ id: uid(), q: t.q, a: t.a, box: 1, right: 0, missed: 0 })), best: { match: 0, speed: 0 } }; S.decks.push(d); lastDeck = d.id; save(); toast(d.cards.length + ' flashcards made'); learnState.deck = d.id; location.hash = '#learn'; break; }
    case 'lec-hw': { const L = S.lectures.find((x) => x.id === lecSel); const c = S.settings.schedule.find((x) => x.id === L.classId); openAddHW(c ? c.name : ''); const i = document.querySelector('.overlay [data-qa-text]'); if (i) { i.value = L.sum.homework[+el.dataset.i].slice(0, 120); qaParse(i); } break; }
    case 'navmore': {
      showOverlay(`<div class="row between"><h2 class="title">More</h2><button class="iconbtn" aria-label="Close" data-a="ovl-close">${I(IC.x)}</button></div>
        <div class="moregrid">${NAV.filter(([k]) => !MAIN.includes(k)).map(([k, n, ic]) => `<a href="#${k}" class="moretile ${route === k ? 'on' : ''}" data-a="ovl-close">${I(ic, 30)}<span>${n}</span></a>`).join('')}</div>`); break; }
    case 'cls-add': { const c = { id: uid(), name: 'New class', time: '08:00', end: '', days: [1, 2, 3, 4, 5] }; S.settings.schedule.push(c); save(); render();
      setTimeout(() => { const i = document.querySelector(`[data-cls="${c.id}"][data-f=name]`); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); i.select(); } }, 50); break; }
    case 'cls-day': { const c = S.settings.schedule.find((x) => x.id === el.dataset.id); const d = +el.dataset.d; const cur = classDays(c).slice(); c.days = cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort(); if (!c.days.length) c.days = [d]; save(); const on = c.days.includes(d); el.classList.toggle('on', on); el.setAttribute('aria-pressed', on); break; }
    case 'cls-arch': { const c = S.settings.schedule.find((x) => x.id === el.dataset.id); c.archived = true; c.term = c.term || ('Archived ' + new Date().toLocaleDateString(undefined, { month: 'short', year: 'numeric' })); save(); toast(c.name + ' archived'); render(); break; }
    case 'cls-restore': { const c = S.settings.schedule.find((x) => x.id === el.dataset.id); c.archived = false; c.term = ''; save(); toast(c.name + ' restored'); render(); break; }
    case 'cls-arch-all': if (confirmLite(el)) { const t = 'Archived ' + new Date().toLocaleDateString(undefined, { month: 'short', year: 'numeric' }); activeClasses().forEach((c) => { c.archived = true; c.term = t; }); save(); toast('All classes archived. Add the new ones!'); render(); } break;
    case 'cls-del': if (confirmLite(el)) { S.settings.schedule = S.settings.schedule.filter((x) => x.id !== el.dataset.id); save(); render(); } break;
    case 'cls-hw': { const cc = el.dataset.id && S.settings.schedule.find((x) => x.id === el.dataset.id); openAddHW(cc ? cc.name : el.dataset.name); break; }
    case 'clockstyle': S.settings.clockStyle = el.dataset.v; save(); render(); break;
    case 'deck-new': showOverlay(`<h2 class="title">New set of flashcards</h2><form data-form="newdeck" style="display:flex;flex-direction:column;gap:12px"><label class="f">Name<span class="row" style="gap:8px"><input type="text" name="name" placeholder="e.g. Spanish ch. 3" required style="font-size:18px">${mic('[name=name]')}</span></label><div class="row" style="gap:10px"><button class="btn purple" type="submit">Create</button><button type="button" class="btn ghost" data-a="ovl-close">Cancel</button></div></form>`); setTimeout(() => { const i = document.querySelector('.overlay [name=name]'); if (i) i.focus(); }, 50); break;
    case 'note-new': { const n = { id: uid(), title: '', text: '', updated: Date.now() }; S.notes.push(n); noteSel = n.id; save(); render(); setTimeout(() => { const i = document.querySelector('[data-form=note] [name=title]'); if (i) i.focus(); }, 50); break; }
    case 'note-open': noteSel = el.dataset.id; render(); break;
    case 'note-del': if (confirmLite(el)) { S.notes = S.notes.filter((x) => x.id !== noteSel); noteSel = null; save(); render(); } break;
    case 'note-cards': {
      const f = el.closest('form'); const n = S.notes.find((x) => x.id === noteSel); if (!n) break;
      n.title = f.querySelector('[name=title]').value; n.text = f.querySelector('[name=text]').value; n.updated = Date.now();
      const cards = parseCards(n.text); if (!cards.length) { toast('Write lines like "term - meaning" first'); break; }
      const d = { id: uid(), name: n.title || 'Notes cards', cards, best: { match: 0, speed: 0 } }; S.decks.push(d); lastDeck = d.id; save();
      toast(cards.length + ' flashcards made'); learnState.deck = d.id; location.hash = '#learn'; break;
    }
    case 'ev-pick': { const g = el.dataset.g, v = el.dataset.v; if (g === 'days') { const n = +v; EV.days = EV.days.includes(n) ? EV.days.filter((x) => x !== n) : [...EV.days, n].sort(); } else { EV[g] = v; EV.manual[g] = true; } evPaint(el.closest('form')); break; }
    case 'cal-prev': calMonth.setMonth(calMonth.getMonth() - 1); render(); break;
    case 'cal-next': calMonth.setMonth(calMonth.getMonth() + 1); render(); break;
    case 'cal-today': calMonth = new Date(); calMonth.setDate(1); calSel = todayStr(); render(); break;
    case 'cal-day': calSel = el.dataset.d; evReset(calSel); render(); break;
    case 'ev-del': S.events = S.events.filter((x) => x.id !== el.dataset.id); save(); render(); break;
    case 'class-del': if (confirmLite(el)) { S.settings.schedule.splice(+el.dataset.i, 1); save(); render(); } break;
    case 'ev-gcal': {
      const e = S.events.find((x) => x.id === el.dataset.id); if (!e || !window.Android || !window.Android.addEvent) break;
      const start = new Date(e.date + 'T' + (e.time || '00:00')).getTime();
      window.Android.addEvent(e.title, start, start + (e.time ? 3600000 : 86400000), !e.time);
      break;
    }
    case 'qa-pick': { QA[el.dataset.g] = el.dataset.v; QA.manual[el.dataset.g] = true; qaPaint(el.closest('form')); break; }
    case 'pickdeck': { lastDeck = el.dataset.id; el.closest('form').querySelectorAll('[data-a=pickdeck]').forEach((b) => b.classList.toggle('on', b === el)); const nd = el.closest('form').querySelector('[name=newdeck]'); if (nd) nd.value = ''; break; }
    case 'mic': {
      const target = (el.closest('form') || document).querySelector(el.dataset.target); if (!target) break;
      if (window.Android && window.Android.listen) {
        if (el.classList.contains('rec') && window.Android.stopListen) { window.Android.stopListen(); break; }
        document.querySelectorAll('.mic.rec').forEach((m) => m.classList.remove('rec'));
        el.classList.add('rec'); toast('Listening… speak now');
        const before = target.value;
        window.__speechPartial = (p) => { target.value = (before ? before.trim() + ' ' : '') + p; growHand(target); };
        window.__speech = (txt) => { el.classList.remove('rec'); window.__speechPartial = null; if (!txt) { target.value = before; return; } target.value = (before ? before.trim() + ' ' : '') + txt; growHand(target); target.dispatchEvent(new Event('input', { bubbles: true })); target.focus(); };
        window.Android.listen(); break;
      }
      const R = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!R) { toast('Tap the mic on the keyboard instead'); break; }
      const rec = new R(); rec.lang = navigator.language || 'en-US'; rec.interimResults = false; rec.maxAlternatives = 1;
      el.classList.add('rec');
      rec.onresult = (ev) => { const txt = ev.results[0][0].transcript; target.value = (target.value ? target.value.trim() + ' ' : '') + txt; target.dispatchEvent(new Event('input', { bubbles: true })); target.focus(); };
      rec.onerror = () => { el.classList.remove('rec'); toast('Didn\'t catch that. Try again.'); };
      rec.onend = () => el.classList.remove('rec');
      try { rec.start(); } catch (err) { el.classList.remove('rec'); }
      break;
    }
    case 'timer': T.running ? timerPause() : timerStart(); break;
    case 'timer-reset': timerReset(); break;
    case 'park': showOverlay(`<h2 class="title">Park it</h2><p class="sub">Write it down and get back to the sprint. It'll be waiting at free time.</p><form data-form="dump" data-close="1" style="display:flex;flex-direction:column;gap:12px"><textarea name="text" required></textarea><div class="row"><button class="btn" type="submit">Park it</button><button type="button" class="btn ghost" data-a="ovl-close">Cancel</button></div></form>`); setTimeout(() => { const ta = document.querySelector('.overlay textarea'); if (ta) ta.focus(); }, 50); break;
    case 'ovl-close': closeOverlay(); break;
    case 'ovl-break': case 'ovl-sprint': closeOverlay(); render(); timerStart(); break;
    case 'step': { const s = t.steps[+el.dataset.i]; s.done = !s.done; const l = logDay(); if (s.done) { l.steps++; addPoints(5); } else { l.steps = Math.max(0, l.steps - 1); addPoints(-5); } save(); render(); if (s.done && t.steps.every((x) => x.done)) toast('All steps done! Pack it and turn it in.'); break; }
    case 'delstep': t.steps.splice(+el.dataset.i, 1); save(); render(); break;
    case 'work': S.currentTask = t.id; save(); toast('Set as your current task'); render(); break;
    case 'finish': S.tasks = S.tasks.filter((x) => x !== t); if (S.currentTask === t.id) S.currentTask = null; addPoints(20); save(); toast('Turned in! +20 pts'); render(); break;
    case 'deltask': if (confirmLite(el)) { S.tasks = S.tasks.filter((x) => x !== t); save(); render(); } break;
    case 'quickdump': { const ta = document.querySelector('[data-form=dump] textarea'); if (ta) { ta.value = el.dataset.q + ': '; ta.focus(); } break; }
    case 'dumpdone': { const d = S.dumps.find((x) => x.id === el.dataset.id); d.done = !d.done; save(); render(); break; }
    case 'dumpdel': S.dumps = S.dumps.filter((x) => x.id !== el.dataset.id); save(); render(); break;
    case 'dumpclear': S.dumps = S.dumps.filter((x) => !x.done); save(); render(); break;
    case 'mcheck': { resetChecksIfNewDay(); const k = el.dataset.k, i = el.dataset.i; S.checks[k][i] = !S.checks[k][i]; const list = S.settings[k]; if (S.checks[k][i] && list.every((_, j) => S.checks[k][j])) { addPoints(10); toast('All set! +10 pts'); } save(); render(); break; }
    case 'opendeck': learnState.deck = el.dataset.id; lastDeck = el.dataset.id; learnState.mode = null; render(); break;
    case 'closedeck': learnState.deck = null; render(); break;
    case 'deldeck': if (confirmLite(el)) { S.decks = S.decks.filter((x) => x !== deck); learnState.deck = null; save(); render(); } break;
    case 'delcard': deck.cards = deck.cards.filter((c) => c.id !== el.dataset.id); save(); render(); break;
    case 'bulkadd': { const ta = document.querySelector('[data-bulk]'); const cs = parseCards(ta.value); deck.cards.push(...cs); save(); toast(cs.length ? cs.length + ' cards added' : 'Use one line per card: term - answer'); render(); break; }
    case 'mode': startGame(deck, el.dataset.m); break;
    case 'endgame': clearInterval(G.h); learnState.mode = null; render(); break;
    case 'flip': G.flipped = !G.flipped; render(); break;
    case 'got': case 'again': { const id = G.queue.shift(); mark(deck, id, a === 'got'); if (a === 'got') { G.got++; addPoints(2); } else { G.again++; G.queue.splice(Math.min(3, G.queue.length), 0, id); } G.flipped = false; save(); render(); break; }
    case 'qpick': { const q = G.qs[G.i], i = +el.dataset.i, ok = q.opts[i] === q.a; G.answered = i; if (ok) { G.score++; addPoints(3); } mark(deck, q.id, ok); save(); render(); break; }
    case 'qnext': G.i++; G.answered = null; render(); break;
    case 'tile': {
      const k = +el.dataset.k, tile = G.tiles[k];
      if (G.gone[k]) break;
      if (G.sel == null || G.sel === k) { G.sel = G.sel === k ? null : k; render(); break; }
      const other = G.tiles[G.sel];
      if (other.id === tile.id && other.side !== tile.side) {
        G.gone[k] = G.gone[G.sel] = true; G.sel = null; G.found++;
        if (G.found === G.pairs) { clearInterval(G.h); G.time = Math.round((Date.now() - G.start) / 1000); deck.best = deck.best || {}; G.newBest = !deck.best.match || G.time < deck.best.match; if (G.newBest) deck.best.match = G.time; addPoints(15); save(); G.finished = true; }
        render();
      } else { const prev = G.sel; G.sel = null; render(); [prev, k].forEach((x) => { const b = document.querySelector(`[data-k="${x}"]`); if (b) b.classList.add('bad'); }); }
      break;
    }
    case 'spick': {
      if (G.finished) break;
      const ok = G.q.opts[+el.dataset.i] === G.q.a; mark(deck, G.q.id, ok);
      if (ok) { G.combo++; G.score += 1 + Math.floor((G.combo - 1) / 3); G.flash = 'ok'; } else { G.combo = 0; G.flash = 'no'; }
      let next; do { next = deck.cards[Math.floor(Math.random() * deck.cards.length)]; } while (deck.cards.length > 1 && next.id === G.q.id);
      G.q = makeQ(deck, next); render(); const t2 = document.getElementById('gtime'); if (t2) t2.textContent = Math.max(0, Math.ceil((G.endAt - Date.now()) / 1000)) + 's';
      break;
    }
    case 'setalarms': {
      const [wh, wm] = S.settings.wake.split(':').map(Number), [sh, sm] = S.settings.study.split(':').map(Number);
      const ok1 = window.Android.setAlarm(wh, wm, 'Wake up: breakfast, then bag check', '2,3,4,5,6');
      const ok2 = window.Android.setAlarm(sh, sm, 'Study time: phone down, timer on', '2,3,4,5');
      toast(ok1 && ok2 ? 'Alarms added to the Clock app' : 'Couldn\'t open the Clock app'); break;
    }
    case 'addsched': S.settings.schedule.push({ time: '15:00', name: 'New period' }); save(); render(); break;
    case 'delsched': S.settings.schedule.splice(+el.dataset.i, 1); save(); render(); break;
    case 'resetall': if (confirmLite(el)) { S = defaults(); S.tasks = []; S.decks = []; S.settings.schedule = []; save(); render(); } break;
    case 'clearexamples': if (confirmLite(el)) { S.tasks = []; S.decks = []; S.dumps = []; S.currentTask = null; S.settings.schedule = []; save(); toast('Examples removed'); render(); } break;
    case 'syncon': {
      const o = Sync.parseInput(document.querySelector('[data-synin]').value);
      if (!o) { toast('That doesn\'t look like a firebaseConfig or sync key'); break; }
      SYNC.key = Sync.keyOf(o); lsSet(SYNC_KEY, SYNC); Sync.start(); render(); break;
    }
    case 'copykey': navigator.clipboard && navigator.clipboard.writeText(SYNC.key).then(() => toast('Copied'), () => toast('Select and copy the key')); break;
    case 'syncoff': SYNC.key = null; SYNC.status = 'off'; lsSet(SYNC_KEY, SYNC); toast('Sync off. Reload the app.'); render(); break;
  }
});
function confirmLite(el) {
  if (el.dataset.sure) return true;
  el.dataset.sure = '1'; const old = el.textContent; el.textContent = 'Tap again to confirm';
  setTimeout(() => { if (el.isConnected) { delete el.dataset.sure; el.textContent = old; } }, 3000);
  return false;
}

document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault();
  const fd = new FormData(f), kind = f.dataset.form;
  if (kind === 'tut') { const q = (fd.get('q') || '').trim(); if (q && !TUT.busy) { TUT.mode = 'chat'; tutorSend(q); } return; }
  if (kind === 'note') {
    const n = S.notes.find((x) => x.id === noteSel); if (!n) return;
    n.title = (fd.get('title') || '').trim(); n.text = fd.get('text') || ''; n.updated = Date.now(); save(); toast('Saved'); render(); return;
  }
  if (kind === 'ev') {
    const raw = (fd.get('etext') || '').trim(); if (!raw) return;
    const title = EV.title || raw;
    if (EV.kind === 'class') {
      if (!EV.days.length) { toast('Tap the days this class meets'); return; }
      S.settings.schedule.push({ id: uid(), time: EV.time || '08:00', name: title, days: EV.days.slice() });
      save(); toast('Class added on ' + EV.days.map((x) => DAYNAMES[x]).join(', '));
    } else {
      const ev = { id: uid(), title, date: EV.date || todayStr(), time: EV.time === 'allday' ? '' : EV.time };
      S.events.push(ev); save(); toast('Added to the calendar');
      calSel = ev.date; const dd = new Date(ev.date + 'T00:00'); calMonth = new Date(dd.getFullYear(), dd.getMonth(), 1);
    }
    evReset(calSel);
    if (f.closest('.overlay')) closeOverlay();
    render(); return;
  }
  if (kind === 'addany') { addSave(); return; }
  if (kind === 'rem') {
    const id = f.dataset.id; let r = S.reminders.find((x) => x.id === id);
    if (!r) { r = { id: uid(), on: true }; S.reminders.push(r); }
    r.text = (fd.get('text') || '').trim() || 'Reminder'; r.time = fd.get('time'); r.alarm = fd.get('alarm') === '1'; r.emoji = r.alarm ? '⏰' : (r.emoji && r.emoji !== '⏰' ? r.emoji : '🔔');
    r.days = (fd.get('days') || '').split(',').filter((v) => v !== '').map(Number); r.date = r.days.length ? '' : (fd.get('date') || todayStr()); r.on = true;
    save(); closeOverlay(); render(); toast('Saved' + (r.alarm && remToClock(r) ? ' · also in the Clock app' : '')); return;
  }
  if (kind === 'qa') {
    const raw = (fd.get('qtext') || '').trim(); if (!raw) return;
    const type = STEP_TEMPLATES[QA.type] ? QA.type : 'other';
    const subject = QA.subject && QA.subject !== 'Other' ? QA.subject : 'Other';
    S.tasks.push({ id: uid(), subject, title: QA.title || raw, type, due: QA.due || addDays(1), steps: STEP_TEMPLATES[type].map((t) => ({ t, done: false })) });
    save(); toast('Added and split into steps'); qaReset();
    if (f.closest('.overlay')) closeOverlay();
    render();
  } else if (kind === 'addcard' && f.dataset.ovl) {
    const nd = (fd.get('newdeck') || '').trim();
    let d = deckById(lastDeck);
    if (nd || !d) { d = { id: uid(), name: nd || 'My cards', cards: [], best: { match: 0, speed: 0 } }; S.decks.push(d); lastDeck = d.id; }
    d.cards.push({ id: uid(), q: fd.get('q').trim(), a: fd.get('a').trim(), box: 1, right: 0, missed: 0 }); save();
    f.querySelector('[name=q]').value = ''; f.querySelector('[name=a]').value = ''; f.querySelector('[name=newdeck]').value = '';
    f.querySelector('[data-cardcount]').textContent = d.cards.length + ' cards in "' + d.name + '". Keep going or close.';
    f.querySelector('[name=q]').focus();
    if (!f.querySelector(`[data-a=pickdeck][data-id="${d.id}"]`)) openAddCard();
  } else if (kind === 'addstep') {
    const t = S.tasks.find((x) => x.id === f.dataset.t), v = (fd.get('step') || '').trim(); if (v) { t.steps.push({ t: v, done: false }); save(); render(); }
  } else if (kind === 'dump') {
    const v = (fd.get('text') || '').trim(); if (!v) return;
    S.dumps.push({ id: uid(), text: v, at: Date.now(), done: false }); save();
    if (f.dataset.close) { closeOverlay(); toast('Parked. Back to it!'); } else render();
  } else if (kind === 'newdeck') {
    const d = { id: uid(), name: fd.get('name').trim(), cards: [], best: { match: 0, speed: 0 } }; S.decks.push(d); learnState.deck = d.id; lastDeck = d.id; save(); closeOverlay();
    if (location.hash !== '#learn') location.hash = '#learn'; else render();
  } else if (kind === 'addcard') {
    const d = deckById(learnState.deck); d.cards.push({ id: uid(), q: fd.get('q').trim(), a: fd.get('a').trim(), box: 1, right: 0, missed: 0 }); save(); render();
    const inp = document.querySelector('[data-form=addcard] input[name=q]'); if (inp) inp.focus();
  }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.dchk) { diaryOf(pageDate).checks[el.dataset.dchk] = el.checked; save(); return; }
  if (el.matches('[data-import]') && el.files && el.files[0]) {
    const file = el.files[0], d = deckById(learnState.deck);
    file.text().then((txt) => { const cs = parseCards(txt); if (!d) return; d.cards.push(...cs); save(); toast(cs.length ? cs.length + ' cards imported from ' + file.name : 'No cards found in that file'); render(); }).catch(() => toast('Could not read that file'));
    return;
  }
  if (el.dataset.a === 'sound') { Sound.kind = el.value; lsSet('today.sound', Sound.kind); if (el.value === 'off') Sound.stop(); else if (T.running && T.mode === 'focus') Sound.play(el.value); else { Sound.play(el.value); setTimeout(() => { if (!T.running) Sound.stop(); }, 2500); } return; }
  if (el.dataset.set) { const k = el.dataset.set; S.settings[k] = el.type === 'number' ? Math.max(1, +el.value || 1) : el.value; if (['sprintMin', 'breakMin'].includes(k) && !T.running) T.left = null; save(); return; }
  if (el.dataset.list) { S.settings[el.dataset.list] = el.value.split('\n').map((x) => x.trim()).filter(Boolean); save(); return; }
  if (el.dataset.a === 'split-pref') { S.settings.splitOpen = el.checked; if (!el.checked) SPLIT.left = null; save(); return; }
  if (el.dataset.a === 'tut-src') { TUT.src = el.value; return; }
  if (el.id === 'aiprov') { const v = el.value; render(); const n = document.getElementById('aiprov'); if (n) n.value = v; return; }
  if (el.dataset.cls) { const c = S.settings.schedule.find((x) => x.id === el.dataset.cls); if (c) { const old = c.name; c[el.dataset.f] = el.value.trim(); if (el.dataset.f === 'name' && old !== c.name) S.tasks.forEach((t) => { if (t.subject === old) t.subject = c.name; }); save(); if (['email', 'phone'].includes(el.dataset.f)) render(); } return; }
  if (el.dataset.tnotes) { const t = S.tasks.find((x) => x.id === el.dataset.tnotes); if (t) { t.notes = el.value; save(); } return; }
  if (el.dataset.tdue) { const t = S.tasks.find((x) => x.id === el.dataset.tdue); if (t && el.value) { t.due = el.value; save(); render(); } return; }
  if (el.dataset.sched) { S.settings.schedule[+el.dataset.sched][el.dataset.f] = el.value; save(); return; }
});
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.classList && el.classList.contains('hand')) growHand(el);
  if (el.matches && el.matches('[data-addtext]')) { growHand(el); addParse(el.value); addRepaint(); return; }
  if (el.dataset.addf) { const k = el.dataset.addf; ADD[k] = el.value; if (k === 'date' || k === 'time') ADD.manual[k] = true; return; }
  if (el.dataset.h3) { mydayOf(todayStr()).tasks[+el.dataset.h3].t = el.value; pageSave(); return; }
  if (el.dataset.md) {
    const x = mydayOf(calSel), k = el.dataset.md;
    if (k === 'mind') x.mind = el.value; else { const [i, f] = k.split(':'); const t = x.tasks[+i]; t[f] = el.value; if (f !== 't') { const g = document.getElementById('mdgap' + i); if (g) g.innerHTML = mydayGap(t); } }
    pageSave(); return;
  }
  if (el.dataset.dk) { const x = diaryOf(pageDate); const k = el.dataset.dk; if (/^top\d$/.test(k)) x.top[+k[3]] = el.value; else x[k] = el.value; pageSave(); return; }
  if (el.dataset.tlk) { timelogOf(pageDate)[el.dataset.tlk] = el.value; pageSave(); return; }
  if (el.dataset.tl) { const [i, f] = el.dataset.tl.split(':'); const r = timelogOf(pageDate).rows[+i]; r[f] = el.value; const [g, c] = gapText(r.exp, r.act); const gc = document.getElementById('gap' + i); if (gc) { gc.textContent = g; gc.className = 'gap ' + c; } pageSave(); return; }
  if (el.dataset.a === 'vol') Sound.setVol(+el.value);
  if (el.matches('[data-qa-text]')) qaParse(el);
  if (el.matches('[data-ev-text]')) evParse(el);
  if (el.matches('[data-ev-date]') && el.value) { EV.date = el.value; EV.manual.date = true; evPaint(el.closest('form')); }
  if (el.matches('[data-ev-time]') && el.value) { EV.time = el.value; EV.manual.time = true; evPaint(el.closest('form')); }
  if (el.matches('[data-qa-date]') && el.value) { QA.due = el.value; QA.manual.due = true; qaPaint(el.closest('form')); }
});
document.addEventListener('pointerdown', (e) => {
  const g = e.target.closest && e.target.closest('.colgrip'); if (!g) return;
  e.preventDefault(); e.stopPropagation();
  const i = +g.dataset.col, tbl = g.closest('table'), cols = tbl.querySelectorAll('col'), W = tbl.getBoundingClientRect().width;
  const c = tlCols(), x0 = e.clientX, a0 = c[i], b0 = c[i + 1]; g.classList.add('on');
  const move = (ev) => { let d = (ev.clientX - x0) / W * 100; d = Math.max(8 - a0, Math.min(b0 - 8, d)); c[i] = Math.round((a0 + d) * 10) / 10; c[i + 1] = Math.round((b0 - d) * 10) / 10; cols[i].style.width = c[i] + '%'; cols[i + 1].style.width = c[i + 1] + '%'; growAll(); };
  const up = () => { g.classList.remove('on'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); save(); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});
window.addEventListener('resize', () => { if (document.body.classList.contains('paperfull')) growAll(); });
document.addEventListener('keydown', (e) => {
  const el = e.target; if (e.key !== 'Enter' || e.isComposing) return;
  if (el.matches && el.matches('[data-addtext]')) { e.preventDefault(); addSave(); return; }
  if (el.dataset && el.dataset.h3 != null) { e.preventDefault(); const n = document.querySelector(`[data-h3="${+el.dataset.h3 + 1}"]`); if (n) n.focus(); else el.blur(); return; }
  if (el.classList && (el.classList.contains('hand') || el.classList.contains('mdtime'))) { e.preventDefault(); const all = [...document.querySelectorAll('[data-form=paper] .hand, [data-form=paper] .mdtime')]; const n = all[all.indexOf(el) + 1]; if (n) n.focus(); else el.blur(); return; }
  // Flashcards: Enter on the front jumps to the back
  if (el.name === 'q' && el.closest('[data-form=addcard]')) { e.preventDefault(); el.closest('form').querySelector('[name=a]').focus(); return; }
  // Brain dump: Enter parks it (Shift+Enter for a new line)
  if (el.tagName === 'TEXTAREA' && el.closest('[data-form=dump]') && !e.shiftKey) { e.preventDefault(); el.closest('form').requestSubmit(); }
});

// ---------- start ----------
Sound.kind = (function () { try { return localStorage.getItem('today.sound') ? JSON.parse(localStorage.getItem('today.sound')) : 'off'; } catch (e) { return 'off'; } })();
resetChecksIfNewDay();
go();
setInterval(() => { checkAlarms(); if (route === 'today' && !document.querySelector('.overlay') && !T.running) { const b = document.querySelector('.donow'); if (b) render(); } }, 30000);
checkAlarms();
setInterval(tickClock, 1000);
Sync.start();
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.Android) navigator.serviceWorker.register('sw.js').catch(() => {});
