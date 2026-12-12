"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("./app/config"); // Load .env then .env.local before anything else
const express_1 = __importDefault(require("express"));
const compression_1 = __importDefault(require("compression"));
const cors_1 = __importDefault(require("cors"));
const mongoose_1 = __importDefault(require("mongoose"));
const routes_1 = __importDefault(require("./app/routes"));
const notFound_1 = __importDefault(require("./app/middlewares/notFound"));
const globalErrorHandler_1 = __importDefault(require("./app/middlewares/globalErrorHandler"));
const requestTiming_1 = require("./app/middlewares/requestTiming");
const swagger_1 = require("./app/config/swagger");
const firebase_1 = require("./app/config/firebase");
const app = (0, express_1.default)();
// Express production hardening & proxy awareness
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.set('etag', 'weak');
// Initialize Firebase Admin SDK (for both Google Auth and Push Notifications)
try {
    (0, firebase_1.initializeFirebase)();
}
catch (error) {
    console.warn('⚠️ Firebase not initialized - Google auth and push notifications will not work');
}
// Timing & slow-request observability (headers only, never alters body)
app.use(requestTiming_1.requestTiming);
// Response compression (gzip/deflate for payloads >= 1 KB; identical decoded JSON)
app.use((0, compression_1.default)({
    threshold: 1024,
    level: 6,
    filter: (req, res) => {
        if (req.headers['x-no-compression'])
            return false;
        return compression_1.default.filter(req, res);
    },
}));
// Body parsers
app.use(express_1.default.json({ limit: '2mb' }));
// CORS configuration for production
app.use((0, cors_1.default)({
    origin: [
        'http://localhost:3000',
        'http://localhost:3001',
        'https://moviemart.org',
        'https://www.moviemart.org',
        'https://panel.moviemart.org',
        'http://localhost:3002',
    ],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
    allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Requested-With',
        'Accept',
        'Origin',
        'If-None-Match',
        // TUS protocol headers for video uploads
        'Tus-Resumable',
        'Upload-Length',
        'Upload-Metadata',
        'Upload-Offset',
        'Upload-Concat',
        'Upload-Defer-Length',
        'X-HTTP-Method-Override',
        'X-Request-ID',
    ],
    exposedHeaders: [
        'Location',
        'Upload-Offset',
        'Upload-Length',
        'Tus-Version',
        'Tus-Resumable',
        'Tus-Max-Size',
        'Tus-Extension',
        'Upload-Metadata',
        'Stream-Media-Id',
        'ETag',
        'Server-Timing',
        'X-Cache',
    ],
    credentials: true,
}));
// Lightweight health check (additive route)
app.get('/health', (_req, res) => {
    const readyState = mongoose_1.default.connection.readyState; // 1 = connected
    const healthy = readyState === 1;
    res.status(healthy ? 200 : 503).json({
        ok: healthy,
        dbState: readyState,
        uptime: Math.round(process.uptime()),
    });
});
// swagger configuration (lazily builds OpenAPI spec on first /api-docs hit)
(0, swagger_1.setupSwagger)(app);
// application routes
app.use('/v1/api', routes_1.default);
const entryRoute = (req, res) => {
    const message = 'Surver is running...';
    res.send(message);
};
app.get('/', entryRoute);
// Not Found
app.use(notFound_1.default);
app.use(globalErrorHandler_1.default);
exports.default = app;
