require('dotenv').config();
const express = require('express');
const morgan = require('morgan');
const Cache = require('./cache');
const createProxy = require('./proxy');

const PORT = process.env.PORT || 3000;
const REDIS_URL = process.env.REDIS_URL;
const CACHE_TTL = parseInt(process.env.CACHE_TTL || '60', 10);
const ALLOWED_HOSTS = process.env.ALLOWED_HOSTS ? process.env.ALLOWED_HOSTS.split(',').map(s => s.trim()).filter(Boolean) : [];
const CACHE_METHODS = process.env.CACHE_METHODS ? process.env.CACHE_METHODS.split(',').map(s => s.trim().toUpperCase()) : ['GET'];

const cache = new Cache({ redisUrl: REDIS_URL, ttl: CACHE_TTL });
const app = express();

app.use(morgan('dev'));
app.use(express.json({ limit: '1mb' }));


app.get('/health', (req, res) => res.json({ ok: true }));

const proxyHandler = createProxy({ cache, allowedHosts: ALLOWED_HOSTS, ttl: CACHE_TTL, allowCacheMethods: CACHE_METHODS });
app.all('/proxy', proxyHandler);

// Convenience route for Cardmarket API: /cardmarket/cards/:id
const RAPIDAPI_HOST = process.env.RAPIDAPI_HOST || 'cardmarket-api-tcg.p.rapidapi.com';
app.get('/cards/:id', (req, res, next) => {
	const id = encodeURIComponent(req.params.id);
	const extra = { ...req.query };
	delete extra.url;
	const qs = Object.entries(extra).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
	req.query.url = `https://${RAPIDAPI_HOST}/pokemon/cards/${id}${qs ? '?' + qs : ''}`;
	return proxyHandler(req, res, next);
});

app.listen(PORT, () => console.log(`Proxy listening on ${PORT}`));
