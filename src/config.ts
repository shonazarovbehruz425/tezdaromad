import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  appUrl: (process.env.APP_URL || '').replace(/\/+$/, ''),
  databaseUrl: process.env.DATABASE_URL || '',
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
  telegramBotUsername: (process.env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, ''),
  telegramMode: (process.env.TELEGRAM_MODE || 'polling').toLowerCase(),
  jwtSecret: process.env.JWT_SECRET || 'dev-jwt-secret-change-in-production',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin12345',
  adminPath: (process.env.ADMIN_PATH || 'admin').replace(/^\/+|\/+$/g, '') || 'admin',
  adminTelegramIds: (process.env.ADMIN_TELEGRAM_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  rootAdmin: {
    name: process.env.ROOT_ADMIN_NAME || 'Bosh Admin',
    phone: process.env.ROOT_ADMIN_PHONE || '+998900000000',
    refCode: (process.env.ROOT_ADMIN_REF_CODE || 'ADMIN01').toUpperCase(),
    telegramId: process.env.ROOT_ADMIN_TELEGRAM_ID
      ? BigInt(process.env.ROOT_ADMIN_TELEGRAM_ID).toString()
      : null,
  },
};
