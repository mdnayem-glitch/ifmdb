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
  port: process.env.PORT,
  database_url: process.env.DATABASE_URL,
  api_base_url:
    process.env.API_BASE_URL?.replace(/\/$/, '') ||
    `http://localhost:${process.env.PORT || 8080}`,
  node_env: process.env.NODE_ENV || 'development',
};
