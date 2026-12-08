# Maison Erdene

Баталгааны гэрчилгээтэй тансаг зэрэглэлийн цүнхний онлайн дэлгүүр. SWE334 Internet Programming хичээлийн улирлын төсөл.

**Maison Erdene бол зохиомол брэнд.** Загвар, лого нь энэ төсөлд зориулж шинээр хийгдсэн бөгөөд аль нэг бодит брэндтэй холбоогүй. Цүнхний зураг, кампанит бичлэгийг AI-аар (Gemini) бүтээсэн. Зураггүй цүнхний зургийг `scripts/generate-bag-art.mjs` скрипт зурдаг. Тусламжийн төвийн утас, имэйл, хаяг нь жишээ утга (`src/lib/contact.js`).

## Төслийн зорилго

Монголд тансаг зэрэглэлийн цүнх худалдан авагчид албан ёсны онлайн суваг ховор, хуурамч барааны эрсдэл өндөр байдаг. Энэ дэлгүүрт цүнх бүрд төлбөр баталгаажмагц давтагдашгүй сериал дугаар олгогдож, жинхэнэ эсэхийг нь хэн ч `/verify` хуудсаар шалгах боломжтой.

Дэлгэрэнгүй: [docs/DESIGN.md](docs/DESIGN.md) (хэрэглэгчийн урсгал, ERD, RLS, төлбөрийн урсгал).

## Хамгаалалтын материал

| Материал | Файл |
|---|---|
| Амьд сайт | [maison-erdene.vercel.app](https://maison-erdene.vercel.app) |
| Илтгэл (PPT, PDF) | [docs/presentation](docs/presentation) |
| Wireframe | [docs/wireframes/wireframes.pdf](docs/wireframes/wireframes.pdf) |
| ERD | [docs/erd.png](docs/erd.png) |

## Технологи

| Хэсэг | Технологи |
|---|---|
| Frontend | React + JavaScript (Vite), React Router, Tailwind CSS, Recharts |
| Backend | Supabase: Auth, PostgreSQL, Storage, RLS, Edge Functions |
| Төлбөр | QPay Merchant API v2: QR нэхэмжлэх + callback webhook. Туршилтад төслийн өөрийн QPay симулятор |
| Байршуулалт | GitHub + Vercel |

## Суулгах заавар (local)

Шаардлагатай: Node.js 20+, Supabase бүртгэл, QPay merchant (sandbox) эрх.

### 1. Кодоо суулгах

```bash
npm install
```

```bash
cp .env.example .env
```

`.env` файлд Supabase-ийн Project Settings > API хэсгээс URL болон anon түлхүүрийг оруулна.

### 2. Өгөгдлийн сан

```bash
npx supabase login
```

```bash
npx supabase link --project-ref ТАНЫ_PROJECT_REF
```

```bash
npx supabase db push
```

Дараа нь Supabase-ийн SQL Editor дээр `supabase/seed.sql` файлын агуулгыг ажиллуулж, жишээ бүтээгдэхүүнээ оруулна.

### 3. Төлбөрийн функц (QPay)

Бүх төлбөрийн код нэг функцэд: `supabase/functions/qpay/index.ts`. QPay-ийн нэвтрэх мэдээлэл, callback-ийн нууц үгийг Supabase secrets-д хадгална (frontend кодод хэзээ ч бичихгүй):

```bash
npx supabase secrets set QPAY_CLIENT_ID=... QPAY_CLIENT_SECRET=... QPAY_INVOICE_CODE=...
```

```bash
npx supabase secrets set QPAY_CALLBACK_SECRET=урт-санамсаргүй-тэмдэгт-мөр
```

```bash
npx supabase functions deploy qpay
```

- `QPAY_CLIENT_ID`, `QPAY_CLIENT_SECRET`, `QPAY_INVOICE_CODE`: QPay-ээс (эсвэл багшаас) авсан sandbox merchant мэдээлэл.
- `QPAY_CALLBACK_SECRET`: өөрөө зохиосон урт санамсаргүй үг. QPay-ийн callback URL-д орох бөгөөд танихгүй хүн callback-ийг дуудахаас хамгаална.
- `QPAY_BASE_URL`: заавал биш. Өгөхгүй бол sandbox (`https://merchant-sandbox.qpay.mn/v2`). Жинхэнэ орчинд `https://merchant.qpay.mn/v2`.

Callback (webhook) хаяг автоматаар `https://ТАНЫ_PROJECT_REF.supabase.co/functions/v1/qpay/callback` болно. Нэхэмжлэх бүрд функц өөрөө дамжуулдаг тул QPay дээр тусад нь тохируулах шаардлагагүй.

Төлөгдөөгүй захиалгыг 30 минутын дараа цуцлах ажлыг `0005_qpay.sql` migration `pg_cron`-оор 5 минут тутам ажиллуулна. Supabase > Integrations > Cron хэсэгт `expire-pending-orders` ажил харагдах ёстой.

### QPay симулятор (туршилтын орчин)

QPay sandbox-ийн нэвтрэх мэдээллийг олон нийтэд нийтэлдэггүй. Тиймээс төсөлд өөрийн QPay симулятор бий: `supabase/functions/qpay-sandbox`. Энэ функц QPay-ийн Merchant API v2-ийн яг ижил дуудлагуудад (`/v2/auth/token`, `/v2/invoice`, `/v2/payment/check`) ижил хэлбэрийн хариу өгнө. `qpay` функц ялгааг нь мэдэхгүй, код нь өөрчлөгдөхгүй. Жинхэнэ мөнгө шилжихгүй.

QR код нь сайтын `/qpay-sandbox/:invoiceId` хуудсыг нээнэ. Тэнд «Төлөх» дарахад симулятор нэхэмжлэхийг төлөгдсөн болгоод, жинхэнэ QPay шиг дэлгүүрийн callback (webhook)-ийг дуудна. Дэлгүүр дараа нь `/v2/payment/check`-ээр баталгаажуулж захиалгыг «Төлөгдсөн» болгоно.

Симуляторыг асаах:

1. SQL Editor дээр `supabase/migrations/0006_qpay_sandbox.sql`-ийг ажиллуулна.
2. `qpay-sandbox` функцийг байршуулж, Verify JWT-ийг унтраана.
3. Secrets-д хоёрыг нэмнэ:
   - `QPAY_BASE_URL` = `https://ТАНЫ_PROJECT_REF.supabase.co/functions/v1/qpay-sandbox/v2`
   - `QPAY_CALLBACK_SECRET` = урт санамсаргүй үг
4. `SITE_URL` secret нь сайтын хаяг байх ёстой (жишээ нь `https://maison-erdene.vercel.app`). QR код энэ хаяг руу заана.

`QPAY_CLIENT_ID`, `QPAY_CLIENT_SECRET`, `QPAY_INVOICE_CODE` симуляторт заавал биш. Өгвөл симулятор тэдгээрийг QPay шиг шалгана.

Жинхэнэ QPay руу шилжих: QPay-ээс авсан client id, secret, invoice code-оо нэмээд `QPAY_BASE_URL`-ийг `https://merchant-sandbox.qpay.mn/v2` (эсвэл `https://merchant.qpay.mn/v2`) болгоно. Өөр юу ч өөрчлөхгүй.

**CLI-гүйгээр (Supabase Dashboard-аар) хийх бол:**

1. SQL Editor дээр `supabase/migrations/0005_qpay.sql`-ийн агуулгыг бүтнээр нь ажиллуулна.
2. Edge Functions > Deploy a new function > Via Editor: нэрийг `qpay` гэж өгөөд `supabase/functions/qpay/index.ts`-ийн кодыг хуулж байршуулна.
3. Функцийн Settings хэсэгт **Verify JWT with legacy secret**-ийг унтраана. CLI ашиглавал `supabase/config.toml` үүнийг автоматаар хийдэг. Хэрэглэгчийг функц өөрөө `auth.getUser`-ээр, QPay-ийн callback-ийг secret болон QPay-ийн `payment/check` API-аар шалгадаг.
4. Edge Functions > Secrets хэсэгт дээрх 4 нууц хувьсагчийг нэрийг нь яг ингэж бичиж нэмнэ.
5. Хуучин `create-checkout`, `stripe-webhook` функцууд болон `STRIPE_*` secrets-ийг устгаж болно. `SITE_URL`-ийг симулятор ашигладаг тул үлдээнэ.

### 4. Нэвтрэлтийн тохиргоо

Supabase > Authentication > URL Configuration хэсэгт Site URL-аа тохируулж, Redirect URLs-д дараахыг нэмнэ: `http://localhost:5173/**` болон байршуулсан сайтын `https://таны-сайт/**`. `**` нь `/login`, `/reset-password` зэрэг бүх хуудсыг зөвшөөрнө.

### 5. Ажиллуулах

```bash
npm run dev
```

### 6. Админ үүсгэх

Сайтаар бүртгүүлсний дараа SQL Editor дээр:

```sql
update public.profiles set role = 'admin' where email = 'таны@имэйл.mn';
```

## Vercel дээр байршуулах

1. Кодоо GitHub-д оруулаад Vercel дээр Import хийнэ. Framework нь Vite гэж автоматаар танигдана.
2. Vercel > Settings > Environment Variables хэсэгт `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`-г нэмнэ. Шинэ Supabase төсөлд anon түлхүүрийн оронд `sb_publishable_...` гэсэн **publishable** түлхүүр байдаг, түүнийг ашиглана. `sb_secret_...` түлхүүрийг хэзээ ч энд бичихгүй.
3. Vercel > Settings > Domains хэсэгт өөрийн домэйнээ холбоно. HTTPS автоматаар идэвхжинэ.
4. Supabase-ийн Site URL болон Redirect URLs-д шинэ домэйнээ нэмнэ.

`vercel.json` нь `/shop` зэрэг хаягийг шууд нээхэд React Router ажиллах боломж олгодог.

## Төлбөрийг туршиж үзэх

QPay симулятор (эсвэл QPay sandbox) ашигладаг тул жинхэнэ мөнгө гарахгүй.

1. Бүртгүүлж нэвтрээд цүнх сагсанд нэмнэ.
2. Хүргэлтийн мэдээллээ бөглөж «QPay-ээр төлөх» дарна.
3. Захиалгын хуудсанд QPay-ийн QR код гарна. Захиалга «Хүлээгдэж буй» төлөвтэй, цүнх 30 минут нөөцлөгдсөн.
4. QR кодыг утасны камераар уншуулна (эсвэл компьютер дээр «QPay хуудас нээх» дарна). Симуляторын хуудсанд «Төлөх» дарна.
5. QPay callback илгээмэгц хуудас өөрөө шинэчлэгдэж «Төлөгдсөн» болж, гэрчилгээний дугаар гарна. Callback удаашравал «Төлбөр шалгах» товч QPay-ээс шууд асууна.
6. Тэр дугаараа `/verify` хуудсаар шалгана.

## Туршилтын эрх

Репозитори нийтэд нээлттэй тул имэйл, нууц үгийг энд бичихгүй. Нэвтрэх мэдээллийг багшид тусад нь өгнө.

| Эрх | Юуг шалгах вэ | Төлөв |
|---|---|---|
| Админ | Самбар, бүтээгдэхүүний CRUD, зураг оруулах, захиалгын төлөв, хэрэглэгч, төлбөр | Үүсгэсэн |
| Хэрэглэгч | Бүртгэл, сагс, захиалга, туршилтын төлбөр, гэрчилгээ | Үүсгэсэн |

Шинэ хэрэглэгчийг админ болгох: SQL Editor дээр дээрх «Админ үүсгэх» хэсгийн командыг ажиллуулна.

## Аюулгүй байдал

- `.env` файл Git-д орохгүй (`.gitignore`). Зөвхөн `VITE_` угтвартай хувьсагч browser-т хүрдэг.
- `service_role` болон QPay-ийн client secret зөвхөн Supabase secrets дотор байх бөгөөд frontend кодод байхгүй.
- Бүх хүснэгтэд RLS идэвхтэй. Захиалгыг зөвхөн `qpay` функц, QPay-ээс төлбөрийг баталгаажуулсны дараа «Төлөгдсөн» болгоно. QPay-ийн callback-д гарын үсэг байдаггүй тул түүнд шууд итгэхгүй.
- Имэйл солиход хуучин болон шинэ хаяг руу тус бүр нэг удаагийн код (эсвэл холбоос) очно. Хоёуланг нь баталгаажуулсны дараа л солигдоно (Supabase-ийн *Secure email change*).
- Утасны дугаарыг browser шууд өөрчилж чадахгүй. `update_my_phone()` функц зөвхөн сүүлийн 10 минутад имэйлийн кодоор нээгдсэн session-оос хүлээн авна (JWT-ийн `amr` claim-ээр шалгана).
- Тусламжийн формыг зочин ч илгээж болно, гэхдээ нэг имэйлээс цагт 5-аас олон хүсэлт хүлээж авахгүй.

### Нэг удаагийн кодыг имэйлд гаргах

Supabase-ийн үндсэн имэйл үйлчилгээ зөвхөн холбоос илгээдэг, загварыг нь засах боломжгүй, мөн зөвхөн төслийн багийн гишүүдийн хаяг руу илгээдэг. Код гаргах бол:

1. Supabase > Authentication > Emails > SMTP Settings хэсэгт өөрийн SMTP-г (жишээ нь Gmail-ийн App Password) тохируулна.
2. Templates хэсгийн **Magic link or OTP** болон **Change email address** загварт `{{ .Token }}` нэмнэ. Жишээ: `<p>Таны код: <strong>{{ .Token }}</strong></p>`.

Код, холбоос хоёулаа ажилладаг тул SMTP тохируулаагүй үед ч хэрэглэгч имэйл дэх холбоосоор баталгаажуулж чадна.

## Бүтэц

```
src/
  components/   Давтан ашиглагдах хэсгүүд (Layout, ProductCard, ui)
  context/      Нэвтрэлт, сагс, хадгалсан барааны нэгдсэн state
  hooks/        useFetch: ачаалж буй / алдаа / өгөгдөл төлөв
  lib/          Supabase холболт, формын шалгалт, форматлах функц
  pages/        Хуудсууд: нийтийн, auth, account, admin
supabase/
  migrations/   0001 хүснэгт · 0002 RLS · 0003 бизнесийн логик · 0004 тусламж, кодоор баталгаажуулах · 0005 QPay, ₮ үнэ, хугацаа дуусах · 0006 QPay симулятор
  functions/    qpay: нэхэмжлэх, callback (webhook), төлбөр шалгах · qpay-sandbox: QPay симулятор
  seed.sql      Жишээ бүтээгдэхүүн
```
