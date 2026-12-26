import crypto from 'crypto';
import { Bot, InlineKeyboard, Keyboard } from 'grammy';
import { config } from '../config';
import { pool } from '../db/pool';
import { signUserToken } from '../middleware/auth';
import { MATRIX_WIDTH, UserRow, registerUserWithReferral } from '../services/mlm';

let botInstance: Bot | null = null;

async function createMagicLoginUrl(user: UserRow): Promise<string | null> {
  if (!config.appUrl) return null;
  const magicToken = crypto.randomBytes(12).toString('hex');
  const jwtToken = signUserToken(user.id, user.is_root_admin);
  await pool.query(
    `INSERT INTO telegram_auth_sessions (token, action, user_id, status, jwt_token)
     VALUES ($1, 'login', $2, 'completed', $3)`,
    [magicToken, user.id, jwtToken]
  );
  return `${config.appUrl}/?auth=${magicToken}`;
}

function buildLoginReplyMarkup(magicUrl: string | null): InlineKeyboard | undefined {
  if (magicUrl && magicUrl.startsWith('https://')) {
    return new InlineKeyboard().url('🌐 Shaxsiy kabinetga kirish', magicUrl);
  }
  return undefined;
}

export function getBot(): Bot | null {
  return botInstance;
}

export async function notifyTelegramUser(telegramId: string, text: string): Promise<void> {
  if (!botInstance || !telegramId) return;
  try {
    await botInstance.api.sendMessage(telegramId, text);
  } catch (err: any) {
    console.warn(`[Bot] Could not notify ${telegramId}:`, err.message);
  }
}

export async function startTelegramBot(): Promise<Bot | null> {
  if (!config.telegramBotToken) {
    console.warn('[Bot] TELEGRAM_BOT_TOKEN is not set. Telegram bot disabled.');
    return null;
  }

  const bot = new Bot(config.telegramBotToken);
  botInstance = bot;

  bot.command('start', async (ctx) => {
    const tgUser = ctx.from;
    if (!tgUser) return;

    const tgId = String(tgUser.id);
    const payload = (ctx.match || '').trim();

    // Check if user is already registered
    const existingRes = await pool.query<UserRow>(
      'SELECT * FROM users WHERE telegram_id = $1 LIMIT 1',
      [tgId]
    );
    const existingUser = existingRes.rows[0] || null;

    // Handle web login deep-link: /start login_<token>
    if (payload.startsWith('login_')) {
      const token = payload.slice('login_'.length);
      if (!existingUser) {
        await ctx.reply(
          "❌ Siz hali ro'yxatdan o'tmagansiz.\n\n" +
            "Ro'yxatdan o'tish uchun mavjud a'zoning taklif havolasi (referal kodi) orqali kirishingiz kerak."
        );
        return;
      }
      if (existingUser.is_blocked) {
        await ctx.reply("🚫 Sizning hisobingiz bloklangan.");
        return;
      }

      const jwtToken = signUserToken(existingUser.id, existingUser.is_root_admin);
      const upd = await pool.query(
        `UPDATE telegram_auth_sessions
         SET status = 'completed', user_id = $2, jwt_token = $3
         WHERE token = $1 AND action = 'login' AND status = 'pending'
         RETURNING token`,
        [token, existingUser.id, jwtToken]
      );

      const magicUrl = await createMagicLoginUrl(existingUser);
      const inlineKb = buildLoginReplyMarkup(magicUrl);

      if (upd.rows.length > 0) {
        await ctx.reply(
          `✅ Assalomu alaykum, ${existingUser.full_name}!\n\n` +
            `Saytga kirish tasdiqlandi. Quyidagi tugma orqali kabinetga kiring:` +
            (!inlineKb && magicUrl ? `\n${magicUrl}` : ''),
          inlineKb ? { reply_markup: inlineKb } : undefined
        );
      } else {
        await ctx.reply(
          `👋 Xush kelibsiz, ${existingUser.full_name}!\n` +
            `Darajangiz: ${existingUser.current_level} | 1-qator: ${existingUser.direct_count}/3\n` +
            `Taklif kodingiz: ${existingUser.referral_code}` +
            (!inlineKb && magicUrl ? `\n\n🌐 Kabinetga kirish:\n${magicUrl}` : ''),
          inlineKb ? { reply_markup: inlineKb } : undefined
        );
      }
      return;
    }

    // If already registered and came with /start or referral link
    if (existingUser) {
      const inviteLink = config.appUrl
        ? `${config.appUrl}/?ref=${existingUser.referral_code}`
        : `/?ref=${existingUser.referral_code}`;
      const magicUrl = await createMagicLoginUrl(existingUser);
      const inlineKb = buildLoginReplyMarkup(magicUrl);

      await ctx.reply(
        `👋 Xush kelibsiz, ${existingUser.full_name}!\n\n` +
          `📊 Darajangiz: ${existingUser.current_level}-daraja\n` +
          `👥 1-qator hamkorlar: ${existingUser.direct_count} / ${MATRIX_WIDTH}\n` +
          `🔗 Taklif kodingiz: \`${existingUser.referral_code}\`\n` +
          `📨 Taklif havolangiz:\n${inviteLink}` +
          (!inlineKb && magicUrl ? `\n\n🌐 Shaxsiy kabinet: ${magicUrl}` : ''),
        {
          parse_mode: 'Markdown',
          ...(inlineKb ? { reply_markup: inlineKb } : {}),
        }
      );
      return;
    }

    // New user registration flow!
    // Rule: Plain /start WITHOUT a valid referral code CANNOT register!
    if (!payload) {
      await ctx.reply(
        "⛔ Shunchaki /start bosish orqali ro'yxatdan o'tish mumkin emas!\n\n" +
          "TezVaHalolDaromad platformasiga faqat mavjud a'zoning taklif havolasi orqali qo'shilishingiz mumkin."
      );
      return;
    }

    let referralCode = payload;
    let sessionToken: string | undefined;

    if (payload.startsWith('reg_')) {
      sessionToken = payload.slice('reg_'.length);
      const sessRes = await pool.query<{ referral_code: string | null; status: string }>(
        'SELECT referral_code, status FROM telegram_auth_sessions WHERE token = $1 LIMIT 1',
        [sessionToken]
      );
      if (sessRes.rows.length === 0 || !sessRes.rows[0].referral_code) {
        await ctx.reply("❌ Ro'yxatdan o'tish sessiyasi topilmadi yoki muddati tugagan. Saytdan qayta urinib ko'ring.");
        return;
      }
      referralCode = sessRes.rows[0].referral_code;
    }

    // Verify referral code & 3-person direct limit
    const inviterRes = await pool.query<UserRow>(
      'SELECT * FROM users WHERE UPPER(referral_code) = $1 LIMIT 1',
      [referralCode.trim().toUpperCase()]
    );
    if (inviterRes.rows.length === 0) {
      await ctx.reply("❌ Bunday taklif kodi topilmadi. Iltimos, to'g'ri taklif havolasidan foydalaning.");
      return;
    }
    const inviter = inviterRes.rows[0];
    if (inviter.is_blocked) {
      await ctx.reply("🚫 Ushbu taklif egasi bloklangan.");
      return;
    }
    if (inviter.direct_count >= MATRIX_WIDTH) {
      await ctx.reply(
        `⚠️ ${inviter.full_name} ning 1-qatoridagi barcha 3 ta joy allaqachon to'lgan (${inviter.direct_count}/3).\n\n` +
          `Boshqa ishtirokchidan taklif havolasi oling.`
      );
      return;
    }

    await pool.query(
      `INSERT INTO bot_pending_registrations (telegram_id, referral_code, session_token, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '30 minutes')
       ON CONFLICT (telegram_id) DO UPDATE SET
         referral_code = EXCLUDED.referral_code,
         session_token = EXCLUDED.session_token,
         expires_at = EXCLUDED.expires_at`,
      [tgId, inviter.referral_code, sessionToken || null]
    );

    const contactKeyboard = new Keyboard()
      .requestContact('📱 Telefon raqamni yuborish')
      .resized()
      .oneTime();

    await ctx.reply(
      `👋 Assalomu alaykum! Sizni **${inviter.full_name}** taklif qildi.\n\n` +
        `Ro'yxatdan o'tishni yakunlash uchun quyidagi tugmani bosib telefon raqamingizni yuboring:`,
      {
        parse_mode: 'Markdown',
        reply_markup: contactKeyboard,
      }
    );
  });

  bot.on('message:contact', async (ctx) => {
    const tgUser = ctx.from;
    const contact = ctx.message.contact;
    if (!tgUser || !contact) return;

    const tgId = String(tgUser.id);
    if (contact.user_id && String(contact.user_id) !== tgId) {
      await ctx.reply("❌ Iltimos, faqat o'zingizning telefon raqamingizni yuboring.");
      return;
    }

    const pendingRes = await pool.query<{
      referral_code: string;
      session_token: string | null;
    }>(
      `SELECT referral_code, session_token FROM bot_pending_registrations
       WHERE telegram_id = $1 AND expires_at > NOW() LIMIT 1`,
      [tgId]
    );
    const pending = pendingRes.rows[0];
    if (!pending) {
      await ctx.reply(
        "⛔ Ro'yxatdan o'tish sessiyasi topilmadi. Taklif havolasi orqali qayta /start bosing.",
        { reply_markup: { remove_keyboard: true } }
      );
      return;
    }

    try {
      const fullName =
        [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') ||
        contact.first_name ||
        'Ishtirokchi';

      const phone = contact.phone_number.startsWith('+')
        ? contact.phone_number
        : `+${contact.phone_number}`;

      const user = await registerUserWithReferral({
        telegramId: tgId,
        telegramUsername: tgUser.username || null,
        fullName,
        phone,
        inviterReferralCode: pending.referral_code,
      });

      await pool.query('DELETE FROM bot_pending_registrations WHERE telegram_id = $1', [tgId]);

      if (pending.session_token) {
        const jwtToken = signUserToken(user.id, user.is_root_admin);
        await pool.query(
          `UPDATE telegram_auth_sessions
           SET status = 'completed', user_id = $2, jwt_token = $3
           WHERE token = $1`,
          [pending.session_token, user.id, jwtToken]
        );
      }

      const inviteLink = config.appUrl
        ? `${config.appUrl}/?ref=${user.referral_code}`
        : `/?ref=${user.referral_code}`;
      const magicUrl = await createMagicLoginUrl(user);
      const inlineKb = buildLoginReplyMarkup(magicUrl);

      await ctx.reply(
        `🎉 Tabriklaymiz, ${user.full_name}! Siz muvaffaqiyatli ro'yxatdan o'tdingiz!\n\n` +
          `📱 Telefon: ${user.phone}\n` +
          `🔗 Shaxsiy taklif kodingiz: \`${user.referral_code}\`\n` +
          `📨 Do'stlaringizni taklif qilish havolasi (maksimum 3 kishi):\n${inviteLink}` +
          (!inlineKb && magicUrl ? `\n\n🌐 Shaxsiy kabinetga kirish:\n${magicUrl}` : ''),
        {
          parse_mode: 'Markdown',
          reply_markup: { remove_keyboard: true },
        }
      );

      if (inlineKb) {
        await ctx.reply('👇 Quyidagi tugmani bosib shaxsiy kabinetingizga kiring:', {
          reply_markup: inlineKb,
        });
      }
    } catch (err: any) {
      await pool.query('DELETE FROM bot_pending_registrations WHERE telegram_id = $1', [tgId]);
      await ctx.reply(`❌ Xatolik: ${err.message}`, {
        reply_markup: { remove_keyboard: true },
      });
    }
  });

  bot.catch((err) => {
    console.error('[Bot] Error:', err.message);
  });

  if (config.telegramMode === 'webhook' && config.appUrl) {
    const webhookUrl = `${config.appUrl}/api/telegram/webhook`;
    await bot.api.setWebhook(webhookUrl);
    console.log(`[Bot] Webhook set to ${webhookUrl}`);
  } else {
    bot.start({
      onStart: (botInfo) => {
        console.log(`[Bot] Started long-polling as @${botInfo.username}`);
      },
    });
  }

  return bot;
}
