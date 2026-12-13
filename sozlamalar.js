/* =========================================================
   ZIYRAK — SAYT SOZLAMALARI
   Narx va havolalarni faqat shu fayldan o'zgartiring.
   GitHub (telefondan ham): fayl → ✏️ (Edit) → o'zgartiring → "Commit changes".
   Raqamlarni bo'sh joysiz yozing: 500000 (500 000 emas).
   ========================================================= */
window.ZIYRAK = {

  // Mahsulot narxi, so'mda
  narx: 500000,

  // Chegirmadan oldingi narx (ustidan chizilgan holda ko'rinadi).
  // Chegirma bo'lmasa 0 qoldiring.
  eskiNarx: 0,

  // "Buyurtma berish" tugmasi bosilganda mijoz yozadigan Telegram akkaunt
  telegramUsername: 'https://t.me/ziyraksoat',

  // Ariza formasi (ism + telefon) yoqilganmi?
  // false — tugma to'g'ridan-to'g'ri yuqoridagi Telegram username'ga olib boradi (hozirgi holat)
  // true  — avval ism va telefon so'raladi, keyin mijoz kanalga o'tadi
  arizaFormasi: false,

  // Ariza yuborilgandan keyin mijoz o'tadigan Telegram KANAL havolasi (faqat arizaFormasi: true bo'lsa)
  telegramKanal: 'https://t.me/ziyrak_soat',

  // Ziyrak CRM manzili — arizalar CRM ga lead bo'lib tushadi (crm/README.md ga qarang).
  // Masalan: 'https://crm.ziyrak.uz/api/public/leads'
  // Ishlashi uchun yuqorida arizaFormasi: true bo'lishi kerak.
  crmManzili: '',

  // Google Apps Script havolasi (arizalar Google Sheets'ga tushadi). SOZLASH.md ga qarang.
  // Bo'sh qolsa, arizalar sizga yetib bormaydi!
  arizaManzili: '',

  // Instagram/Facebook reklama pikseli ID si (ixtiyoriy)
  fbPixel: '',

  // Galereya suratlari (assets papkasida), tartib bilan
  suratlar: ['assets/mahsulot-1.webp', 'assets/mahsulot-2.webp', 'assets/mahsulot-3.webp'],

  // Galereya suratlari necha millisekundda almashadi (3000 = 3 soniya)
  suratAlmashish: 3000

};
