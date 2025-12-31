const Redis = require('ioredis');

class Cache {
  constructor({ redisUrl, ttl } = {}) {
    this.ttl = ttl || 60;
    if (redisUrl) {
      this.client = new Redis(redisUrl);
      this.type = 'redis';
    } else {
      this.type = 'memory';
      this.store = new Map();
    }
  }

  async get(key) {
    if (this.type === 'redis') {
      const v = await this.client.get(key);
      return v ? JSON.parse(v) : null;
    }
    const rec = this.store.get(key);
    if (!rec) return null;
    if (rec.expire && Date.now() > rec.expire) {
      this.store.delete(key);
      return null;
    }
    return rec.value;
  }

  async set(key, value, ttl) {
    const t = typeof ttl === 'number' ? ttl : this.ttl;
    if (this.type === 'redis') {
      await this.client.set(key, JSON.stringify(value), 'EX', t);
      return;
    }
    const expire = Date.now() + t * 1000;
    this.store.set(key, { value, expire });
    setTimeout(() => this.store.delete(key), t * 1000 + 1000);
  }

  async del(key) {
    if (this.type === 'redis') return this.client.del(key);
    return this.store.delete(key);
  }
}

module.exports = Cache;
