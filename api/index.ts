import type { IncomingMessage, ServerResponse } from 'http';
import type express from 'express';
import { createServerApp } from '../server.ts';

let appPromise: Promise<express.Express> | null = null;

function getExpressApp(): Promise<express.Express> {
  if (!appPromise) {
    appPromise = createServerApp().catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const app = await getExpressApp();
  return app(req as Parameters<express.Express>[0], res as Parameters<express.Express>[1]);
}
