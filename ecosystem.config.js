/**
 * PM2 production cluster configuration for MovieMart API (`bigsell-api`).
 *
 * Usage:
 *   npm run build
 *   pm2 start ecosystem.config.js --env production
 *   pm2 reload bigsell-api --update-env
 *
 * Connection-pool sizing note for MongoDB Atlas Flex (max 200 connections):
 *   instances * MONGO_MAX_POOL should stay well below 200 (e.g. 4 * 20 = 80).
 *   When upgrading to Atlas M10+ (500–1500+ connections), raise MONGO_MAX_POOL.
 */
module.exports = {
  apps: [
    {
      name: 'bigsell-api',
      script: './dist/server.js',
      exec_mode: 'cluster',
      instances: process.env.PM2_INSTANCES || 'max',
      wait_ready: true,
      listen_timeout: 10000,
      kill_timeout: 15000,
      max_memory_restart: '512M',
      autorestart: true,
      watch: false,
      env: {
        NODE_ENV: 'development',
        MONGO_MAX_POOL: 15,
        MONGO_MIN_POOL: 2,
        CACHE_ENABLED: 'true',
        AUTH_CACHE_ENABLED: 'true',
        SLOW_REQUEST_MS: 500,
      },
      env_production: {
        NODE_ENV: 'production',
        MONGO_MAX_POOL: 20,
        MONGO_MIN_POOL: 2,
        MONGO_AUTO_INDEX: 'false',
        CACHE_ENABLED: 'true',
        AUTH_CACHE_ENABLED: 'true',
        SLOW_REQUEST_MS: 500,
      },
    },
  ],
};
