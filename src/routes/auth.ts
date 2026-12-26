import crypto from 'crypto';
import { Router } from 'express';
import { pool } from '../db/pool';
import { config } from '../config';
import { AuthedRequest, requireUser } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { MATRIX_WIDTH, UserRow } from '../services/mlm';

const router = Router();

/**
 * Public config for frontend (no secrets!)
 */
router.get('/public-config', async (_req, res) => {
  res.json({
    botUsername: config.telegramBotUsername,
    appUrl: config.appUrl,
  });
});

/**
 * Checks whether the current URL path matches the secret ADMIN_PATH env var
 * without ever leaking the configured path.
 */
router.get('/check-admin-path', (req, res) => {
  const reqPath = String(req.query.path || '').replace(/^\/+|\/+$/g, '');
  res.json({ isAdminPath: reqPath === config.adminPath });
});

/**
 * Validate a referral code before redirecting user to Telegram Bot
 */
router.get('/referral/:code', async (req, res) => {
  const code = (req.params.code || '').trim().toUpperCase();
  if (!code) {
    res.status(400).json({ valid: false, error: 'Taklif kodi kiritilmagan.' });
    return;
  }

  const { rows } = await pool.query<UserRow>(
    'SELECT id, full_name, referral_code, direct_count, is_blocked FROM users WHERE UPPER(referral_code) = $1 LIMIT 1',
    [code]
  );

  if (rows.length === 0) {
    res.status(404).json({ valid: false, error: 'Bunday taklif kodi topilmadi.' });
    return;
  }

  const inviter = rows[0];
  if (inviter.is_blocked) {
    res.status(403).json({ valid: false, error: 'Ushbu taklif egasi bloklangan.' });
    return;
  }
  if (inviter.direct_count >= MATRIX_WIDTH) {
    res.status(409).json({
      valid: false,
      error: `${inviter.full_name} ning 1-qatoridagi barcha 3 ta joy to'lgan.`,
    });
    return;
  }

  res.json({
    valid: true,
    inviter: {
      full_name: inviter.full_name,
      referral_code: inviter.referral_code,
      slots_remaining: MATRIX_WIDTH - inviter.direct_count,
    },
  });
});

/**
 * Create a web<->telegram auth session so user can click a deep link into Telegram Bot
 * and the web page automatically logs them in once they finish in Telegram.
 */
const sessionLimiter = createRateLimiter(20, 5 * 60 * 1000);

router.post('/telegram/session', sessionLimiter, async (req, res) => {
  try {
    const action = req.body?.action === 'register' ? 'register' : 'login';
    const referralCode = (req.body?.referralCode || '').trim().toUpperCase() || null;

    if (action === 'register') {
      if (!referralCode) {
        res.status(400).json({
          error: "Ro'yxatdan o'tish uchun mavjud a'zoning taklif kodi shart.",
        });
        return;
      }
      const invRes = await pool.query<UserRow>(
        'SELECT id, direct_count, is_blocked FROM users WHERE UPPER(referral_code) = $1 LIMIT 1',
        [referralCode]
      );
      if (invRes.rows.length === 0) {
        res.status(404).json({ error: 'Taklif kodi topilmadi.' });
        return;
      }
      if (invRes.rows[0].is_blocked) {
        res.status(403).json({ error: 'Taklif egasi bloklangan.' });
        return;
      }
      if (invRes.rows[0].direct_count >= MATRIX_WIDTH) {
        res.status(409).json({
          error: "Bu a'zoning 1-qatoridagi 3 ta joy to'lgan. Boshqa taklif kodi kiriting.",
        });
        return;
      }
    }

    const token = crypto.randomBytes(12).toString('hex');
    await pool.query(
      `INSERT INTO telegram_auth_sessions (token, action, referral_code, status)
       VALUES ($1, $2, $3, 'pending')`,
      [token, action, referralCode]
    );

    const startPayload =
      action === 'register' ? `reg_${token}` : `login_${token}`;
    const botLink = config.telegramBotUsername
      ? `https://t.me/${config.telegramBotUsername}?start=${startPayload}`
      : null;

    res.json({
      token,
      action,
      startPayload,
      botLink,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Sessiya yaratishda xatolik.' });
  }
});

/**
 * Poll Telegram auth session status from the web UI
 */
router.get('/telegram/session/:token', async (req, res) => {
  const { token } = req.params;
  const { rows } = await pool.query(
    `SELECT token, action, status, jwt_token, expires_at
     FROM telegram_auth_sessions
     WHERE token = $1 LIMIT 1`,
    [token]
  );

  if (rows.length === 0) {
    res.status(404).json({ error: 'Sessiya topilmadi.' });
    return;
  }

  const session = rows[0];
  if (session.status === 'pending' && new Date(session.expires_at) < new Date()) {
    await pool.query(
      `UPDATE telegram_auth_sessions SET status = 'expired' WHERE token = $1`,
      [token]
    );
    res.json({ status: 'expired' });
    return;
  }

  res.json({
    status: session.status,
    jwtToken: session.status === 'completed' ? session.jwt_token : null,
  });
});

/**
 * Exchange a one-time magic auth token from Telegram inline button for a JWT
 */
router.get('/telegram/magic/:token', async (req, res) => {
  const { token } = req.params;
  const { rows } = await pool.query(
    `UPDATE telegram_auth_sessions
     SET status = 'expired'
     WHERE token = $1 AND status = 'completed' AND expires_at > NOW() AND jwt_token IS NOT NULL
     RETURNING jwt_token`,
    [token]
  );

  if (rows.length === 0) {
    res.status(401).json({ error: 'Kirish havolasi eskirgan yoki allaqachon ishlatilgan.' });
    return;
  }

  res.json({ jwtToken: rows[0].jwt_token });
});

/**
 * Current authenticated user profile
 */
router.get('/me', requireUser, async (req: AuthedRequest, res) => {
  const { rows } = await pool.query<UserRow>(
    `SELECT id, telegram_id, telegram_username, full_name, phone, referral_code,
            curator_id, direct_count, current_level, total_earned, total_spent,
            is_root_admin, is_blocked, created_at
     FROM users WHERE id = $1 LIMIT 1`,
    [req.auth!.userId]
  );

  if (rows.length === 0) {
    res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
    return;
  }

  res.json({ user: rows[0] });
});

export default router;
