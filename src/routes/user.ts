import { Router } from 'express';
import { pool } from '../db/pool';
import { AuthedRequest, requireUser } from '../middleware/auth';
import {
  LEVEL_SPECS,
  MATRIX_CAPACITY_BY_DEPTH,
  MATRIX_WIDTH,
  UserRow,
  createLevelOrder,
  getMatrixSubtree,
  get_curator_for_level,
} from '../services/mlm';
import { config } from '../config';

const router = Router();

router.use(requireUser);

/**
 * Full user dashboard summary: profile, upline chain, direct partners, orders, payouts, settings
 */
router.get('/dashboard', async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId!;
    const userRes = await pool.query<UserRow>('SELECT * FROM users WHERE id = $1', [userId]);
    if (userRes.rows.length === 0) {
      res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
      return;
    }
    const user = userRes.rows[0];

    // Direct curator
    let directCurator = null;
    if (user.curator_id) {
      const cRes = await pool.query(
        'SELECT id, full_name, phone, referral_code, current_level FROM users WHERE id = $1',
        [user.curator_id]
      );
      directCurator = cRes.rows[0] || null;
    }

    // Direct 1st-line partners (max 3)
    const directPartnersRes = await pool.query(
      `SELECT id, full_name, phone, referral_code, current_level, direct_count, created_at
       FROM users WHERE curator_id = $1 ORDER BY id ASC`,
      [userId]
    );

    // Upline preview for all 5 levels using get_curator_for_level
    const client = await pool.connect();
    const levelTargets = [];
    try {
      for (let lvl = 1; lvl <= 5; lvl++) {
        const resolution = await get_curator_for_level(client, userId, lvl);
        levelTargets.push({
          level: lvl,
          name: LEVEL_SPECS[lvl].name,
          priceUzs: LEVEL_SPECS[lvl].priceUzs,
          recipient: {
            id: resolution.recipient.id,
            full_name: resolution.recipient.full_name,
            phone: resolution.recipient.phone,
            payout_card: resolution.recipient.payout_card,
            payout_card_holder: resolution.recipient.payout_card_holder,
            is_root_admin: resolution.recipient.is_root_admin,
          },
          routedToAdmin: resolution.routedToAdmin,
        });
      }
    } finally {
      client.release();
    }

    // My orders
    const ordersRes = await pool.query(
      `SELECT o.*, r.full_name AS recipient_name, r.phone AS recipient_phone
       FROM level_orders o
       JOIN users r ON r.id = o.recipient_id
       WHERE o.buyer_id = $1
       ORDER BY o.created_at DESC
       LIMIT 20`,
      [userId]
    );

    // Incoming payouts (transactions where I am recipient)
    const payoutsRes = await pool.query(
      `SELECT t.*, f.full_name AS from_name, f.referral_code AS from_code
       FROM transactions t
       JOIN users f ON f.id = t.from_user_id
       WHERE t.to_user_id = $1
       ORDER BY t.created_at DESC
       LIMIT 30`,
      [userId]
    );

    // Payment settings
    const settingsRes = await pool.query<{ key: string; value: string }>(
      'SELECT key, value FROM settings'
    );
    const settings: Record<string, string> = {};
    for (const row of settingsRes.rows) {
      settings[row.key] = row.value;
    }

    const subtree = await getMatrixSubtree(userId, 5);

    res.json({
      user,
      directCurator,
      directPartners: directPartnersRes.rows,
      slotsRemaining: Math.max(0, MATRIX_WIDTH - user.direct_count),
      levelTargets,
      orders: ordersRes.rows,
      payouts: payoutsRes.rows,
      settings,
      matrixSummary: {
        totalTeam: subtree.totalTeam,
        depthCounts: subtree.depthCounts,
        capacities: MATRIX_CAPACITY_BY_DEPTH,
      },
      inviteLinks: {
        web: config.appUrl ? `${config.appUrl}/?ref=${user.referral_code}` : `/?ref=${user.referral_code}`,
        telegram: config.telegramBotUsername
          ? `https://t.me/${config.telegramBotUsername}?start=${user.referral_code}`
          : null,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Dashboard yuklashda xatolik.' });
  }
});

/**
 * Full 3x5 matrix tree for the authenticated user
 */
router.get('/matrix', async (req: AuthedRequest, res) => {
  try {
    const subtree = await getMatrixSubtree(req.auth!.userId!, 5);
    res.json(subtree);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Update user's own payout card
 */
router.put('/payout-card', async (req: AuthedRequest, res) => {
  try {
    const card = String(req.body?.payout_card || '').trim();
    const holder = String(req.body?.payout_card_holder || '').trim();
    if (card.length < 8 || card.length > 32) {
      res.status(400).json({ error: "Karta raqami noto'g'ri." });
      return;
    }
    const { rows } = await pool.query<UserRow>(
      `UPDATE users SET payout_card = $2, payout_card_holder = $3, updated_at = NOW()
       WHERE id = $1 RETURNING payout_card, payout_card_holder`,
      [req.auth!.userId!, card, holder]
    );
    res.json({ success: true, ...rows[0] });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Submit a sequential level purchase order
 */
router.post('/orders', async (req: AuthedRequest, res) => {
  try {
    const targetLevel = Number(req.body?.targetLevel);
    const paymentNote = String(req.body?.paymentNote || '');

    const result = await createLevelOrder(req.auth!.userId!, targetLevel, paymentNote);
    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Buyurtma yaratib bo‘lmadi.' });
  }
});

export default router;
