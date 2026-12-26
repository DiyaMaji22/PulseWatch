import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { readinessHandler } from './controllers/health.controller.js';
import { distributedRateLimit } from './middlewares/distributed-rate-limit.middleware.js';
import { errorHandler, notFound } from './middlewares/error.middleware.js';
import { requestLogging } from './middlewares/request-logging.middleware.js';
import authRoutes from './routes/auth.routes.js';
import eventsRoutes from './routes/events.routes.js';
import { heartbeatPingRoutes, heartbeatRoutes } from './routes/heartbeat.routes.js';
import monitorRoutes from './routes/monitor.routes.js';
import opsRoutes from './routes/ops.routes.js';
import publicStatusRoutes from './routes/public-status.routes.js';
import statusPageRoutes from './routes/status-page.routes.js';
import workspaceRoutes from './routes/workspace.routes.js';

const app = express();
const allowedOrigins = env.CLIENT_URL.split(',')
  .map((value) => value.trim())
  .filter(Boolean);
app.disable('x-powered-by');
app.use(requestLogging);
app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(
        Object.assign(new Error('Origin is not allowed by CORS'), { statusCode: 403 })
      );
    }
  })
);
app.use(express.json({ limit: '64kb' }));
app.use(
  '/api/auth',
  distributedRateLimit({ windowMs: 15 * 60 * 1000, limit: 30, keyPrefix: 'auth-ip' })
);
app.use(
  '/api/monitors',
  distributedRateLimit({ windowMs: 60 * 1000, limit: 120, keyPrefix: 'monitor-ip' })
);
app.use(
  '/api/status-pages',
  distributedRateLimit({ windowMs: 60 * 1000, limit: 60, keyPrefix: 'status-ip' })
);
app.use(
  '/api/public/status',
  distributedRateLimit({ windowMs: 60 * 1000, limit: 180, keyPrefix: 'public-status-ip' })
);
app.use('/api/ops', distributedRateLimit({ windowMs: 60 * 1000, limit: 60, keyPrefix: 'ops-ip' }));
app.use(
  '/api/workspace',
  distributedRateLimit({ windowMs: 60 * 1000, limit: 90, keyPrefix: 'workspace-ip' })
);

app.use(
  '/api/public/heartbeat',
  distributedRateLimit({ windowMs: 60_000, limit: 300, keyPrefix: 'heartbeat-ip' }),
  heartbeatPingRoutes
);
app.use(
  '/api/heartbeats',
  distributedRateLimit({ windowMs: 60_000, limit: 90, keyPrefix: 'heartbeats-ip' }),
  heartbeatRoutes
);

app.get('/api/health', (_req, res) =>
  res.set('Cache-Control', 'no-store').json({
    success: true,
    data: {
      status: 'ok',
      service: 'PulseWatch API',
      version: '2.3.0',
      timestamp: new Date().toISOString()
    }
  })
);
app.get('/api/health/live', (_req, res) =>
  res.set('Cache-Control', 'no-store').json({
    success: true,
    data: { status: 'alive', service: 'PulseWatch API', version: '2.3.0' }
  })
);
app.get('/api/health/ready', readinessHandler);
app.use('/api/auth', authRoutes);
app.use(
  '/api/events',
  distributedRateLimit({ windowMs: 60_000, limit: 60, keyPrefix: 'events-ip' }),
  eventsRoutes
);
app.use('/api/monitors', monitorRoutes);
app.use('/api/status-pages', statusPageRoutes);
app.use('/api/public/status', publicStatusRoutes);
app.use('/api/ops', opsRoutes);
app.use('/api/workspace', workspaceRoutes);
app.use(notFound);
app.use(errorHandler);
export default app;
