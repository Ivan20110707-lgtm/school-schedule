# Проект «Школьное расписание — школа №221»

## Локальная версия 8.0 — выполнено

- Полное основное расписание из предоставленной книги: 17 классов, 5 дней, 7 уроков, 566 заполненных занятий.
- В каждой карточке урока отображаются предмет, кабинет и преподаватель мелким текстом.
- Сохранены многопедагоговые занятия, фамилии/инициалы в том виде, в каком они записаны в источнике.
- Сетка занятости 33 педагогов перенесена для тестирования подбора замен.
- Неизвестные кабинеты и не определившиеся преподаватели явно помечены; ничего не придумано.
- Админ-редактор позволяет вручную менять предмет, кабинет и учителя; поддерживает вставку трёх столбцов из Excel, перетаскивание и стрелки.
- Датированные изменения доступны для выбранного класса и даты.
- Общая таблица изменений на дату строится по всем 17 классам в стиле PDF-примера; есть печать.
- Добавлены демонстрационная форма заявки учителя об отсутствии, список заявок в админке и локальный подбор свободных замен.
- Подбор проверяет занятость по сетке, действующие заявки и уже выданные замены в тот же слот; администрация подтверждает назначение.
- Остались темы оформления, фирменная заставка, адаптивная версия, настройки доступности, меню и ссылки предыдущих выпусков.

## Не готово для реального использования

- Нет защищённого серверного входа для учителей и администратора.
- Нет API, облачной базы, реальной синхронизации, серверной доставки заявок и паролей.
- Демо-форма позволяет выбрать имя из списка и не подтверждает личность. Она предназначена только для тестирования.
- Сетка занятости педагогов хранится в локальном JavaScript-файле. Перед публикацией её нужно перенести на сервер и предоставить только защищённой административной части. Публичный API должен отдавать ученикам только расписание.
- Неуказанные в Excel сведения должны быть подтверждены школой.
- Импорт `.xlsx` с предпросмотром/валидацией, журнал публикаций и восстановление версий должны работать серверно.

## Этапы запуска

1. **Контроль данных школой.** Подтвердить имена/инициалы учителей, 11 отсутствующих кабинетов и 15 неопределённых назначений педагога.
2. **Российский хостинг и API.** Развернуть базу данных и API, HTTPS, CORS, резервное копирование, журналирование и роли.
3. **Учётные записи учителей.** Создавать индивидуальные приглашения, первичную установку пароля и сброс. Пароли хранить только в виде стойкого хэша на сервере; причины отсутствия доступны только авторизованной администрации.
4. **Автоматизация замен.** Сервер проверяет основную сетку, заявки об отсутствии и уже назначенные замены. ИИ позже сможет только предлагать вариант, подтверждение остаётся за администратором.
5. **Виджет iOS/Android.** Подключить к тому же публичному API расписания и выдавать только ограниченный read-only ключ.

## Архитектурные правила

- Ученикам вход не нужен; чтение расписания публичное.
- Учителя и администрация входят через защищённые серверные аккаунты с разными ролями.
- Публичные файлы не должны содержать секретные пароли, административные токены или полную сетку занятости педагогов.
- Публичный ключ виджета имеет только право чтения расписания.
- ИИ не публикует изменения автоматически.
- Неизвестные данные не заполнять догадками.
- Сайт и виджет используют одну базу и одну опубликованную версию расписания.


## Version 9.0 planned UI additions

- Teacher absence requests: select several weekdays in one school week, choose specific lessons or all lessons for each selected day, and use quick reason categories plus optional details.
- Admin timetable editor: teacher selector prioritizes teachers already assigned to the selected class; other available teachers are placed in a warning group and must be checked before assignment.
- Date changes can be saved with a pending teacher replacement; the student-facing text says the replacement is still being clarified. The AI hint is reserved for the future AI phase.
- Day status per date: pending / review / ready. Changes are normally reviewed after the last lessons, in the 14:40–20:00 window; an administrator explicitly marks the date ready when verified.
- Yellow lesson number marker indicates that an item was changed or moved.
- Full JSON archive includes master timetable, teacher roster/availability, local changes, requests, history, and local state. Excel-compatible CSV exports all classes and periods.
- PWA shell is prepared. Real web push still requires HTTPS, server-side Push delivery, VAPID keys, and subscription storage.
- Widget targets: Scriptable on iOS; KWGT on Android. Both consume a read-only widget API. KWGT official docs describe HTTP/JSON flows; a starter Scriptable script is included under `widgets/`.
- Analytics after deployment: configure Yandex Metrica and show aggregated traffic reports to the owner; do not identify individual students. View visits, users, sources, devices, and popular pages in the Metrica account.


## Version 9 planned release scope

- Teacher absence portal: multi-day selection, per-day lesson selection, select-all, quick reason categories and optional comment.
- Editor: suggest only available teachers; prefer staff already teaching the selected class; show other-class candidates in yellow only when no preferred candidate is available.
- Quick changes may leave replacement teacher unassigned and show an explicit clarification status.
- Student day tabs: red pending, yellow review, green ready; changed/moved lesson numbers are yellow.
- Full JSON backup and Excel-friendly CSV export.
- PWA shell, service worker and notification opt-in UI prepared. Push delivery requires HTTPS, VAPID keys and server-side scheduling after administrator approval; target window 14:40–20:00 Europe/Moscow.
- Widgets: Scriptable starter for iPhone; KWGT selected for Android. Final KWGT preset waits for live API.
- Analytics: Yandex Metrica aggregate visitor/visit reports; authenticated staff login count via protected server audit log after auth.


## Версия 10.0 — подготовка к российскому серверу

- Первое приветствие `Здравствуйте!` с backdrop blur и аккуратным появлением/исчезновением.
- Москва (`Europe/Moscow`) стала источником даты и времени; активная дата обновляется при смене московского календарного дня, пока пользователь сам не выбрал другую дату.
- Убраны видимые формулировки «демонстрационная версия», «учебный проект», «ДЕМО» и «ЛОКАЛЬНО».
- Реальные формы входа учителя и администратора подготовлены под серверный `/v1/auth/login`; обходного локального входа нет.
- Заявки учителей и администраторские операции переведены на вызовы API; публичные пользователи не выбирают имя учителя для отправки заявки.
- В админке есть выбор режима ИИ: один класс или все классы сразу. ИИ возвращает предложения; кнопка сохраняет их только как черновик, без автопубликации.
- Добавлен подробный системный промпт для DeepSeek с проверкой расписания всех классов, преподавателей, доступности, замен и конфликтов.
- Сетка занятости учителей удалена из публичного JavaScript. Для работы замен она должна быть импортирована в закрытую базу.
- Усилена мобильная раскладка панели, форм, кнопок, дат и списка уроков.

### Остаток до реального запуска

1. Развернуть российский API/базу и HTTPS (схема и контракт описаны в `API_CONTRACT.md`).
2. Настроить секрет `DEEPSEEK_API_KEY` на сервере и проверить текущую модель в документации DeepSeek при развертывании.
3. Импортировать защищённую сетку занятости преподавателей из исходного Excel в закрытую базу.
4. Создать аккаунт администратора серверной командой/одноразовым bootstrap-токеном; создать персональные приглашения учителям. Пароли не публиковать списком.
5. Подтвердить со школой разрешение на персональные данные сотрудников, сроки хранения и доступ к заявкам.
6. Провести полный end-to-end тест: вход, заявка учителя, подбор кандидатов, пакет изменений всех классов, ручная проверка, публикация, уведомление и виджеты.
