require('dotenv').config();
const express = require('express');
const morgan = require('morgan');
const axios = require('axios');
const swaggerUi = require('swagger-ui-express');
const openapi = require('./openapi.json');
const Cache = require('./cache');
const createProxy = require('./proxy');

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

// Convenience route for Cardmarket API: /cards/:id
const RAPIDAPI_HOST = process.env.RAPIDAPI_HOST || 'cardmarket-api-tcg.p.rapidapi.com';
const EUR_USD_CACHE_KEY = '__eur_usd_rate__';
const EUR_USD_TTL = 3600;

async function getEurToUsdRate() {
  try {
    const cached = await cache.get(EUR_USD_CACHE_KEY);
    if (cached) return cached;
  } catch (e) {}
  try {
    const r = await axios.get('https://open.er-api.com/v6/latest/EUR', { timeout: 5000 });
    const rate = r.data && r.data.rates && r.data.rates.USD;
    if (rate) {
      try { await cache.set(EUR_USD_CACHE_KEY, rate, EUR_USD_TTL); } catch (e) {}
      return rate;
    }
  } catch (e) {}
  return 1.1; // fallback rate
}

app.get('/cards/:id', async (req, res) => {
  const id = encodeURIComponent(req.params.id);
  const { grading_company, grade } = req.query;

  const url = `https://${RAPIDAPI_HOST}/pokemon/cards/${id}`;

  try {
    const headers = { 'x-rapidapi-host': RAPIDAPI_HOST };
    if (process.env.RAPIDAPI_KEY) headers['x-rapidapi-key'] = process.env.RAPIDAPI_KEY;

    const upstream = await axios.get(url, { headers, timeout: 15000, validateStatus: () => true });
    const status = upstream.status || 200;
    const body = upstream.data || {};
    const card = body.data || body;

    if (status !== 200) return res.status(status).json(body);

    const name = card && card.name ? card.name : null;
    const episode = card && card.episode && card.episode.name ? card.episode.name : null;

    let price = null;
    const isRaw = grading_company && grading_company.toLowerCase() === 'raw';

    if (isRaw) {
      const tcp = card.prices && card.prices.tcg_player;
      const rawAmount = tcp ? tcp.market_price : null;
      if (rawAmount != null) {
        const amount = tcp.currency === 'EUR' ? rawAmount * await getEurToUsdRate() : rawAmount;
        price = `$${amount.toFixed(2)}`;
      }
    } else if (grading_company && grade) {
      const ebay = card.prices && card.prices.ebay;
      const gradeEntry = ebay &&
        ebay.graded &&
        ebay.graded[grading_company.toLowerCase()] &&
        ebay.graded[grading_company.toLowerCase()][String(grade)];
      const gradedAmount = gradeEntry ? gradeEntry.median_price : null;
      if (gradedAmount != null) {
        const currency = ebay.currency;
        const amount = currency === 'EUR' ? gradedAmount * await getEurToUsdRate() : gradedAmount;
        price = `$${amount.toFixed(2)}`;
      }
    }

    return res.json({ name, episode, price });
  } catch (err) {
    return res.status(502).json({ error: 'upstream_error', message: err.message });
  }
});

module.exports = app;
