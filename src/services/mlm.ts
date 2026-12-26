import crypto from 'crypto';
import { PoolClient } from 'pg';
import { pool, withTransaction } from '../db/pool';

export interface LevelSpec {
  level: number;
  name: string;
  priceUzs: number;
}

export const LEVEL_SPECS: Record<number, LevelSpec> = {
  1: { level: 1, name: '1-daraja (Start)', priceUzs: 200_000 },
  2: { level: 2, name: '2-daraja (Bronze)', priceUzs: 300_000 },
  3: { level: 3, name: '3-daraja (Silver)', priceUzs: 1_300_000 },
  4: { level: 4, name: '4-daraja (Gold)', priceUzs: 17_000_000 },
  5: { level: 5, name: '5-daraja (Diamond)', priceUzs: 70_000_000 },
};

export const MATRIX_WIDTH = 3;
export const MATRIX_DEPTH = 5;
export const MATRIX_CAPACITY_BY_DEPTH = [3, 9, 27, 81, 243];

export interface UserRow {
  id: string;
  telegram_id: string | null;
  telegram_username: string | null;
  full_name: string;
  phone: string;
  payout_card: string;
  payout_card_holder: string;
  referral_code: string;
  curator_id: string | null;
  direct_count: number;
  current_level: number;
  total_earned: string;
  total_spent: string;
  is_root_admin: boolean;
  is_blocked: boolean;
  created_at: string;
}

export interface CuratorResolution {
  recipient: UserRow;
  routedToAdmin: boolean;
  stepsWalked: number;
}

/**
 * Pure chain resolver (useful for unit testing and deterministic verification).
 * Walks `targetLevel` steps up via `getParentId`. If the chain ends before
 * `targetLevel` steps, returns `rootAdminId` with `routedToAdmin = true`.
 */
export function resolveCuratorChain(
  userId: string,
  targetLevel: number,
  getParentId: (id: string) => string | null,
  rootAdminId: string
): { recipientId: string; routedToAdmin: boolean; stepsWalked: number } {
  if (targetLevel < 1 || targetLevel > MATRIX_DEPTH) {
    throw new Error(`Noto'g'ri daraja: ${targetLevel}. 1 dan 5 gacha bo'lishi kerak.`);
  }

  let currentId: string = userId;
  let stepsWalked = 0;

  while (stepsWalked < targetLevel) {
    const parentId = getParentId(currentId);
    if (!parentId) {
      return {
        recipientId: rootAdminId,
        routedToAdmin: true,
        stepsWalked,
      };
    }
    currentId = parentId;
    stepsWalked += 1;
  }

  return {
    recipientId: currentId,
    routedToAdmin: currentId === rootAdminId,
    stepsWalked,
  };
}

/**
 * Database-backed `get_curator_for_level(userId, targetLevel)`:
 * Walks up `targetLevel` upline steps via `curator_id`.
 * If the upline chain ends (NULL), automatically routes payout to the Root Admin.
 */
export async function get_curator_for_level(
  client: PoolClient,
  userId: string,
  targetLevel: number
): Promise<CuratorResolution> {
  if (targetLevel < 1 || targetLevel > MATRIX_DEPTH) {
    throw new Error(`Daraja 1 dan ${MATRIX_DEPTH} gacha bo'lishi kerak.`);
  }

  const adminRes = await client.query<UserRow>(
    'SELECT * FROM users WHERE is_root_admin = TRUE ORDER BY id ASC LIMIT 1'
  );
  if (adminRes.rows.length === 0) {
    throw new Error('Bosh admin tizimda topilmadi.');
  }
  const rootAdmin = adminRes.rows[0];

  let currentId: string | null = userId;
  let stepsWalked = 0;

  while (stepsWalked < targetLevel) {
    const res: { rows: { curator_id: string | null }[] } = await client.query(
      'SELECT curator_id FROM users WHERE id = $1',
      [currentId]
    );
    if (res.rows.length === 0 || !res.rows[0].curator_id) {
      return {
        recipient: rootAdmin,
        routedToAdmin: true,
        stepsWalked,
      };
    }
    currentId = res.rows[0].curator_id;
    stepsWalked += 1;
  }

  const recipientRes = await client.query<UserRow>(
    'SELECT * FROM users WHERE id = $1',
    [currentId]
  );
  if (recipientRes.rows.length === 0) {
    return {
      recipient: rootAdmin,
      routedToAdmin: true,
      stepsWalked,
    };
  }

  const recipient = recipientRes.rows[0];
  return {
    recipient,
    routedToAdmin: recipient.is_root_admin,
    stepsWalked,
  };
}

function generateReferralCode(): string {
  return 'M' + crypto.randomBytes(4).toString('hex').toUpperCase();
}

export interface RegisterInput {
  telegramId: string;
  telegramUsername?: string | null;
  fullName: string;
  phone: string;
  inviterReferralCode: string;
}

/**
 * Registers a new user strictly under an existing member's referral code.
 * Enforces the 3-person direct partner limit (`direct_count < 3`) with row locking.
 */
export async function registerUserWithReferral(input: RegisterInput): Promise<UserRow> {
  const normalizedCode = input.inviterReferralCode.trim().toUpperCase();
  if (!normalizedCode) {
    throw new Error("Taklif kodi (referal kod) kiritilishi shart.");
  }

  return withTransaction(async (client) => {
    // Check if telegram_id or phone already registered
    const existing = await client.query<UserRow>(
      'SELECT * FROM users WHERE telegram_id = $1 OR phone = $2 LIMIT 1',
      [input.telegramId, input.phone]
    );
    if (existing.rows.length > 0) {
      return existing.rows[0];
    }

    // Lock inviter row to prevent race condition exceeding 3 direct partners
    const inviterRes = await client.query<UserRow>(
      'SELECT * FROM users WHERE UPPER(referral_code) = $1 FOR UPDATE',
      [normalizedCode]
    );
    if (inviterRes.rows.length === 0) {
      throw new Error("Bunday taklif kodi mavjud emas. Iltimos, to'g'ri taklif havolasidan foydalaning.");
    }

    const inviter = inviterRes.rows[0];
    if (inviter.is_blocked) {
      throw new Error("Ushbu taklif egasi bloklangan.");
    }
    if (inviter.direct_count >= MATRIX_WIDTH) {
      throw new Error(
        `Taklif qiluvchining (${inviter.full_name}) 1-qatoridagi barcha 3 ta joy to'lgan. Boshqa a'zodan taklif havolasi oling.`
      );
    }

    let refCode = generateReferralCode();
    for (let i = 0; i < 5; i++) {
      const dup = await client.query('SELECT 1 FROM users WHERE referral_code = $1', [refCode]);
      if (dup.rows.length === 0) break;
      refCode = generateReferralCode();
    }

    const insertRes = await client.query<UserRow>(
      `INSERT INTO users (
        telegram_id, telegram_username, full_name, phone, referral_code,
        curator_id, direct_count, current_level, is_root_admin
      ) VALUES ($1, $2, $3, $4, $5, $6, 0, 0, FALSE)
      RETURNING *`,
      [
        input.telegramId,
        input.telegramUsername || null,
        input.fullName.trim() || 'Ishtirokchi',
        input.phone.trim(),
        refCode,
        inviter.id,
      ]
    );

    await client.query(
      'UPDATE users SET direct_count = direct_count + 1, updated_at = NOW() WHERE id = $1',
      [inviter.id]
    );

    return insertRes.rows[0];
  });
}

/**
 * Creates a sequential level purchase order (`current_level + 1`).
 * Cannot skip levels. Resolves the upline recipient via `get_curator_for_level`.
 */
export async function createLevelOrder(
  userId: string,
  targetLevel: number,
  paymentNote: string
) {
  const spec = LEVEL_SPECS[targetLevel];
  if (!spec) {
    throw new Error("Noto'g'ri daraja tanlandi.");
  }

  return withTransaction(async (client) => {
    const userRes = await client.query<UserRow>(
      'SELECT * FROM users WHERE id = $1 FOR UPDATE',
      [userId]
    );
    if (userRes.rows.length === 0) {
      throw new Error('Foydalanuvchi topilmadi.');
    }
    const user = userRes.rows[0];
    if (user.is_blocked) {
      throw new Error('Sizning hisobingiz bloklangan.');
    }

    const expectedNext = user.current_level + 1;
    if (targetLevel !== expectedNext) {
      if (targetLevel <= user.current_level) {
        throw new Error(`Siz ${targetLevel}-darajani allaqachon sotib olgansiz.`);
      }
      throw new Error(
        `Darajalarni sakrab o'tib bo'lmaydi! Avval ${expectedNext}-darajani sotib olishingiz kerak.`
      );
    }

    const pendingRes = await client.query(
      `SELECT id FROM level_orders WHERE buyer_id = $1 AND status = 'pending' LIMIT 1`,
      [userId]
    );
    if (pendingRes.rows.length > 0) {
      throw new Error("Sizda tasdiqlash kutilayotgan faol buyurtma bor. Admin tasdiqlashini kuting.");
    }

    const resolution = await get_curator_for_level(client, userId, targetLevel);

    const orderRes = await client.query(
      `INSERT INTO level_orders (
        buyer_id, recipient_id, target_level, amount_uzs, routed_to_admin, status, payment_note
      ) VALUES ($1, $2, $3, $4, $5, 'pending', $6)
      RETURNING *`,
      [
        userId,
        resolution.recipient.id,
        targetLevel,
        spec.priceUzs,
        resolution.routedToAdmin,
        paymentNote.trim(),
      ]
    );

    return {
      order: orderRes.rows[0],
      recipient: {
        id: resolution.recipient.id,
        full_name: resolution.recipient.full_name,
        phone: resolution.recipient.phone,
        is_root_admin: resolution.recipient.is_root_admin,
      },
      routedToAdmin: resolution.routedToAdmin,
    };
  });
}

/**
 * Approves a pending level order: upgrades buyer level, credits recipient's total_earned,
 * and records an immutable transaction entry.
 */
export async function approveLevelOrder(
  orderId: string,
  approverLabel: string,
  adminNote = ''
) {
  return withTransaction(async (client) => {
    const orderRes = await client.query(
      'SELECT * FROM level_orders WHERE id = $1 FOR UPDATE',
      [orderId]
    );
    if (orderRes.rows.length === 0) {
      throw new Error('Buyurtma topilmadi.');
    }
    const order = orderRes.rows[0];
    if (order.status !== 'pending') {
      throw new Error(`Buyurtma allaqachon '${order.status}' holatida.`);
    }

    const buyerRes = await client.query<UserRow>(
      'SELECT * FROM users WHERE id = $1 FOR UPDATE',
      [order.buyer_id]
    );
    const buyer = buyerRes.rows[0];
    if (order.target_level !== buyer.current_level + 1) {
      throw new Error(
        `Foydalanuvchi darajasi mos kelmadi (hozirgi: ${buyer.current_level}, buyurtma: ${order.target_level}).`
      );
    }

    await client.query(
      `UPDATE level_orders
       SET status = 'approved', approved_by = $2, admin_note = $3, resolved_at = NOW()
       WHERE id = $1`,
      [orderId, approverLabel, adminNote]
    );

    await client.query(
      `UPDATE users
       SET current_level = $2, total_spent = total_spent + $3, updated_at = NOW()
       WHERE id = $1`,
      [buyer.id, order.target_level, order.amount_uzs]
    );

    await client.query(
      `UPDATE users
       SET total_earned = total_earned + $2, updated_at = NOW()
       WHERE id = $1`,
      [order.recipient_id, order.amount_uzs]
    );

    await client.query(
      `INSERT INTO transactions (order_id, from_user_id, to_user_id, level, amount_uzs, routed_to_admin)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        order.id,
        order.buyer_id,
        order.recipient_id,
        order.target_level,
        order.amount_uzs,
        order.routed_to_admin,
      ]
    );

    const recipientRes = await client.query<UserRow>('SELECT * FROM users WHERE id = $1', [
      order.recipient_id,
    ]);

    return {
      orderId: order.id,
      buyer,
      recipient: recipientRes.rows[0],
      targetLevel: order.target_level,
      amountUzs: Number(order.amount_uzs),
      routedToAdmin: order.routed_to_admin,
    };
  });
}

export async function rejectLevelOrder(
  orderId: string,
  approverLabel: string,
  adminNote = ''
) {
  const res = await pool.query(
    `UPDATE level_orders
     SET status = 'rejected', approved_by = $2, admin_note = $3, resolved_at = NOW()
     WHERE id = $1 AND status = 'pending'
     RETURNING *`,
    [orderId, approverLabel, adminNote]
  );
  if (res.rows.length === 0) {
    throw new Error('Kutilayotgan buyurtma topilmadi.');
  }
  return res.rows[0];
}

export interface MatrixNode {
  id: string;
  full_name: string;
  referral_code: string;
  curator_id: string | null;
  direct_count: number;
  current_level: number;
  depth: number;
  is_root_admin: boolean;
  created_at: string;
}

/**
 * Fetches the 3x5 Matrix subtree starting from `rootUserId` up to 5 levels deep.
 */
export async function getMatrixSubtree(rootUserId: string, maxDepth = MATRIX_DEPTH) {
  const res = await pool.query<MatrixNode>(
    `WITH RECURSIVE tree AS (
      SELECT id, full_name, referral_code, curator_id, direct_count, current_level,
             is_root_admin, created_at, 0 AS depth
      FROM users
      WHERE id = $1
      UNION ALL
      SELECT u.id, u.full_name, u.referral_code, u.curator_id, u.direct_count, u.current_level,
             u.is_root_admin, u.created_at, t.depth + 1
      FROM users u
      INNER JOIN tree t ON u.curator_id = t.id
      WHERE t.depth < $2
    )
    SELECT * FROM tree ORDER BY depth ASC, id ASC`,
    [rootUserId, maxDepth]
  );

  const depthCounts: Record<number, { count: number; capacity: number }> = {};
  for (let d = 1; d <= maxDepth; d++) {
    depthCounts[d] = {
      count: res.rows.filter((r) => r.depth === d).length,
      capacity: MATRIX_CAPACITY_BY_DEPTH[d - 1],
    };
  }

  return {
    nodes: res.rows,
    depthCounts,
    totalTeam: res.rows.length - 1,
  };
}
