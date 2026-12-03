/*
 * Public API configuration only.
 * The DeepSeek API key, database credentials and admin bootstrap password
 * must be configured as server-side environment secrets, never here.
 */
window.SCHOOL221_API_DEFAULTS = Object.freeze({
  baseUrl: '',
  publicReadKey: '',
  pushPublicKey: '',
  schedulePath: '/v1/schedule',
  healthPath: '/v1/health',
  loginPath: '/v1/auth/login'
});
