# TezVaHalolDaromad — 3×5 Matrix Platforma

Telegram bot orqali ro‘yxatdan o‘tish, **Neon.tech PostgreSQL** ma'lumotlar bazasi, **Admin Panel** va **Railway.app** ga bir zumda deploy qilish uchun tayyor **3×5 Matritsali MLM** tizimi.

## Asosiy imkoniyatlar

- **3×5 Matritsa (3 → 9 → 27 → 81 → 243)**: Har bir ishtirokchining 1-qatori qat'iy 3 kishi bilan cheklangan.
- **Telegram orqali ro‘yxatdan o‘tish**: Yangi foydalanuvchi shunchaki `/start` bosib kira olmaydi — mavjud a'zoning referal havolasi orqali kirib, telefon raqamini yuborishi shart.
- **5 ta ketma-ket daraja (`get_curator_for_level`)**:
  - 1-daraja (`200 000 so'm`) → 1-kuratorga
  - 2-daraja (`300 000 so'm`) → 2-pog‘ona yuqoridagi kuratorga
  - 3-daraja (`1 300 000 so'm`) → 3-pog‘ona yuqoridagi kuratorga
  - 4-daraja (`17 000 000 so'm`) → 4-pog‘ona yuqoridagi kuratorga
  - 5-daraja (`70 000 000 so'm`) → 5-pog‘ona yuqoridagi kuratorga
  - Agar yuqoridagi zanjir tugab qolsa, to‘lov avtomatik **Bosh Adminga** yo‘naltiriladi.
- **Admin Panel (`/admin`)**: Buyurtmalarni tasdiqlash/rad etish, foydalanuvchilarni boshqarish, 3×5 matritsa daraxtini ko‘rish, tranzaksiyalar va to‘lov rekvizitlarini sozlash.

## Railway.app ga deploy qilish

1. Ushbu repozitoriyani GitHub’ga push qiling va Railway’da **Deploy from GitHub repo** ni tanlang.
2. **Neon.tech** da PostgreSQL bazasini oching va `schema.sql` ni ishga tushiring (yoki server o‘zi avtomatik yaratadi).
3. Railway **Variables** bo‘limida `.env.example` dagi o‘zgaruvchilarni kiriting:
   - `DATABASE_URL`
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_BOT_USERNAME`
   - `APP_URL`
   - `JWT_SECRET`
   - `ADMIN_PASSWORD`
   - `ROOT_ADMIN_REF_CODE` (masalan `ADMIN01`)

## Lokal ishga tushirish

```bash
npm install
cp .env.example .env
npm test
npm run build
npm start
```
