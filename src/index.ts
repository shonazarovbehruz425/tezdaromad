import path from 'path';
import fs from 'fs';
import express from 'express';
import cors from 'cors';
import { webhookCallback } from 'grammy';
import { config } from './config';
import { pool } from './db/pool';
import { ensureDatabaseInitialized } from './db/init';
import { getBot, startTelegramBot } from './bot/telegramBot';
import authRoutes from './routes/auth';
import userRoutes from './routes/user';
import adminRoutes from './routes/admin';

async function bootstrap() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  // Healthcheck for Railway
  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ ok: true, db: 'connected' });
    } catch (err: any) {
      res.status(500).json({ ok: false, db: 'error', message: err.message });
    }
  });

  // API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/user', userRoutes);
  app.use('/api/admin', adminRoutes);

  // Telegram webhook endpoint (used when TELEGRAM_MODE=webhook)
  app.post('/api/telegram/webhook', (req, res) => {
    const bot = getBot();
    if (!bot) {
      res.status(503).send('Bot not initialized');
      return;
    }
    return webhookCallback(bot, 'express')(req, res);
  });

  // Serve built React frontend
  const clientDistDir = path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.send('Matrix 3x5 MLM API is running. Run `npm run build:client` to build the UI.');
    });
  }

  // Initialize database schema & seed Root Admin
  if (config.databaseUrl) {
    await ensureDatabaseInitialized();
  }

  // Start Telegram Bot
  const bot = await startTelegramBot();

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`[Server] Matrix 3x5 MLM listening on port ${config.port}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[Server] ${signal} received, shutting down gracefully...`);
    server.close();
    if (bot) {
      await bot.stop().catch(() => {});
    }
    await pool.end().catch(() => {});
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('[Fatal] Failed to start server:', err);
  process.exit(1);
});
