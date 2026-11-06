export const environment = {
  production: true,
  // Same-origin: nginx (nginx.conf) proxies /api/* to the api container,
  // mirroring proxy.conf.json in dev. No CORS, no host baked into the bundle.
  apiUrl: '/api',
} as const;
