import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

const rootDir = process.cwd();
const envPath = path.join(rootDir, '.env');
const envLocalPath = path.join(rootDir, '.env.local');

// Load base .env first, then .env.local on top (local overrides for development)
dotenv.config({
  path: envPath,
  quiet: true,
});

if (fs.existsSync(envLocalPath)) {
  dotenv.config({
    path: envLocalPath,
    override: true,
    quiet: true,
  });
}

export default {
  port: process.env.PORT || 8080,
  database_url: process.env.DATABASE_URL,
  api_base_url:
    process.env.API_BASE_URL?.replace(/\/$/, '') ||
    `http://localhost:${process.env.PORT || 8080}`,
  node_env: process.env.NODE_ENV || 'development',
  mongo_max_pool: Number(process.env.MONGO_MAX_POOL || 20),
  mongo_min_pool: Number(process.env.MONGO_MIN_POOL || 2),
  mongo_auto_index:
    process.env.MONGO_AUTO_INDEX !== undefined
      ? process.env.MONGO_AUTO_INDEX === 'true'
      : (process.env.NODE_ENV || 'development') !== 'production',
  enable_swagger: process.env.ENABLE_SWAGGER !== 'false',
  cache_enabled: process.env.CACHE_ENABLED !== 'false',
  auth_cache_enabled: process.env.AUTH_CACHE_ENABLED !== 'false',
  slow_request_ms: Number(process.env.SLOW_REQUEST_MS || 500),
};
