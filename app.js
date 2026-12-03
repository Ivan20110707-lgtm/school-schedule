const masterData = window.SCHOOL221_DATA || { days: ['Понедельник','Вторник','Среда','Четверг','Пятница'], classes: [], teachers: [], schedules: {}, bells: [] };
const bells = masterData.bells?.length ? masterData.bells : [
  ['08:30', '09:10'], ['09:25', '10:05'], ['10:20', '11:00'],
  ['11:15', '11:55'], ['12:10', '12:50'], ['13:10', '13:50'], ['14:00', '14:40']
];
const days = masterData.days?.length ? masterData.days : ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница'];
const initial = Object.fromEntries((masterData.classes || []).map(classInfo => [
  classInfo.name,
  Object.fromEntries(days.map(day => [day, (masterData.schedules?.[classInfo.name]?.[day] || []).map(lesson => [
    lesson.subject || '', lesson.room || '', (lesson.teacher || []).join(', ')
  ])]))
]));
const DATA_KEY = 'school221_local_demo_v2';
const SETTINGS_KEY = 'school221_settings';
const API_SETTINGS_KEY = 'school221_api_config';
const MOSCOW_TZ = 'Europe/Moscow';
function moscowDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: MOSCOW_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
}
function moscowCalendarDate(date = new Date()) {
  const parts = moscowDateParts(date);
  return new Date(Number(parts.year), Number(parts.month) - 1, Number(parts.day), 12, 0, 0, 0);
}
function moscowDateISO(date = new Date()) {
  const parts = moscowDateParts(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function formatMoscowDateTime(date = new Date()) {
  return new Intl.DateTimeFormat('ru-RU', { timeZone: MOSCOW_TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date) + ' МСК';
}
function dateToISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
function nextSchoolDate(date) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  while (result.getDay() === 0 || result.getDay() === 6) result.setDate(result.getDate() + 1);
  return result;
}
function weekdayName(date) { return days[date.getDay() - 1] || days[0]; }
let selectedDate = dateToISO(nextSchoolDate(moscowCalendarDate()));
let dateManuallySelected = false;
let lastMoscowToday = moscowDateISO();
let state = loadState();
let selectedDay = weekdayName(new Date(`${selectedDate}T12:00:00`));
let activeClass = '9Б(и)';
let toastTimer;
const $ = (selector) => document.querySelector(selector);
const tabs = $('#dayTabs');
const lessonList = $('#lessonList');
const modal = $('#infoModal');
const modalContent = $('#modalContent');

function loadState() {
  const createBase = () => ({ schedules: JSON.parse(JSON.stringify(initial)), history: [], publishedAt: null, substitutions: [], changes: [], absenceRequests: [], dayStatuses: {} });
  try {
    const saved = JSON.parse(localStorage.getItem(DATA_KEY));
    const result = saved && saved.schedules ? saved : createBase();
    if (!saved) {
      try {
        const old = JSON.parse(localStorage.getItem('school221_local_demo_v1') || 'null');
        if (old) {
          result.changes = Array.isArray(old.changes) ? old.changes : [];
          result.history = Array.isArray(old.history) ? old.history : [];
        }
      } catch (_) {}
    }
    if (!Array.isArray(result.changes)) result.changes = [];
    if (!Array.isArray(result.history)) result.history = [];
    // Legacy v9 browser storage could contain absence requests and free-text reasons.
    // Do not load that private material into the public frontend; authenticated admin data comes from the API.
    result.absenceRequests = [];
    if (Array.isArray(result.changes)) result.changes = result.changes.map(({ reason, notes, ...change }) => change);
    if (Array.isArray(result.substitutions)) result.substitutions = result.substitutions.map(({ reason, notes, ...item }) => item);
    if (!result.dayStatuses || typeof result.dayStatuses !== 'object') result.dayStatuses = {};
    return result;
  } catch {
    // The v2 master timetable intentionally starts from the supplied 2026–2027 workbook.
    // Keep old local changes/history, but never let the old partial 9Б(и) demo overwrite the master schedule.
    const result = createBase();
    try {
      const old = JSON.parse(localStorage.getItem('school221_local_demo_v1') || 'null');
      if (old) {
        result.changes = Array.isArray(old.changes) ? old.changes : [];
        result.history = Array.isArray(old.history) ? old.history : [];
      }
    } catch (_) {}
    result.absenceRequests = [];
    if (Array.isArray(result.changes)) result.changes = result.changes.map(({ reason, notes, ...change }) => change);
    if (Array.isArray(result.substitutions)) result.substitutions = result.substitutions.map(({ reason, notes, ...item }) => item);
    if (!result.dayStatuses || typeof result.dayStatuses !== 'object') result.dayStatuses = {};
    return result;
  }
}
function saveState() {
  try {
    const persisted = { ...state };
    // Absence requests and their reasons stay in memory only after an authenticated API read.
    delete persisted.absenceRequests;
    if (Array.isArray(persisted.changes)) persisted.changes = persisted.changes.map(({ reason, notes, ...change }) => change);
    if (Array.isArray(persisted.substitutions)) persisted.substitutions = persisted.substitutions.map(({ reason, notes, ...item }) => item);
    localStorage.setItem(DATA_KEY, JSON.stringify(persisted));
    return true;
  } catch { toast('Не удалось сохранить данные. Возможно, закончилось место в браузере.'); return false; }
}
function getLessons() { return state.schedules?.[activeClass]?.[selectedDay] || []; }
function getTeacherDisplay(value) { return Array.isArray(value) ? value.join(', ') : String(value || '').trim(); }
function teacherBySurname(surname) { return (masterData.teachers || []).find(t => t.surname === surname); }
function classPreferredTeacherSurnames(className) {
  const preferred = new Set();
  const info = (masterData.classes || []).find(item => item.name === className);
  const homeroom = String(info?.homeroomTeacher || '').trim().toLocaleLowerCase('ru').replace(/ё/g,'е').split(/[ .]/)[0];
  if (homeroom) preferred.add(homeroom);
  for (const dayName of days) {
    for (const lesson of (state.schedules?.[className]?.[dayName] || [])) {
      String(lesson?.[2] || '').split(/[,;]+/).forEach(name => {
        const surname = name.trim().toLocaleLowerCase('ru').replace(/ё/g,'е').split(/[ .]/)[0];
        if (surname) preferred.add(surname);
      });
    }
  }
  return preferred;
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
}
function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('show'), 2800);
}
function renderClasses() {
  const select = $('#classSelect');
  const names = Object.keys(state.schedules).sort((a, b) => a.localeCompare(b, 'ru'));
  if (!names.length) names.push('9Б(и)');
  select.innerHTML = names.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  if (!names.includes(activeClass)) activeClass = names[0];
  select.value = activeClass;
  $('#classChip').textContent = activeClass;
}
function weekStartKey(isoDate) {
  const date = new Date(`${isoDate}T12:00:00`);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return dateToISO(date);
}
function animateScheduleChange(previousDate, nextDate) {
  const section = document.querySelector('.schedule-section');
  if (!section || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const animationClass = weekStartKey(previousDate) === weekStartKey(nextDate)
    ? 'schedule-day-transition'
    : 'schedule-week-transition';
  section.classList.remove('schedule-day-transition', 'schedule-week-transition');
  requestAnimationFrame(() => {
    section.classList.add(animationClass);
    window.setTimeout(() => section.classList.remove(animationClass), 260);
  });
}

function renderTabs() {
  tabs.innerHTML = '';
  days.forEach((day, index) => {
    const button = document.createElement('button');
    button.className = `day-tab${day === selectedDay ? ' active' : ''}`;
    button.type = 'button';
    button.setAttribute('aria-pressed', String(day === selectedDay));
    const monday = new Date(`${weekStartKey(selectedDate)}T12:00:00`);
    monday.setDate(monday.getDate() + index);
    const isoDay = dateToISO(monday);
    const storedStatus = state.dayStatuses?.[isoDay];
    const hasChanges = (state.changes || []).some(change => change.date === isoDay);
    const ready = storedStatus === 'ready';
    const inReview = storedStatus === 'review' || (!storedStatus && hasChanges);
    const shortDays = ['Пн','Вт','Ср','Чт','Пт'];
    const statusText = ready ? 'Изменения готовы' : (inReview ? 'На проверке' : 'Пока не изменилось');
    button.title = `${day}, ${isoDay}: ${statusText}. Изменения на день обычно проверяются и публикуются после уроков, с 14:40 до 20:00.`;
    button.innerHTML = `<small>ДЕНЬ ${index + 1}</small><span class="day-short">${shortDays[index]}</span><i class="day-status-dot ${ready ? 'is-ready' : (inReview ? 'is-review' : 'is-pending')}" aria-label="${statusText}"></i>`;
    button.addEventListener('click', () => {
      const previousDate = selectedDate;
      const current = new Date(`${selectedDate}T12:00:00`);
      const monday = new Date(current);
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      monday.setDate(monday.getDate() + index);
      selectedDate = dateToISO(monday);
      selectedDay = day;
      $('#scheduleDate').value = selectedDate;
      animateScheduleChange(previousDate, selectedDate);
      renderTabs();
      renderLessons();
    });
    tabs.append(button);
  });
}
function getSelectedChanges() {
  return (state.changes || []).filter(change => change.className === activeClass && change.date === selectedDate)
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
}
function changePublicText(change) {
  switch (change.type) {
    case 'late_start': return 'Класс приходит ко 2-му уроку. Первый урок не проводится.';
    case 'cancel_lesson': return `${change.lessonNumber}-й урок отменён.`;
    case 'move_lesson': return `${change.fromLesson}-й урок перенесён на ${change.toLesson}-й урок.`;
    case 'room_change': return `Урок №${change.lessonNumber}: новый кабинет ${change.newRoom}.`;
    case 'subject_change': return `Урок №${change.lessonNumber}: вместо обычного предмета — ${change.newSubject}${change.newRoom ? `, каб. ${change.newRoom}` : ''}.`;
    case 'substitute_teacher': return `Урок №${change.lessonNumber}: заменяет ${change.newTeacher}.`;
    case 'teacher_pending': return `Урок №${change.lessonNumber}: замена учителя уточняется администрацией. Возможность замены ещё проверяется.`;
    default: return change.title || 'Изменение расписания.';
  }
}
function renderLessons() {
  $('#dayTitle').textContent = selectedDay;
  const date = new Date(`${selectedDate}T12:00:00`);
  const dateCaption = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  const changes = getSelectedChanges();
  const allDateChanges = (state.changes || []).filter(change => change.date === selectedDate);
  const changesBox = $('#dailyChanges');
  changesBox.hidden = changes.length === 0;
  changesBox.innerHTML = changes.length
    ? `<div class="daily-changes-head"><span class="changes-indicator">ИЗМЕНЕНИЯ</span><b>${escapeHtml(dateCaption)}</b></div>${changes.map(change => `<article class="daily-change"><strong>${escapeHtml(changePublicText(change))}</strong></article>`).join('')}`
    : '';
  renderChangeBoard(allDateChanges, dateCaption);

  // The main timetable comes from the school's master workbook. One lesson keeps subject, room and teacher together.
  const lessons = getLessons().map((entry) => Array.isArray(entry)
    ? ({ subject: entry[0] || '', room: entry[1] || '', teacher: getTeacherDisplay(entry[2]), cancelled: false, cancelText: '' })
    : ({ subject: entry.subject || '', room: entry.room || '', teacher: getTeacherDisplay(entry.teacher), cancelled: false, cancelText: '' }));
  const changedNumbers = new Set();
  for (const change of changes) {
    if (change.type === 'move_lesson') {
      changedNumbers.add(Number(change.fromLesson));
      changedNumbers.add(Number(change.toLesson));
      const from = Number(change.fromLesson) - 1;
      const to = Number(change.toLesson) - 1;
      if (from >= 0 && from < lessons.length && to >= 0 && to < lessons.length && from !== to) {
        const [moved] = lessons.splice(from, 1);
        lessons.splice(to, 0, moved);
      }
    }
  }
  for (const change of changes) {
    if (change.type === 'late_start' && lessons[0]) {
      changedNumbers.add(1);
      lessons[0].cancelled = true;
      lessons[0].cancelText = 'Первый урок отменён · приход ко 2-му';
    } else if (change.type === 'cancel_lesson') {
      changedNumbers.add(Number(change.lessonNumber));
      const lesson = lessons[Number(change.lessonNumber) - 1];
      if (lesson) { lesson.cancelled = true; lesson.cancelText = 'Урок отменён'; }
    } else if (change.type === 'room_change') {
      changedNumbers.add(Number(change.lessonNumber));
      const lesson = lessons[Number(change.lessonNumber) - 1];
      if (lesson) lesson.room = change.newRoom;
    } else if (change.type === 'subject_change') {
      changedNumbers.add(Number(change.lessonNumber));
      const lesson = lessons[Number(change.lessonNumber) - 1];
      if (lesson) { lesson.subject = change.newSubject; if (change.newRoom) lesson.room = change.newRoom; }
    } else if (change.type === 'substitute_teacher') {
      changedNumbers.add(Number(change.lessonNumber));
      const lesson = lessons[Number(change.lessonNumber) - 1];
      if (lesson) lesson.teacher = change.newTeacher;
    } else if (change.type === 'teacher_pending') {
      changedNumbers.add(Number(change.lessonNumber));
      const lesson = lessons[Number(change.lessonNumber) - 1];
      if (lesson) lesson.teacher = 'Замена уточняется администрацией';
    }
  }

  lessonList.innerHTML = '';
  $('#emptyNote').hidden = lessons.length > 0;
  lessons.forEach(({ subject, room, teacher, cancelled, cancelText }, index) => {
    const item = document.createElement('article');
    const changed = changedNumbers.has(index + 1);
    item.className = `lesson${cancelled ? ' lesson-cancelled' : ''}${changed ? ' lesson-is-changed' : ''}`;
    item.innerHTML = `<span class="lesson-number" title="${changed ? 'Урок изменён или перенесён — проверь детали' : 'Номер урока'}">${index + 1}${changed ? '<i aria-hidden="true">●</i>' : ''}</span><div><div class="lesson-name"></div><div class="lesson-time">${bells[index]?.[0] || '—'} — ${bells[index]?.[1] || '—'}</div><div class="lesson-teacher"></div></div><span class="room"></span>`;
    item.querySelector('.lesson-name').textContent = cancelled ? (cancelText || `Отменён: ${subject}`) : (subject || '—');
    item.querySelector('.lesson-teacher').textContent = cancelled ? '' : (teacher ? `Учитель: ${teacher}` : (subject ? 'Учитель не указан в исходной таблице' : ''));
    item.querySelector('.room').textContent = cancelled ? 'Не проводится' : (room ? `Каб. ${room}` : (subject ? 'Кабинет не указан' : '—'));
    lessonList.append(item);
  });
}
function renderChangeBoard(changes, dateCaption) {
  const board = $('#changeBoard');
  if (!board) return;
  if (!changes.length) { board.hidden = true; board.innerHTML = ''; return; }
  const day = weekdayName(new Date(`${selectedDate}T12:00:00`));
  const edits = new Map();
  const setCell = (className, lessonNo, value, kind = 'changed') => {
    if (!edits.has(className)) edits.set(className, {});
    edits.get(className)[lessonNo] = { value, kind };
  };
  for (const change of changes) {
    if (change.type === 'late_start') setCell(change.className, 1, 'Приход ко 2-му уроку', 'cancelled');
    else if (change.type === 'cancel_lesson') setCell(change.className, Number(change.lessonNumber), 'Урок отменён', 'cancelled');
    else if (change.type === 'room_change') {
      const base = state.schedules?.[change.className]?.[day]?.[Number(change.lessonNumber)-1] || [];
      const subject = base[0] || 'Урок';
      setCell(change.className, Number(change.lessonNumber), `${subject}${change.newRoom ? ` · каб. ${change.newRoom}` : ''}`);
    } else if (change.type === 'subject_change') setCell(change.className, Number(change.lessonNumber), `${change.newSubject || 'Предмет изменён'}${change.newRoom ? ` · каб. ${change.newRoom}` : ''}`);
    else if (change.type === 'teacher_pending') setCell(change.className, Number(change.lessonNumber), 'Замена учителя уточняется', 'changed');
    else if (change.type === 'substitute_teacher') {
      const base = state.schedules?.[change.className]?.[day]?.[Number(change.lessonNumber)-1] || [];
      setCell(change.className, Number(change.lessonNumber), `${base[0] || 'Урок'} · замена: ${change.newTeacher || 'уточняется'}`);
    } else if (change.type === 'move_lesson') {
      const base = state.schedules?.[change.className]?.[day] || [];
      const moved = base[Number(change.fromLesson)-1] || [];
      setCell(change.className, Number(change.fromLesson), 'Перенесён', 'cancelled');
      setCell(change.className, Number(change.toLesson), `${moved[0] || 'Перенесённый урок'} · перенесён с №${change.fromLesson}`);
    }
  }
  const classNames = (masterData.classes || []).map(c => c.name).filter(name => state.schedules?.[name]);
  const cards = classNames.map(name => {
    const cells = edits.get(name) || {};
    const rows = Array.from({length:7},(_,i) => {
      const item = cells[i+1];
      return `<div class="change-board-row ${item ? `is-${item.kind}` : ''}"><span class="change-board-num">${i+1}</span><span class="change-board-cell">${item ? escapeHtml(item.value) : ''}</span></div>`;
    }).join('');
    return `<article class="change-board-card"><h4>${escapeHtml(name)}</h4>${rows}</article>`;
  }).join('');
  board.hidden = false;
  board.innerHTML = `<div class="change-board-head"><div><span class="changes-indicator">ИЗМЕНЕНИЯ В РАСПИСАНИИ</span><strong>${escapeHtml(dateCaption)}</strong><small>Показаны только отличия от основного расписания</small></div><button class="secondary-button" id="printChangeBoard" type="button">Распечатать</button></div><div class="change-board-grid">${cards}</div>`;
  $('#printChangeBoard').onclick = () => window.print();
}

function renderBells() {
  const grid = $('#bellGrid');
  grid.innerHTML = '';
  bells.forEach(([start, end], index) => {
    const item = document.createElement('div');
    item.className = 'bell';
    item.innerHTML = `<span>${index + 1} урок</span><strong>${start} — ${end}</strong>`;
    grid.append(item);
  });
}
function openMenu() {
  $('#sideMenu').classList.add('open');
  $('#sideMenu').setAttribute('aria-hidden', 'false');
  $('#menuBackdrop').hidden = false;
  $('#menuOpen').setAttribute('aria-expanded', 'true');
  document.body.style.overflow = 'hidden';
}
function closeMenu() {
  $('#sideMenu').classList.remove('open');
  $('#sideMenu').setAttribute('aria-hidden', 'true');
  $('#menuBackdrop').hidden = true;
  $('#menuOpen').setAttribute('aria-expanded', 'false');
  document.body.style.overflow = '';
}
function showModal(title, html) {
  $('#modalTitle').textContent = title;
  modalContent.innerHTML = html;
  modal.hidden = false;
  $('#modalBackdrop').hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeModal() {
  modal.hidden = true;
  modal.classList.remove('admin-fullscreen');
  $('#modalBackdrop').hidden = true;
  document.body.style.overflow = '';
}

const panelData = {
  about: ['О проекте', `<p>Единое расписание школы №221 в Заречном: уроки, кабинеты, звонки и изменения на конкретные даты.</p><h3>Возможности сайта</h3><ul><li>Расписание всех классов с 5-го по 11-й.</li><li>Изменения по конкретной дате и общая таблица изменений для классов.</li><li>Кабинеты и преподаватели в тех случаях, когда они указаны в исходном расписании.</li><li>Отдельные кабинеты учителей и администрации.</li><li>Удобное отображение на компьютере и телефоне.</li></ul>`],
  contact: ['Связь с нами', `<p>Нашли ошибку в расписании или хотите предложить улучшение? Напишите разработчику.</p><div class="button-row"><a class="primary-button" href="https://t.me/Edward_58" target="_blank" rel="noopener">Написать в Telegram</a><a class="secondary-button" href="https://m.vk.ru/id747470808" target="_blank" rel="noopener">Открыть VK</a></div><p style="margin-top:14px">При обращении укажите класс, день и номер урока, если сообщаете об ошибке.</p>`],
  help: ['Инструкция', `<h3>Для учеников</h3><ul><li>Выбери свой класс и конкретную дату.</li><li>Нажми на нужный день недели, чтобы быстро перейти к дню этой недели.</li><li>Посмотри предмет, время и кабинет, а также карточку изменений, если они есть на выбранную дату.</li><li>Через меню открой настройки и выбери удобное оформление.</li></ul><h3>Для администратора</h3><ul><li>Выбери класс и день.</li><li>Проверь предмет, кабинет и учителя в каждой пронумерованной строке.</li><li>При необходимости вставь три столбца из Excel или скопируй предыдущий день.</li><li>Сохрани черновик на сервере или опубликуй проверенное расписание.</li><li>Для разового изменения выбери дату, класс и действие в блоке «Быстрые изменения»: например, «Класс приходит ко 2-му уроку».</li></ul><div class="notice">Вход и отправка заявок доступны после подключения серверной авторизации.</div>`],
  updates: ['История обновлений', `<p><b>Версия 9.0</b> — единая сетка расписания всех 17 классов, кабинеты и учителя; мобильные панели, заявки учителей и серверная схема подбора замен.</p><p><b>Версия 7.0</b> — прозрачная эмблема, расширенная заставка и формат таблицы изменений.</p><p><b>Версия 6.0</b> — фирменная вступительная заставка с плавным раскрытием логотипа 221, серебристым оттенком, бликом и последовательным появлением главной страницы.</p><p><b>Версия 5.0</b> — быстрые изменения на конкретную дату: приход ко 2-му уроку, отмена и перенос урока, смена кабинета и замена предмета.</p><p><b>Версия 4.0</b> — синяя тема по умолчанию, три дополнительные цветовые темы, стандартный чёрно-белый режим, логотип 221 и упрощённый редактор.</p><p><b>Текущий этап</b> — подключение российской серверной части, защищённой базы данных, учётных записей и ИИ-помощника.</p>`],
  settings: ['Настройки', `<p>Выбери цветовую тему и размер интерфейса. Настройки сохраняются на этом устройстве.</p><div class="settings-preview"><span class="settings-preview-dot"></span><div><b>Оформление сайта</b><small>Синий вариант используется по умолчанию.</small></div></div><div class="form-grid settings-grid"><label>Цветовая тема<select id="themeSetting"><option value="blue">Синий — по умолчанию</option><option value="violet">Фиолетовый</option><option value="turquoise">Бирюзовый</option><option value="amber">Янтарный</option><option value="standard">Стандартный — чёрный, серый, белый</option></select></label><label>Доступность<select id="visionSetting"><option value="normal">Обычное отображение</option><option value="high">Для слабовидящих</option></select></label><label>Размер текста<select id="fontSetting"><option value="normal">Обычный</option><option value="large">Крупный</option><option value="xlarge">Очень крупный</option></select></label><label>Плотность расписания<select id="densitySetting"><option value="normal">Обычная</option><option value="compact">Компактная</option></select></label></div><p class="settings-hint">Режим для слабовидящих усиливает контраст, увеличивает важные надписи и подчёркивает ссылки. Стандартная тема отключает все анимации.</p><h3>Подключение API (для сайта и будущего виджета)</h3><label class="api-field">Адрес API<input id="apiBaseSetting" type="url" placeholder="Появится после настройки сервера" autocomplete="url"></label><label class="api-field">Публичный ключ чтения<input id="apiKeySetting" type="text" placeholder="Будет выдан после запуска API" autocomplete="off"></label><label class="api-field">Публичный ключ Push (VAPID)<input id="apiPushKeySetting" type="text" placeholder="Появится при настройке уведомлений" autocomplete="off"></label><p class="settings-hint">Ключ для виджета будет только для чтения. Секретный ключ администратора нельзя помещать в сайт или виджет — он должен храниться на сервере.</p><div class="button-row"><button class="secondary-button" id="testApi">Проверить подключение</button><span class="api-status" id="apiStatus" role="status">API ещё не подключён</span></div><div class="button-row"><button class="primary-button" id="saveSettings">Сохранить настройки</button><button class="secondary-button" id="resetSettings">Сбросить оформление</button></div>`]
};
function openPanel(key) {
  closeMenu();
  if (key === 'admin') { openAdminLogin(); return; }
  if (key === 'teacher') { openTeacherPortal(); return; }
  const [title, html] = panelData[key] || panelData.about;
  showModal(title, html);
  if (key === 'settings') bindSettings();
}
function readSettings() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); }
  catch { return {}; }
}
function readApiSettings() {
  try { return JSON.parse(localStorage.getItem(API_SETTINGS_KEY) || '{}'); }
  catch { return {}; }
}
function bindSettings() {
  const settings = readSettings();
  const apiSettings = readApiSettings();
  $('#themeSetting').value = ['blue', 'violet', 'turquoise', 'amber', 'standard'].includes(settings.theme) ? settings.theme : 'blue';
  $('#visionSetting').value = settings.vision || 'normal';
  $('#fontSetting').value = settings.font || 'normal';
  $('#densitySetting').value = settings.density || 'normal';
  $('#apiBaseSetting').value = apiSettings.baseUrl || '';
  $('#apiKeySetting').value = apiSettings.publicReadKey || '';
  $('#apiPushKeySetting').value = apiSettings.pushPublicKey || '';
  $('#saveSettings').onclick = () => {
    const nextSettings = {
      theme: $('#themeSetting').value,
      vision: $('#visionSetting').value,
      font: $('#fontSetting').value,
      density: $('#densitySetting').value
    };
    const nextApi = {
      baseUrl: $('#apiBaseSetting').value.trim().replace(/\/$/, ''),
      publicReadKey: $('#apiKeySetting').value.trim(),
      pushPublicKey: $('#apiPushKeySetting').value.trim()
    };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(nextSettings));
    localStorage.setItem(API_SETTINGS_KEY, JSON.stringify(nextApi));
    applySettings(nextSettings);
    toast('Настройки сохранены');
  };
  $('#resetSettings').onclick = () => {
    localStorage.removeItem(SETTINGS_KEY);
    applySettings({ theme: 'blue' });
    $('#themeSetting').value = 'blue';
    $('#visionSetting').value = 'normal';
    $('#fontSetting').value = 'normal';
    $('#densitySetting').value = 'normal';
    toast('Оформление сброшено. API-настройки сохранены.');
  };
  $('#testApi').onclick = async () => {
    const status = $('#apiStatus');
    const config = { baseUrl: $('#apiBaseSetting').value.trim().replace(/\/$/, ''), publicReadKey: $('#apiKeySetting').value.trim() };
    if (!config.baseUrl) { status.textContent = 'Сначала нужен адрес работающего сервера'; return; }
    status.textContent = 'Проверяем…';
    try {
      const result = await window.School221API.health(config);
      status.textContent = result.ok ? 'Сервер отвечает' : 'Сервер не подтвердил готовность';
    } catch (error) {
      status.textContent = `Не удалось подключиться: ${error.message}`;
    }
  };
}
function applySettings(settings = {}) {
  const theme = ['blue', 'violet', 'turquoise', 'amber', 'standard'].includes(settings.theme) ? settings.theme : 'blue';
  document.body.dataset.theme = theme;
  document.body.classList.toggle('standard-mode', theme === 'standard');
  document.body.classList.toggle('animated-mode', theme !== 'standard');
  document.body.classList.toggle('accessibility-mode', settings.vision === 'high');
  document.body.classList.toggle('large-text', settings.font === 'large' || settings.font === 'xlarge');
  document.body.classList.toggle('extra-large-text', settings.font === 'xlarge');
  document.body.classList.toggle('compact-mode', settings.density === 'compact');
}
function openTeacherPortal() {
  showModal('Вход в кабинет учителя', `<form id="teacherLoginForm" class="auth-form"><p>Войди под личной учётной записью, выданной администрацией школы.</p><label>Логин<input id="teacherLogin" name="username" autocomplete="username" required></label><label>Пароль<input id="teacherPassword" name="password" type="password" autocomplete="current-password" required></label><div class="button-row"><button class="primary-button" type="submit" id="teacherLoginSubmit">Войти</button></div><p class="auth-status settings-hint" id="teacherLoginStatus" role="status">Вход проверяется сервером; учётную запись выдаёт администрация школы.</p></form>`);
  $('#teacherLoginForm').onsubmit = async event => {
    event.preventDefault();
    const status = $('#teacherLoginStatus');
    const button = $('#teacherLoginSubmit');
    button.disabled = true;
    status.textContent = 'Проверяем учётную запись…';
    try {
      const session = await window.School221API.login($('#teacherLogin').value.trim(), $('#teacherPassword').value, readApiSettings());
      if (session.role !== 'teacher') { window.School221API.logout(); throw new Error('Эта учётная запись не имеет роли учителя.'); }
      openTeacherRequestForm(session);
    } catch (error) {
      status.textContent = error.message;
      button.disabled = false;
    }
  };
}

function openTeacherRequestForm(session) {
  const account = session?.user || {};
  const surname = String(account.teacherSurname || account.surname || account.username || "").trim();
  const teacher = teacherBySurname(surname) || { surname, displayName: account.displayName || account.name || surname };
  const weekdayChecks = days.map((day,index) => `<label class="period-check weekday-choice" title="Добавить ${day.toLocaleLowerCase('ru')} в заявку"><input type="checkbox" value="${index}" name="absenceDay"><span>${['Пн','Вт','Ср','Чт','Пт'][index]} · ${day}</span></label>`).join('');
  const reasons = ['Заболевание','Плохое самочувствие','Семейные обстоятельства','Важное личное дело / приём','Командировка','Участие в мероприятии','Другая причина'];
  showModal('Кабинет учителя', `<div class="teacher-account-label"><span>Вы вошли как</span><strong>${escapeHtml(account.displayName || account.name || surname)}</strong></div><div class="form-grid teacher-request-form"><label>Неделя отсутствия<input id="teacherRequestWeek" type="date" value="${escapeHtml(selectedDate)}" required><small class="field-hint">Выбери любую дату нужной недели — ниже появятся её учебные дни.</small></label></div><div class="teacher-periods"><b>В какие дни тебя не будет?</b><div class="period-checks weekday-checks">${weekdayChecks}</div></div><div id="teacherDaySlots" class="teacher-day-slots"><p class="settings-hint">Сначала выбери один или несколько дней недели.</p></div><label class="teacher-reason">Причина отсутствия<select id="teacherRequestReason"><option value="">Выбери быстрый ответ</option>${reasons.map(reason=>`<option value="${escapeHtml(reason)}">${escapeHtml(reason)}</option>`).join('')}</select><small class="field-hint">Подробности можно не указывать, если это личная информация.</small></label><label class="teacher-reason teacher-reason-extra">Комментарий для администрации (необязательно)<textarea id="teacherRequestDetails" rows="2" placeholder="Дополнительная информация, если нужна"></textarea></label><div class="button-row"><button class="primary-button" id="sendTeacherRequest" type="button" title="Отправить выбранные дни и уроки администрации">Отправить заявку администрации</button></div><div id="teacherRequestStatus" class="settings-hint" role="status"></div>`);
  const weekInput = $('#teacherRequestWeek');
  const slotsRoot = $('#teacherDaySlots');
  const selectedWeekdays = () => [...document.querySelectorAll('input[name="absenceDay"]:checked')].map(input => Number(input.value));
  function weekDates() {
    const picked = new Date(`${weekInput.value || selectedDate}T12:00:00`);
    picked.setDate(picked.getDate() - ((picked.getDay() + 6) % 7));
    return days.map((day,index) => { const date = new Date(picked); date.setDate(picked.getDate() + index); return {day,index,date:dateToISO(date)}; });
  }
  function drawTeacherDaySlots() {
    const chosen = new Set(selectedWeekdays());
    const weekdayDates = weekDates();
    if (!chosen.size) { slotsRoot.innerHTML = '<p class="settings-hint">Выбери дни недели — для каждого можно отметить отдельные уроки или сразу весь день.</p>'; return; }
    slotsRoot.innerHTML = weekdayDates.filter(item => chosen.has(item.index)).map(item => `<section class="teacher-day-card" data-teacher-day="${item.index}" data-date="${item.date}"><div class="teacher-day-card-head"><b>${item.day} · ${new Date(`${item.date}T12:00:00`).toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}</b><button type="button" class="secondary-button select-all-lessons" data-day="${item.index}" title="Отметить все семь уроков в этот день">Выбрать все уроки</button></div><label class="period-check teacher-all-day"><input type="checkbox" class="teacher-all-day-check" data-day="${item.index}"><span>Не приду весь день</span></label><div class="period-checks">${Array.from({length:7},(_,i)=>`<label class="period-check"><input type="checkbox" name="absenceLesson-${item.index}" value="${i+1}" data-day="${item.index}" title="Не приду на ${i+1}-й урок"><span>${i+1}-й урок</span></label>`).join('')}</div></section>`).join('');
    slotsRoot.querySelectorAll('.select-all-lessons').forEach(button => button.onclick = () => {
      const dayIndex = Number(button.dataset.day);
      const checks = slotsRoot.querySelectorAll(`input[name="absenceLesson-${dayIndex}"]`);
      const allChecked = [...checks].every(input => input.checked);
      checks.forEach(input => input.checked = !allChecked);
      const allDay = slotsRoot.querySelector(`.teacher-all-day-check[data-day="${dayIndex}"]`);
      if (allDay) allDay.checked = !allChecked;
    });
    slotsRoot.querySelectorAll('.teacher-all-day-check').forEach(input => input.onchange = () => {
      const dayIndex = Number(input.dataset.day);
      slotsRoot.querySelectorAll(`input[name="absenceLesson-${dayIndex}"]`).forEach(box => box.checked = input.checked);
    });
    slotsRoot.querySelectorAll(`input[name^="absenceLesson-"]`).forEach(input => input.onchange = () => {
      const dayIndex = Number(input.dataset.day);
      const all = [...slotsRoot.querySelectorAll(`input[name="absenceLesson-${dayIndex}"]`)].every(box=>box.checked);
      const allDay = slotsRoot.querySelector(`.teacher-all-day-check[data-day="${dayIndex}"]`);
      if (allDay) allDay.checked = all;
    });
  }
  document.querySelectorAll('input[name="absenceDay"]').forEach(input => input.onchange = drawTeacherDaySlots);
  weekInput.onchange = drawTeacherDaySlots;
  drawTeacherDaySlots();
  $('#sendTeacherRequest').onclick = async () => {
    const reasonChoice = $('#teacherRequestReason').value;
    const details = $('#teacherRequestDetails').value.trim();
    const reason = [reasonChoice, details].filter(Boolean).join(' — ');
    const chosenDays = selectedWeekdays();
    if (!chosenDays.length || !reasonChoice) { $('#teacherRequestStatus').textContent = 'Выбери хотя бы один день и быстрый ответ о причине.'; return; }
    const requests = [];
    const batchId = `abs-batch-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
    for (const dayIndex of chosenDays) {
      const date = weekDates()[dayIndex].date;
      const lessonNumbers = [...slotsRoot.querySelectorAll(`input[name="absenceLesson-${dayIndex}"]:checked`)].map(el=>Number(el.value)).sort((a,b)=>a-b);
      const allDay = !!slotsRoot.querySelector(`.teacher-all-day-check[data-day="${dayIndex}"]`)?.checked || lessonNumbers.length === 7;
      if (!allDay && lessonNumbers.length === 0) { $('#teacherRequestStatus').textContent = `Для ${days[dayIndex].toLocaleLowerCase('ru')} выбери уроки или отметь «Не приду весь день».`; return; }
      requests.push({ id:`abs-${Date.now()}-${dayIndex}-${Math.random().toString(36).slice(2,7)}`, batchId, teacherSurname:surname, teacherName:teacher.displayName, date, allDay, lessonNumbers:allDay ? [] : lessonNumbers, reason, reasonCategory:reasonChoice, status:'new', submittedAt:new Date().toISOString() });
    }
    try {
      await window.School221API.submitAbsenceRequests(requests, readApiSettings());
      $('#teacherRequestStatus').textContent = `Заявка отправлена администрации: дней — ${requests.length}.`;
      $('#teacherRequestDetails').value = '';
      document.querySelectorAll('input[name="absenceDay"]').forEach(input=>input.checked=false);
      drawTeacherDaySlots();
      toast('Заявка отправлена администрации');
    } catch (error) {
      $('#teacherRequestStatus').textContent = `Не удалось отправить заявку: ${error.message}`;
    }
  };
}

function openAdminLogin() {
  showModal('Вход администратора', `<form id="adminLoginForm" class="auth-form"><p>Введи персональные данные администратора расписания.</p><label>Логин<input id="adminLogin" name="username" autocomplete="username" required></label><label>Пароль<input id="adminPassword" name="password" type="password" autocomplete="current-password" required></label><div class="button-row"><button class="primary-button" id="adminLoginSubmit" type="submit">Войти в панель</button></div><p class="auth-status settings-hint" id="adminLoginStatus" role="status">Учётные данные создаются и хранятся на сервере. В открытых файлах сайта паролей нет.</p></form>`);
  $('#adminLoginForm').onsubmit = async event => {
    event.preventDefault();
    const status = $('#adminLoginStatus');
    const button = $('#adminLoginSubmit');
    button.disabled = true;
    status.textContent = 'Проверяем учётную запись…';
    try {
      const session = await window.School221API.login($('#adminLogin').value.trim(), $('#adminPassword').value, readApiSettings());
      if (!['admin', 'administrator'].includes(session.role)) { window.School221API.logout(); throw new Error('Эта учётная запись не имеет прав администратора.'); }
      openAdmin(session);
    } catch (error) {
      status.textContent = error.message;
      button.disabled = false;
    }
  };
}
function openAdmin() {
  showModal('Управление расписанием', `<div class="admin-screen-head"><button class="secondary-button" id="adminBack">← Назад</button><div class="admin-screen-brand"><img class="brand-image" src="assets/logo-221.png" alt="Логотип 221"><span>Панель администратора</span></div><span class="class-chip">ДОСТУП АДМИНИСТРАТОРА</span></div><div class="admin-bar"><div><b>Редактор расписания</b><small>Основное расписание и изменения по выбранным датам</small></div><span class="class-chip">ШКОЛА №221</span></div><div class="admin-selects form-grid"><label>Класс<select id="editClass"></select></label><label>День недели<select id="editDay">${days.map(day => `<option>${day}</option>`).join('')}</select></label></div><div class="editor-tools"><button class="secondary-button" id="copyPrevious">⟵ Скопировать предыдущий день</button><button class="secondary-button" id="clearDay">Очистить этот день</button></div><div class="editor-tip">Можно вручную исправить предмет, кабинет и учителя. Перетаскивай строки мышью или меняй порядок стрелками. Для быстрого импорта вставь три столбца из Excel: предмет, кабинет, учитель. Перед публикацией сайт предупредит о совпадениях кабинета или нового назначения учителя.</div><div class="editor-columns" aria-hidden="true"><span>№</span><span class="drag-col">ПЕРЕТАЩИТЬ</span><span>ПРЕДМЕТ</span><span>КАБИНЕТ</span><span>УЧИТЕЛЬ</span><span></span><span></span><span></span></div><div class="editor-list" id="editorList"></div><details class="quick-fill"><summary>Быстро вставить список из Excel или таблицы</summary><p>Скопируй до трёх колонок: предмет, кабинет, учитель. Если третьей колонки нет, уже известный учитель сохранится, когда предмет не изменился.</p><textarea id="bulkLessons" rows="6" placeholder="Алгебра&#9;309&#9;Логинова Н.Ю.&#10;Русский язык&#9;205&#9;Бочкова&#10;Физика&#9;303&#9;Ермолаева"></textarea><div class="button-row"><button class="secondary-button" id="applyBulk">Заполнить строки из списка</button></div></details><div class="ai-admin-controls"><label class="ai-all-classes"><input type="checkbox" id="aiAllClasses" checked><span><b>Создать сразу изменения для всех классов</b><small>ИИ проверит все 17 классов, занятость преподавателей и пересечения кабинетов.</small></span></label><label class="ai-instructions-label">Задача для ИИ (необязательно)<textarea id="aiInstructions" rows="2" placeholder="Например: предложи замены на 8 декабря, не меняя состав групп"></textarea></label></div><div class="button-row admin-actions"><button class="secondary-button" id="addLesson">＋ Добавить строку</button><button class="primary-button" id="saveDraft">Сохранить черновик</button><button class="primary-button" id="publishSchedule">Опубликовать</button><button class="secondary-button" id="createWithAI" type="button" title="Сформировать проект изменений с помощью ИИ; публикация только после проверки администратора">✦ Предложить изменения с ИИ</button></div><section class="change-manager"><h3>Быстрые изменения на дату</h3><p class="change-intro">Например: учитель заболел — выбери класс и дату, затем нажми «Класс приходит ко 2-му уроку». Изменение сразу появится в расписании этого дня.</p><div class="form-grid change-form"><label>Класс<select id="changeClass"></select></label><label>Дата<input id="changeDate" type="date" required></label><label>Что изменить<select id="changeType"><option value="late_start">Класс приходит ко 2-му уроку</option><option value="cancel_lesson">Отменить один урок</option><option value="move_lesson">Перенести урок на другое время</option><option value="room_change">Изменить кабинет</option><option value="subject_change">Заменить предмет</option><option value="substitute_teacher">Назначить другого учителя</option><option value="teacher_pending">Замена нужна, учитель пока не назначен</option></select></label></div><div class="form-grid change-fields" id="changeFields"></div><label class="change-reason-label">Причина или пояснение (необязательно)<textarea id="changeReason" rows="2" placeholder="Например: учитель истории заболел, замены нет"></textarea></label><div class="button-row change-add-row"><button class="primary-button" id="addChange">＋ Добавить изменение</button></div><div class="change-list-wrap"><h4>Запланированные изменения</h4><div id="changeList"></div></div></section><section class="day-status-manager"><h3>Статус изменений для учеников</h3><p class="change-intro">После окончания уроков (ориентировочно с 14:40 до 20:00) проверь изменения на выбранную дату. Когда всё проверено и опубликовано, отметь «Изменения готовы» — у учеников загорится зелёный статус.</p><label>Дата проверки<input id="changeStatusDate" type="date" value="${escapeHtml(selectedDate)}"></label><div class="button-row"><button type="button" class="secondary-button" id="markChangesPending" title="Показать ученикам красный статус: изменения ещё не готовы">🔴 Пока не изменилось</button><button type="button" class="primary-button" id="markChangesReady" title="Показать ученикам зелёный статус: изменения проверены и опубликованы">🟢 Изменения готовы</button></div></section><h3>Управление классами и копиями</h3><div class="button-row admin-secondary-actions"><button class="secondary-button" id="addClass">＋ Добавить класс</button><button class="secondary-button" id="exportData" title="Скачать резервную копию публичного расписания, учителей и локальных настроек">Скачать все данные сайта (.json)</button><button class="secondary-button" id="exportTimetableCsv" title="Скачать большую таблицу всех классов, дней, уроков, кабинетов и учителей для Excel">Скачать большую таблицу (.csv)</button><label class="secondary-button file-button" for="importJson">Загрузить копию</label><input id="importJson" type="file" accept="application/json" hidden></div><div class="notice">В расписании 17 классов, 566 заполненных уроков и 33 педагога. Сетка занятости отделена от открытых файлов и должна использоваться только сервером после защищённого импорта. В исходнике у 11 занятий не указан кабинет, у 15 — преподаватель; эти поля не заполняются догадками.</div><section class="absence-admin-section"><h3>Заявки учителей об отсутствии</h3><p class="change-intro">Заявки из «Кабинета учителя» появляются здесь. Свободные замены подбираются по сетке занятости; занятые учителя не предлагаются.</p><div id="absenceRequestList"></div></section><h3>Последние публикации</h3><div id="historyList"></div><section class="usage-analytics"><h3>Посещаемость сайта</h3><p class="change-intro">После подключения хостинга добавим счётчик Яндекс Метрики. Там можно будет смотреть уникальных посетителей и визиты, источники переходов, типы устройств и популярные страницы. Сейчас статистика ещё не собирается.</p><a class="secondary-button" href="https://metrika.yandex.ru/" target="_blank" rel="noopener" title="Открыть личный кабинет Яндекс Метрики">Где смотреть статистику ↗</a><p class="settings-hint">Количество именно авторизованных входов учителей и администратора будем считать отдельно в серверном журнале входов после подключения авторизации. Не будем собирать имена учеников для обычной статистики посещений. Перед включением счётчика согласуем аналитику со школой и добавим уведомление о ней.</p></section>`);
  modal.classList.add('admin-fullscreen');
  const classSelect = $('#editClass');
  const daySelect = $('#editDay');
  const editor = $('#editorList');
  classSelect.innerHTML = Object.keys(state.schedules).sort((a, b) => a.localeCompare(b, 'ru')).map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  classSelect.value = activeClass;
  daySelect.value = selectedDay;

  function renumberRows() {
    [...editor.querySelectorAll('.editor-row')].forEach((row, index) => {
      row.dataset.order = String(index);
      const number = row.querySelector('.editor-lesson-number');
      number.textContent = String(index + 1);
      number.setAttribute('aria-label', `Урок ${index + 1}`);
      const up = row.querySelector('.move-up');
      const down = row.querySelector('.move-down');
      up.disabled = index === 0;
      down.disabled = index === editor.querySelectorAll('.editor-row').length - 1;
    });
  }
  function teacherSelectMarkup(selectedTeacher, className = classSelect.value, day = daySelect.value, lessonIndex = 0) {
    const selected = String(selectedTeacher || '').trim();
    const namesInCurrentClass = classPreferredTeacherSurnames(className);
    const surnameOf = value => String(value || '').toLocaleLowerCase('ru').replace(/ё/g,'е').split(/[ .]/)[0];
    const candidates = (masterData.teachers || []).filter(teacher => {
      const isCurrent = selected && (selected === teacher.displayName || selected === teacher.surname);
      if (isCurrent) return true;
      // The private occupancy matrix is intentionally not shipped to the browser.
      // Show the known roster here; the server validates availability before writes.
      return true;
    });
    const own = candidates.filter(t => namesInCurrentClass.has(surnameOf(t.surname)));
    const other = candidates.filter(t => !namesInCurrentClass.has(surnameOf(t.surname)));
    const option = (t, fallback=false) => `<option value="${escapeHtml(t.displayName)}" ${selected === t.displayName || selected === t.surname ? 'selected' : ''} title="${fallback ? 'Педагог не закреплён за этим классом; сервер проверит возможность' : 'Педагог встречается в расписании класса; сервер всё равно проверит занятость'}">${fallback ? '⚠ ' : '• '}${escapeHtml(t.displayName)}</option>`;
    let selectedCustom = selected && !candidates.some(t => selected === t.displayName || selected === t.surname);
    return `<select aria-label="Учитель" class="editor-teacher-select" title="Выбери педагога из списка. Сервер проверит его занятость и конфликты перед сохранением."><option value="">Учитель не назначен</option>${own.length ? `<optgroup label="Педагоги, указанные для этого класса">${own.map(t=>option(t)).join('')}</optgroup>` : ''}${other.length ? `<optgroup label="Другие педагоги — возможность проверит сервер">${other.map(t=>option(t,true)).join('')}</optgroup>` : ''}${selectedCustom ? `<option value="${escapeHtml(selected)}" selected>${escapeHtml(selected)} · исходное значение</option>` : ''}<option value="__custom__">Ввести имя вручную…</option></select>`;
  }
  function addEditorRow(subject = '', room = '', teacher = '') {
    const row = document.createElement('div');
    row.className = 'editor-row';
    row.draggable = true;
    row.innerHTML = `<span class="editor-lesson-number"></span><span class="drag-handle" title="Перетащить строку мышью" aria-label="Перетащить урок">⠿</span><input aria-label="Предмет" placeholder="Например, Алгебра" value="${escapeHtml(subject)}" title="Предмет этого урока"><input aria-label="Кабинет" placeholder="Например, 309" value="${escapeHtml(room)}" title="Кабинет, если он известен">${teacherSelectMarkup(teacher,classSelect.value,daySelect.value,editor.querySelectorAll('.editor-row').length)}<button class="move-row move-up" type="button" aria-label="Поднять урок" title="Переместить урок выше">↑</button><button class="move-row move-down" type="button" aria-label="Опустить урок" title="Переместить урок ниже">↓</button><button class="remove-row" type="button" aria-label="Удалить урок" title="Удалить эту строку урока">×</button>`;
    row.querySelector('.editor-teacher-select').onchange = event => {
      if (event.target.value === '__custom__') {
        const custom = prompt('Введи фамилию или имя и фамилию учителя:');
        if (custom && custom.trim()) {
          const option = document.createElement('option'); option.value = custom.trim(); option.textContent = `${custom.trim()} · вручную`; option.selected = true;
          event.target.insertBefore(option, event.target.lastElementChild);
        } else event.target.value = '';
      }
    };
    row.querySelector('.remove-row').onclick = () => { row.remove(); renumberRows(); };
    row.querySelector('.move-up').onclick = () => { if (row.previousElementSibling) editor.insertBefore(row, row.previousElementSibling); renumberRows(); };
    row.querySelector('.move-down').onclick = () => { if (row.nextElementSibling) editor.insertBefore(row.nextElementSibling, row); renumberRows(); };
    row.addEventListener('dragstart', () => { row.classList.add('dragging'); });
    row.addEventListener('dragend', () => { row.classList.remove('dragging'); renumberRows(); });
    row.addEventListener('dragover', event => {
      event.preventDefault();
      const dragging = editor.querySelector('.dragging');
      if (!dragging || dragging === row) return;
      const rect = row.getBoundingClientRect();
      editor.insertBefore(dragging, event.clientY > rect.top + rect.height / 2 ? row.nextSibling : row);
      renumberRows();
    });
    editor.append(row);
    renumberRows();
  }
  function drawEditor() {
    const current = state.schedules[classSelect.value]?.[daySelect.value] || [];
    editor.innerHTML = '';
    const rows = Math.max(7, current.length);
    for (let index = 0; index < rows; index++) {
      const [subject = '', room = '', teacher = ''] = current[index] || [];
      addEditorRow(subject, room, teacher);
    }
  }
  function collectLessons() {
    return [...editor.querySelectorAll('.editor-row')].map(row => {
      const subject = row.querySelector('input[aria-label="Предмет"]')?.value.trim() || '';
      const room = row.querySelector('input[aria-label="Кабинет"]')?.value.trim() || '';
      const teacher = row.querySelector('select[aria-label="Учитель"]')?.value.trim() || '';
      return [subject, room, teacher === '__custom__' ? '' : teacher];
    });
  }
  function roomConflicts(className, day, lessons) {
    const clashes = [];
    lessons.forEach(([, room], lessonIndex) => {
      const normalizedRoom = room.trim().toLocaleLowerCase('ru');
      if (!normalizedRoom) return;
      for (const [otherClass, week] of Object.entries(state.schedules)) {
        if (otherClass === className) continue;
        const otherLesson = week?.[day]?.[lessonIndex];
        if (otherLesson?.[1]?.trim().toLocaleLowerCase('ru') === normalizedRoom) {
          clashes.push(`${lessonIndex + 1}-й урок: кабинет ${room} также указан у класса ${otherClass}`);
        }
      }
    });
    return [...new Set(clashes)];
  }
  function teacherSurnameTokens(value) {
    return String(value || '').split(/[,;]+/).map(name => name.trim().toLocaleLowerCase('ru').replace(/ё/g, 'е').split(/[ .]/)[0]).filter(Boolean);
  }
  function teacherConflicts(className, day, lessons) {
    const clashes = [];
    const oldLessons = state.schedules?.[className]?.[day] || [];
    lessons.forEach(([, , teacherText], lessonIndex) => {
      const newTeachers = teacherSurnameTokens(teacherText);
      const oldTeachers = new Set(teacherSurnameTokens(oldLessons[lessonIndex]?.[2] || ''));
      for (const surname of newTeachers) {
        // Pre-existing shared/grouped assignments from the source workbook are retained;
        // warn only when a new edit adds this teacher to another class in the same slot.
        if (oldTeachers.has(surname)) continue;
        for (const [otherClass, week] of Object.entries(state.schedules)) {
          if (otherClass === className) continue;
          const otherLesson = week?.[day]?.[lessonIndex];
          if (teacherSurnameTokens(otherLesson?.[2] || '').includes(surname)) {
            clashes.push(`${lessonIndex + 1}-й урок: ${surname} уже ведёт занятие у класса ${otherClass}`);
          }
        }
      }
    });
    return [...new Set(clashes)];
  }
  async function commit(publish) {
    const className = classSelect.value;
    const day = daySelect.value;
    const lessons = collectLessons();
    if (publish) {
      const roomWarnings = roomConflicts(className, day, lessons);
      const teacherWarnings = teacherConflicts(className, day, lessons);
      const warnings = [...roomWarnings, ...teacherWarnings];
      if (warnings.length && !confirm(`Проверка нашла возможные пересечения:\n\n${warnings.join('\n')}\n\nПроверь данные. Сохранить публикацию несмотря на предупреждения?`)) return;
    }
    try {
      await window.School221API.saveSchedule({ className, day, lessons, publish, date: selectedDate }, readApiSettings());
    } catch (error) {
      toast(`Сервер не принял изменения: ${error.message}`);
      return;
    }
    if (!state.schedules[className]) state.schedules[className] = {};
    state.schedules[className][day] = lessons;
    if (publish) {
      state.history.unshift({ at: formatMoscowDateTime(), className, day, count: lessons.length });
      state.history = state.history.slice(0, 30);
      state.publishedAt = new Date().toISOString();
    }
    if (!saveState()) return;
    renderClasses();
    if (activeClass === className && selectedDay === day) renderLessons();
    drawHistory();
    toast(publish ? 'Изменения опубликованы на сервере' : 'Черновик сохранён на сервере');
  }
  function drawHistory() {
    const history = $('#historyList');
    history.innerHTML = state.history.length
      ? state.history.slice(0, 6).map(item => `<p class="lesson-time">${escapeHtml(item.at)} · ${escapeHtml(item.className)} · ${escapeHtml(item.day)} · ${item.count} уроков</p>`).join('')
      : '<p class="lesson-time">Публикаций пока нет.</p>';
  }

  // Date-specific timetable changes (announcements and visual overrides).
  const changeClass = $('#changeClass');
  changeClass.innerHTML = Object.keys(state.schedules).sort((a, b) => a.localeCompare(b, 'ru')).map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  changeClass.value = classSelect.value;
  $('#changeDate').value = selectedDate;
  function fieldLessonSelect(id, label) {
    return `<label>${label}<select id="${id}">${Array.from({ length: 7 }, (_, i) => `<option value="${i + 1}">${i + 1}-й урок</option>`).join('')}</select></label>`;
  }
  function drawChangeFields() {
    const type = $('#changeType').value;
    const target = $('#changeFields');
    if (type === 'late_start') {
      target.innerHTML = '<div class="notice change-hint">Первый урок будет отмечен как отменённый, а ученикам покажется сообщение «Приход ко 2-му уроку».</div>';
    } else if (type === 'cancel_lesson') {
      target.innerHTML = fieldLessonSelect('changeLessonNumber', 'Какой урок отменить?');
    } else if (type === 'move_lesson') {
      target.innerHTML = fieldLessonSelect('changeFromLesson', 'Какой урок переносим?') + fieldLessonSelect('changeToLesson', 'На какой номер перенести?');
    } else if (type === 'room_change') {
      target.innerHTML = fieldLessonSelect('changeLessonNumber', 'Для какого урока?') + '<label>Новый кабинет<input id="changeNewRoom" placeholder="Например, 305" required></label>';
    } else if (type === 'subject_change') {
      target.innerHTML = fieldLessonSelect('changeLessonNumber', 'Какой урок изменить?') + '<label>Новый предмет<input id="changeNewSubject" placeholder="Например, Обществознание" required></label><label>Новый кабинет (необязательно)<input id="changeNewRoom" placeholder="Например, 311"></label>';
    } else if (type === 'teacher_pending') {
      target.innerHTML = fieldLessonSelect('changeLessonNumber', 'Для какого урока нужна замена?') + '<div class="notice change-hint">Учитель пока не назначен. Изменение можно сохранить без фамилии. После подключения ИИ система подскажет: «Уточните возможность», если в заявках педагогов нет подтверждения.</div>';
    } else if (type === 'substitute_teacher') {
      const date = $('#changeDate').value;
      const day = date ? weekdayName(new Date(`${date}T12:00:00`)) : selectedDay;
      const n = Number($('#changeLessonNumber')?.value || 1);
      const base = state.schedules?.[changeClass.value]?.[day]?.[n-1] || [];
      const currentTeacher = base[2] || '';
      target.innerHTML = fieldLessonSelect('changeLessonNumber', 'Какой урок?') + `<label>Новый учитель<select id="changeNewTeacher" disabled><option value="">Получаем список с сервера…</option></select></label><p class="settings-hint">Кандидаты загружаются из закрытой сетки занятости. Сервер проверяет расписание всех классов, заявки и уже назначенные замены.</p>`;
      $('#changeLessonNumber').value = String(n);
      $('#changeLessonNumber').onchange = drawChangeFields;
      const teacherSelect = $('#changeNewTeacher');
      window.School221API.getTeacherAvailability({ date, lesson: n, className: changeClass.value, subject: base[0] || '', excludeTeacher: currentTeacher }, readApiSettings()).then(result => {
        const candidates = Array.isArray(result) ? result : (result?.candidates || []);
        if (!candidates.length) { teacherSelect.innerHTML = '<option value="">Нет подтверждённо свободных учителей</option>'; return; }
        const own = candidates.filter(item => item.preferredForClass);
        const other = candidates.filter(item => !item.preferredForClass);
        const option = item => `<option value="${escapeHtml(item.displayName || item.name || item.surname)}">${item.preferredForClass ? '✓ ' : '⚠ '}${escapeHtml(item.displayName || item.name || item.surname)}${item.compatible ? ' · предмет совпадает' : ''}</option>`;
        teacherSelect.innerHTML = `${own.length ? `<optgroup label="Свободные учителя этого класса">${own.map(option).join('')}</optgroup>` : ''}${other.length ? `<optgroup label="Другие свободные учителя — проверить возможность">${other.map(option).join('')}</optgroup>` : ''}`;
        teacherSelect.disabled = false;
      }).catch(error => { teacherSelect.innerHTML = `<option value="">${escapeHtml(error.message)}</option>`; });
    }
  }
  function drawChangeList() {
    const list = $('#changeList');
    const sorted = [...(state.changes || [])].sort((a, b) => a.date.localeCompare(b.date));
    const today = moscowDateISO();
    const visible = sorted.filter(change => change.date >= today);
    list.innerHTML = visible.length ? visible.map(change => `<div class="change-list-item"><div><b>${escapeHtml(change.className)} · ${escapeHtml(new Date(`${change.date}T12:00:00`).toLocaleDateString('ru-RU'))}</b><span>${escapeHtml(changePublicText(change))}</span>${change.reason ? `<small>${escapeHtml(change.reason)}</small>` : ''}</div><button type="button" class="remove-row" data-remove-change="${escapeHtml(change.id)}" aria-label="Удалить изменение">×</button></div>`).join('') : '<p class="change-empty">Пока изменений нет.</p>';
    list.querySelectorAll('[data-remove-change]').forEach(button => {
      button.onclick = async () => {
        if (!confirm('Удалить это изменение?')) return;
        button.disabled = true;
        const removed = state.changes.find(change => change.id === button.dataset.removeChange);
        try {
          await window.School221API.removeChange(button.dataset.removeChange, readApiSettings());
          state.changes = state.changes.filter(change => change.id !== button.dataset.removeChange);
          if (removed?.date && state.dayStatuses) {
            const nextStatus = state.changes.some(change => change.date === removed.date) ? 'review' : 'pending';
            await window.School221API.setDayStatus(removed.date, nextStatus, readApiSettings());
            state.dayStatuses[removed.date] = nextStatus;
          }
          saveState(); drawChangeList(); drawAbsenceRequests(); renderTabs(); renderLessons(); toast('Изменение удалено на сервере');
        } catch (error) {
          button.disabled = false;
          toast(`Не удалось удалить изменение: ${error.message}`);
        }
      };
    });
  }
  function drawAbsenceRequests() {
    const target = $('#absenceRequestList');
    if (!target) return;
    const requests = [...(state.absenceRequests || [])].sort((a,b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
    if (!requests.length) { target.innerHTML = '<p class="change-empty">Новых заявок пока нет.</p>'; return; }
    target.innerHTML = requests.map(request => {
      const dt = new Date(`${request.date}T12:00:00`);
      const day = weekdayName(dt);
      const nums = request.allDay ? 'весь день' : (request.lessonNumbers || []).map(n => `${n}-й`).join(', ') + ' урок';
      const affected = [];
      for (const [className, week] of Object.entries(state.schedules || {})) {
        (week?.[day] || []).forEach((lesson, index) => {
          const teacherText = String(lesson?.[2] || '');
          const targetSurname = String(request.teacherSurname || '').toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
          const matches = teacherText.split(/[,;]+/).some(name => {
            const base = name.trim().toLocaleLowerCase('ru').replace(/ё/g, 'е');
            return base === targetSurname || base.startsWith(`${targetSurname} `) || base.startsWith(`${targetSurname}.`);
          });
          if (matches && (request.allDay || (request.lessonNumbers || []).includes(index+1))) affected.push({className, lessonNumber:index+1, subject:lesson[0] || '', room:lesson[1] || ''});
        });
      }
      const slots = affected.length ? affected.map(slot => {
        const assigned = state.changes.find(change => change.absenceRequestId === request.id && change.className === slot.className && Number(change.lessonNumber) === slot.lessonNumber && change.type === 'substitute_teacher');
        if (assigned) return `<div class="absence-slot absence-slot-assigned"><span><b>${escapeHtml(slot.className)}</b> · №${slot.lessonNumber} · ${escapeHtml(slot.subject)}</span><strong>✓ Замена назначена: ${escapeHtml(assigned.newTeacher)}</strong></div>`;
        return `<div class="absence-slot"><span><b>${escapeHtml(slot.className)}</b> · №${slot.lessonNumber} · ${escapeHtml(slot.subject)}</span><button class="secondary-button" data-load-absence-candidates="${escapeHtml(request.id)}" data-date="${escapeHtml(request.date)}" data-class="${escapeHtml(slot.className)}" data-lesson="${slot.lessonNumber}">Подобрать свободного учителя</button><span class="absence-candidates-result" id="absenceCandidates-${escapeHtml(request.id)}-${slot.lessonNumber}-${escapeHtml(slot.className).replace(/[^a-z0-9]/gi,'')}"></span></div>`;
      }).join('') : '<p class="settings-hint">В сетке учителей не найдены назначения этого педагога на выбранные уроки. Проверь исходный файл и при необходимости добавь изменения вручную.</p>';
      const assignmentCount = affected.filter(slot => state.changes.some(change => change.absenceRequestId === request.id && change.className === slot.className && Number(change.lessonNumber) === slot.lessonNumber && change.type === 'substitute_teacher')).length;
      const statusText = affected.length && assignmentCount === affected.length ? 'все замены назначены' : assignmentCount ? `назначено замен: ${assignmentCount} из ${affected.length}` : 'ожидает решения администрации';
      return `<article class="absence-request-card"><div class="absence-request-head"><b>${escapeHtml(request.teacherName || request.teacherSurname)}</b><span>${escapeHtml(dt.toLocaleDateString('ru-RU'))} · ${escapeHtml(nums)}</span></div><p>${escapeHtml(request.reason)}</p><small>Статус: ${statusText}</small><div class="absence-slots">${slots}</div><button class="remove-row absence-remove" data-remove-absence="${escapeHtml(request.id)}">Удалить заявку</button></article>`;
    }).join('');
    target.querySelectorAll('[data-load-absence-candidates]').forEach(button => button.onclick = async () => {
      const resultBox = button.parentElement.querySelector('.absence-candidates-result');
      button.disabled = true;
      resultBox.textContent = 'Проверяем доступность…';
      try {
        const candidatesResult = await window.School221API.getTeacherAvailability({ date: button.dataset.date, lesson: Number(button.dataset.lesson), className: button.dataset.class }, readApiSettings());
        const candidates = Array.isArray(candidatesResult) ? candidatesResult : (candidatesResult?.candidates || []);
        if (!candidates.length) { resultBox.textContent = 'Свободных кандидатов нет.'; return; }
        resultBox.innerHTML = `<select class="absence-candidate-select">${candidates.map(candidate => `<option value="${escapeHtml(candidate.displayName || candidate.name || candidate.surname)}">${escapeHtml(candidate.displayName || candidate.name || candidate.surname)}</option>`).join('')}</select><button class="secondary-button" type="button">Назначить</button>`;
        const select = resultBox.querySelector('select');
        const assign = resultBox.querySelector('button');
        assign.onclick = async () => {
          assign.disabled = true;
          try {
            await window.School221API.resolveAbsenceRequest(button.dataset.loadAbsenceCandidates, { className: button.dataset.class, lessonNumber: Number(button.dataset.lesson), newTeacher: select.value }, readApiSettings());
            toast(`Предложенная замена сохранена: ${select.value}`);
            const [refreshed, scheduleProjection] = await Promise.all([
              window.School221API.getAbsenceRequests(readApiSettings()),
              window.School221API.getSchedule(readApiSettings())
            ]);
            state.absenceRequests = Array.isArray(refreshed) ? refreshed : (refreshed?.requests || []);
            if (Array.isArray(scheduleProjection?.changes)) state.changes = scheduleProjection.changes;
            if (scheduleProjection?.dayStatuses && typeof scheduleProjection.dayStatuses === 'object') state.dayStatuses = scheduleProjection.dayStatuses;
            saveState();
            drawChangeList();
            drawAbsenceRequests();
            renderTabs();
            renderLessons();
          } catch (error) { assign.disabled = false; toast(`Не удалось назначить замену: ${error.message}`); }
        };
      } catch (error) { resultBox.textContent = error.message; }
      finally { button.disabled = false; }
    });
    target.querySelectorAll('[data-remove-absence]').forEach(button => button.onclick = async () => {
      if (!confirm('Удалить заявку учителя?')) return;
      button.disabled = true;
      try {
        await window.School221API.removeAbsenceRequest(button.dataset.removeAbsence, readApiSettings());
        const [refreshed, adminChanges] = await Promise.all([
          window.School221API.getAbsenceRequests(readApiSettings()),
          window.School221API.getAdminChanges(readApiSettings())
        ]);
        state.absenceRequests = Array.isArray(refreshed) ? refreshed : (refreshed?.requests || []);
        state.changes = Array.isArray(adminChanges) ? adminChanges : (adminChanges?.changes || state.changes);
        drawChangeList();
        drawAbsenceRequests();
        toast('Заявка удалена на сервере');
      } catch (error) {
        button.disabled = false;
        toast(`Не удалось удалить заявку: ${error.message}`);
      }
    });
  }
  drawAbsenceRequests();
  $('#changeType').onchange = drawChangeFields;
  $('#changeDate').onchange = drawChangeFields;
  $('#changeClass').onchange = drawChangeFields;
  drawChangeFields();
  drawChangeList();
  $('#addChange').onclick = async () => {
    const type = $('#changeType').value;
    const date = $('#changeDate').value;
    const className = changeClass.value;
    if (!date || !className) { toast('Выбери дату и класс'); return; }
    const changeDateObject = new Date(`${date}T12:00:00`);
    if (changeDateObject.getDay() === 0 || changeDateObject.getDay() === 6) { toast('Изменения расписания можно создавать только на учебные дни — с понедельника по пятницу'); return; }
    const change = { id: `chg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, date, className, type, reason: $('#changeReason').value.trim(), createdAt: new Date().toISOString() };
    const changeWeekday = weekdayName(new Date(`${date}T12:00:00`));
    const availableLessons = state.schedules[className]?.[changeWeekday] || [];
    if (type === 'cancel_lesson' || type === 'room_change' || type === 'subject_change' || type === 'substitute_teacher' || type === 'teacher_pending') {
      change.lessonNumber = Number($('#changeLessonNumber').value);
      if (change.lessonNumber < 1 || change.lessonNumber > availableLessons.length) { toast(`В расписании ${className} на ${changeWeekday.toLocaleLowerCase('ru')} нет ${change.lessonNumber}-го урока. Сначала заполни основное расписание.`); return; }
    }
    if (type === 'move_lesson') {
      change.fromLesson = Number($('#changeFromLesson').value);
      change.toLesson = Number($('#changeToLesson').value);
      if (change.fromLesson === change.toLesson) { toast('Выбери разные номера уроков'); return; }
      if (change.fromLesson > availableLessons.length || change.toLesson > availableLessons.length) { toast(`В расписании ${className} на ${changeWeekday.toLocaleLowerCase('ru')} только ${availableLessons.length} уроков. Сначала заполни расписание.`); return; }
    }
    if (type === 'room_change' || type === 'subject_change') change.newRoom = $('#changeNewRoom').value.trim();
    if (type === 'subject_change') change.newSubject = $('#changeNewSubject').value.trim();
    if (type === 'substitute_teacher') change.newTeacher = $('#changeNewTeacher')?.value || '';
    if (type === 'teacher_pending') change.teacherStatus = 'needs_confirmation';
    if (type === 'room_change' && !change.newRoom) { toast('Укажи новый кабинет'); return; }
    if (type === 'subject_change' && !change.newSubject) { toast('Укажи новый предмет'); return; }
    if (type === 'substitute_teacher' && !change.newTeacher) { toast('Нет свободного учителя для этого времени. Выбери вариант «Замена нужна, учитель пока не назначен».'); return; }
    if (type === 'substitute_teacher') {
      const alreadyAssigned = state.changes.some(item => item.date === date && item.type === 'substitute_teacher' && Number(item.lessonNumber) === change.lessonNumber && String(item.newTeacher).toLocaleLowerCase('ru') === change.newTeacher.toLocaleLowerCase('ru'));
      if (alreadyAssigned) { toast('Этот учитель уже назначен на другой класс в этот урок. Выбери другого.'); return; }
      // The server revalidates teacher availability and conflicts when the change is saved.
    }
    const duplicate = state.changes.some(item => item.date === date && item.className === className && item.type === type && (type === 'late_start' || (item.lessonNumber && item.lessonNumber === change.lessonNumber)));
    if (duplicate) { toast('Похожее изменение для этого класса и даты уже добавлено'); return; }
    try { await window.School221API.addChange(change, readApiSettings()); } catch (error) { toast(`Не удалось сохранить изменение: ${error.message}`); return; }
    state.changes.push(change);
    if (!state.dayStatuses) state.dayStatuses = {};
    state.dayStatuses[date] = 'review';
    if (!saveState()) { state.changes.pop(); return; }
    drawChangeList();
    renderTabs();
    if (className === activeClass && date === selectedDate) renderLessons();
    $('#changeReason').value = '';
    toast('Изменение добавлено в расписание');
  };

  $('#changeStatusDate').value = selectedDate;
  $('#markChangesPending').onclick = () => {
    const date = $('#changeStatusDate').value;
    if (!date) { toast('Сначала выбери дату'); return; }
    window.School221API.setDayStatus(date, 'pending', readApiSettings()).then(() => { state.dayStatuses[date] = 'pending'; saveState(); renderTabs(); if (date === selectedDate) renderLessons(); toast('Статус обновлён'); }).catch(error => toast(`Не удалось изменить статус: ${error.message}`)); return;
    if (date === selectedDate) renderLessons();
    toast('Для учеников показан статус «Пока не изменилось»');
  };
  $('#markChangesReady').onclick = () => {
    const date = $('#changeStatusDate').value;
    if (!date) { toast('Сначала выбери дату'); return; }
    window.School221API.setDayStatus(date, 'ready', readApiSettings()).then(() => { state.dayStatuses[date] = 'ready'; saveState(); renderTabs(); if (date === selectedDate) renderLessons(); toast('Изменения отмечены готовыми'); }).catch(error => toast(`Не удалось изменить статус: ${error.message}`)); return;
    if (date === selectedDate) renderLessons();
    toast('Для учеников показан статус «Изменения готовы»');
  };
  $('#adminBack').onclick = closeModal;
  classSelect.onchange = drawEditor;
  daySelect.onchange = drawEditor;
  $('#addLesson').onclick = () => {
    if (editor.querySelectorAll('.editor-row').length >= 12) { toast('Для одного дня уже добавлено достаточно строк'); return; }
    addEditorRow();
  };
  $('#copyPrevious').onclick = () => {
    const index = days.indexOf(daySelect.value);
    if (index <= 0) { toast('Для понедельника нет предыдущего учебного дня'); return; }
    const previous = state.schedules[classSelect.value]?.[days[index - 1]] || [];
    if (!previous.length) { toast('В предыдущем дне пока нет уроков'); return; }
    editor.innerHTML = '';
    for (let i = 0; i < Math.max(7, previous.length); i++) {
      const [subject = '', room = '', teacher = ''] = previous[i] || [];
      addEditorRow(subject, room, teacher);
    }
    toast(`Скопирован ${days[index - 1].toLocaleLowerCase('ru')}. Проверь предметы и кабинеты.`);
  };
  $('#clearDay').onclick = () => {
    if (!confirm('Очистить все предметы и кабинеты этого дня?')) return;
    editor.innerHTML = '';
    for (let i = 0; i < 7; i++) addEditorRow();
  };
  $('#applyBulk').onclick = () => {
    const text = $('#bulkLessons').value.trim();
    if (!text) { toast('Сначала вставь строки из таблицы'); return; }
    const parsed = text.split(/\r?\n/).map(line => {
      const columns = line.split('\t');
      if (columns.length > 1) return [columns[0].trim(), columns[1]?.trim() || '', columns.slice(2).join(' ').trim()];
      const pair = line.split(/\s*\|\s*/);
      return [pair[0].trim(), pair[1]?.trim() || '', pair.slice(2).join(' ').trim()];
    }).filter(row => row[0]);
    if (!parsed.length) { toast('Не нашёл названия уроков в списке'); return; }
    const previous = state.schedules[classSelect.value]?.[daySelect.value] || [];
    editor.innerHTML = '';
    for (let i = 0; i < Math.max(7, parsed.length); i++) {
      const [subject = '', room = '', pastedTeacher = ''] = parsed[i] || [];
      const existing = previous[i] || [];
      const teacher = pastedTeacher || (subject === (existing[0] || '') ? (existing[2] || '') : '');
      addEditorRow(subject, room, teacher);
    }
    toast(`Загружено строк: ${parsed.length}. Проверь список перед сохранением.`);
  };
  $('#saveDraft').onclick = () => commit(false);
  $('#publishSchedule').onclick = () => commit(true);
  $('#addClass').onclick = async () => {
    const name = prompt('Название класса, например 8А:');
    if (!name) return;
    const cleanName = name.trim();
    if (!cleanName) return;
    if (state.schedules[cleanName]) { toast('Такой класс уже есть'); return; }
    try { await window.School221API.createClass({ name: cleanName, days }, readApiSettings()); }
    catch (error) { toast(`Не удалось добавить класс на сервере: ${error.message}`); return; }
    state.schedules[cleanName] = Object.fromEntries(days.map(day => [day, []]));
    saveState();
    activeClass = cleanName;
    renderClasses();
    classSelect.innerHTML = Object.keys(state.schedules).sort((a, b) => a.localeCompare(b, 'ru')).map(item => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join('');
    classSelect.value = cleanName;
    if ($('#changeClass')) {
      const option = document.createElement('option');
      option.value = cleanName;
      option.textContent = cleanName;
      $('#changeClass').append(option);
      $('#changeClass').value = cleanName;
    }
    drawEditor();
    toast('Класс добавлен. Заполни его расписание.');
  };
  $('#exportData').onclick = () => {
    const safeMasterData = { ...masterData, teachers: (masterData.teachers || []).map(({ busy, busyClasses, ...teacher }) => teacher) };
    const safeState = { ...state, absenceRequests: [], changes: (state.changes || []).map(({ reason, notes, ...change }) => change), substitutions: (state.substitutions || []).map(({ reason, notes, ...item }) => item) };
    const archive = { app: 'SchoolSchedule221', schemaVersion: 3, exportedAt: new Date().toISOString(), source: masterData.sourceFiles || {}, masterData: safeMasterData, state: safeState, note: 'Резервная копия публичного расписания и локальных настроек. Сетка занятости, заявки с причинами, учётные записи и ключи API не экспортируются.' };
    downloadBlob(new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json;charset=utf-8' }), 'school221-full-data-backup.json');
  };
  $('#exportTimetableCsv').onclick = () => {
    const quote = value => `"${String(value ?? '').replace(/"/g,'""')}"`;
    const rows = [['Класс','День недели','Номер урока','Начало','Окончание','Предмет','Кабинет','Учитель','Учитель указан в источнике']];
    for (const className of Object.keys(state.schedules).sort((a,b)=>a.localeCompare(b,'ru'))) {
      for (const day of days) {
        const lessons = state.schedules[className]?.[day] || [];
        for (let index=0; index<Math.max(7,lessons.length); index++) {
          const lesson = lessons[index] || [];
          const teacher = String(lesson[2] || '').trim();
          rows.push([className,day,index+1,bells[index]?.[0] || '',bells[index]?.[1] || '',lesson[0] || '',lesson[1] || '',teacher,teacher ? 'Да' : 'Нет']);
        }
      }
    }
    const csv = '\ufeffsep=;\r\n' + rows.map(row=>row.map(quote).join(';')).join('\r\n');
    downloadBlob(new Blob([csv],{type:'text/csv;charset=utf-8'}),'school221-all-classes-timetable.csv');
  };
  $('#importJson').onchange = event => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result);
        const importedState = imported.state || imported;
        if (!importedState.schedules || typeof importedState.schedules !== 'object') throw new Error('invalid backup');
        if (imported.masterData && Array.isArray(imported.masterData.teachers)) {
          const safeImportedMasterData = { ...imported.masterData, teachers: imported.masterData.teachers.map(({ busy, busyClasses, ...teacher }) => teacher) };
          Object.keys(masterData).forEach(key => delete masterData[key]);
          Object.assign(masterData, safeImportedMasterData);
        }
        state = { ...importedState, absenceRequests: [] };
        if (!state.dayStatuses || typeof state.dayStatuses !== 'object') state.dayStatuses = {};
        if (!Array.isArray(state.changes)) state.changes = [];
        if (!saveState()) return;
        if (!state.schedules[classSelect.value]) classSelect.value = Object.keys(state.schedules)[0] || '9Б(и)';
        classSelect.innerHTML = Object.keys(state.schedules).sort((a, b) => a.localeCompare(b, 'ru')).map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
        renderClasses();
        drawEditor();
        drawHistory();
        toast('Резервная копия загружена на это устройство');
      } catch { toast('Не удалось прочитать резервную копию'); }
      event.target.value = '';
    };
    reader.readAsText(file);
  };
  drawEditor();
  drawHistory();
  Promise.all([
    window.School221API.getAbsenceRequests(readApiSettings()),
    window.School221API.getAdminChanges(readApiSettings())
  ]).then(([requests, adminChanges]) => {
    state.absenceRequests = Array.isArray(requests) ? requests : (requests?.requests || []);
    state.changes = Array.isArray(adminChanges) ? adminChanges : (adminChanges?.changes || state.changes);
    drawChangeList();
    drawAbsenceRequests();
  }).catch(error => console.warn('Не удалось загрузить административные данные:', error.message));
  $('#createWithAI').onclick = async () => {
    const button = $('#createWithAI');
    const date = $('#changeDate').value || selectedDate;
    const scope = $('#aiAllClasses').checked ? 'all_classes' : 'selected_class';
    button.disabled = true;
    try {
      const proposal = await window.School221API.createAIProposal({
        date,
        scope,
        className: scope === 'selected_class' ? $('#changeClass').value : null,
        instructions: $('#aiInstructions').value.trim(),
        includeTeacherAvailability: true,
        includeMasterTimetable: true,
        publishAutomatically: false
      }, readApiSettings());
      const proposalId = proposal.id || proposal.proposalId;
      const summary = escapeHtml(proposal.summary || 'ИИ подготовил предложения. Проверь каждую строку перед применением.');
      const changes = Array.isArray(proposal.changes) ? proposal.changes : [];
      const rows = changes.map(item => `<li><b>${escapeHtml(item.className || '')}</b> · ${escapeHtml(item.date || date)} · №${escapeHtml(item.lessonNumber ?? '')}: ${escapeHtml(item.subject || item.type || 'Изменение')} — ${escapeHtml(item.newTeacher || item.newRoom || item.newSubject || item.note || '')}</li>`).join('');
      showModal('Предложения ИИ', `<p>${summary}</p><p class="settings-hint">Ничего не опубликовано. ИИ должен учитывать только подтверждённую занятость и данные расписания; все предложения требуют проверки администратора.</p>${rows ? `<ol class="ai-proposal-list">${rows}</ol>` : '<p>Сервер вернул сводку без списка изменений.</p>'}<div class="button-row"><button class="primary-button" id="approveAIProposal" ${proposalId ? '' : 'disabled'}>Сохранить предложения как черновик</button></div>`);
      modal.classList.remove('admin-fullscreen');
      if (proposalId) $('#approveAIProposal').onclick = async () => {
        const accept = $('#approveAIProposal'); accept.disabled = true;
        try { await window.School221API.approveAIProposal(proposalId, readApiSettings()); closeModal(); toast('Предложения сохранены как черновик. Проверь и опубликуй вручную.'); }
        catch (error) { accept.disabled = false; toast(`Не удалось сохранить предложения: ${error.message}`); }
      };
    } catch (error) {
      toast(`ИИ пока недоступен: ${error.message}`);
    } finally { button.disabled = false; }
  };
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function showFirstVisitGreeting() {
  const overlay = $('#welcomeOverlay');
  if (!overlay) return;
  try { if (localStorage.getItem('school221_welcome_seen_v1') === '1') return; } catch (_) {}
  try { localStorage.setItem('school221_welcome_seen_v1', '1'); } catch (_) {}
  overlay.hidden = false;
  document.body.classList.add('welcome-active');
  requestAnimationFrame(() => overlay.classList.add('is-visible'));
  window.setTimeout(() => {
    overlay.classList.remove('is-visible');
    window.setTimeout(() => {
      overlay.hidden = true;
      document.body.classList.remove('welcome-active');
    }, 650);
  }, 2100);
}

function syncMoscowClock() {
  const clock = $('#moscowClock');
  if (clock) {
    const time = new Intl.DateTimeFormat('ru-RU', { timeZone: MOSCOW_TZ, hour: '2-digit', minute: '2-digit' }).format(new Date());
    const date = new Intl.DateTimeFormat('ru-RU', { timeZone: MOSCOW_TZ, day: 'numeric', month: 'long' }).format(new Date());
    clock.textContent = `Школа №221 · ${date} · ${time} МСК`;
  }
  const today = moscowDateISO();
  if (today !== lastMoscowToday) {
    lastMoscowToday = today;
    if (!dateManuallySelected) {
      const nextDate = dateToISO(nextSchoolDate(moscowCalendarDate()));
      if (selectedDate !== nextDate) {
        const previousDate = selectedDate;
        selectedDate = nextDate;
        selectedDay = weekdayName(new Date(`${selectedDate}T12:00:00`));
        $('#scheduleDate').value = selectedDate;
        animateScheduleChange(previousDate, selectedDate);
        renderTabs();
        renderLessons();
      }
    }
  }
}

function startSiteIntro() {
  const splash = $('#siteSplash');
  if (!splash) return;

  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const shouldSkip = document.documentElement.classList.contains('skip-intro-motion')
    || document.body.classList.contains('standard-mode')
    || document.body.classList.contains('accessibility-mode')
    || reduceMotion;

  if (shouldSkip) {
    splash.remove();
    window.setTimeout(showFirstVisitGreeting, 120);
    return;
  }

  document.body.classList.add('splash-active');
  // Start the sequence once the local logo is decoded; this is independent of
  // the browser's network/load progress indicator and does not wait for `window.load`.
  const logo = splash.querySelector('.splash-logo');
  const begin = () => {
    if (!splash.isConnected || splash.classList.contains('is-playing')) return;
    splash.classList.add('is-playing');

    const duration = 4700;
    const startedAt = performance.now();
    const fill = $('#splashProgressFill');
    const value = $('#splashProgressValue');
    const updateProgress = (now) => {
      const ratio = Math.min(1, (now - startedAt) / duration);
      const percent = Math.round(ratio * 100);
      if (fill) fill.style.width = `${percent}%`;
      if (value) value.textContent = String(percent).padStart(2, '0');
      if (ratio < 1) requestAnimationFrame(updateProgress);
    };
    requestAnimationFrame(updateProgress);

    window.setTimeout(() => {
      if (!splash.isConnected) return;
      if (value) value.textContent = '100';
      if (fill) fill.style.width = '100%';
      document.body.classList.add('site-entered');
      splash.classList.add('is-leaving');
      window.setTimeout(() => {
        splash.remove();
        document.body.classList.remove('splash-active');
        showFirstVisitGreeting();
      }, 850);
    }, duration);
  };

  if (logo && typeof logo.decode === 'function') {
    logo.decode().then(begin).catch(begin);
    // Guard against a browser that never resolves decode for a local image.
    window.setTimeout(begin, 700);
  } else if (logo?.complete) {
    begin();
  } else if (logo) {
    logo.addEventListener('load', begin, { once: true });
    window.setTimeout(begin, 700);
  } else {
    begin();
  }
}

async function loadCloudScheduleIfConfigured() {
  const config = readApiSettings();
  if (!config.baseUrl) return;
  try {
    const result = await window.School221API.getSchedule(config);
    if (result?.schedules && typeof result.schedules === 'object') {
      state.schedules = result.schedules;
      state.publishedAt = result.publishedAt || null;
      if (Array.isArray(result.changes)) state.changes = result.changes;
      if (result.dayStatuses && typeof result.dayStatuses === 'object') state.dayStatuses = result.dayStatuses;
      if (Array.isArray(result.history)) state.history = result.history;
      saveState();
      renderClasses();
      renderLessons();
      toast('Расписание загружено с сервера');
    }
  } catch (error) {
    console.warn('School API is not available:', error.message);
  }
}

document.addEventListener('pointermove', event => {
  if (event.pointerType === 'touch') return;
  const target = event.target.closest('button:not(:disabled),a.primary-button,a.secondary-button,.day-tab,.lesson');
  if (!target) return;
  const rect = target.getBoundingClientRect();
  target.style.setProperty('--glow-x', `${event.clientX - rect.left}px`);
  target.style.setProperty('--glow-y', `${event.clientY - rect.top}px`);
  target.classList.add('glow-target');
}, { passive: true });
$('#menuOpen').onclick = openMenu;
$('#menuClose').onclick = closeMenu;
$('#menuBackdrop').onclick = closeMenu;
$('#modalClose').onclick = closeModal;
$('#modalBackdrop').onclick = closeModal;
document.querySelectorAll('.menu-link').forEach(button => button.onclick = () => openPanel(button.dataset.panel));
$('#classSelect').onchange = event => { activeClass = event.target.value; $('#classChip').textContent = activeClass; renderLessons(); };
$('#scheduleDate').value = selectedDate;
syncMoscowClock();
window.setInterval(syncMoscowClock, 30000);
$('#scheduleDate').addEventListener('change', event => {
  if (!event.target.value) return;
  dateManuallySelected = true;
  const previousDate = selectedDate;
  let picked = new Date(`${event.target.value}T12:00:00`);
  if (picked.getDay() === 0 || picked.getDay() === 6) {
    picked = nextSchoolDate(picked);
    toast('Для расписания выбрана ближайшая учебная дата: понедельник–пятница');
  }
  selectedDate = dateToISO(picked);
  event.target.value = selectedDate;
  selectedDay = weekdayName(picked);
  animateScheduleChange(previousDate, selectedDate);
  renderTabs();
  renderLessons();
});
document.addEventListener('keydown', event => { if (event.key === 'Escape') { closeMenu(); closeModal(); } });
renderClasses();
renderTabs();
renderLessons();
renderBells();
applySettings(readSettings());
loadCloudScheduleIfConfigured();
startSiteIntro();


// Register the PWA shell when served over HTTPS or localhost. Push delivery still needs the school API.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(error => console.warn('PWA service worker:', error)));
}
const enableNotificationsButton = $('#enableNotifications');
if (enableNotificationsButton) enableNotificationsButton.onclick = async () => {
  const status = $('#notificationStatus');
  if (!window.isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    status.textContent = 'Уведомления станут доступны после размещения сайта по HTTPS и подключения push-сервера.';
    return;
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') { status.textContent = 'Разрешение на уведомления не выдано. Его можно изменить в настройках браузера.'; return; }
    const api = readApiSettings();
    if (!api.baseUrl || !api.pushPublicKey) {
      status.textContent = 'Разрешение получено. Осталось подключить API и публичный ключ Push — после этого уведомления будут приходить даже при закрытом сайте.';
      return;
    }
    const registration = await navigator.serviceWorker.ready;
    const encodedKey = api.pushPublicKey.replace(/-/g,'+').replace(/_/g,'/');
    const paddedKey = encodedKey.padEnd(Math.ceil(encodedKey.length / 4) * 4, '=');
    const key = Uint8Array.from(atob(paddedKey), c => c.charCodeAt(0));
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const response = await fetch(`${api.baseUrl}/v1/push/subscribe`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ subscription, className: activeClass, source: 'school221-pwa' }) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    status.textContent = 'Уведомления подключены.';
  } catch (error) {
    status.textContent = `Не удалось включить уведомления: ${error.message}`;
  }
};

function applyGenericActionHints(root = document) {
  root.querySelectorAll('button:not([title])').forEach(button => {
    const label = (button.getAttribute('aria-label') || button.textContent || 'Выполнить действие').trim().replace(/\s+/g,' ');
    button.title = `Действие: ${label}`;
  });
  root.querySelectorAll('select:not([title]),input:not([title]),textarea:not([title])').forEach(input => {
    const label = input.getAttribute('aria-label') || input.closest('label')?.innerText?.trim() || input.placeholder || 'Поле формы';
    input.title = `Подсказка: ${label}`;
  });
}
const actionHintObserver = new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => { if (node.nodeType === 1) applyGenericActionHints(node); })));
actionHintObserver.observe(document.body, { childList:true, subtree:true });
applyGenericActionHints();
