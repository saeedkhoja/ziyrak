# Ziyrak landing — leadlarni ulash (bepul)

Saytdagi buyurtma formasi va chegirma oynasi har bir mijoz haqida quyidagilarni yig'adi:

- **Mijoz:** ism, telefon, qo'shimcha raqam, Telegram
- **Buyurtma:** paket, soni, jami summa, to'lov usuli, promokod, izoh
- **Manzil:** viloyat, tuman, to'liq manzil
- **Qo'shimcha:** bolaning yoshi, qo'ng'iroq uchun qulay vaqt
- **Reklama manbai:** utm_source / medium / campaign / content / term, fbclid, gclid, ttclid, qayerdan kelgani
- **Texnik:** qurilma, ekran, til, qaysi tugmadan buyurtma berildi, saytda necha soniya bo'ldi

Leadlar **Google Sheets** jadvaliga yoziladi va xohlasangiz **Telegram** guruhga ham keladi. Hammasi bepul.

## 1. Google Sheets (5 daqiqa)

1. [sheets.new](https://sheets.new) da yangi jadval oching, nomini masalan "Ziyrak leadlar" qiling.
2. Menyudan **Kengaytmalar → Apps Script** (Extensions → Apps Script) ni oching.
3. U yerdagi kodni o'chirib, `google-apps-script.gs` faylining butun matnini joylang va saqlang (💾).
4. **Deploy → New deployment** → turi **Web app**:
   - *Execute as:* **Me**
   - *Who has access:* **Anyone**
5. **Deploy** ni bosing, Google ruxsat so'raydi — o'z akkauntingiz bilan ruxsat bering.
6. Berilgan **Web app URL** ni nusxalang (`https://script.google.com/macros/s/.../exec`).
7. `index.html` faylida quyidagi qatorni toping va havolani qo'ying:

   ```js
   const ORDER_ENDPOINT = 'https://script.google.com/macros/s/.../exec';
   ```

Tayyor. Saytdan sinov buyurtma bering — jadvalda "Leadlar" varag'i paydo bo'ladi.

## 2. Telegram'ga xabar (ixtiyoriy)

1. Telegram'da **@BotFather** → `/newbot` → bot yarating va **token**ni oling.
2. Botni buyurtmalar keladigan guruhga qo'shing va guruhda biror xabar yozing.
3. Brauzerda `https://api.telegram.org/bot<TOKEN>/getUpdates` ni oching va `"chat":{"id":-100...}` dagi raqamni oling.
4. Apps Script'dagi `TG_TOKEN` va `TG_CHAT_ID` ga yozing, saqlang va **Deploy → Manage deployments → Edit → New version** qiling.

Token faqat Google serverida turadi, sayt kodida ko'rinmaydi.

## 3. Saytni joylashtirish

`index.html` va `assets/` papkasini istalgan hostingga yuklang (bepul variantlar: Netlify, Vercel, GitHub Pages, Cloudflare Pages).

## Almashtirish kerak bo'lgan joylar

- Narxlar: 399 000 / 549 000 so'm (`index.html` da qidiring)
- Telefon, Telegram, Instagram havolalari (sahifa pastida)
- `NAMUNA` deb belgilangan sharhlar va foizlar — haqiqiy mijoz fikrlari bilan
- Suratlar Unsplash'dan (tijoriy foydalanish bepul). Mahsulot suratlaringiz tayyor bo'lsa, `assets/` ga qo'yib, `src="..."` ni almashtiring.
