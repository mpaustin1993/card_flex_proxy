require('dotenv').config();
const express = require('express');
const morgan = require('morgan');
const axios = require('axios');
const swaggerUi = require('swagger-ui-express');
const openapi = require('./openapi.json');
const Cache = require('./cache');
const createProxy = require('./proxy');

const PORT = process.env.PORT || 3000;
const REDIS_URL = process.env.REDIS_URL;
const CACHE_TTL = parseInt(process.env.CACHE_TTL || '60', 10);
const ALLOWED_HOSTS = process.env.ALLOWED_HOSTS ? process.env.ALLOWED_HOSTS.split(',').map(s => s.trim()).filter(Boolean) : [];
const CACHE_METHODS = process.env.CACHE_METHODS ? process.env.CACHE_METHODS.split(',').map(s => s.trim().toUpperCase()) : ['GET'];

// Use in-memory cache to avoid Redis costs for now
const cache = new Cache({ ttl: CACHE_TTL });
const app = express();

app.use(morgan('dev'));
app.use(express.json({ limit: '1mb' }));

// Swagger UI
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));

// Authorization middleware (Authorization: Bearer <API_KEY>)
// Set IOT_API_KEY for a single device key. Enforcement is disabled when not set.
const IOT_KEYS = process.env.IOT_API_KEY ? [process.env.IOT_API_KEY] : [];

app.use((req, res, next) => {
	if (!IOT_KEYS.length) return next(); // enforcement disabled when no keys configured
	const auth = req.headers['authorization'] || req.headers['Authorization'];
	if (!auth) return res.status(401).json({ error: 'missing_authorization' });
	const m = auth.match(/^Bearer\s+(.+)$/i);
	if (!m) return res.status(401).json({ error: 'invalid_authorization_format' });
	const key = m[1];
	if (!IOT_KEYS.includes(key)) return res.status(403).json({ error: 'invalid_api_key' });
	next();
});


app.get('/health', (req, res) => res.json({ ok: true }));

const proxyHandler = createProxy({ cache, allowedHosts: ALLOWED_HOSTS, ttl: CACHE_TTL, allowCacheMethods: CACHE_METHODS });
app.all('/proxy', proxyHandler);

// Convenience route for Cardmarket API: /cardmarket/cards/:id
const RAPIDAPI_HOST = process.env.RAPIDAPI_HOST || 'cardmarket-api-tcg.p.rapidapi.com';
app.get('/cards/:id', async (req, res) => {
	const id = encodeURIComponent(req.params.id);
	const extra = { ...req.query };
	delete extra.url;
	const qs = Object.entries(extra).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
	const url = `https://${RAPIDAPI_HOST}/pokemon/cards/${id}${qs ? '?' + qs : ''}`;

	try {
		const headers = { 'x-rapidapi-host': RAPIDAPI_HOST };
		if (process.env.RAPIDAPI_KEY) headers['x-rapidapi-key'] = process.env.RAPIDAPI_KEY;

		const upstream = await axios.get(url, { headers, timeout: 15000, validateStatus: () => true });
		const status = upstream.status || 200;
		const body = upstream.data || {};
		const card = body.data || body;

		if (status !== 200) return res.status(status).json(body);
				const name = card && card.name ? card.name : null;
				const series = card && card.series && card.series.name
					? card.series.name
					: (card && card.episode && card.episode.series && card.episode.series.name ? card.episode.series.name : null);
				const usd_price_raw = card && card.prices && card.prices.tcg_player ? card.prices.tcg_player.market_price : null;
				const usd_price = usd_price_raw != null ? `$${Number(usd_price_raw).toFixed(2)}` : null;

				return res.json({ name, series, price: usd_price });
	} catch (err) {
		return res.status(502).json({ error: 'upstream_error', message: err.message });
	}
});

app.listen(PORT, () => console.log(`Proxy listening on ${PORT}`));
