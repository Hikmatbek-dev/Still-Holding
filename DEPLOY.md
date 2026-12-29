# Ishga tushirish

Quyidagi qadamlarni siz bajarasiz. Secret'lar hech qachon repoga yozilmaydi.
`LAUNCH_AT` = 2026-12-31 10:00 UTC (Toshkent vaqti bilan 15:00).

## 0. Hozirgi holat

`still.cdctf.uz` Vercel'da oddiy fayllar sifatida turibdi: sanoq, matnlar, 3 til.
`/api/*` hali `404 {"error":"not_found"}` qaytaradi, chunki **Worker deploy qilinmagan**.
Quyidagi 1–7 qadamlarsiz 31-dekabr 10:00 UTC da hech kim qo'l qo'sha olmaydi.

Tanlangan yo'l: sahifalar Vercel'da, zanjir Cloudflare Worker'da. Sababi:
Worker'ga o'z domenini berish uchun butun `cdctf.uz` nameserver'larini Cloudflare'ga
o'tkazish kerak bo'lardi. Ulangandan keyin Vercel hamma manzilni (`/api/*` ham)
Worker'ga uzatadi. Brauzer esa `/api` va `/ws` uchun Worker'ga to'g'ridan-to'g'ri
murojaat qiladi: shunda WebSocket ishlaydi va IP limitlari haqiqiy manzilni ko'radi.
Shu sabab `/ws` `still.cdctf.uz` da emas, `workers.dev` manzilida ulanadi.

## 1. Workers Paid

Cloudflare: **Workers & Pages → Plans → Workers Paid** (oyiga kamida 5 dollar).

Busiz bo'lmaydi: bepul rejada kuniga 100 000 ta SQLite yozuvi bor, bitta halqa
esa taxminan 10 ta yozuv. Ya'ni taxminan 10 000 qo'ldan keyin zanjir ertasigacha
ishlamay qoladi.

## 2. workers.dev subdomeni

Cloudflare: **Workers & Pages** sahifasida `nimadir.workers.dev` ni ko'ring.
DNS'da hech narsa o'zgarmaydi: `still` CNAME yozuvi Vercel'da qoladi.

## 3. Turnstile

1. Cloudflare: **Turnstile → Add widget**, turi **Managed**, hostname: `still.cdctf.uz`.
2. *Site key* ni 5-bo'limdan keyingi `npm run connect` ga berasiz (u maxfiy emas).
3. *Secret key*:

```bash
npx wrangler secret put TURNSTILE_SECRET --env production
```

Staging'da ochiq test kaliti turibdi. Uning secret'i ham ochiq: `1x0000000000000000000000000000000AA`.

```bash
npx wrangler secret put TURNSTILE_SECRET --env staging
```

## 4. Web Push kalitlari

```bash
npm run vapid
```

Ochiq kalitni `npm run connect` ga berasiz, maxfiysini secret'ga:

```bash
npx wrangler secret put VAPID_PRIVATE_KEY --env production
```

Kalitlarni saqlab qo'ying: almashtirilsa, eski obunachilarga xabar bormaydi.
Kalit bo'lmasa, eslatma tugmalari ko'rinmaydi, qolgan hammasi ishlaydi.

## 5. Admin

Kamida 24 belgili tasodifiy token:

```bash
openssl rand -hex 24
```

```bash
npx wrangler secret put ADMIN_TOKEN --env production
```

`/admin` sahifasi (kirganlar soni va davlatlari) uchun login `admin`, parol kamida 16 belgi.
U zanjirni boshqara olmaydi, faqat statistikani ko'rsatadi:

```bash
npx wrangler secret put ADMIN_PASSWORD --env production
```

## 6. Ixtiyoriy

- `CONTACT_EMAIL` (`wrangler.toml`): `/about` da ko'rinadigan email.
- **Web Analytics**: Cloudflare'da saytni qo'shing, tokenni `ANALYTICS_TOKEN` ga yozing. Cloudflare taklif qiladigan avtomatik o'rnatishni o'chiring, aks holda skript ikki marta qo'yiladi.
- **Telegram**: JSON qabul qilib kanalga yozadigan webhook manzili (Zapier, Make yoki o'z botingiz). `text` maydonida tayyor matn keladi:

```bash
npx wrangler secret put TELEGRAM_WEBHOOK_URL --env production
```

## 7. Ulash va deploy

Tartib muhim: avval Worker, keyin Vercel. Aks holda sayt ishlamay turadi.

1. Sozlamani yozish (`wrangler.toml` va `vercel.json` ni o'zi o'zgartiradi):

   ```bash
   npm run connect -- SUBDOMEN.workers.dev SITE_KEY VAPID_OCHIQ_KALIT
   ```

2. Worker'ni deploy qilish (`npx wrangler login` dan keyin). Sozlama noto'g'ri bo'lsa, deploy to'xtaydi:

   ```bash
   npm run deploy:production
   ```

3. Worker javob beryaptimi (`200`, JSON ichida `serverNow`, `status`):

   ```bash
   curl -i https://still-holding.SUBDOMEN.workers.dev/api/state
   ```

4. O'zgarishlarni commit qilib `main` ga push qiling. Vercel o'zi qayta deploy qiladi.
5. Endi shu javob asosiy domenda ham chiqishi kerak:

   ```bash
   curl -i https://still.cdctf.uz/api/state
   ```

Ochiq turgan eski sahifalar bir necha daqiqada o'zi yangilanadi.

Secret'lar (3, 4, 5-bo'limlar) Worker birinchi marta deploy qilingandan keyin ham
qo'yilishi mumkin, lekin `TURNSTILE_SECRET` siz har bir qo'l rad etiladi.

GitHub orqali avtomatik staging deploy uchun repo **Settings → Environments →
staging** da `CLOUDFLARE_API_TOKEN` va `CLOUDFLARE_ACCOUNT_ID` secret'larini qo'shing.

## 8. Startdan oldingi tekshiruv

- [ ] `npx wrangler secret list --env production` da `TURNSTILE_SECRET`, `VAPID_PRIVATE_KEY`, `ADMIN_TOKEN`, `ADMIN_PASSWORD` bor.
- [ ] `/api/state` dagi `launchAt` = `1798711200000` (2026-12-31T10:00:00Z), `status` = `"waiting"`.
- [ ] `still.cdctf.uz` da "Remind me" tugmasi chiqadi va yoqiladi.
- [ ] Start mashqi: staging'da `LAUNCH_AT` ni 5 daqiqa keyinga qo'yib deploy qiling, telefonda sahifani ochiq qoldiring. Nolda tugma o'zi chiqishi va bosilishi kerak.
- [ ] Staging'da ikki qurilmadan qo'shilish ishlaydi.
- [ ] Uzilish: staging `[env.staging.vars]` ga vaqtincha `CHAIN_WINDOW_MINUTES = "2"` yozib deploy qiling, 2 daqiqa kuting, yangi zanjirni boshlang, keyin qatorni o'chiring.
- [ ] "Remind me" telefonda yoqiladi va xabar keladi.
- [ ] `/h/1` havolasini Telegram va X'ga tashlab, rasmni ko'ring.
- [ ] Production'da sanoq to'g'ri vaqtga boryapti.
- [ ] Start paytida qo'shiladigan kamida bir nechta odam bor: 60 daqiqada hech kim qo'shilmasa, Chain #1 uziladi.

## Yuklama testi

Faqat staging'da. Vaqtincha kalit qo'ying, testdan keyin o'chiring:

```bash
npx wrangler secret put LOAD_TEST_KEY --env staging
```

```bash
k6 run -e BASE=https://still-holding-staging.YOUR-SUBDOMAIN.workers.dev -e LOAD_TEST_KEY=... load/load.js
```

```bash
npx wrangler secret delete LOAD_TEST_KEY --env staging
```

## Admin buyruqlari

```bash
export SITE=https://still-holding.YOUR-SUBDOMAIN.workers.dev TOKEN=...
```

Holat va shubhali tarmoqlar:

```bash
curl -H "Authorization: Bearer $TOKEN" $SITE/api/admin/stats
```

```bash
curl -H "Authorization: Bearer $TOKEN" $SITE/api/admin/networks
```

Favqulodda pauza (deadline muzlaydi, ekranda yoziladi) va davom ettirish:

```bash
curl -X POST -H "Authorization: Bearer $TOKEN" $SITE/api/admin/pause
```

```bash
curl -X POST -H "Authorization: Bearer $TOKEN" $SITE/api/admin/resume
```

Boshlanish vaqtini o'zgartirish (faqat Chain #1 boshlanmaguncha):

```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -d '{"at":"2026-12-31T10:00:00Z"}' $SITE/api/admin/launch
```

Botlarni belgilash: hisobdan chiqadi, o'chirilmaydi. **Ortga qaytarib bo'lmaydi.**
`handIds`, `asn` yoki `ipHash` shart; `since` va `until` qo'shimcha filtr. ASN va
IP xeshi 48 soatdan keyin o'chgani uchun, undan eski halqalar faqat `handIds` bilan belgilanadi:

```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -d '{"asn":64500,"since":"2027-01-01T00:00:00Z"}' $SITE/api/admin/flag
```

## Sozlanadigan limitlar

`wrangler.toml` dagi kerakli muhit `vars` bo'limiga yoziladi.

| O'zgaruvchi | Standart | Ma'nosi |
|---|---|---|
| `IP_DAILY_LIMIT` | 50 | bitta IP'dan 24 soatda halqalar |
| `COOLDOWN_HOURS` | 20 | bitta qurilma kutadigan vaqt |
| `SUBNET_MINUTE_LIMIT` | 30 | /24 (IPv6: /48) tarmoqdan daqiqasiga |
| `ASN_MINUTE_LIMIT` | 600 | bitta provayderdan daqiqasiga |
| `DATACENTER_MINUTE_LIMIT` | 5 | data-center ASN'idan daqiqasiga |
| `DATACENTER_ASNS` | ro'yxat | vergul bilan ajratilgan ASN'lar |

**`IP_DAILY_LIMIT` nega 50.** Mobil operatorlar minglab abonentni bitta IP
ortiga joylaydi (CGNAT), O'zbekistonda ham. Startdan keyin haqiqiy odamlardan
`rate_limited` haqida shikoyat kelsa, yana ko'taring; `/api/admin/networks` da
bitta IP'dan shubhali ko'p halqa ko'rinsa, pasaytiring.

## Xarajat taxmini

Bir halqa ≈ 10 ta SQLite yozuvi. Workers Paid ichida oyiga 50 mln yozuv bor,
keyin har million uchun taxminan 1 dollar (aniq narxni Cloudflare sahifasidan tekshiring).

| Kunlik foydalanuvchi | Yozuvlar, oyiga | Taxminiy yozuv xarajati |
|---|---|---|
| 1 000 | ~0,3 mln | reja ichida |
| 100 000 | ~33 mln | reja ichida |
| 1 000 000 | ~330 mln | ~280 dollar |
