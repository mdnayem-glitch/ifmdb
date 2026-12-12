import './app/config'; // Load .env then .env.local before anything else
import express, { Application, Request, Response } from 'express';
import compression from 'compression';
import cors from 'cors';
import mongoose from 'mongoose';
import router from './app/routes';
import notFound from './app/middlewares/notFound';
import globalErrorHandler from './app/middlewares/globalErrorHandler';
import { requestTiming } from './app/middlewares/requestTiming';
import { setupSwagger } from './app/config/swagger';
import { initializeFirebase } from './app/config/firebase';

const app: Application = express();

// Express production hardening & proxy awareness
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.set('etag', 'weak');

// Initialize Firebase Admin SDK (for both Google Auth and Push Notifications)
try {
  initializeFirebase();
} catch (error) {
  console.warn('⚠️ Firebase not initialized - Google auth and push notifications will not work');
}

// Timing & slow-request observability (headers only, never alters body)
app.use(requestTiming);

// Response compression (gzip/deflate for payloads >= 1 KB; identical decoded JSON)
app.use(
  compression({
    threshold: 1024,
    level: 6,
    filter: (req, res) => {
      if (req.headers['x-no-compression']) return false;
      return compression.filter(req, res);
    },
  }),
);

// Body parsers
app.use(express.json({ limit: '2mb' }));

// CORS configuration for production
app.use(cors({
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
app.get('/health', (_req: Request, res: Response) => {
  const readyState = mongoose.connection.readyState; // 1 = connected
  const healthy = readyState === 1;
  res.status(healthy ? 200 : 503).json({
    ok: healthy,
    dbState: readyState,
    uptime: Math.round(process.uptime()),
  });
});

// swagger configuration (lazily builds OpenAPI spec on first /api-docs hit)
setupSwagger(app);

// application routes
app.use('/v1/api', router);

const entryRoute = (req: Request, res: Response) => {
  const message = 'Surver is running...';
  res.send(message);
};

app.get('/', entryRoute);

// Not Found
app.use(notFound);

app.use(globalErrorHandler);

export default app;
