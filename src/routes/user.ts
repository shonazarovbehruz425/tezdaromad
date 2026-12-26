import { Router } from 'express';
import { pool, withTransaction } from '../db/pool';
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
import { notifyTelegramUser } from '../bot/telegramBot';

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

/**
 * List incoming & outgoing team join requests ("Yangi jamoa topish")
 */
router.get('/team-requests', async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId!;
    const [incoming, outgoing] = await Promise.all([
      pool.query(
        `SELECT r.*, u.full_name, u.phone, u.referral_code, u.telegram_username, u.telegram_id, u.current_level
         FROM team_join_requests r
         JOIN users u ON u.id = r.requester_id
         WHERE r.target_id = $1
         ORDER BY r.created_at DESC
         LIMIT 30`,
        [userId]
      ),
      pool.query(
        `SELECT r.*, u.full_name, u.phone, u.referral_code, u.telegram_username, u.telegram_id, u.direct_count, u.current_level
         FROM team_join_requests r
         JOIN users u ON u.id = r.target_id
         WHERE r.requester_id = $1
         ORDER BY r.created_at DESC
         LIMIT 30`,
        [userId]
      ),
    ]);

    res.json({
      incoming: incoming.rows,
      outgoing: outgoing.rows,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Find a member who needs a partner (direct_count < 3, prioritizing 2/3)
 * and send them a join request via website + Telegram bot.
 */
router.post('/team-requests/find', async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId!;

    const meRes = await pool.query<UserRow>('SELECT * FROM users WHERE id = $1', [userId]);
    const me = meRes.rows[0];
    if (!me) {
      res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
      return;
    }

    // Find best candidate with open slots (< 3), prioritizing those who have 2/3 (need 3rd)
    // Exclude self, current curator, blocked users, and already-pending targets
    const candidateRes = await pool.query<UserRow>(
      `SELECT u.*
       FROM users u
       WHERE u.id <> $1
         AND u.is_blocked = FALSE
         AND u.direct_count < $2
         AND ($3::bigint IS NULL OR u.id <> $3)
         AND NOT EXISTS (
           SELECT 1 FROM team_join_requests r
           WHERE r.requester_id = $1 AND r.target_id = u.id AND r.status = 'pending'
         )
       ORDER BY u.direct_count DESC, u.current_level DESC, u.id ASC
       LIMIT 1`,
      [userId, MATRIX_WIDTH, me.curator_id]
    );

    if (candidateRes.rows.length === 0) {
      res.status(404).json({
        error: "Hozircha bo'sh joyi bor mos jamoa topilmadi. Keyinroq urinib ko'ring.",
      });
      return;
    }

    const target = candidateRes.rows[0];

    const insertRes = await pool.query(
      `INSERT INTO team_join_requests (requester_id, target_id, status)
       VALUES ($1, $2, 'pending')
       RETURNING *`,
      [userId, target.id]
    );

    const requesterTgLink = me.telegram_username
      ? `https://t.me/${me.telegram_username}`
      : me.telegram_id
      ? `tg://user?id=${me.telegram_id}`
      : '';

    if (target.telegram_id) {
      await notifyTelegramUser(
        target.telegram_id,
        `🤝 Yangi jamoa so'rovi!\n\n` +
          `${me.full_name} (${me.phone}) sizning jamoangizga qo'shilish uchun so'rov yubordi.\n` +
          (requesterTgLink ? `💬 Telegram: ${requesterTgLink}\n\n` : '\n') +
          `Suhbatlashib, to'lovdan so'ng saytdagi «Jamoam» bo'limida «Qabul qilish» tugmasini bosing.`
      );
    }

    const targetTgLink = target.telegram_username
      ? `https://t.me/${target.telegram_username}`
      : target.telegram_id
      ? `tg://user?id=${target.telegram_id}`
      : null;

    res.status(201).json({
      request: insertRes.rows[0],
      target: {
        id: target.id,
        full_name: target.full_name,
        referral_code: target.referral_code,
        direct_count: target.direct_count,
        telegram_link: targetTgLink,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Target accepts an incoming join request -> moves requester under target's 1st line
 */
router.post('/team-requests/:id/accept', async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId!;
    const reqId = req.params.id;

    const result = await withTransaction(async (client) => {
      const reqRes = await client.query(
        'SELECT * FROM team_join_requests WHERE id = $1 AND target_id = $2 FOR UPDATE',
        [reqId, userId]
      );
      if (reqRes.rows.length === 0) {
        throw new Error("So'rov topilmadi.");
      }
      const joinReq = reqRes.rows[0];
      if (joinReq.status !== 'pending') {
        throw new Error("Bu so'rov allaqachon ko'rib chiqilgan.");
      }

      const targetRes = await client.query<UserRow>(
        'SELECT * FROM users WHERE id = $1 FOR UPDATE',
        [userId]
      );
      const target = targetRes.rows[0];
      if (target.direct_count >= MATRIX_WIDTH) {
        throw new Error("Sizning 1-qatoringizdagi 3 ta joy allaqachon to'lgan.");
      }

      const requesterRes = await client.query<UserRow>(
        'SELECT * FROM users WHERE id = $1 FOR UPDATE',
        [joinReq.requester_id]
      );
      const requester = requesterRes.rows[0];

      // Prevent cycle: ensure target is not a descendant of requester
      const cycleCheck = await client.query(
        `WITH RECURSIVE tree AS (
          SELECT id FROM users WHERE id = $1
          UNION ALL
          SELECT u.id FROM users u INNER JOIN tree t ON u.curator_id = t.id
        )
        SELECT 1 FROM tree WHERE id = $2 LIMIT 1`,
        [requester.id, target.id]
      );
      if (cycleCheck.rows.length > 0) {
        throw new Error("O'z pastki hamkoringiz ostiga o'tib bo'lmaydi.");
      }

      if (requester.curator_id && requester.curator_id !== target.id) {
        await client.query(
          'UPDATE users SET direct_count = GREATEST(0, direct_count - 1), updated_at = NOW() WHERE id = $1',
          [requester.curator_id]
        );
      }

      if (requester.curator_id !== target.id) {
        await client.query(
          'UPDATE users SET curator_id = $2, updated_at = NOW() WHERE id = $1',
          [requester.id, target.id]
        );
        await client.query(
          'UPDATE users SET direct_count = direct_count + 1, updated_at = NOW() WHERE id = $1',
          [target.id]
        );
      }

      await client.query(
        `UPDATE team_join_requests SET status = 'accepted', resolved_at = NOW() WHERE id = $1`,
        [reqId]
      );

      return { requester, target };
    });

    if (result.requester.telegram_id) {
      await notifyTelegramUser(
        result.requester.telegram_id,
        `✅ Tabriklaymiz! ${result.target.full_name} sizning jamoaga qo'shilish so'rovingizni qabul qildi.`
      );
    }

    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Target rejects an incoming join request
 */
router.post('/team-requests/:id/reject', async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId!;
    const reqId = req.params.id;
    const { rows } = await pool.query(
      `UPDATE team_join_requests
       SET status = 'rejected', resolved_at = NOW()
       WHERE id = $1 AND target_id = $2 AND status = 'pending'
       RETURNING *`,
      [reqId, userId]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: "Kutilayotgan so'rov topilmadi." });
      return;
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
