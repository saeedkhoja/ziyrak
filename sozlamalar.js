/* =========================================================
   ZIYRAK — SAYT SOZLAMALARI
   Narx va havolalarni faqat shu fayldan o'zgartiring.
   GitHub (telefondan ham): fayl → ✏️ (Edit) → o'zgartiring → "Commit changes".
   Raqamlarni bo'sh joysiz yozing: 500000 (500 000 emas).
   ========================================================= */
window.ZIYRAK = {

  // Mahsulot narxi, so'mda
  narx: 650000,

  // Chegirmadan oldingi narx (ustidan chizilgan holda ko'rinadi).
  // Chegirma bo'lmasa 0 qoldiring.
  eskiNarx: 0,

  // "Buyurtma berish" tugmasi bosilganda mijoz yozadigan Telegram akkaunt
  telegramUsername: 'https://t.me/ziyraksoat',

  // "Buyurtma berish" bosilganda Telegram'da yozish maydonida tayyor turadigan matn.
  // Mijoz faqat ismi va raqamini yozib, "Yuborish"ni bosadi. \n — yangi qator.
  buyurtmaMatni: 'Assalomu aleykum, yaxshimisiz?\nBuyurtma uchun:\n\nIsmim - \nRaqamim - ',

  // Ariza formasi (ism + telefon) yoqilganmi?
  // true  — "Buyurtma berish" ism va telefonni so'raydi → lead CRM ga tushadi → mijoz kanalga obuna bo'lishga undaladi
  // false — tugma to'g'ridan-to'g'ri yuqoridagi Telegram username'ga olib boradi
  // Eslatma: crmManzili (yoki arizaManzili) bo'sh bo'lsa, forma baribir ochilmaydi — leadlar yo'qolmasin deb.
  arizaFormasi: false,

  // Ariza yuborilgandan keyin mijoz obuna bo'ladigan Telegram KANAL havolasi
  telegramKanal: 'https://t.me/ziyrak_soat',

  // Instagram sahifa havolasi (saytdagi Instagram tugmalari)
  instagram: 'https://www.instagram.com/ziyrak_soat/',

  // Ziyrak CRM manzili — arizalar CRM ga lead bo'lib tushadi (crm/README.md ga qarang).
  // CRM domeni + /api/public/leads, masalan: 'https://crm.ziyrak.uz/api/public/leads'
  crmManzili: 'https://ziyrak.calora.uz/api/public/leads',

  // Google Apps Script havolasi (arizalar Google Sheets'ga tushadi). SOZLASH.md ga qarang.
  // Bo'sh qolsa, arizalar sizga yetib bormaydi!
  arizaManzili: '',

  // Instagram/Facebook reklama pikseli ID si (ixtiyoriy)
  fbPixel: '4719026554984083',

  // Galereya suratlari (assets papkasida), tartib bilan
  suratlar: ['assets/mahsulot-1.webp', 'assets/mahsulot-2.webp', 'assets/mahsulot-3.webp'],

  // Galereya suratlari necha millisekundda almashadi (3000 = 3 soniya)
  suratAlmashish: 3000

};
