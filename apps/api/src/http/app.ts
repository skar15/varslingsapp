import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import { createHash } from 'node:crypto';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { jsonSchemaTransform, serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Ctx } from '../context';
import { devModeEnabled } from '../env';
import { registerErrorHandler } from './errors';
import { adminRoutes } from './routes/admin';
import { devRoutes } from './routes/dev';
import { alertRoutes } from './routes/alerts';
import { meRoutes } from './routes/me';
import { objectRoutes } from './routes/objects';
import { proposalRoutes } from './routes/proposals';
import { publicRoutes } from './routes/public';
import { userRoutes } from './routes/users';

function isLoopbackOrigin(origin: string): boolean {
  try {
    const { protocol, hostname } = new URL(origin);
    return (protocol === 'http:' || protocol === 'https:') && ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  } catch {
    return false;
  }
}

export async function buildApp(ctx: Ctx, opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    loggerInstance: opts.logger === false ? undefined : (ctx.log as unknown as FastifyBaseLogger),
    trustProxy: true,
    bodyLimit: 512 * 1024,
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app, ctx.env.APP_ENV);

  const allowedOrigins = ctx.env.CORS_ORIGINS.split(',').map((s) => s.trim());
  // Dev mode: the web app may end up on another port (Next.js moves to 3001 when 3000 is busy) or be opened
  // through 127.0.0.1, so any loopback origin is allowed in addition to CORS_ORIGINS. Never outside dev mode.
  const devMode = devModeEnabled(ctx.env);
  await app.register(cors, {
    origin: devMode ? (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin) || isLoopbackOrigin(origin)) : allowedOrigins,
    credentials: false,
  });
  // Per user (bearer token) and per IP.
  await app.register(rateLimit, {
    max: ctx.env.APP_ENV === 'test' ? 10_000 : 300,
    timeWindow: '1 minute',
    keyGenerator: (req) => {
      const auth = req.headers.authorization;
      return auth ? `u:${createHash('sha1').update(auth).digest('hex')}` : `ip:${req.ip}`;
    },
  });
  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: { title: 'Varslingsapp API', version: '1.0.0', description: 'REST API for the Varslingsapp web and mobile clients.' },
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
      security: [{ bearer: [] }],
    },
    transform: jsonSchemaTransform,
  });

  await app.register(
    async (v1) => {
      await publicRoutes(v1, ctx);
      await meRoutes(v1, ctx);
      await userRoutes(v1, ctx);
      await objectRoutes(v1, ctx);
      await alertRoutes(v1, ctx);
      await proposalRoutes(v1, ctx);
      await adminRoutes(v1, ctx);
      await devRoutes(v1, ctx);
      v1.get('/openapi.json', { schema: { hide: true } }, async () => app.swagger());
    },
    { prefix: '/v1' },
  );
  return app as unknown as FastifyInstance;
}
