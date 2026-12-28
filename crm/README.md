# Ziyrak CRM

Landingdan kelgan arizalarni (leadlarni) boshqarish tizimi.

- **Backend:** Node.js + Express, baza — **SQLite** (bitta fayl: `server/data/crm.db`, alohida baza serveri shart emas)
- **Frontend:** React (Vite), telefon va kompyuterda ishlaydi, bosh ekranga ilova qilib qo'shsa bo'ladi
- **Umumiy API:** landing `POST /api/public/leads` ga yuboradi → lead CRM ga tushadi

## Rollar

| | Super admin | Operator |
|---|---|---|
| Kirish | "Super admin" turini tanlab | "Operator" turini tanlab |
| Leadlar | hammasini ko'radi, qo'shadi, o'chiradi | faqat o'ziga biriktirilganlarini |
| Taqsimlash | tanlab biriktiradi yoki "teng bo'lish" (eng kam yuklangan operatorga) | — |
| Kanban | barcha operatorlar bo'yicha filtr bilan | o'zining kunlik kanbani |
| Boshqa | Dashboard, operatorlar, faoliyat jurnali, avtomatik taqsimlash | Qayta aloqalar ro'yxati |
| Sotuvchilar reytingi | Dashboard va Operatorlar bo'limida | "Natijalarim"da: hamma faol operatorning sotuv soni, tushumi va konversiyasi ko'rinadi |

Login turi foydalanuvchi turiga mos kelmasa kirish rad etiladi.

## Sotuvlar hisobi (oylik uchun)

- **Sotuv sotgan operatorda qoladi.** Sotilgan lead ommaviy biriktirish va "teng bo'lish"da boshqa operatorga o'tmaydi. Sotuvchini faqat admin lead oynasida ("Sotuvchi") ataylab almashtiradi.
- **Muvaffaqiyatli sotuv** yetkazilgan kuni, **oddiy sotuv** (hali yo'lda) sotilgan kuni bo'yicha sanaladi. Yetkazilgach oddiydan muvaffaqiyatliga o'tadi, shuning uchun har bir sotuv bir marta hisoblanadi.
- **Hisobotlar kanban bilan bir xil:** Dashboard, reyting, operatorlar, manba va sayt jadvallaridagi "Oddiy" va "Muvaffaqiyatli" sonlari shu davrdagi kanban ustunlariga teng (server: `BOARD_SQL`). Ikki xil sotuv bitta songa qo'shilmaydi. Sotuvchisi belgilanmagan sotuvlar Dashboard'da alohida ogohlantirish bilan chiqadi.
- Dashboard'da istalgan sanadan sanagacha tanlanadi, ikkala kun ham kiradi.

## Lead holatlari

**Yangi → Bog'lanildi → Qayta aloqa → Sotildi → Sotib bo'lmaydi**

- **Kunlik kanban:** ochiq leadlar (Yangi, Bog'lanildi), shu kunga yoki o'tib ketgan qayta aloqalar, shu kuni yopilganlar (Sotib bo'lmaydi). Sotuvlar kassa kabi o'z kunida qoladi: Sotildi — sotilgan kunida, Muvaffaqiyatli sotuv — yetkazilgan kunida, keyingi kunga o'tmaydi. Oldingi kunlarda yetkazilmay qolganlar soni Sotildi ustuni ostida ko'rinadi. Kunlar orasida ‹ › bilan yuriladi, tepadagi filtrda esa tayyor davr yoki sanadan sanagacha oraliq tanlanadi.
- **Swipe (telefonda):** kartani o'ngga suring — keyingi holat, chapga — oldingi. Uzoqroq sursangiz bir nechta holat o'tadi (orqa fonda qaysi holatga tushishi ko'rinib turadi). Kompyuterda kartani ustunga sudrab tashlash yoki ‹ › tugmalari.
- **Qayta aloqa:** izoh (majburiy) va vaqt so'raladi. Vaqt kelganda operatorga **push bildirishnoma** keladi (ilova yopiq bo'lsa ham), ilova ochiq bo'lsa ovozli eslatma ham chiqadi.
- **Sotib bo'lmaydi:** sabab tanlanadi (ixtiyoriy).
- Har bir o'zgarish tarixga yoziladi: kim, qachon, nimadan nimaga, qanday izoh bilan.

## Boshqa davlat raqamlari

CRM faqat `+998 00 000 00 00` yoki `00 000 00 00` (o'zi +998 qo'shiladi) ko'rinishidagi raqamlar bilan ishlaydi. Qolgan raqamlar o'chirilmaydi: Kanban'dagi **Boshqa davlat raqami** ustunida turadi (Leadlar sahifasida ham shu nomli filtr bor). Boshqa ustunlar, umumiy ro'yxat va statistikaga kirmaydi, push yuborilmaydi. Bu leadlarni **faqat admin ko'radi**: operatorga biriktirib bo'lmaydi, oldin biriktirilgan bo'lsa ham operatordan yashiriladi. Raqam +998 ga tuzatilsa yoki lead sotuvga o'tsa, o'zi odatdagi ustunga qaytadi.

## Takroriy raqamlar

Bitta telefon raqam — bitta lead.

- **Qo'lda qo'shish / raqamni tahrirlash:** raqam bazada bo'lsa rad etiladi va mavjud lead ko'rsatiladi.
- **Landingdan qayta ariza:** yangi lead ochilmaydi. Mavjud lead tarixiga "Mijoz qayta ariza qoldirdi" deb yoziladi, operator va adminga push boradi. Holat o'zgarmaydi.
- **Eski takrorlarni tozalash:** Leadlar → **Takrorlar** (takror bo'lsagina ko'rinadi). Sotuvga eng yaqin lead qoladi, qolganlarining tarixi va izohlari unga ko'chadi. Sotuvlar (Sotildi / Muvaffaqiyatli) hech qachon o'chirilmaydi. O'chirilganlarning asl nusxasi `merged_leads` jadvalida saqlanadi.

## Kompyuterda ishga tushirish

Node.js 22.13 yoki undan yangi kerak.

```powershell
cd crm
npm run setup
npm run build
npm start
```

So'ng http://localhost:4000 ni oching. Birinchi ishga tushishda super admin yaratiladi: login `admin`, parol `admin123` — kirgach **Sozlamalar**dan darhol o'zgartiring (yoki `.env` da `ADMIN_LOGIN` / `ADMIN_PASSWORD` bering).

Ishlab chiqish rejimi (kod o'zgarganda avtomatik yangilanadi): bir oynada `npm run dev:server`, ikkinchisida `npm run dev:web` → http://localhost:5174

## Serverga joylash

1. Node.js 22.13+ bo'lgan VPS (masalan, Ubuntu). `crm` papkasini yuklang.
2. `server/.env.example` dan `server/.env` yarating, `ADMIN_PASSWORD` ni albatta yozing va `NODE_ENV=production` qo'shing.
3. `npm run setup && npm run build`, so'ng `npm start` ni pm2 yoki systemd orqali doimiy ishga tushiring.
4. Domen (masalan `crm.ziyrak.uz`) ni Caddy yoki Nginx orqali 4000-portga yo'naltiring. **HTTPS shart** — busiz push bildirishnomalar ishlamaydi.
5. Zaxira nusxa: `server/data/` papkasini muntazam nusxalang (baza va push kalitlari shu yerda).

## Docker orqali (production)

```powershell
docker build -t ziyrak-crm crm
docker run --init -p 4000:4000 -e ADMIN_PASSWORD=kuchli-parol -v ziyrak-crm-data:/data ziyrak-crm
```

`main` ga push qilinganda (`crm/` o'zgarsa) GitHub Actions (`.github/workflows/crm-image.yml`) image'ni yig'ib `ghcr.io/<owner>/ziyrak-crm:latest` ga yuklaydi. Server: [calora-infra](https://github.com/Calora-Ecosystem/calora-infra) → Actions → **Infra Deploy** (`ci_type=app`, `environment=main`, `service=ziyrak-crm`). Baza serverda `$DATA_DIR/ziyrak-crm/` papkasida — uni muntazam zaxiralang.

## Arxitektura: ko'p landing + bitta CRM

```
Vercel (statik)                         Server (VPS)
  /            → v1 (index.html)  ─┐
  /v2/         → v2/index.html    ─┼─►  POST /api/public/leads  ─►  Ziyrak CRM (SQLite)
  /v3/ ...     → v3/index.html    ─┘
  /sozlamalar.js, /lead.js (umumiy)
```

- **Landinglar Vercel'da**, CRM esa alohida serverda. CRM Vercel'da ishlamaydi (doimiy ishlaydigan jarayon va baza fayli kerak), shuning uchun repo ildizidagi `.vercelignore` `crm/` papkasini Vercel'ga chiqarmaydi.
- **Har bir versiya** — repoda alohida papka (`v2/`, `v3/` …). Vercel uni `sayt.uz/v3/` manzilda ochadi.
- **`lead.js`** — barcha versiyalar uchun umumiy skript: formani yig'adi, UTM/qurilma ma'lumotini qo'shadi va CRM ga yuboradi. Sayt kaliti papka nomidan olinadi (`/v3/` → `v3`).
- **Dinamik maydonlar:** formaga istalgan maydon qo'shing (yosh, shahar, jinsi …) — CRM da kod o'zgartirmasdan paydo bo'ladi. Sayt birinchi lead kelganda **Saytlar** sahifasida o'zi yaratiladi; u yerda maydon nomlarini, tartibini, kanban kartasida qaysilari ko'rinishini va qaysilarini operatorlardan yashirishni sozlaysiz. Faqat telefon majburiy, ism ixtiyoriy.

### Yangi landing versiyasi qo'shish

1. `v2/` papkasini nusxalang, masalan `v3/` deb nomlang, dizayn va formani o'zgartiring.
2. Sahifa oxirida:
   ```html
   <script src="/sozlamalar.js"></script>
   <script src="/lead.js"></script>
   ```
3. Forma:
   ```html
   <form data-lead-form="sorovnoma">
     <label><span>Ismingiz</span><input name="name"></label>
     <label><span>Telefon</span><input name="phone" type="tel" required></label>
     <label><span>Bola yoshi</span><input name="yosh"></label>   <!-- istalgan maydon -->
     <button>Yuborish</button>
     <div data-lead-done hidden>Rahmat!</div>
   </form>
   ```
   `name` — CRM dagi kalit, `<label>` matni — nomi. Ixtiyoriy: `data-redirect="kanal"` (yuborilgach Telegram kanalga o'tadi), `data-site="v3"` (kalitni qo'lda berish).
4. Push qiling — Vercel sahifani chiqaradi, birinchi ariza kelganda CRM da `V3` sayti paydo bo'ladi.

### CRM manzilini ulash

`sozlamalar.js` (bitta joyda, barcha versiyalar uchun):

```js
crmManzili: 'https://crm.ziyrak.uz/api/public/leads',
arizaFormasi: true,   // v1 dagi tugmalar formani ochsin (aks holda to'g'ridan-to'g'ri Telegram'ga)
```

Google Sheets (`arizaManzili`) ham to'ldirilgan bo'lsa, ariza ikkalasiga ham ketadi. Xavfsizlik uchun server `.env` da `ALLOWED_ORIGINS=https://ziyrak.uz` qiling.

### API (boshqa manbalar uchun)

```
POST /api/public/leads      (Content-Type: application/json yoki text/plain)
{
  "site": "v3", "form": "sorovnoma",
  "fields": { "name": "Ali", "phone": "+998901234567", "yosh": "7" },
  "labels": { "yosh": "Bola yoshi" },
  "meta":   { "utm_source": "instagram", "utm_campaign": "dekabr" }
}
```

Eski yassi format ham qabul qilinadi (`{ "ism": "...", "telefon": "...", "utm_source": "..." }`).

**Leadlar** sahifasidagi **Excel** tugmasi barcha leadlarni (har bir sayt maydonlari alohida ustun bo'lib) CSV qilib yuklaydi.

## Push bildirishnomalar

Har bir operator o'z telefonida **Sozlamalar → Bildirishnomalar → Yoqish** ni bosadi.
- Android / kompyuter (Chrome, Edge, Firefox): to'g'ridan-to'g'ri ishlaydi.
- iPhone (iOS 16.4+): Safari'da CRM ni oching → Ulashish → **Bosh ekranga qo'shish**, so'ng ilovani bosh ekrandan ochib yoqing.

Qayta aloqa vaqti kelganda, yangi lead biriktirilganda va (adminga) yangi lead tushganda xabar keladi.
