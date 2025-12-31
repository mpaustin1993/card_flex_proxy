# Card Flex Proxy

Lightweight backend proxy with optional Redis-backed caching. Useful to centralize requests to third-party APIs and cache responses.

Quick start

1. Install dependencies

```bash
npm install
```

2. Create `.env` (copy from `.env.example`) and adjust settings.

3. Start the server

```bash
npm start
```

Usage

- Health: `GET /health`
- Proxy: `ANY /proxy?url=<target-url>` or supply `X-Proxy-Url` header or `body.url`.

Caching

- By default only `GET` is cached. Configure `CACHE_METHODS` in env.
- If `REDIS_URL` is set, Redis will be used; otherwise an in-memory store with TTL is used.

Security

- Use `ALLOWED_HOSTS` to restrict upstream hostnames.

Next steps

- Add rate-limiting, auth, metrics, or request signing as needed.
