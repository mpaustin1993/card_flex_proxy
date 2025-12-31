const axios = require('axios');

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || 'localhost';
const CARD_ID = process.env.CARD_ID || '1';
const URL = process.env.URL || `http://${HOST}:${PORT}/cards/${encodeURIComponent(CARD_ID)}`;

(async () => {
  console.log('Testing URL:', URL);
  try {
    const res = await axios.get(URL, { timeout: 20000 });
    console.log('Status:', res.status);
    if (typeof res.data === 'string' || Buffer.isBuffer(res.data)) {
      console.log('Body (truncated):', String(res.data).slice(0, 1000));
    } else {
      console.log('Body:', JSON.stringify(res.data, null, 2));
    }
    process.exit(0);
  } catch (err) {
    if (err.response) {
      console.error('Upstream error status:', err.response.status);
      console.error('Upstream body:', err.response.data);
    } else {
      console.error('Request error:', err.message);
    }
    process.exit(2);
  }
})();
