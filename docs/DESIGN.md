# Maison Erdene: шаардлага ба дизайн

## 1. Шийдэж буй асуудал

Монголд тансаг зэрэглэлийн цүнх худалдан авахад гурван бэрхшээл тулгардаг:

1. **Хуурамч бараа.** Худалдан авагч цүнх жинхэнэ эсэхийг өөрөө шалгах аргагүй.
2. **Онлайн суваг дутмаг.** Ихэнх худалдаа сошиал хуудсаар, гар аргаар явагддаг.
3. **Дахин худалдаанд итгэл алга.** Хоёр дахь эзэн цүнхний гарал үүслийг мэдэх боломжгүй.

**Шийдэл, бусдаас ялгарах зүйл:** зарагдсан цүнх бүрд сериал дугаартай цахим гэрчилгээ олгож, нийтэд нээлттэй `/verify` хуудсаар шалгуулна. Гэрчилгээ зөвхөн төлбөр баталгаажсаны дараа webhook-оор үүснэ, тиймээс хуурамчаар үүсгэх боломжгүй. Шалгах хуудас цүнхний мэдээллийг л харуулж, худалдан авагчийн хувийн мэдээллийг ил болгодоггүй.

## 2. Хэрэглэгчийн төрөл

| Эрх | Боломж |
|---|---|
| **Зочин** | Цүнх үзэх, хайх, шүүх, гэрчилгээ шалгах, тусламжийн хүсэлт илгээх |
| **Хэрэглэгч** | Дээрх бүгд + сагс, хадгалах, захиалах, төлбөр төлөх, захиалгын түүх, гэрчилгээ, өөрийн хүсэлтүүдийг харах, имэйл/утсаа кодоор баталгаажуулж солих |
| **Администратор** | Дээрх бүгд + бүтээгдэхүүн, ангилал, цуглуулга, захиалга, хэрэглэгч, төлбөр, статистик, тусламжийн хүсэлт |

## 3. Хэрэглэгчийн урсгал

```mermaid
flowchart TD
  A[Нүүр хуудас] --> B[Дэлгүүр: нэр, ангилал, үнэ, огноогоор шүүх, эрэмбэлэх]
  B --> C[Цүнхний дэлгэрэнгүй]
  C --> D{Нэвтэрсэн үү?}
  D -- Үгүй --> E[Нэвтрэх / Бүртгүүлэх]
  E --> C
  D -- Тийм --> F[Сагс]
  F --> G[Хүргэлтийн мэдээлэл]
  G --> H[Захиалга: Хүлээгдэж буй + QPay QR код]
  H --> I[Банкны аппаар QR уншуулж төлөх]
  I -- QPay webhook --> J[Захиалга: Төлөгдсөн + гэрчилгээ]
  J --> K[Хүргэлтэд гарсан]
  K --> L[Хүргэгдсэн]
  J --> M[Гэрчилгээг /verify-оор шалгах]
```

**Тусламж:** зочин ч `/help` хуудсаас хүсэлт илгээнэ → админ «Тусламж» хэсгээс харж, имэйлээр хариулаад «Шийдвэрлэсэн» болгоно.

**Имэйл, утас солих:**

```mermaid
flowchart TD
  P[Миний бүртгэл] --> Q{Юуг солих вэ?}
  Q -- Имэйл --> R[Шинэ имэйл оруулах]
  R --> S[Хуучин, шинэ хаяг руу тус бүр код]
  S --> T[Хоёр кодыг оруулах] --> U[Имэйл солигдлоо]
  Q -- Утас --> V[Шинэ дугаар оруулах]
  V --> W[Бүртгэлийн имэйл рүү код]
  W --> X[Код оруулах: шинэ session нээгдэнэ]
  X --> Y[update_my_phone: session 10 минутаас шинэ эсэхийг шалгана] --> Z[Утас солигдлоо]
```

Код бүхий имэйлд мөн холбоос байдаг. Холбоосыг дарахад ч адилхан баталгаажна.

**Wireframe:** үндсэн хуудсуудын 13 хуудас бүхий wireframe: [wireframes/wireframes.pdf](wireframes/wireframes.pdf). Тусламжийн төв болон имэйл/утас солих дэлгэц нь wireframe-ийн дараа нэмэгдсэн.

## 4. Архитектур

```mermaid
flowchart LR
  B[React апп<br/>Vercel] -- anon түлхүүр + JWT --> S[(Supabase<br/>PostgreSQL + RLS)]
  B -- /qpay/invoice, /qpay/check --> F[Edge Function<br/>qpay]
  F -- service_role --> S
  F -- client id + secret --> Q[QPay API]
  Q -- callback webhook --> F
  F -- payment/check-ээр баталгаажуулна --> Q
```

## 5. ERD

13 хүснэгттэй. 1:N болон N:M холбоог хоёуланг нь ашигласан. Зураг хэлбэрээр: [erd.png](erd.png). Зураг дахь тасархай хүрээтэй `qpay_sandbox_invoices` нь QPay симуляторын өөрийн бүртгэл бөгөөд дэлгүүрийн хүснэгтүүдтэй холбоогүй.

```mermaid
erDiagram
  profiles |o--o{ support_requests : "1:N, зочинд хоосон"
  profiles ||--o{ orders : "1:N"
  profiles ||--o{ cart_items : "1:N"
  profiles ||--o{ wishlist_items : "1:N"
  categories ||--o{ products : "1:N"
  products ||--o{ product_images : "1:N"
  products ||--o{ product_collections : "1:N"
  collections ||--o{ product_collections : "1:N"
  products ||--o{ cart_items : "1:N"
  products ||--o{ wishlist_items : "1:N"
  products ||--o{ order_items : "1:N"
  orders ||--o{ order_items : "1:N"
  orders ||--o{ payments : "1:N"
  order_items ||--o{ certificates : "1:N"

  profiles {
    uuid id PK "auth.users руу FK"
    text email
    text full_name
    text phone
    text role "customer эсвэл admin"
    timestamptz created_at
  }
  categories {
    bigint id PK
    text name UK
    text slug UK
    timestamptz created_at
  }
  collections {
    bigint id PK
    text name UK
    text slug UK
    timestamptz created_at
  }
  products {
    bigint id PK
    bigint category_id FK
    text name
    text slug UK
    text description
    text material
    text color
    text dimensions
    numeric price
    int stock
    boolean is_active
    timestamptz created_at
  }
  product_images {
    bigint id PK
    bigint product_id FK
    text url
    text storage_path
    int position
  }
  product_collections {
    bigint product_id PK,FK
    bigint collection_id PK,FK
  }
  cart_items {
    uuid user_id PK,FK
    bigint product_id PK,FK
    int quantity
    timestamptz created_at
  }
  wishlist_items {
    uuid user_id PK,FK
    bigint product_id PK,FK
    timestamptz created_at
  }
  orders {
    uuid id PK
    uuid user_id FK
    text status
    numeric total
    text shipping_name
    text shipping_phone
    text shipping_city
    text shipping_address
    text note
    text invoice_id UK "QPay нэхэмжлэх"
    text qr_text "QR кодын агуулга"
    text qr_image "QPay QR, base64"
    text payment_url "QPay-ийн төлбөрийн хуудас"
    jsonb bank_links "банкны апп-ын холбоос"
    timestamptz expires_at
    timestamptz created_at
    timestamptz paid_at
  }
  order_items {
    bigint id PK
    uuid order_id FK
    bigint product_id FK
    text product_name "худалдан авах үеийн нэр"
    numeric unit_price "худалдан авах үеийн үнэ"
    int quantity
  }
  payments {
    bigint id PK
    uuid order_id FK
    text provider
    text provider_ref UK
    numeric amount
    text currency
    text status
    timestamptz created_at
  }
  certificates {
    bigint id PK
    bigint order_item_id FK
    text serial UK
    timestamptz issued_at
  }
  support_requests {
    bigint id PK
    uuid user_id FK "зочин бол хоосон"
    text name
    text email
    text topic "order, product, certificate, payment, other"
    text message
    text status "open эсвэл closed"
    timestamptz created_at
  }
```

**N:M холбоо:** `products ↔ collections` (`product_collections`-оор), `profiles ↔ products` (`cart_items`, `wishlist_items`-ээр), `orders ↔ products` (`order_items`-ээр).

## 6. RLS бодлого

| Хүснэгт | Унших | Бичих |
|---|---|---|
| `categories`, `collections`, `product_images`, `product_collections` | Бүгд | Зөвхөн админ |
| `products` | Идэвхтэйг нь бүгд, нуугдсаныг зөвхөн админ | Зөвхөн админ |
| `profiles` | Өөрийнх эсвэл админ | Зөвхөн өөрийн нэр. Утсыг зөвхөн `update_my_phone()` функцээр, кодоор баталгаажуулсны дараа. `role` баганыг шууд өөрчлөх эрх хэнд ч алга |
| `support_requests` | Өөрийнх эсвэл админ (зочин уншиж чадахгүй) | Хэн ч өөрийн нэрээр илгээнэ, нэг имэйлээс цагт 5 хүртэл. Төлөвийг зөвхөн админ өөрчилнө |
| `cart_items`, `wishlist_items` | Өөрийнх | Өөрийнх |
| `orders`, `order_items`, `payments`, `certificates` | Өөрийнх эсвэл админ | Browser-оос бичих эрхгүй. Зөвхөн SQL функцээр |
| Storage `product-images` | Бүгд | Зөвхөн админ, 5 MB, JPG/PNG/WEBP |

Яагаад `orders` руу шууд бичиж болдоггүй вэ? Хэрэв боломжтой бол хэрэглэгч browser-ийн консолоос `status = 'paid'` болгож, үнэгүй цүнх авах байсан.

## 7. Төлбөрийн урсгал (QPay)

Бүх төлбөрийн код нэг файлд: `supabase/functions/qpay/index.ts`. Гурван замтай:

| Зам | Хэн дууддаг | Юу хийдэг |
|---|---|---|
| `POST /qpay/invoice` | Нэвтэрсэн хэрэглэгч | Сагсыг захиалга болгоод QPay нэхэмжлэх үүсгэнэ |
| `GET /qpay/callback` | QPay (webhook) | Төлбөр орсныг QPay-ээс шалгаад захиалгыг «Төлөгдсөн» болгоно |
| `POST /qpay/check` | Нэвтэрсэн хэрэглэгч | «Төлбөр шалгах» товч. Webhook удаашрах үеийн нөөц зам |

```mermaid
sequenceDiagram
  actor U as Хэрэглэгч
  participant R as React
  participant F as qpay Edge Function
  participant D as PostgreSQL
  participant Q as QPay

  U->>R: «QPay-ээр төлөх»
  R->>F: POST /qpay/invoice (JWT + хүргэлтийн мэдээлэл)
  F->>D: create_order_from_cart()
  Note over D: Үнийг DB-ээс уншина.<br/>Үлдэгдлийг хасаж нөөцөлнө.<br/>Төлөв: pending
  F->>Q: /auth/token, дараа нь /invoice (дүн = DB дэх нийт дүн)
  Q-->>F: invoice_id, QR зураг, банкны холбоосууд
  F->>D: Нэхэмжлэхийг захиалгад хадгална, expires_at = +30 мин
  F-->>R: orderId
  R-->>U: /orders/:id хуудсанд QR код
  U->>Q: Банкны аппаар QR уншуулж төлнө
  Q->>F: GET /qpay/callback?order=…&secret=…
  F->>Q: /payment/check (үнэхээр төлөгдсөн үү?)
  Q-->>F: PAID, payment_id, дүн
  F->>D: mark_order_paid()
  Note over D: Дүн хүрэлцэх эсэхийг шалгана<br/>pending → paid<br/>payments мөр, гэрчилгээ үүсгэнэ
  R->>D: 4 секунд тутам төлөвийг уншина
  D-->>R: paid
  R-->>U: «Төлбөр баталгаажлаа!» + сериал дугаар
```

**QPay симулятор.** QPay sandbox-ийн нэвтрэх мэдээллийг нийтэд өгдөггүй тул туршилтад төслийн өөрийн симулятор (`qpay-sandbox` функц) ашиглана. Энэ нь дээрх диаграмм дахь «QPay»-ийн оронд зогсоно: `/v2/auth/token`, `/v2/invoice`, `/v2/payment/check`-д QPay-тэй ижил хэлбэрээр хариулж, QR кодоор нээгдэх `/qpay-sandbox/:invoiceId` хуудсанд «Төлөх» дарахад дэлгүүрийн callback-ийг дуудна. Өөрийн нэхэмжлэхүүдийг `qpay_sandbox_invoices` хүснэгтэд хадгална (RLS асаалттай, policy-гүй тул зөвхөн service_role). `QPAY_BASE_URL`-ийг жинхэнэ QPay руу заахад `qpay` функцийн код өөрчлөгдөхгүйгээр жинхэнэ QPay-тэй ажиллана.

**Яагаад callback-ийг шууд итгэхгүй вэ?** QPay-ийн callback-д Stripe шиг гарын үсэг байхгүй. Хэн ч тэр URL-ийг дуудаж болно. Тиймээс callback ирэхэд захиалгыг шууд «Төлөгдсөн» болгохгүй, харин QPay-ийн `payment/check` API-аас тухайн нэхэмжлэх үнэхээр төлөгдсөн эсэхийг асууж баталгаажуулна. URL дахь `secret` нь танихгүй хүн манай функцийг дэмий дуудахаас хамгаална.

### Онцгой тохиолдлууд

| Тохиолдол | Шийдэл |
|---|---|
| Сүүлийн цүнхийг хоёр хүн зэрэг захиалах | `FOR UPDATE` мөрийг түгжинэ. Нэг нь амжилттай, нөгөө нь «үлдэгдэл хүрэлцэхгүй» мэдэгдэл авна |
| Төлбөр төлөхгүй орхих | `pg_cron` 5 минут тутам `expire_pending_orders()`-ийг ажиллуулна. 30 минут өнгөрсөн захиалга цуцлагдаж, үлдэгдэл болон сагс сэргээгдэнэ |
| QPay ажиллахгүй байх | Захиалга цуцлагдаж, үлдэгдэл болон сагс сэргээгдэнэ |
| Callback болон «Төлбөр шалгах» зэрэг ажиллах | `payments.provider_ref` (QPay-ийн payment_id) давтагдашгүй, аль хэдийн paid бол `already_paid`. Давхар төлбөр, гэрчилгээ үүсэхгүй |
| Хуурамч callback | Secret буруу бол 403. Зөв байсан ч QPay «PAID» гэж хариулахгүй бол юу ч өөрчлөгдөхгүй |
| Дутуу дүн төлөгдөх | `mark_order_paid` алдаа өгч, захиалга pending хэвээр үлдэнэ |
| Цуцлагдсан захиалгад төлбөр орох | `needs_refund` төлөвтэй бүртгэгдэж, админы «Төлбөр» хуудсанд харагдана. Буцаалтыг гараар хийнэ |
| Webhook түр алдаа | 500 буцааж, QPay дахин илгээнэ. Хэрэглэгч «Төлбөр шалгах» товчоор ч баталгаажуулж болно |

## 8. Захиалгын төлөв

```mermaid
stateDiagram-v2
  [*] --> pending: Захиалга үүсэх
  pending --> paid: QPay баталгаажуулсан төлбөр (зөвхөн)
  pending --> cancelled: Хугацаа дуусах эсвэл админ цуцлах
  paid --> shipped: Админ
  shipped --> delivered: Админ
  delivered --> [*]
  cancelled --> [*]
```

## 9. Дизайн систем

| Зүйл | Сонголт |
|---|---|
| Хэв шинж | «Чимээгүй тансаг»: цагаан дэвсгэр, том кампанит зураг, бичлэг, дөрвөлжин ирмэг. Нүүр хуудас нь загварын ордны цуглуулгын хуудас шиг: бүтээгдэхүүний тор дунд том зураг орно |
| Өнгө | Цагаан `#ffffff`, элсэн саарал `#f6f5f3`, бэх хар `#19110b`, алт `#b08d57` |
| Гарчиг | Manrope, нимгэн жин. Брэндийн нэр ERDENE нь Cormorant Garamond |
| Эх бичвэр | Manrope (кирилл үсэгтэй) |

Бүх утгыг `src/index.css` доторх `@theme` хэсэгт нэг дор тодорхойлсон.

## 10. Эх сурвалж ба зөвшөөрөл

- Цүнхний зураг, кампанит бичлэг (`public/media`): Google Gemini-ээр үүсгэсэн, лого, бичиггүй.
- Зураггүй цүнхний зураг: энэ төсөлд `scripts/generate-bag-art.mjs` скриптээр зурсан анхны зураг.
- Фонтууд: Cormorant Garamond, Manrope (SIL Open Font License, Fontsource-оор).
- Брэндийн нэр, лого: зохиомол. Бодит тансаг брэндийн лого, зураг, загвар ашиглаагүй.
