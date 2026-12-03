# API расписания школы №221 — заготовка контракта

Этот документ описывает интерфейс для будущего сервера. Сейчас сервер не развёрнут, адреса и ключи не созданы.

## Публичное чтение

- `GET /v1/health` — проверка состояния сервиса.
- `GET /v1/schedule` — получить опубликованное расписание для сайта и виджета.
- `GET /v1/schedule/{className}/{day}` — получить расписание одного класса на один день.

Заголовок для виджета после создания сервером публичного read-only ключа:

```http
X-School221-Read-Key: <PUBLIC_READ_KEY>
```

Публичный ключ может быть виден в приложении/виджете, поэтому сервер должен разрешать ему только чтение, ограничивать частоту запросов и не принимать через него изменения расписания.

## Защищённое администрирование

- `POST /v1/auth/login` — вход ответственного учителя.
- `POST /v1/auth/refresh` — обновление сессии.
- `PUT /v1/admin/schedule` — сохранить черновик/опубликовать расписание.
- `POST /v1/admin/import/xlsx` — загрузить Excel-файл для предпросмотра и проверки.
- `POST /v1/admin/substitutions` — добавить замену.
- `GET /v1/admin/history` — получить историю публикаций.
- `POST /v1/admin/history/{versionId}/restore` — восстановить предыдущую версию.

Для этих запросов сервер должен требовать административную сессию (например, `Authorization: Bearer <ADMIN_SESSION_TOKEN>`). Административный токен выдаётся после проверки пароля на сервере и никогда не вшивается в клиентские файлы.

## Формат ответа GET /v1/schedule

```json
{
  "version": 12,
  "publishedAt": "2026-12-02T12:00:00Z",
  "schedules": {
    "9Б(и)": {
      "Понедельник": [
        ["Алгебра", "309", "Русских М.О."],
        ["Русский язык", "205", "Романова Я.И."]
      ]
    }
  },
  "substitutions": []
}
```

Сайт и будущий виджет используют один и тот же `GET /v1/schedule`, чтобы данные не расходились.

## Развёртывание

Предпочтительная схема проекта: Yandex API Gateway → Yandex Cloud Functions → YDB. API Gateway выдаёт HTTPS-адрес, функция проверяет разрешения и читает/записывает данные в YDB. До создания облачных ресурсов нельзя выпустить действующий адрес или ключ.


## Кабинет учителя и отсутствия (следующий серверный этап)

- `POST /v1/teacher/absence-requests` — учитель отправляет дату, выбранные уроки (или весь день) и пояснение. Требуется персональная сессия роли `teacher`.
- `GET /v1/admin/teacher-absence-requests` — администрация получает заявки. Причины доступны только авторизованным администраторам, не публичному расписанию.
- `GET /v1/admin/teacher-availability?date=YYYY-MM-DD&lesson=1` — список свободных педагогов для определённого урока с учётом основной сетки, отсутствий и уже созданных замен.
- `POST /v1/admin/teacher-absence-requests/{requestId}/resolve` — сохранить решения по каждому классу/уроку, назначить замену или оставить занятие без замены.
- `GET /v1/admin/teachers` / `POST /v1/admin/teachers/invitations` — список педагогов и отправка приглашений на создание учётной записи.

Пароли должны создаваться индивидуально при приглашении, храниться на сервере только в виде стойкого хэша и никогда не включаться в `schedule-data.js`, JSON-резервные копии или публичный API. В текущей локальной сборке форма учителя является демонстрацией без проверки личности и не должна использоваться для реальных заявок.

## Правила подбора замен

1. Учитель не подходит, если сетка занятости показывает занятие в выбранные день и номер урока.
2. Учитель не подходит, если на этот день/урок у него есть подтверждённая или ожидающая заявка об отсутствии.
3. Один педагог не может быть назначен заменой двум классам в один и тот же слот.
4. Совпадение предмета используется как приоритет сортировки, но окончательное назначение подтверждает администратор.
5. Если сведения в основной сетке и сетке занятости расходятся, сервер должен показать конфликт и запросить ручную проверку, а не считать педагога гарантированно свободным.


## Lesson record format

Every lesson uses the format `[subject, room, teacherDisplayName]`. If the uploaded source does not identify a room or a teacher, that field remains empty. The public view shows a clear “not specified in the source” note; an authorized administrator can correct it manually. Multiple teachers are kept together as comma-separated display names when the source table assigns more than one.


## Widget read endpoint (planned)

`GET /v1/widget/schedule?class=9Б(и)` (KWGT may use a query parameter for a public read-only key if request headers are unavailable; support `key` only for this read-only endpoint and never accept it for writes).

Authentication: `X-School221-Read-Key` (public read-only key; no write privileges).

Example response:

```json
{
  "class": "9Б(и)",
  "date": "2026-12-04",
  "dateLabel": "Пятница, 4 декабря",
  "status": "ready",
  "lessons": [
    {"number":1,"subject":"Алгебра","room":"309","teacher":"Фамилия И.О.","start":"08:30","end":"09:10","changed":false}
  ]
}
```

The `changed` field is `true` when the lesson was changed or moved. Never expose a teacher password or administrator credential through this endpoint.

## Push notifications (planned)

- `POST /v1/push/subscribe` stores a browser PushSubscription bound to an anonymous installation or authenticated user after consent. Client payload: `{ subscription, className, source }`; server validates the class name and updates the installation subscription if the student changes class. This write endpoint must use abuse controls / rate limits and must never accept the public read key as write authorization; later, authenticated teacher/admin identity may be bound server-side.
- The VAPID public key may be exposed to the client; the VAPID private key must remain server-side.
- On a confirmed published change, the backend sends a user-visible notification such as “Изменения готовы — проверь расписание”.
- Keep subscriptions scoped to selected class/day preferences and allow unsubscribe.

## Notification publication window

For the school timetable workflow, the server should schedule the daily student notification window from 14:40 to 20:00 in the school's local time zone (`Europe/Moscow`), but send only after an administrator marks that specific date's changes as ready. Never broadcast a notification merely because a schedule draft was saved. Allow per-class subscriptions and unsubscribe.

## Day status semantics

- `pending`: no confirmed update for the date (red student tab).
- `review`: an edit exists and is being checked (yellow student tab).
- `ready`: an administrator confirmed and published all known changes for that date (green student tab).
- Adding/removing changes resets the date to `review` or `pending`; a draft must never set `ready`.

The front-end currently demonstrates these states locally. The API must persist them per exact calendar date, not just per weekday.

## Analytics and privacy

Use aggregate site analytics for visits, visitors, traffic sources and device types. Separately log successful teacher/admin authentication events (timestamp, role, non-sensitive internal account ID, result) in a protected admin-only audit view. Do not expose teacher absence reasons or student identifiers to public analytics.


## Учётные записи и сессии

`POST /v1/auth/login` принимает `{ "login": "...", "password": "..." }` и возвращает короткоживущий `accessToken` и объект пользователя с ролью (`teacher` или `admin`). Пароли учителей и администратора должны храниться только как стойкие серверные хэши (Argon2id или эквивалент), никогда в клиентском JavaScript, HTML, JSON-бэкапах или открытом репозитории. Выдача доступа учителям производится индивидуальными приглашениями/первичной установкой пароля. Сброс пароля — только через защищённый процесс.

Сервер должен ограничивать попытки входа, применять HTTPS, журналировать успешные/неуспешные входы без записи паролей и отказывать в доступе к маршрутам по роли. Токен сессии не должен быть публичным или экспортироваться в резервные копии.

## Сохранение администраторских действий

- `PUT /v1/admin/schedule` — `{ className, day, lessons, publish, date }`; сохраняет черновик или публикует после проверки конфликтов.
- `POST /v1/admin/changes` — добавить датированное изменение.
- `PUT /v1/admin/day-status` — `{ date, status }`, где `status` — `pending`, `review` или `ready`.
- `GET /v1/admin/teacher-absence-requests` — заявки только для роли `admin`.
- `GET /v1/admin/teacher-availability?date=YYYY-MM-DD&lesson=1&className=...&subject=...` — кандидаты и объяснение статуса доступности, только для роли `admin`.

## ИИ-предложения DeepSeek

- `POST /v1/admin/ai/proposals` — создаёт проект предложений. Тело включает `date`, `scope` (`all_classes` или `selected_class`), `className` (только для выбранного класса), `instructions` и флаги источников. Ответ содержит `id`, `summary`, `changes`, `conflicts`, `unresolved`.
- `POST /v1/admin/ai/proposals/{id}/approve` — сохраняет одобренный человеком результат как черновик. Это не должно автоматически публиковать расписание.

Ключ DeepSeek читается только из серверной переменной окружения `DEEPSEEK_API_KEY`. Браузер не вызывает DeepSeek напрямую. Модель и endpoint настраиваются сервером, актуальное имя модели должно браться из поддерживаемой на момент развёртывания документации провайдера. В запрос передаётся основное расписание всех нужных классов и защищённая сетка доступности; личные причины отсутствия не передаются. Системный промпт лежит в `AI_SYSTEM_PROMPT.md`.

## Данные учителей и публичная часть

Публичному сайту достаточно основного расписания, которое школа решила показывать ученикам. Сетка занятости преподавателей, заявки об отсутствии, персональные аккаунты и журнал входов — только в защищённой базе/админских API. Не включай эти данные в `schedule-data.js`, manifest, service worker, публичные JSON, CSV-экспорты или клиентский бандл. Шифрование статического JavaScript не защищает секреты: браузеру пришлось бы получить ключ расшифровки. Используй серверную авторизацию и шифрование хранения на стороне выбранного российского провайдера.

## Рекомендованная российская инфраструктура

Для российского размещения подготовлена переносимая схема: HTTPS reverse proxy/API Gateway → backend API → PostgreSQL/YDB; объектное хранилище для резервных копий; серверные переменные окружения для DeepSeek и ключей push. Конкретный провайдер/тариф и домен выбираются перед развёртыванием. Секреты не коммитить; `.env` не включать в архив публикации.


## Удаление администраторских записей

- `DELETE /v1/admin/changes/{changeId}` — удалить изменение; только роль `admin`.
- `DELETE /v1/admin/teacher-absence-requests/{requestId}` — удалить заявку; только роль `admin`. Перед удалением сервер должен проверить, что заявка существует и что все связанные назначения/статусы согласованно обновлены.

Успешный ответ: `{ "ok": true }`. При ошибке сервер возвращает HTTP-статус и поле `detail`.

### Ответ авторизации

`POST /v1/auth/login` возвращает `accessToken` и `user`. Для учителя объект `user` должен содержать `role: "teacher"`, `teacherSurname` и `displayName`; для администратора — `role: "admin"` и безопасный внутренний `id`. Не возвращать хэш пароля, временный пароль или секретные настройки.

- `POST /v1/admin/classes` — добавить класс с учебными днями; сервер проверяет роль `admin`, валидирует уникальность имени и создаёт пустую сетку до публикации расписания.

Публичный `GET /v1/schedule` должен возвращать также `changes` (только публичные поля), `dayStatuses` и `history`, чтобы изменения и статусы синхронизировались для всех устройств после перезагрузки. Поле `teacherAvailability` в публичном ответе запрещено.


## Валидация редактора

`PUT /v1/admin/schedule` обязан перед сохранением/публикацией повторно проверять учителей по закрытой сетке занятости и всем назначениям на этот временной слот, а также проверять кабинетные пересечения. Клиентская проверка — только подсказка и не является границей безопасности. Если конфликт обнаружен, сервер возвращает `409 Conflict` с массивом `conflicts`; не обходить серверную проверку одним лишь согласием в интерфейсе.

Административные подробности изменений доступны через `GET /v1/admin/changes` только при роли `admin`. Публичный `GET /v1/schedule` возвращает безопасную проекцию изменений без полей `reason`, `teacherAbsenceReason`, заметок администрации и данных заявок. Клиент не должен показывать свободный текст администратора в расписании учеников.
