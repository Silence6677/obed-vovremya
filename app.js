(function () {
  "use strict";

  // ---------- Данные (гипотезы проекта: регламент разработчиков сервиса, расчёт экономистов) ----------
  var PLANS = {
    trial: { name: "Пробный ужин", dinners: 2, prices: { 2: 1400 }, fixedPersons: 2, deliveryIncluded: true, waves: 1, swaps: 0, sub: false },
    d3: { name: "Неделя ужинов · 3 дня", dinners: 3, prices: { 2: 2300, 3: 3450, 4: 4600 }, deliveryIncluded: false, waves: 1, swaps: 1, sub: true },
    d5: { name: "Неделя ужинов · 5 дней", dinners: 5, prices: { 2: 4500, 3: 6700, 4: 8900 }, deliveryIncluded: true, waves: 2, swaps: 2, sub: true }
  };
  var ZONES = {
    A: { name: "Зона A", fee: 199, free: 3000, late: true },
    B: { name: "Зона B", fee: 249, free: 3500, late: true },
    C: { name: "Зона C", fee: 349, free: 5000, late: false },
    P: { name: "Пригород", fee: null, free: null, late: true },
    S: { name: "Самовывоз", fee: 0, free: 0, late: false, pickup: true }
  };
  var DISHES = {
    fish: { name: "Запечённая рыба с овощами", group: "mid", img: "img/fish.webp" },
    chicken: { name: "Куриное бедро с булгуром", group: "mid", img: "img/chicken.webp" },
    stew: { name: "Говядина, тушённая с овощами", group: "long", img: "img/stew.webp" },
    soup: { name: "Тыквенный суп-пюре", group: "long", img: "img/soup.webp" },
    veg: { name: "Запечённые овощи в томатном соусе", group: "long", img: "img/veg.webp" }
  };
  // Вставьте сюда адрес веб-приложения Google Apps Script (см. google-sheets/README.md)
  var SHEET_URL = "";
  var ORDERS = [];
  var FIRST_OFF = 0.2; // скидка на первый заказ
  var PROMO_END = new Date(2026, 11, 31, 23, 59, 59);
  var GROUP_LABEL = { short: "до 24 ч", mid: "до 48 ч", long: "до 72 ч" };
  var WEEK_MENU = ["fish", "chicken", "stew", "soup", "veg"]; // ужины 1–5
  var WD = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
  var MONTHS = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

  var rub = function (n) { return Math.round(n).toLocaleString("ru-RU").replace(/,/g, " ") + " ₽"; };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // ---------- Шапка ----------
  var top = $(".top");
  window.addEventListener("scroll", function () { top.classList.toggle("is-scrolled", window.scrollY > 8); }, { passive: true });
  var burger = $(".burger"), nav = $(".nav");
  burger.addEventListener("click", function () {
    var open = nav.classList.toggle("is-open");
    burger.setAttribute("aria-expanded", open);
  });
  $$(".nav a").forEach(function (a) { a.addEventListener("click", function () { nav.classList.remove("is-open"); burger.setAttribute("aria-expanded", "false"); }); });

  // Blocks stay visible without JS or when reduced motion is enabled.
  if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    var reveal = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("has-revealed");
        reveal.unobserve(entry.target);
      });
    }, { threshold: 0.12 });
    $$(".promo, .value__grid article, .cards .card, .menu .dish, .steps li, .promises article, .contact-card, .cook").forEach(function (block) {
      reveal.observe(block);
    });
  }

  // ---------- Сроки акции ----------
  (function () {
    var ms = PROMO_END - new Date();
    var d = Math.max(0, Math.ceil(ms / 86400000));
    var word = function (n) { var m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? "день" : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? "дня" : "дней"; };
    var txt = ms > 0 ? (d <= 1 ? "последний день" : "осталось " + d + " " + word(d)) : "";
    $$("[data-days-left]").forEach(function (e) { e.textContent = txt; });
    $$("[data-days-left-big]").forEach(function (e) { e.textContent = ms > 0 ? (d <= 1 ? "последний день" : d + " " + word(d)) : "акция завершена"; });
  })();

  // ---------- Карточки наборов: переключатель числа человек ----------
  var cardPersons = 2;
  function renderCards() {
    ["d3", "d5"].forEach(function (k) {
      var p = PLANS[k], card = $('.card[data-plan="' + k + '"]');
      var price = p.prices[cardPersons], portions = p.dinners * cardPersons;
      $("[data-old]", card).textContent = rub(price);
      $("[data-price]", card).textContent = rub(price * (1 - FIRST_OFF));
      $("[data-per]", card).textContent = rub(price * (1 - FIRST_OFF) / portions);
      $("[data-portions]", card).textContent = portions;
    });
  }
  $$(".persons button").forEach(function (b) {
    b.addEventListener("click", function () {
      cardPersons = +b.dataset.persons;
      $$(".persons button").forEach(function (x) { x.setAttribute("aria-checked", x === b); });
      renderCards();
    });
  });
  renderCards();

  // ---------- Оформление заказа ----------
  var dlg = $("#order"), form = $("#orderForm");
  var state = { plan: "d3", persons: 2, sub: false, zone: "A", day: null, slot: "18:00–20:00", menu: WEEK_MENU.slice(), step: 1, first: true };

  // Шаг 1: форматы
  $("#planOpts").innerHTML = Object.keys(PLANS).map(function (k) {
    var p = PLANS[k];
    var meta = k === "trial" ? "2 ужина × 2 порции · доставка включена" : k === "d3" ? "3 ужина · 1 доставка" : "5 ужинов · 2 доставки, включены";
    return '<label class="opt"><input type="radio" name="plan" value="' + k + '"><div><b>' + p.name + "</b><small>" + meta + '</small></div><span class="opt__price" data-opt="' + k + '"></span></label>';
  }).join("");

  function openOrder(plan) {
    if (plan) state.plan = plan;
    state.persons = state.plan === "trial" ? 2 : cardPersons;
    state.step = 1;
    state.menu = WEEK_MENU.slice();
    syncInputs();
    dlg.hidden = false;
    document.body.classList.add("lock");
    renderAll();
    setTimeout(function () { var c = $('input[name="plan"]:checked'); c && c.focus(); }, 30);
  }
  function closeOrder() {
    dlg.hidden = true;
    document.body.classList.remove("lock");
    if (state.step === 6) { form.reset(); state.step = 1; $("#allergyField").hidden = true; }
  }
  $$("[data-open-order]").forEach(function (b) { b.addEventListener("click", function (e) { e.preventDefault(); openOrder(); }); });
  $$("[data-order-plan]").forEach(function (b) { b.addEventListener("click", function () { openOrder(b.dataset.orderPlan); }); });
  $$("[data-close-order]").forEach(function (b) { b.addEventListener("click", closeOrder); });
  dlg.addEventListener("click", function (e) { if (e.target === dlg) closeOrder(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !dlg.hidden) closeOrder(); });

  function syncInputs() {
    $$('input[name="plan"]').forEach(function (i) { i.checked = i.value === state.plan; });
    $$('input[name="persons"]').forEach(function (i) { i.checked = +i.value === state.persons; });
    $("#subscribe").checked = state.sub && PLANS[state.plan].sub;
    $("#firstOrder").checked = state.first;
    $("#zone").value = state.zone;
  }

  form.addEventListener("change", function (e) {
    var t = e.target;
    if (t.name === "plan") {
      state.plan = t.value;
      state.menu = WEEK_MENU.slice();
      if (state.plan === "trial") state.persons = 2;
      state.day = null;
    }
    if (t.name === "persons") state.persons = +t.value;
    if (t.id === "subscribe") state.sub = t.checked;
    if (t.id === "firstOrder") state.first = t.checked;
    if (t.id === "zone") { state.zone = t.value; }
    if (t.name === "slot") state.slot = t.value;
    if (t.id === "hasAllergy") $("#allergyField").hidden = !t.checked;
    if (t.classList.contains("swap")) { state.menu[+t.dataset.i] = t.value; renderMenu(); }
    renderAll();
  });

  // ---------- Расчёт ----------
  function calc() {
    var p = PLANS[state.plan], z = ZONES[state.zone];
    var persons = p.fixedPersons || state.persons;
    var base = p.prices[persons];
    var first = state.first ? Math.round(base * FIRST_OFF) : 0;
    var sub = !first && p.sub && state.sub ? Math.round(base * 0.05) : 0;
    var set = base - sub - first;
    var pickup = z.pickup ? 100 : 0;
    var delivery = 0, deliveryText;
    if (z.pickup) { deliveryText = "самовывоз, 0 ₽"; }
    else if (state.zone === "P") { deliveryText = "по согласованию (+100 ₽ к тарифу)"; }
    else if (p.deliveryIncluded) { deliveryText = "включена"; }
    else if (base - sub >= z.free) { deliveryText = "бесплатно"; }
    else { delivery = z.fee; deliveryText = rub(z.fee); }
    var total = set - pickup + delivery;
    var portions = p.dinners * persons;
    return { p: p, persons: persons, base: base, sub: sub, first: first, pickup: pickup, delivery: delivery, deliveryText: deliveryText, total: total, portions: portions };
  }

  // ---------- Даты ----------
  function availableDays() {
    var now = new Date(), res = [];
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    // заказ до 18:00 накануне: самый ранний день — завтра (если сейчас до 18:00) или послезавтра
    d.setDate(d.getDate() + (now.getHours() < 18 ? 1 : 2));
    while (res.length < 5) {
      var wd = d.getDay();
      var ok = wd >= 2 && wd <= 6;
      if (state.plan === "d5") ok = wd >= 2 && wd <= 4; // вторая волна на третий вечер должна попасть на вт–сб
      if (ok) res.push(new Date(d));
      d.setDate(d.getDate() + 1);
    }
    return res;
  }
  var fmt = function (d) { return WD[d.getDay()] + ", " + d.getDate() + " " + MONTHS[d.getMonth()]; };
  function wave2Date(d) { var x = new Date(d); x.setDate(x.getDate() + 2); return x; }

  function renderDays() {
    var days = availableDays();
    if (!state.day || !days.some(function (d) { return d.getTime() === state.day.getTime(); })) state.day = days[0];
    $("#days").innerHTML = days.map(function (d, i) {
      var on = d.getTime() === state.day.getTime();
      return '<button type="button" class="day" data-i="' + i + '" aria-pressed="' + on + '"><small>' + WD[d.getDay()] + "</small><b>" + d.getDate() + "</b><small>" + MONTHS[d.getMonth()] + "</small></button>";
    }).join("");
    $$("#days .day").forEach(function (b) { b.addEventListener("click", function () { state.day = days[+b.dataset.i]; renderAll(); }); });
    var w2 = $("#wave2");
    if (state.plan === "d5") {
      w2.hidden = false;
      w2.textContent = "Две доставки: " + fmt(state.day) + " (ужины 1–3) и " + fmt(wave2Date(state.day)) + " (ужины 4–5). Вторая доставка — чтобы четвёртый и пятый ужины были свежими.";
    } else w2.hidden = true;
    // окна
    var z = ZONES[state.zone], late = $('input[name="slot"][value="20:00–22:00"]');
    late.disabled = !z.late;
    if (!z.late && state.slot !== "18:00–20:00") { state.slot = "18:00–20:00"; $('input[name="slot"][value="18:00–20:00"]').checked = true; }
    $("#slotHint").textContent = state.zone === "C" ? "В зону C доставляем только в первое окно: вечером дорога до окраин занимает больше времени." :
      z.pickup ? "Самовывоз с кухни — с 18:00 до 20:00 в дни доставки, скидка 100 ₽." :
      state.zone === "P" ? "Адрес в пригороде менеджер подтвердит до оплаты." : "Курьер предупредит за 15 минут до приезда.";
  }

  // ---------- Меню ----------
  function renderMenu() {
    var p = PLANS[state.plan], html = "";
    var changes = function (from, to) { var c = 0; for (var i = from; i < to; i++) if (state.menu[i] !== WEEK_MENU[i]) c++; return c; };
    $("#menuHint").textContent = p.swaps === 0 ? "В «Пробном ужине» фиксированное меню недели. Замена — только при аллергии (укажите на шаге «Адрес»)." :
      p.waves === 2 ? "Можно заменить по одному блюду в каждой волне. Во второй волне — только блюда с длинным сроком хранения." :
      "Можно заменить одно блюдо из меню недели.";
    for (var i = 0; i < p.dinners; i++) {
      if (p.waves === 2 && i === 0) html += '<p class="mwave">Волна 1 · ' + (state.day ? fmt(state.day) : "") + "</p>";
      if (p.waves === 2 && i === 3) html += '<p class="mwave">Волна 2 · ' + (state.day ? fmt(wave2Date(state.day)) : "") + "</p>";
      var key = state.menu[i], dish = DISHES[key];
      var wave2 = p.waves === 2 && i >= 3;
      var used = p.waves === 2 ? (wave2 ? changes(3, 5) : changes(0, 3)) : changes(0, p.dinners);
      var limit = p.waves === 2 ? 1 : p.swaps;
      var locked = p.swaps === 0 || (used >= limit && state.menu[i] === WEEK_MENU[i]);
      var opts = Object.keys(DISHES).filter(function (k) { return !wave2 || DISHES[k].group === "long"; })
        .map(function (k) { return '<option value="' + k + '"' + (k === key ? " selected" : "") + ">" + DISHES[k].name + "</option>"; }).join("");
      var extra = i === 0 ? " + салат из свежих овощей" : "";
      html += '<div class="mitem"><img src="' + dish.img + '" alt=""><div><b>Ужин ' + (i + 1) + ": " + dish.name + extra + "</b><small>" + GROUP_LABEL[dish.group] + " · КБЖУ и вес на карточке блюда</small></div>" +
        '<select class="swap" data-i="' + i + '" aria-label="Заменить блюдо ужина ' + (i + 1) + '"' + (locked ? " disabled" : "") + ">" + opts + "</select></div>";
    }
    $("#menuList").innerHTML = html;
  }

  // ---------- Итоги ----------
  function summaryHTML(c, done) {
    var rows = [
      ["Набор", c.p.name + (c.p.sub && state.sub ? " · подписка" : "")],
      ["Порции", c.p.dinners + (c.p.dinners === 5 ? " ужинов" : " ужина") + " × " + c.persons + " чел. = " + c.portions],
      ["Доставка", state.plan === "d5" ? fmt(state.day) + " и " + fmt(wave2Date(state.day)) : fmt(state.day)],
      ["Окно", state.slot + " · " + ZONES[state.zone].name],
      ["Стоимость набора", rub(c.base)]
    ];
    if (c.first) rows.push(["Скидка на первый заказ 20%", "−" + rub(c.first)]);
    if (c.sub) rows.push(["Скидка подписки 5%", "−" + rub(c.sub)]);
    if (c.pickup) rows.push(["Скидка за самовывоз", "−" + rub(c.pickup)]);
    rows.push(["Доставка", c.deliveryText]);
    if (done) {
      var addr = ZONES[state.zone].pickup ? "Самовывоз с кухни" : [$("#addr").value, $("#flat").value && "кв. " + $("#flat").value].filter(Boolean).join(", ");
      rows.push(["Адрес", addr], ["Телефон", $("#phone").value], ["Оплата", $('input[name="pay"]:checked').value]);
      if ($("#hasAllergy").checked && $("#allergy").value) rows.push(["Исключить", $("#allergy").value]);
    }
    rows.push(["Итого", rub(c.total)]);
    var escapeText = function (value) {
      return String(value).replace(/[&<>]/g, function (ch) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch];
      });
    };
    return rows.map(function (r) { return "<div><span>" + escapeText(r[0]) + "</span><b>" + escapeText(r[1]) + "</b></div>"; }).join("");
  }

  function renderAll() {
    var c = calc(), p = c.p;
    // опции и подписка
    Object.keys(PLANS).forEach(function (k) {
      var pr = PLANS[k].prices[PLANS[k].fixedPersons || state.persons];
      $('[data-opt="' + k + '"]').innerHTML = state.first ? "<s>" + rub(pr) + "</s> " + rub(pr * (1 - FIRST_OFF)) : rub(pr);
    });
    $$('input[name="persons"]').forEach(function (i) { i.disabled = state.plan === "trial" && i.value !== "2"; i.checked = +i.value === c.persons; });
    $("#subscribe").disabled = !p.sub;
    if (!p.sub) $("#subscribe").checked = false;
    $("#trialHint").hidden = state.plan !== "trial";
    renderDays();
    renderMenu();
    // адрес
    var pickup = !!ZONES[state.zone].pickup;
    $("#addrField").hidden = pickup; $("#addrExtra").hidden = pickup;
    // прогресс
    $$(".step").forEach(function (s) { s.classList.toggle("is-on", +s.dataset.step === state.step); });
    $$(".progress li").forEach(function (li, i) { li.classList.toggle("is-on", i < state.step); });
    $(".progress").hidden = state.step === 6;
    $("#orderFoot").hidden = state.step === 6;
    $("#back").style.visibility = state.step === 1 ? "hidden" : "visible";
    $("#next").textContent = state.step === 5 ? "Оформить" : "Далее";
    $("#total").textContent = rub(c.total);
    $("#perTotal").textContent = rub((c.base - c.first - c.sub) / c.portions) + " за порцию" + (c.first ? " · с учётом −20%" : "");
    if (state.step === 5) $("#summary").innerHTML = summaryHTML(c, true);
  }

  function validate(step) {
    if (step === 4) {
      var bad = [], pickup = !!ZONES[state.zone].pickup;
      ["addr", "name", "phone"].forEach(function (id) {
        var el = $("#" + id); if (id === "addr" && pickup) { el.classList.remove("bad"); return; }
        var v = el.value.trim(), ok = id === "phone" ? v.replace(/\D/g, "").length >= 10 : v.length >= 2;
        el.classList.toggle("bad", !ok); if (!ok) bad.push(el);
      });
      $("#err4").textContent = bad.length ? "Заполните адрес, имя и телефон — без них курьер не найдёт вас." : "";
      if (bad.length) { bad[0].focus(); return false; }
    }
    if (step === 5) {
      var ok = $("#agree").checked;
      $("#err5").textContent = ok ? "" : "Подтвердите согласие с условиями доставки, отмены и возврата.";
      return ok;
    }
    return true;
  }

  $("#next").addEventListener("click", function () {
    if (!validate(state.step)) return;
    if (state.step < 5) { state.step++; renderAll(); $(".step.is-on").scrollTop = 0; return; }
    // оформление
    var c = calc();
    var num = "ОВ-" + String(Date.now()).slice(-6);
    var v = function (id) { var e = $(id); return e ? e.value.trim() : ""; };
    var payEl = $('input[name="pay"]:checked');
    var order = {
      num: num, plan: state.plan, persons: c.persons, total: c.total, discount: c.first ? "Первый заказ −20% (−" + c.first + " ₽)" : (c.sub ? "Подписка −5%" : ""),
      day: state.day.toLocaleDateString("ru-RU"), slot: state.slot, zone: state.zone,
      addr: [v("#addr"), v("#flat") && "кв. " + v("#flat"), v("#floor") && "эт. " + v("#floor"), v("#code") && "домофон " + v("#code")].filter(Boolean).join(", "),
      name: v("#name"), phone: v("#phone"), comment: v("#comment"),
      pay: payEl ? payEl.value : "", allergy: $("#hasAllergy").checked ? v("#allergy") : "",
      website: v("#hp")
    };
    ORDERS.push(order);
    var sent = false;
    if (SHEET_URL) {
      try {
        fetch(SHEET_URL, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(order) });
        sent = true;
      } catch (e) {}
    }
    $("#doneText").textContent = sent ? "Номер заказа: " + num + ". Мы свяжемся с вами для подтверждения." : "Пример номера: " + num + ". Заказ не отправлен, оплата не списана.";
    $("#doneSummary").innerHTML = summaryHTML(c, true);
    state.step = 6; renderAll();
  });
  $("#back").addEventListener("click", function () { if (state.step > 1) { state.step--; renderAll(); } });
})();
