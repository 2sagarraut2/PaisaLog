import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Express } from 'express';
import { dirname } from 'path';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(helmet());
  // CORS: allowlist from CORS_ORIGINS (comma-separated). Entries may contain `*`
  // wildcards (e.g. https://*.trycloudflare.com) — the `cors` package only does
  // exact matching on lists, so wildcard patterns are compiled here.
  const corsPatterns = (process.env.CORS_ORIGINS ?? '*').split(',').map((s) => s.trim()).filter(Boolean);
  const originOk = (origin: string | undefined, cb: (e: Error | null, allow: boolean) => void) => {
    if (!origin) return cb(null, true); // same-origin/curl/native
    for (const p of corsPatterns) {
      if (p === '*') return cb(null, true);
      if (!p.includes('*')) { if (origin === p) return cb(null, true); continue; }
      const rx = new RegExp('^' + p.split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
      if (rx.test(origin)) return cb(null, true);
    }
    cb(null, false);
  };
  app.enableCors({ origin: originOk, credentials: true });
  app.setGlobalPrefix(''); // routes carry /v1 explicitly (API versioning)

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip unknown fields — never trust extra payload keys
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Swagger UI served 100% same-origin from the bundled swagger-ui-dist —
  // no CDN assets, so /docs opens on locked-down or offline networks too.
  const swagger = new DocumentBuilder()
    .setTitle('PaisaLog API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swagger);
  const expressApp = app.getHttpAdapter().getInstance() as Express;
  const uiDist = dirname(require.resolve('swagger-ui-dist'));
  expressApp.use('/docs-assets', require('express').static(uiDist));
  expressApp.get('/docs-json', (_req, res) => res.json(document));
  expressApp.get('/docs-assets/init.js', (_req, res) => {
    res.type('application/javascript').send(
      'window.ui = SwaggerUIBundle({ url: "/docs-json", dom_id: "#swagger-ui", deepLinking: true, presets: [SwaggerUIBundle.presets.apis], layout: "BaseLayout" });',
    );
  });
  expressApp.get('/docs', (_req, res) => {
    res
      .type('html')
      .send(
        `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><title>PaisaLog API — Swagger</title>` +
          `<meta name="viewport" content="width=device-width, initial-scale=1"/>` +
          `<link rel="stylesheet" href="/docs-assets/swagger-ui.css"/></head>` +
          `<body><div id="swagger-ui"></div>` +
          `<script src="/docs-assets/swagger-ui-bundle.js" charset="UTF-8"></script>` +
          `<script src="/docs-assets/init.js"></script></body></html>`,
      );
  });

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`PaisaLog API on :${port} — docs at /docs (offline-capable, no CDN)`);
}
void bootstrap();
