(() => {
  const defaults = window.SCHOOL221_API_DEFAULTS || {};
  let accessToken = '';

  function normalize(config = {}) {
    const baseUrl = String(config.baseUrl || defaults.baseUrl || '').trim().replace(/\/$/, '');
    if (!baseUrl) throw new Error('Адрес школьного API ещё не настроен в разделе «Настройки».');
    const parsed = new URL(baseUrl);
    if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error('Адрес API должен начинаться с https://');
    if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) {
      throw new Error('Для удалённого сервера требуется HTTPS.');
    }
    return { baseUrl, publicReadKey: String(config.publicReadKey || defaults.publicReadKey || '') };
  }

  async function request(path, config = {}, options = {}) {
    const normalized = normalize(config);
    const method = options.method || 'GET';
    const headers = { Accept: 'application/json' };
    if (normalized.publicReadKey) headers['X-School221-Read-Key'] = normalized.publicReadKey;
    if (options.auth !== false && accessToken) headers.Authorization = `Bearer ${accessToken}`;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    let response;
    try {
      response = await fetch(`${normalized.baseUrl}${path}`, {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        credentials: 'omit',
        cache: 'no-store'
      });
    } catch (_) {
      throw new Error('Не удалось связаться с сервером. Проверь адрес API и подключение.');
    }
    let payload = {};
    try { payload = await response.json(); } catch (_) { /* Non-JSON response */ }
    if (!response.ok) {
      if (response.status === 401) accessToken = '';
      throw new Error(payload.detail || payload.message || `Ошибка сервера HTTP ${response.status}`);
    }
    return payload;
  }

  async function login(login, password, config = {}) {
    const result = await request(defaults.loginPath || '/v1/auth/login', config, {
      method: 'POST', auth: false, body: { login, password }
    });
    const token = result.accessToken || result.access_token || result.token;
    if (!token) throw new Error('Сервер не выдал токен входа. Проверь контракт авторизации.');
    accessToken = token;
    const user = result.user || result.account || {};
    return { role: result.role || user.role || '', user };
  }

  window.School221API = Object.freeze({
    health: async (config = {}) => {
      const result = await request(defaults.healthPath || '/v1/health', config, { auth: false });
      return { ok: result?.ok === true || result?.status === 'ok', data: result };
    },
    getSchedule: (config = {}) => request(defaults.schedulePath || '/v1/schedule', config, { auth: false }),
    login,
    logout: () => { accessToken = ''; },
    saveSchedule: (payload, config = {}) => request('/v1/admin/schedule', config, { method: 'PUT', body: payload }),
    createClass: (payload, config = {}) => request('/v1/admin/classes', config, { method: 'POST', body: payload }),
    addChange: (change, config = {}) => request('/v1/admin/changes', config, { method: 'POST', body: change }),
    getAdminChanges: (config = {}) => request('/v1/admin/changes', config),
    setDayStatus: (date, status, config = {}) => request('/v1/admin/day-status', config, { method: 'PUT', body: { date, status } }),
    submitAbsenceRequests: (requests, config = {}) => request('/v1/teacher/absence-requests', config, { method: 'POST', body: { requests } }),
    getAbsenceRequests: (config = {}) => request('/v1/admin/teacher-absence-requests', config),
    removeAbsenceRequest: (requestId, config = {}) => request(`/v1/admin/teacher-absence-requests/${encodeURIComponent(requestId)}`, config, { method: 'DELETE' }),
    removeChange: (changeId, config = {}) => request(`/v1/admin/changes/${encodeURIComponent(changeId)}`, config, { method: 'DELETE' }),
    resolveAbsenceRequest: (requestId, payload, config = {}) => request(`/v1/admin/teacher-absence-requests/${encodeURIComponent(requestId)}/resolve`, config, { method: 'POST', body: payload }),
    getTeacherAvailability: (params, config = {}) => {
      const query = new URLSearchParams(params).toString();
      return request(`/v1/admin/teacher-availability?${query}`, config);
    },
    createAIProposal: (payload, config = {}) => request('/v1/admin/ai/proposals', config, { method: 'POST', body: payload }),
    approveAIProposal: (proposalId, config = {}) => request(`/v1/admin/ai/proposals/${encodeURIComponent(proposalId)}/approve`, config, { method: 'POST', body: {} })
  });
})();
