"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const rootDir = process.cwd();
const envPath = path_1.default.join(rootDir, '.env');
const envLocalPath = path_1.default.join(rootDir, '.env.local');
// Load base .env first, then .env.local on top (local overrides for development)
dotenv_1.default.config({
    path: envPath,
    quiet: true,
});
if (fs_1.default.existsSync(envLocalPath)) {
    dotenv_1.default.config({
        path: envLocalPath,
        override: true,
        quiet: true,
    });
}
exports.default = {
    port: process.env.PORT,
    database_url: process.env.DATABASE_URL,
    api_base_url: ((_a = process.env.API_BASE_URL) === null || _a === void 0 ? void 0 : _a.replace(/\/$/, '')) ||
        `http://localhost:${process.env.PORT || 8080}`,
    node_env: process.env.NODE_ENV || 'development',
};
