const axios = require('axios');
const crypto = require('crypto');

function makeCacheKey(req, targetUrl) {
  const body = req.body && Object.keys(req.body).length ? JSON.stringify(req.body) : '';
  const hash = crypto.createHash('sha256').update(req.method + '|' + targetUrl + '|' + body).digest('hex');
  return hash;
}

function createProxy({ cache, allowedHosts = [], ttl = 60, allowCacheMethods = ['GET'] } = {}) {
  return async function handleProxy(req, res) {
    const target = req.query.url || req.headers['x-proxy-url'] || (req.body && req.body.url);
    if (!target) return res.status(400).json({ error: 'missing target url (use ?url= or X-Proxy-Url header or body.url)' });
    try {
      const urlObj = new URL(target);
      if (allowedHosts.length && !allowedHosts.includes(urlObj.hostname)) {
        return res.status(403).json({ error: 'host not allowed' });
      }
    } catch (err) {
      return res.status(400).json({ error: 'invalid url' });
    }

    const cacheKey = makeCacheKey(req, target);
    const method = req.method.toUpperCase();
    const cacheable = allowCacheMethods.includes(method);

    if (cacheable) {
      try {
        const cached = await cache.get(cacheKey);
        if (cached) {
          if (cached.headers) Object.entries(cached.headers).forEach(([k, v]) => res.set(k, v));
          return res.status(cached.status || 200).send(Buffer.from(cached.body, 'base64'));
        }
      } catch (e) {}
    }

    try {
      const axiosOpts = {
        method,
        url: target,
        headers: { ...req.headers },
        responseType: 'arraybuffer',
        validateStatus: () => true,
        data: req.body && Object.keys(req.body).length ? req.body : undefined,
        timeout: 15000,
      };
      delete axiosOpts.headers.host;

      // If the target host matches the RapidAPI host, attach required RapidAPI headers
      try {
        const rapidHost = process.env.RAPIDAPI_HOST || 'cardmarket-api-tcg.p.rapidapi.com';
        const rapidKey = process.env.RAPIDAPI_KEY || process.env.A_RAPIDAPI_KEY;
        const targetHost = new URL(target).hostname;
        if (targetHost === rapidHost) {
          axiosOpts.headers['x-rapidapi-host'] = rapidHost;
          if (rapidKey) axiosOpts.headers['x-rapidapi-key'] = rapidKey;
        }
      } catch (e) {}

      const upstream = await axios(axiosOpts);
      const responseHeaders = upstream.headers || {};
      const responseBody = upstream.data;

      if (cacheable && upstream.status === 200) {
        try {
          await cache.set(cacheKey, {
            status: upstream.status,
            headers: responseHeaders,
            body: Buffer.from(responseBody).toString('base64'),
          }, ttl);
        } catch (e) {}
      }

      const hopHeaders = ['transfer-encoding', 'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailers', 'upgrade'];
      Object.entries(responseHeaders).forEach(([k, v]) => {
        if (!hopHeaders.includes(k.toLowerCase())) res.set(k, v);
      });
      res.status(upstream.status).send(responseBody);
    } catch (err) {
      res.status(502).json({ error: 'upstream_error', message: err.message });
    }
  };
}

module.exports = createProxy;
