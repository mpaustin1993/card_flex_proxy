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

Note about Redis and local costs

- This project can use Redis when `REDIS_URL` is provided. To avoid incurring cloud charges during development or testing, the app defaults to an in-memory cache when `REDIS_URL` is not set. The in-memory cache is ephemeral and only suitable for local/dev use.
- To enable Redis (production): set `REDIS_URL` to your Redis instance URI (e.g. `redis://:password@host:6379`) and restart the server.

Authorization for IoT devices

- The proxy enforces a global API key when `IOT_API_KEY` is set. Provide the key in requests using the standard Authorization header:

```
Authorization: Bearer <IOT_API_KEY>
```

- If `IOT_API_KEY` is not set the middleware is disabled and routes are publicly accessible (useful for local testing).

Swagger / API docs

- Swagger UI is available at `/docs` when the server is running. Use the "Authorize" button in the UI to set the `Authorization` Bearer token for testing protected endpoints.

Examples

Start server with an IoT API key and RapidAPI key:

```bash
export IOT_API_KEY="my-device-key"
export RAPIDAPI_KEY="your_rapidapi_key"
npm start
```

Then request a card:

```bash
curl -H "Authorization: Bearer my-device-key" "http://localhost:3000/cards/19437"
```

Deploying to Cloud Run (recommended)

1. Build and push the container (replace `$PROJECT_ID`):

```bash
gcloud builds submit --tag gcr.io/$PROJECT_ID/card-flex-proxy
```

2. Deploy to Cloud Run:

```bash
gcloud run deploy card-flex-proxy \
	--image gcr.io/$PROJECT_ID/card-flex-proxy \
	--platform managed --region us-central1 \
	--allow-unauthenticated \
	--set-env-vars IOT_API_KEY="your_key",RAPIDAPI_KEY="your_rapidapi_key",RAPIDAPI_HOST="cardmarket-api-tcg.p.rapidapi.com"
```

Notes:
- If you need Redis in production, use Cloud Memorystore and configure a Serverless VPC Connector; then set `REDIS_URL` to your Redis instance and deploy with `--vpc-connector`.
- Cloud Run provides TLS automatically. Use Secret Manager for production secret management instead of plain env vars.


Security

- Use `ALLOWED_HOSTS` to restrict upstream hostnames.

Next steps

- Add rate-limiting, auth, metrics, or request signing as needed.
