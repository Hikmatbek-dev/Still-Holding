# Still Holding: reja

## Arxitektura

```
Brauzer ──HTTP──> Worker (SSR, API, OG rasmlar, cheklovlar)
   │                 ├── Static Assets (JS, CSS, xarita)
   │                 ├── KV (/api/stats keshi, 60 s)
   │                 └── ChainDO (bitta, SQLite) = yagona haqiqat manbai
   └──WebSocket──────────┘   alarm(): uzilish, push navbati, IP xeshlarni tozalash
```

- Qoidalar (`src/shared/rules.ts`) toza funksiyalar: soat va bazaga bog'liq emas.
- `ChainStore` interfeysi atomik amallar darajasida (`hold`, `settle`, ...).
  Hozir `SqliteChainStore`; Redis (Lua) + PostgreSQL varianti shu interfeysni yozadi.
- Sahifalar Worker'da render qilinadi (SEO, tezlik), brauzerda Preact jonlantiradi.

## Fayllar

| Joy | Vazifa |
|---|---|
| `src/worker/` | Worker, `ChainDO`, saqlash, Turnstile, push, OG, admin |
| `src/shared/` | qoidalar, tiplar, i18n (server va brauzer uchun umumiy) |
| `src/web/` | Preact UI va service worker |
| `locales/` | `en.json`, `ru.json`, `uz.json`; yangi til = yangi fayl |
| `test/` | Vitest (workerd ichida) |
| `load/` | k6 skripti |

## Ma'lumotlar modeli

Topshiriqdagi jadvallar (`chains`, `hands`, `devices`, `push_subs`, `daily_stats`) va qo'shimchalar:

- `chain_countries(chain_id, country, hands, saves)`: davlatlar hisobi `hands` ni to'liq o'qimasdan.
- `settings(key, value)`: LAUNCH_AT, pauza, tozalash belgisi.
- `salts(day, salt)`: kunlik IP tuzi, 48 soatdan keyin o'chadi.
- `push_jobs`: push navbati, qayta ishga tushishdan omon qoladi.
- `hands.asn`: shubhali tarmoqlarni topish uchun, `ip_hash` bilan birga o'chadi.

## API

`GET /api/state`, `GET /ws`, `POST /api/hold`, `POST /api/me`, `GET /api/recent`,
`GET /api/stats`, `GET /api/chains`, `GET /api/countries`, `GET /api/hand/:id`,
`POST /api/push/subscribe`, `POST /api/push/unsubscribe`, `/api/admin/*`.

## Bosqichlar

| | Tarkib |
|---|---|
| M0 | repo, wrangler, CI, staging deploy ishi |
| M1 | ChainDO, state/hold, taymer va uzilish, testlar, oddiy UI |
| M2 | to'liq UI, WebSocket, xarita, tillar, qolgan sahifalar |
| M3 | OG rasmlar, ulashish, taklif, Web Push, embed, Telegram webhook |
| M4 | botlarga qarshi choralar, admin, k6, `DEPLOY.md` |

PR'lar ketma-ket (stacked): har biri oldingisiga asoslangan, tartib bilan merge qilinadi.

## Taxminlar

1. "24 soatda bir marta" va "20 soatlik kutish" dan **20 soat** ishlatiladi.
2. So'rov aynan deadline millisekundida kelsa qabul qilinadi, 1 ms keyin esa yo'q.
3. Chain #1 `LAUNCH_AT` da hech kimsiz boshlanadi. 60 daqiqada hech kim qo'shilmasa, u 0 halqa bilan uziladi.
4. Server `LAUNCH_AT` dan keyin birinchi marta ishga tushsa, Chain #1 o'sha paytda boshlanadi.
5. Uzilgandan keyin yangi zanjir faqat `start: true` bilan boshlanadi: odam avval uzilganini ko'radi.
6. Ketma-ket kunlar: ikki bosish orasi 48 soatdan oshmasa davom etadi (vaqt mintaqasi so'ralmaydi).
7. `#48,212` zanjir ichidagi tartib raqami; `/h/:handId` dagi ID esa butun sayt bo'yicha.
8. "flagged" halqa ommaviy hisobdan chiqadi, lekin boshqalarning raqami o'zgarmaydi.
9. Xavf xabarnomasi hozir qo'shila olmaydigan (20 soat o'tmagan) odamga yuborilmaydi.
10. Pauzada deadline muzlaydi, davom etganda pauza uzunligicha suriladi.
11. Davlati noma'lum (`XX`, Tor) halqalar sanaladi, lekin davlatlar soniga kirmaydi.
12. Eski halqalarni D1/R2 ga arxivlash hozir qilinmaydi: DO 10 GB sig'diradi (o'n millionlab halqa).
13. Bitta IP'dan 24 soatda **50** ta halqa (topshiriqda 5 edi): mobil operatorlar ko'p odamni bitta IP ortiga joylaydi.
