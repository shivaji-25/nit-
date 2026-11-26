const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET;

if (
  nodeEnv === 'production' &&
  (!jwtSecret || jwtSecret === 'order-to-audit-dev-secret-change-in-prod')
) {
  throw new Error('JWT_SECRET must be set to a unique value in production.');
}

module.exports = {
  port: Number(process.env.PORT) || 5000,
  mongoUri:
    process.env.MONGO_URI ||
    'mongodb://127.0.0.1:27017/order_to_audit?replicaSet=rs0',
  jwtSecret: jwtSecret || 'order-to-audit-dev-secret-change-in-prod',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  autoSeed: process.env.AUTO_SEED === 'true',
  nodeEnv,
  rootDir: path.resolve(__dirname, '..'),
};
