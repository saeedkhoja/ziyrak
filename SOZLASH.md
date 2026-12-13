# Ziyrak landing — sozlash (bepul)

Sayt bitta sahifadan iborat: `index.html` + `sozlamalar.js` + `assets/` papkasi.

Mijozning yo'li: reklama → sahifa → **"Ariza qoldirish"** → ism-familiya va telefon → **Yuborish** → Telegram kanalga o'tadi.

Har bir arizada yig'iladi:

- **Mijoz:** ism-familiya, telefon
- **Reklama manbai:** utm_source / medium / campaign / content / term, fbclid, gclid, ttclid, qayerdan kelgani
- **Texnik:** qurilma, ekran, til, brauzer (Instagram/Facebook/Telegram), qaysi tugma bosilgan, saytda necha soniya bo'lgan

Arizalar **Google Sheets** jadvaliga yoziladi va xohlasangiz **Telegram** guruhga ham keladi. Hammasi bepul.

## Narx va sozlamalar — `sozlamalar.js`

Narx, Telegram kanal, ariza manzili va suratlar **faqat `sozlamalar.js` faylida** turadi. Sahifadagi hamma narxlar shu yerdan olinadi.

GitHub'da (telefondan ham): `sozlamalar.js` → ✏️ **Edit** → qiymatni o'zgartiring → **Commit changes**. Sayt 1–2 daqiqada yangilanadi.

```js
narx: 500000,          // narx, bo'sh joysiz
eskiNarx: 0,           // chegirma bo'lsa eski narx (ustidan chiziladi, % o'zi hisoblanadi); yo'q bo'lsa 0
telegramKanal: 'https://t.me/...',   // ariza yuborgach mijoz o'tadigan KANAL
arizaManzili: '',      // Google Apps Script havolasi (pastda 1-bo'lim)
fbPixel: '',           // Instagram/Facebook reklama pikseli (ixtiyoriy)
suratlar: [...],       // galereya suratlari
suratAlmashish: 3000   // suratlar necha ms da almashadi
```

`arizaManzili` bo'sh qolsa, arizalar sizga yetib bormaydi — faqat mijozning brauzerida qoladi.

## 1. Google Sheets (5 daqiqa)

1. [sheets.new](https://sheets.new) da yangi jadval oching, nomini masalan "Ziyrak leadlar" qiling.
2. Menyudan **Kengaytmalar → Apps Script** (Extensions → Apps Script) ni oching.
3. U yerdagi kodni o'chirib, `google-apps-script.gs` faylining butun matnini joylang va saqlang (💾).
4. **Deploy → New deployment** → turi **Web app**:
   - *Execute as:* **Me**
   - *Who has access:* **Anyone**
5. **Deploy** ni bosing, Google ruxsat so'raydi — o'z akkauntingiz bilan ruxsat bering.
6. Berilgan **Web app URL** ni nusxalang (`https://script.google.com/macros/s/.../exec`).
7. `sozlamalar.js` dagi `arizaManzili` ga shu havolani qo'ying.

Tayyor. Saytdan sinov ariza yuboring — jadvalda "Leadlar" varag'i paydo bo'ladi.

## 2. Telegram'ga xabar (ixtiyoriy)

1. Telegram'da **@BotFather** → `/newbot` → bot yarating va **token**ni oling.
2. Botni arizalar keladigan guruhga qo'shing va guruhda biror xabar yozing.
3. Brauzerda `https://api.telegram.org/bot<TOKEN>/getUpdates` ni oching va `"chat":{"id":-100...}` dagi raqamni oling.
4. Apps Script'dagi `TG_TOKEN` va `TG_CHAT_ID` ga yozing, saqlang va **Deploy → Manage deployments → Edit → New version** qiling.

Token faqat Google serverida turadi, sayt kodida ko'rinmaydi.

## 3. Saytni joylashtirish

`index.html`, `sozlamalar.js` va `assets/` papkasini istalgan hostingga yuklang (bepul variantlar: GitHub Pages, Netlify, Vercel, Cloudflare Pages).

Reklama havolasiga manbani qo'shing, masalan:
`https://sizning-sayt/?utm_source=instagram&utm_campaign=video1`

## 3. Ziyrak CRM va landing versiyalari

Arizalarni operatorlar o'rtasida taqsimlash, holatini kuzatish (Yangi → Bog'lanildi → Qayta aloqa → Sotildi / Sotib bo'lmaydi) va qayta aloqa eslatmalari uchun `crm/` papkasidagi tizim (alohida serverda ishlaydi, Vercel'ga chiqmaydi).

Sayt bir nechta versiyada bo'lishi mumkin: `/` — v1, `/v2/` — v2 va hokazo. Har biri o'z dizayni va formasi bilan; formadagi har qanday maydon (yosh, shahar …) CRM ga o'zi tushadi. Batafsil: [crm/README.md](crm/README.md). Ulangach `sozlamalar.js` da `crmManzili` ni to'ldiring va `arizaFormasi: true` qiling.
