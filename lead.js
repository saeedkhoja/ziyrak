/* =========================================================
   ZIYRAK — UMUMIY LEAD SKRIPTI (barcha landing versiyalari uchun)

   Ulash (har qanday sahifada):
     <script src="/sozlamalar.js"></script>
     <script src="/lead.js"></script>

   Forma: <form data-lead-form="ariza"> ... </form>
     - Maydonlar ixtiyoriy: name, phone majburiy emas-u, telefon bo'lishi shart.
       Qolganlari (yosh, shahar, ...) avtomatik CRM ga ketadi va u yerda paydo bo'ladi.
     - Maydon nomi CRM da <label> matni bilan ko'rinadi (yoki data-label="...").
     - data-site="v2"      — sayt kaliti (berilmasa manzildan olinadi: /v2/ → v2, / → v1)
     - data-redirect="..." — yuborilgach shu manzilga o'tadi ("kanal" — sozlamalar.js dagi telegramKanal)
     - [data-lead-done]    — forma ichidagi/yonidagi "Rahmat" bloki, yuborilgach ko'rsatiladi
     - <a data-kanal>      — havolasi o'zi sozlamalar.js dagi telegramKanal bo'ladi (obuna tugmasi)
     - type="tel" maydonlar o'zi +998 (90) 123-45-67 ko'rinishga keladi

   Qo'lda yuborish: ZiyrakLead.send({ form: 'quiz', fields: { phone: '+998...', yosh: '7' } })
   Hodisa: formada "lead:sent" (event.detail — yuborilgan ma'lumot)
   ========================================================= */
(function () {
  var C = window.ZIYRAK || {};
  var KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'ttclid', 'yclid'];
  var t0 = Date.now();

  /* reklama manbasini eslab qolish (birinchi kelgan reklama saqlanadi, yangi UTM kelsa yangilanadi) */
  var qs = new URLSearchParams(location.search), src = {};
  try { src = JSON.parse(localStorage.getItem('zr_src') || '{}'); } catch (e) {}
  if (KEYS.some(function (k) { return qs.get(k); }) || !src.first_visit) {
    src = { first_visit: new Date().toLocaleString('ru-RU'), landing: location.pathname + location.search, referrer: document.referrer || 'to‘g‘ridan-to‘g‘ri' };
    KEYS.forEach(function (k) { if (qs.get(k)) src[k] = qs.get(k); });
    try { localStorage.setItem('zr_src', JSON.stringify(src)); } catch (e) {}
  }

  function siteFromPath() {
    var seg = location.pathname.split('/').filter(Boolean)[0] || '';
    return /^v\d+$/i.test(seg) ? seg.toLowerCase() : 'v1';
  }

  function techMeta() {
    var ua = navigator.userAgent;
    return Object.assign({}, src, {
      sahifa: location.pathname,
      saytda_soniya: Math.round((Date.now() - t0) / 1000),
      qurilma: /Mobi|Android|iPhone/i.test(ua) ? 'Telefon' : 'Kompyuter',
      ekran: screen.width + '×' + screen.height,
      til: navigator.language,
      brauzer: /Instagram/i.test(ua) ? 'Instagram' : /FBAN|FBAV/i.test(ua) ? 'Facebook' : /Telegram/i.test(ua) ? 'Telegram' : ''
    });
  }

  function post(url, obj) {
    var body = JSON.stringify(obj);
    var ok = navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: 'text/plain;charset=utf-8' }));
    if (!ok) fetch(url, { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body }).catch(function () {});
  }

  /* data: { site?, form?, fields: {...}, labels?: {...}, meta?: {...} } */
  function send(data) {
    var lead = {
      id: 'ZR-' + Date.now().toString(36).toUpperCase(),
      site: data.site || window.ZIYRAK_SITE || siteFromPath(),
      form: data.form || 'forma',
      fields: data.fields || {},
      labels: data.labels || {},
      meta: Object.assign(techMeta(), data.meta || {})
    };
    lead.meta.id = lead.id;
    try { var all = JSON.parse(localStorage.getItem('zr_leads') || '[]'); all.push(lead); localStorage.setItem('zr_leads', JSON.stringify(all.slice(-50))); } catch (e) {}

    if (C.crmManzili) post(C.crmManzili, lead);
    // Google Sheets eski (yassi) formatni kutadi
    if (C.arizaManzili) post(C.arizaManzili, Object.assign({ vaqt: new Date().toLocaleString('ru-RU'), sayt: lead.site, forma: lead.form }, lead.meta, lead.fields));
    if (!C.crmManzili && !C.arizaManzili) console.warn('crmManzili bo‘sh (sozlamalar.js) — ariza faqat brauzerda saqlandi', lead);
    return lead;
  }

  /* ---------- telefon maskasi ---------- */
  /* "+" bilan boshlangan chet el raqami o'zgartirilmaydi (oldiga +998 qo'shilsa soxta raqam chiqadi).
     Ortiqcha raqamlar kesilmaydi — validPhone xato beradi, mijoz o'zi tuzatadi. */
  function fmtPhone(v) {
    v = v.trim();
    var d = v.replace(/\D/g, '');
    if (v === '+') return v;
    if (v.charAt(0) === '+' && '998'.indexOf(d.slice(0, 3)) !== 0) return '+' + d.slice(0, 15);
    if (d.length === 15 && d.indexOf('998998') === 0) d = d.slice(3); // "+998 (" ustiga to'liq raqam qo'yilgan
    if ('998'.indexOf(d) === 0) d = '998';
    else if (d.indexOf('998') !== 0) d = '998' + d;
    d = d.slice(0, 15);
    var p = d.slice(3), o = '+998';
    if (p.length) o += ' (' + p.slice(0, 2);
    if (p.length > 2) o += ') ' + p.slice(2, 5);
    if (p.length > 5) o += '-' + p.slice(5, 7);
    if (p.length > 7) o += '-' + p.slice(7);
    return o;
  }
  function validPhone(v) {
    var d = v.replace(/\D/g, '');
    return d.indexOf('998') === 0 ? d.length === 12 : v.trim().charAt(0) === '+' && d.length >= 10 && d.length <= 15;
  }
  function maskPhone(inp) {
    if (inp._zrMask) return; inp._zrMask = true;
    inp.addEventListener('focus', function () { if (!inp.value) inp.value = '+998 ('; });
    inp.addEventListener('input', function () { inp.value = fmtPhone(inp.value); inp.setCustomValidity(''); });
    inp.addEventListener('blur', function () { if (inp.value.replace(/\D/g, '').length <= 3) inp.value = ''; });
  }

  function labelOf(form, el) {
    if (el.dataset.label) return el.dataset.label;
    var l = el.id && form.querySelector('label[for="' + el.id + '"]') || el.closest('label');
    var t = l ? (l.querySelector('span') || l).textContent : (el.closest('fieldset') && el.closest('fieldset').querySelector('legend') || {}).textContent;
    return (t || el.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  }

  /* forma maydonlarini yig'ish: bir xil nomli checkboxlar → "a, b" */
  function collect(form) {
    var fields = {}, labels = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || el.disabled || el.type === 'submit' || el.type === 'button' || el.name === 'company') return;
      if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) return;
      var v = el.type === 'tel' ? '+' + el.value.replace(/\D/g, '') : el.value.trim();
      if (!v || v === '+') return;
      fields[el.name] = fields[el.name] ? fields[el.name] + ', ' + v : v;
      if (!labels[el.name]) labels[el.name] = el.type === 'checkbox' || el.type === 'radio' ? (el.closest('fieldset') && el.closest('fieldset').querySelector('legend') || {}).textContent || el.name : labelOf(form, el);
    });
    Object.keys(labels).forEach(function (k) { labels[k] = String(labels[k]).replace(/\s+/g, ' ').trim(); });
    return { fields: fields, labels: labels };
  }

  function attach(form) {
    if (form._zrLead) return; form._zrLead = true;
    form.setAttribute('novalidate', '');
    Array.prototype.forEach.call(form.querySelectorAll('input[type="tel"]'), maskPhone);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (form.company && form.company.value) return; // bot
      var tel = form.querySelector('input[type="tel"]');
      if (tel && !validPhone(tel.value)) tel.setCustomValidity('Raqamni +998 00 000 00 00 ko‘rinishida yozing');
      if (!form.checkValidity()) {
        var bad = form.querySelector(':invalid');
        form.classList.add('was-validated');
        if (bad) { bad.focus(); if (bad.reportValidity) bad.reportValidity(); }
        return;
      }
      var btn = form.querySelector('[type="submit"]'); if (btn) btn.disabled = true;
      var c = collect(form);
      var lead = send({ site: form.dataset.site, form: form.dataset.leadForm || form.name || 'forma', fields: c.fields, labels: c.labels });
      if (window.fbq) window.fbq('track', 'Lead', { content_name: lead.site + ':' + lead.form });
      form.dispatchEvent(new CustomEvent('lead:sent', { detail: lead, bubbles: true }));

      var done = form.querySelector('[data-lead-done]') || (form.parentNode && form.parentNode.querySelector('[data-lead-done]'));
      if (done) { Array.prototype.forEach.call(form.children, function (ch) { if (ch !== done) ch.hidden = true; }); done.hidden = false; }
      var to = form.dataset.redirect === 'kanal' ? C.telegramKanal : form.dataset.redirect;
      if (to) setTimeout(function () { location.href = to; }, +(form.dataset.redirectDelay || 1600));
    });
  }

  function init() {
    Array.prototype.forEach.call(document.querySelectorAll('form[data-lead-form]'), attach);
    // [data-kanal] havolalari — sozlamalar.js dagi telegramKanal (obuna tugmalari)
    if (C.telegramKanal) Array.prototype.forEach.call(document.querySelectorAll('a[data-kanal]'), function (a) { a.href = C.telegramKanal; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  window.ZiyrakLead = { send: send, attach: attach, fmtPhone: fmtPhone, validPhone: validPhone, maskPhone: maskPhone };
})();
