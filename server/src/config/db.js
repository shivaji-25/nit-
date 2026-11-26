const dns = require('dns');
const net = require('net');
const mongoose = require('mongoose');
const env = require('./env');

function ensurePublicDnsForSrv(uri) {
  if (typeof uri === 'string' && uri.startsWith('mongodb+srv://')) {
    const servers = dns.getServers();
    if (
      servers.length === 0 ||
      servers.every((s) => s === '127.0.0.1' || s === '::1')
    ) {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
    }
    if (typeof net.setDefaultAutoSelectFamily === 'function') {
      net.setDefaultAutoSelectFamily(false);
    }
  }
}

async function connectDB(uri = env.mongoUri, { retries = 3 } = {}) {
  ensurePublicDnsForSrv(uri);
  mongoose.set('strictQuery', true);

  const isAtlas = typeof uri === 'string' && uri.startsWith('mongodb+srv://');
  const options = isAtlas
    ? {
        family: 4,
        connectTimeoutMS: 20000,
        serverSelectionTimeoutMS: 25000,
        socketTimeoutMS: 45000,
      }
    : {};

  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await mongoose.connect(uri, options);
      return mongoose.connection;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, attempt * 1500));
      }
    }
  }
  throw lastErr;
}

module.exports = { connectDB };
