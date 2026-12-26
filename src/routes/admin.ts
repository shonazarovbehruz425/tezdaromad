import { Router } from 'express';
import { pool, withTransaction } from '../db/pool';
import { config } from '../config';
import { requireAdmin, signAdminToken } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import {
  approveLevelOrder,
  getMatrixSubtree,
  rejectLevelOrder,
} from '../services/mlm';
import { notifyTelegramUser } from '../bot/telegramBot';

const router = Router();

const loginLimiter = createRateLimiter(10, 15 * 60 * 1000);

/**
 * Admin password login
 */
router.post('/login', loginLimiter, (req, res) => {
  const password = String(req.body?.password || '');
  if (!password || password !== config.adminPassword) {
    res.status(401).json({ error: 'Admin paroli noto‘g‘ri.' });
    return;
  }
  const token = signAdminToken();
  res.json({ token });
});

// All routes below require admin JWT
router.use(requireAdmin);

/**
 * Admin overview KPIs
 */
router.get('/stats', async (_req, res) => {
  try {
    const [usersAgg, ordersAgg, txAgg, levelDist, rootAdminRes] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*)::int AS total_users,
          COUNT(*) FILTER (WHERE current_level >= 1)::int AS active_users,
          COUNT(*) FILTER (WHERE direct_count = 3)::int AS full_first_line_users
        FROM users
      `),
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_orders,
          COUNT(*) FILTER (WHERE status = 'approved')::int AS approved_orders
        FROM level_orders
      `),
      pool.query(`
        SELECT
          COALESCE(SUM(amount_uzs), 0)::text AS total_volume_uzs,
          COALESCE(SUM(amount_uzs) FILTER (WHERE routed_to_admin = TRUE), 0)::text AS admin_routed_uzs
        FROM transactions
      `),
      pool.query(`
        SELECT current_level AS level, COUNT(*)::int AS count
        FROM users
        GROUP BY current_level
        ORDER BY current_level ASC
      `),
      pool.query(
        'SELECT id, full_name, referral_code, total_earned, direct_count FROM users WHERE is_root_admin = TRUE LIMIT 1'
      ),
    ]);

    res.json({
      users: usersAgg.rows[0],
      orders: ordersAgg.rows[0],
      transactions: txAgg.rows[0],
      levelDistribution: levelDist.rows,
      rootAdmin: rootAdminRes.rows[0] || null,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * List users with search & pagination
 */
router.get('/users', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const limit = Math.min(100, Math.max(10, Number(req.query.limit || 50)));
    const offset = Math.max(0, Number(req.query.offset || 0));

    const params: any[] = [];
    let where = '';
    if (q) {
      params.push(`%${q}%`);
      where = `WHERE u.full_name ILIKE $1 OR u.phone ILIKE $1 OR u.referral_code ILIKE $1 OR COALESCE(u.telegram_username, '') ILIKE $1`;
    }

    params.push(limit, offset);
    const limitIdx = params.length - 1;
    const offsetIdx = params.length;

    const { rows } = await pool.query(
      `SELECT u.*, c.full_name AS curator_name, c.referral_code AS curator_code
       FROM users u
       LEFT JOIN users c ON c.id = u.curator_id
       ${where}
       ORDER BY u.id DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      params
    );

    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM users u ${where}`,
      q ? [`%${q}%`] : []
    );

    res.json({ users: rows, total: countRes.rows[0].total });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Block or unblock a user
 */
router.patch('/users/:id/block', async (req, res) => {
  try {
    const id = req.params.id;
    const blocked = Boolean(req.body?.is_blocked);
    const { rows } = await pool.query(
      `UPDATE users SET is_blocked = $2, updated_at = NOW()
       WHERE id = $1 AND is_root_admin = FALSE
       RETURNING *`,
      [id, blocked]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'Foydalanuvchi topilmadi yoki bosh adminni bloklab bo‘lmaydi.' });
      return;
    }
    res.json({ user: rows[0] });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Delete a user (only if they have no downline partners; updates curator direct_count)
 */
router.delete('/users/:id', async (req, res) => {
  try {
    const id = req.params.id;
    await withTransaction(async (client) => {
      const userRes = await client.query<{
        id: string;
        curator_id: string | null;
        is_root_admin: boolean;
      }>('SELECT id, curator_id, is_root_admin FROM users WHERE id = $1 FOR UPDATE', [id]);

      if (userRes.rows.length === 0) {
        throw new Error('Foydalanuvchi topilmadi.');
      }
      const target = userRes.rows[0];
      if (target.is_root_admin) {
        throw new Error("Bosh adminni o'chirib bo'lmaydi.");
      }

      const childRes = await client.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM users WHERE curator_id = $1',
        [id]
      );
      if (parseInt(childRes.rows[0].count, 10) > 0) {
        throw new Error(
          "Bu foydalanuvchining ostida hamkorlar bor. Avval pastki hamkorlarni o'chiring."
        );
      }

      const adminRes = await client.query<{ id: string }>(
        'SELECT id FROM users WHERE is_root_admin = TRUE ORDER BY id ASC LIMIT 1'
      );
      const rootAdminId = adminRes.rows[0]?.id;

      if (rootAdminId) {
        await client.query(
          'UPDATE level_orders SET recipient_id = $2 WHERE recipient_id = $1',
          [id, rootAdminId]
        );
        await client.query(
          'UPDATE transactions SET to_user_id = $2 WHERE to_user_id = $1',
          [id, rootAdminId]
        );
      }

      await client.query('DELETE FROM users WHERE id = $1', [id]);

      if (target.curator_id) {
        await client.query(
          'UPDATE users SET direct_count = GREATEST(0, direct_count - 1), updated_at = NOW() WHERE id = $1',
          [target.curator_id]
        );
      }
    });

    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Full organization visual tree starting from Root Admin
 */
router.get('/matrix/full', async (_req, res) => {
  try {
    const adminRes = await pool.query<{ id: string }>(
      'SELECT id FROM users WHERE is_root_admin = TRUE ORDER BY id ASC LIMIT 1'
    );
    if (adminRes.rows.length === 0) {
      res.json({ nodes: [], depthCounts: {}, totalTeam: 0 });
      return;
    }
    const subtree = await getMatrixSubtree(adminRes.rows[0].id, 15);
    res.json(subtree);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Inspect any user's 3x5 matrix tree
 */
router.get('/users/:id/matrix', async (req, res) => {
  try {
    const subtree = await getMatrixSubtree(req.params.id, 5);
    res.json(subtree);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * List level purchase orders (filter by status)
 */
router.get('/orders', async (req, res) => {
  try {
    const status = String(req.query.status || 'pending');
    const where = ['pending', 'approved', 'rejected'].includes(status)
      ? 'WHERE o.status = $1'
      : '';
    const params = where ? [status] : [];

    const { rows } = await pool.query(
      `SELECT o.*,
              b.full_name AS buyer_name, b.phone AS buyer_phone, b.referral_code AS buyer_code,
              r.full_name AS recipient_name, r.phone AS recipient_phone, r.referral_code AS recipient_code
       FROM level_orders o
       JOIN users b ON b.id = o.buyer_id
       JOIN users r ON r.id = o.recipient_id
       ${where}
       ORDER BY o.created_at DESC
       LIMIT 100`,
      params
    );

    res.json({ orders: rows });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Approve a pending level order -> upgrades buyer, credits upline/admin, notifies via Telegram
 */
router.post('/orders/:id/approve', async (req, res) => {
  try {
    const adminNote = String(req.body?.adminNote || '');
    const result = await approveLevelOrder(req.params.id, 'admin', adminNote);

    const formatted = Number(result.amountUzs).toLocaleString('ru-RU');
    if (result.buyer.telegram_id) {
      await notifyTelegramUser(
        result.buyer.telegram_id,
        `✅ Tabriklaymiz! Sizning ${result.targetLevel}-daraja (${formatted} so'm) buyurtmangiz tasdiqlandi.\nEndi sizning darajangiz: ${result.targetLevel}.`
      );
    }
    if (result.recipient.telegram_id && result.recipient.id !== result.buyer.id) {
      await notifyTelegramUser(
        result.recipient.telegram_id,
        `💰 Yangi daromad!\n${result.buyer.full_name} (${result.buyer.referral_code}) ${result.targetLevel}-darajani sotib oldi.\nSizga tushgan summa: ${formatted} so'm.`
      );
    }

    res.json({ success: true, result });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Reject a pending level order
 */
router.post('/orders/:id/reject', async (req, res) => {
  try {
    const adminNote = String(req.body?.adminNote || '');
    const order = await rejectLevelOrder(req.params.id, 'admin', adminNote);

    const buyerRes = await pool.query('SELECT telegram_id FROM users WHERE id = $1', [
      order.buyer_id,
    ]);
    if (buyerRes.rows[0]?.telegram_id) {
      await notifyTelegramUser(
        buyerRes.rows[0].telegram_id,
        `❌ Sizning ${order.target_level}-daraja buyurtmangiz rad etildi.${adminNote ? `\nIzoh: ${adminNote}` : ''}`
      );
    }

    res.json({ success: true, order });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Transactions ledger
 */
router.get('/transactions', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT t.*,
              f.full_name AS from_name, f.referral_code AS from_code,
              u.full_name AS to_name, u.referral_code AS to_code
       FROM transactions t
       JOIN users f ON f.id = t.from_user_id
       JOIN users u ON u.id = t.to_user_id
       ORDER BY t.created_at DESC
       LIMIT 100`
    );
    res.json({ transactions: rows });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Get & update payment settings
 */
router.get('/settings', async (_req, res) => {
  const { rows } = await pool.query<{ key: string; value: string }>('SELECT key, value FROM settings');
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ settings });
});

router.put('/settings', async (req, res) => {
  try {
    const entries = req.body?.settings;
    if (!entries || typeof entries !== 'object') {
      res.status(400).json({ error: 'Sozlamalar formati noto‘g‘ri.' });
      return;
    }

    for (const [key, value] of Object.entries(entries)) {
      await pool.query(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [key, String(value)]
      );
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
