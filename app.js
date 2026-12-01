const bells = [
  ["08:30","09:10"],["09:25","10:05"],["10:20","11:00"],
  ["11:15","11:55"],["12:10","12:50"],["13:10","13:50"],["14:00","14:40"]
];

const schedule = {
  "Понедельник": [
    ["Разговоры о важном","314"],
    ["Физкультура","112"],
    ["Алгебра","309"],
    ["Английский язык","313 / 314"],
    ["Русский язык","205"],
    ["Информатика","203"],
    ["СК (математика / физика)","309 / 303"]
  ],
  "Вторник": [
    ["Физика","303"],
    ["Английский язык","313 / 314"],
    ["Биология","201"],
    ["Физика","303"],
    ["Русский язык","205"],
    ["История","311"],
    ["История","311"]
  ],
  "Среда": [
    ["Труд (технология)",""],
    ["Литература",""],
    ["Биология",""],
    ["Геометрия",""],
    ["Геометрия",""],
    ["Литература",""],
    ["Обществознание",""]
  ],
  "Четверг": [
    ["Русский язык",""],
    ["Физика",""],
    ["Алгебра",""],
    ["ОБЗР",""],
    ["Алгебра",""],
    ["Химия",""],
    ["Россия — мои горизонты",""]
  ],
  "Пятница": [
    ["Английский язык",""],
    ["География",""],
    ["География",""],
    ["Химия",""],
    ["Физкультура",""],
    ["Литература",""],
    ["ВиС",""]
  ]
};

const dayNames = Object.keys(schedule);
let selectedDay = dayNames[0];

const tabs = document.querySelector("#dayTabs");
const list = document.querySelector("#lessonList");
const title = document.querySelector("#dayTitle");
const empty = document.querySelector("#emptyNote");

function renderTabs() {
  tabs.innerHTML = "";

  dayNames.forEach((day, index) => {
    const button = document.createElement("button");

    button.className =
      "day-tab" + (day === selectedDay ? " active" : "");

    button.type = "button";
    button.setAttribute(
      "aria-pressed",
      String(day === selectedDay)
    );

    button.innerHTML =
      `<small>ДЕНЬ ${index + 1}</small>${day.slice(0, 2)}`;

    button.addEventListener("click", () => {
      selectedDay = day;
      renderTabs();
      renderLessons();
    });

    tabs.append(button);
  });
}

function renderLessons() {
  title.textContent = selectedDay;
  list.innerHTML = "";

  const lessons = schedule[selectedDay] || [];

  empty.hidden = lessons.length > 0;

  lessons.forEach(([name, room], index) => {
    const item = document.createElement("article");
    item.className = "lesson";

    const roomText = room
      ? `Каб. ${room}`
      : "Кабинет уточняется";

    item.innerHTML = `
      <span class="lesson-number">${index + 1}</span>
      <div>
        <div class="lesson-name"></div>
        <div class="lesson-time">
          ${bells[index][0]} — ${bells[index][1]}
        </div>
      </div>
      <span class="room"></span>
    `;

    item.querySelector(".lesson-name").textContent = name;
    item.querySelector(".room").textContent = roomText;

    list.append(item);
  });
}

function renderBells() {
  const grid = document.querySelector("#bellGrid");

  bells.forEach(([start, end], index) => {
    const item = document.createElement("div");

    item.className = "bell";

    item.innerHTML = `
      <span>${index + 1} урок</span>
      <strong>${start} — ${end}</strong>
    `;

    grid.append(item);
  });
}

document
  .querySelector("#classSelect")
  .addEventListener("change", event => {
    document.querySelector("#classChip").textContent =
      event.target.value;
  });

renderTabs();
renderLessons();
renderBells();
