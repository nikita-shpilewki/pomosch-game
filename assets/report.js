/* БФ «Помощь» — обезличенная аналитика адресных кейсов.
   Построчные данные не содержат ФИО, диагнозов, адресов и ссылок на документы. */
(function () {
  "use strict";

  var DATA = null;
  var STATE = { year: "all", quarter: "FY", manager: "all", project: "all" };
  var current = null;
  var mapSel = null;
  var instSel = null;
  var map = null;
  var mapLayer = null;
  var markerByGeo = {};
  var MONTHS = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
  var MONTHS_SHORT = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  var AGE_GROUPS = ["0–5", "6–12", "13–17", "18–29", "30–44", "45+"];
  var COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--warn)", "#6B8E23", "#0F766E", "#B45309"];

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function nf(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " "); }
  function money(n) { return nf(n || 0) + " ₽"; }
  function mln(n) { return ((n || 0) / 1000000).toFixed(2).replace(".", ",") + " млн ₽"; }
  function pctText(v) { return (Math.round((v || 0) * 10) / 10).toString().replace(".", ",") + "%"; }
  function setText(s, t) { var n = $(s); if (n) n.textContent = t; }
  function setHtml(s, h) { var n = $(s); if (n) n.innerHTML = h; }
  function sum(rows, key) { return rows.reduce(function (a, c) { return a + (c[key] == null ? 0 : c[key]); }, 0); }
  function median(a) { if (!a.length) return null; a = a.slice().sort(function (x, y) { return x - y; }); var m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
  function percentile(a, p) { if (!a.length) return null; a = a.slice().sort(function (x, y) { return x - y; }); var pos = (a.length - 1) * p, lo = Math.floor(pos), hi = Math.ceil(pos); return a[lo] + (a[hi] - a[lo]) * (pos - lo); }
  function plural(n, one, few, many) { var a = Math.abs(n) % 100, b = a % 10; if (a > 10 && a < 20) return many; if (b > 1 && b < 5) return few; if (b === 1) return one; return many; }
  function fmtDate(s) { if (!s) return "—"; var p = s.split("-"); return p[2] + "." + p[1] + "." + p[0]; }
  function round1(n) { return Math.round(n * 10) / 10; }
  function empty(t) { return '<div class="empty-state">' + esc(t) + "</div>"; }
  function unique(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
  function projectMatches(c, id) { return id === "old" ? c.projectGroup === "old" : (c.project === id || (c.project.indexOf(" + ") >= 0 && c.project.indexOf(id) >= 0)); }
  function inQuarter(dateString, q) { if (!dateString || q === "FY") return Boolean(dateString); var m = Number(dateString.slice(5, 7)); return m >= (Number(q.slice(1)) - 1) * 3 + 1 && m <= Number(q.slice(1)) * 3; }
  function eventInPeriod(s, year, quarter) { if (!s) return false; if (year !== "all" && s.slice(0, 4) !== year) return false; if (year === "all" && DATA.meta.years.indexOf(s.slice(0, 4)) < 0) return false; return inQuarter(s, quarter); }
  function dateDiff(a, b) { if (!a || !b) return null; var d = (new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000; return d >= 0 ? d : null; }

  function filteredRows() {
    return DATA.cases.filter(function (c) {
      if (STATE.year !== "all" && c.year !== STATE.year) return false;
      if (STATE.year !== "all" && STATE.quarter !== "FY" && c.quarter !== STATE.quarter) return false;
      if (STATE.manager === "actual" && ["Опенова", "Терещенко"].indexOf(c.manager) < 0) return false;
      if (STATE.manager !== "all" && STATE.manager !== "actual" && c.manager !== STATE.manager) return false;
      if (STATE.project !== "all" && !projectMatches(c, STATE.project)) return false;
      return true;
    });
  }

  function periodLabel() {
    if (STATE.year === "all") return "Все годы · 2023–2026";
    if (STATE.quarter === "FY") return STATE.year + " · весь год";
    var q = DATA.meta.quarters.filter(function (x) { return x.id === STATE.quarter; })[0];
    return STATE.year + " · " + (q ? q.label : STATE.quarter);
  }

  function buildView() {
    var rows = filteredRows();
    var filled = rows.filter(function (c) { return c.filled; });
    var collectValues = filled.filter(function (c) { return c.collect != null; }).map(function (c) { return c.collect; });
    var payValues = filled.filter(function (c) { return c.pay != null; }).map(function (c) { return c.pay; });
    var appeals = filled.filter(function (c) { return eventInPeriod(c.letter, STATE.year, STATE.quarter); });
    var payments = filled.filter(function (c) { return eventInPeriod(c.payDate, STATE.year, STATE.quarter); });
    var acts = filled.filter(function (c) { return eventInPeriod(c.act, STATE.year, STATE.quarter); });
    var collected = sum(filled, "collect"), paid = sum(filled, "pay");
    var med = median(collectValues);
    var ageKnown = filled.filter(function (c) { return Boolean(c.ageGroup); }).length;
    var anomalies = filled.filter(function (c) { return c.collect != null && c.pay != null && c.pay > c.collect; });
    var period = periodLabel();
    var kpis = [
      { key: "registry", label: "Записей в реестре", value: rows.length, valueText: String(rows.length), coverage: "включая черновики", note: "Записи, попавшие под глобальные фильтры" },
      { key: "filled", label: "Заполненных кейсов", value: filled.length, valueText: String(filled.length), coverage: filled.length + " из " + rows.length, note: "Есть хотя бы одно содержательное поле" },
      { key: "appeals", label: "Обращений в периоде", value: appeals.length, valueText: String(appeals.length), coverage: "по дате письма", note: "Событие внутри выбранного календарного периода" },
      { key: "payments", label: "Оплат в периоде", value: payments.length, valueText: String(payments.length), coverage: "по дате платежа", note: "Числовая сумма оплаты заполнена у " + payValues.length + " кейсов" },
      { key: "acts", label: "Кейсов с датой акта", value: acts.length, valueText: String(acts.length), coverage: "по дате акта", note: "Акт подтверждает документальное закрытие" },
      { key: "collected", label: "Сумма сбора", value: collected, valueText: (collected / 1000000).toFixed(2).replace(".", ","), unit: "млн ₽", coverage: collectValues.length + " числовых записей из " + filled.length, note: "Сумма по заполненным числовым полям когорты" },
      { key: "paid", label: "Сумма оплаты", value: paid, valueText: (paid / 1000000).toFixed(2).replace(".", ","), unit: "млн ₽", coverage: payValues.length + " числовых записей из " + filled.length, note: "Это не бухгалтерский отчёт о расходах" },
      { key: "medCollect", label: "Медиана суммы сбора", value: med || 0, valueText: med == null ? "—" : nf(med), unit: med == null ? "" : "₽", coverage: "по " + collectValues.length + " значениям", note: "Устойчивее среднего при крупных кейсах" },
      { key: "age", label: "Возраст известен", value: ageKnown, valueText: String(ageKnown), unit: "из " + filled.length, coverage: (filled.length - ageKnown) + " требует проверки", note: "Возраст рассчитан на дату письма" },
      { key: "anomaly", label: "Аномалий в данных", value: anomalies.length, valueText: String(anomalies.length), unit: plural(anomalies.length, "кейс", "кейса", "кейсов"), coverage: "оплата выше суммы сбора", note: anomalies.length ? "Требует сверки денежных полей" : "Таких расхождений в срезе нет" }
    ];

    var funnelStages = [
      { stage: "Заполненные кейсы", cases: filled.length },
      { stage: "Есть дата рассмотрения", cases: filled.filter(function (c) { return Boolean(c.review); }).length },
      { stage: "Заполнен приказ", cases: filled.filter(function (c) { return c.orderPresent; }).length },
      { stage: "Есть дата оплаты", cases: filled.filter(function (c) { return Boolean(c.payDate); }).length },
      { stage: "Есть дата акта", cases: filled.filter(function (c) { return Boolean(c.act); }).length }
    ].map(function (s) { s.pct = filled.length ? Math.round(s.cases / filled.length * 100) : 0; return s; });

    var programs = aggregateBy(filled, function (c) { return c.project; }).map(function (g) {
      var vals = g.rows.filter(function (c) { return c.collect != null; }).map(function (c) { return c.collect; });
      var pc = g.rows.filter(function (c) { return c.pay != null; }).length;
      return { name: g.key, cases: g.rows.length, payment: sum(g.rows, "pay"), paymentText: mln(sum(g.rows, "pay")), medianText: median(vals) == null ? "—" : money(median(vals)), paymentCoverage: pc, coverageText: pc + "/" + g.rows.length, pctCases: filled.length ? round1(g.rows.length / filled.length * 100) : 0, pctPayment: paid ? round1(sum(g.rows, "pay") / paid * 100) : 0 };
    }).sort(function (a, b) { return b.cases - a.cases; });

    var buckets = [];
    if (STATE.year === "all") {
      DATA.meta.years.forEach(function (y) { buckets.push({ key: y, label: y + " год", short: y, year: y, months: [] }); });
    } else {
      var months = STATE.quarter === "FY" ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [1, 2, 3].map(function (x) { return (Number(STATE.quarter.slice(1)) - 1) * 3 + x; });
      months.forEach(function (m) { buckets.push({ key: STATE.year + "-" + String(m).padStart(2, "0"), label: MONTHS[m - 1] + " " + STATE.year, short: MONTHS_SHORT[m - 1], year: STATE.year, months: [m] }); });
    }
    buckets.forEach(function (b) {
      function match(s) { return Boolean(s && s.slice(0, 4) === b.year && (b.months.length === 0 || b.months.indexOf(Number(s.slice(5, 7))) >= 0)); }
      b.appeals = filled.filter(function (c) { return match(c.letter); }).length;
      b.paymentEvents = payments.length ? filled.filter(function (c) { return match(c.payDate); }).length : 0;
      var bp = filled.filter(function (c) { return match(c.payDate) && c.pay != null; });
      b.paymentNumeric = bp.length; b.paymentSum = sum(bp, "pay");
      b.opened = filled.filter(function (c) { return match(c.open); }).length;
      b.closed = filled.filter(function (c) { return match(c.close); }).length;
      b.acts = filled.filter(function (c) { return match(c.act); }).length;
      b.flags = [];
      if (b.year === "2026" && (b.months.length === 0 || b.months.indexOf(12) >= 0)) b.flags.push("partial");
      if (!b.appeals && (b.paymentEvents || b.acts)) b.flags.push("verify");
    });
    var withDate = filled.filter(function (c) { return eventInPeriod(c.payDate, STATE.year, STATE.quarter) && c.pay != null; });
    var withoutDate = filled.filter(function (c) { return c.pay != null && !c.payDate; });
    var maxAppeals = buckets.slice().sort(function (a, b) { return b.appeals - a.appeals; })[0];
    var dynamics = { months: buckets, coverage: { sumWithDate: sum(withDate, "pay"), sumTotal: paid, withoutDateCount: withoutDate.length, withoutDateSum: sum(withoutDate, "pay") }, insights: maxAppeals && maxAppeals.appeals ? ["Больше всего обращений — " + maxAppeals.label + ": " + maxAppeals.appeals + "."] : [], notes: ["Динамика строится по датам событий внутри выбранной когорты."] };

    var age = AGE_GROUPS.map(function (g) { return { group: g, cases: filled.filter(function (c) { return c.ageGroup === g; }).length }; });
    var children = age.slice(0, 3).reduce(function (a, x) { return a + x.cases; }, 0), adults = age.slice(3).reduce(function (a, x) { return a + x.cases; }, 0);
    var geoGroups = aggregateBy(filled, function (c) { return c.geo; });
    var units = geoGroups.map(function (g) {
      var first = g.rows[0], cities = aggregateBy(g.rows.filter(function (c) { return Boolean(c.city); }), function (c) { return c.city; }).map(function (cg) { return { name: cg.key, cases: cg.rows.length, paymentText: mln(sum(cg.rows, "pay")) }; }).sort(function (a, b) { return b.cases - a.cases; });
      return { name: g.key, level: first.geoLevel, code: first.geoCode, cases: g.rows.length, payment: sum(g.rows, "pay"), paymentText: mln(sum(g.rows, "pay")), pctCases: filled.length ? round1(g.rows.length / filled.length * 100) : 0, pctPayment: paid ? round1(sum(g.rows, "pay") / paid * 100) : 0, cities: cities, latlng: DATA.geoCoordinates[g.key] || null };
    }).sort(function (a, b) { return b.cases - a.cases || a.name.localeCompare(b.name, "ru"); });

    var institutions = aggregateBy(filled, function (c) { return c.institution; }).map(function (g) {
      var dates = []; g.rows.forEach(function (c) { if (c.periodFrom) dates.push(c.periodFrom); if (c.periodTo) dates.push(c.periodTo); }); dates.sort();
      return { name: g.key, cases: g.rows.length, payment: sum(g.rows, "pay"), paymentText: mln(sum(g.rows, "pay")), pct: filled.length ? round1(g.rows.length / filled.length * 100) : 0, periodFrom: dates[0] ? fmtDate(dates[0]) : "", periodTo: dates.length ? fmtDate(dates[dates.length - 1]) : "", programs: unique(g.rows.map(function (c) { return c.project; })), statuses: unique(g.rows.map(function (c) { return c.status; })), managers: unique(g.rows.map(function (c) { return c.manager || "Не указан"; })), caseIds: g.rows.map(function (c) { return c.id; }), rows: g.rows };
    }).sort(function (a, b) { return b.cases - a.cases || a.name.localeCompare(b.name, "ru"); });
    var detail = {}; institutions.forEach(function (i) { detail[i.name] = i; });
    var managerRows = filled.filter(function (c) { return c.year === "2026"; });
    var managers = aggregateBy(managerRows, function (c) { return c.manager || "Не указан"; }).map(function (g) { return { name: g.key, cases: g.rows.length, institutions: unique(g.rows.map(function (c) { return c.institution; })).length }; }).sort(function (a, b) { return b.cases - a.cases; });

    var transitions = [["letter", "review", "Письмо → рассмотрение"], ["review", "open", "Рассмотрение → открытие сбора"], ["open", "close", "Открытие → закрытие сбора"], ["payDate", "act", "Оплата → акт"]];
    var speeds = transitions.map(function (t) { var ds = filled.map(function (c) { return dateDiff(c[t[0]], c[t[1]]); }).filter(function (x) { return x != null; }); return { transition: t[2], n: ds.length, median: ds.length ? round1(median(ds)) : 0, p90: ds.length ? Math.round(percentile(ds, .9)) : 0 }; });
    var queue = filled.filter(function (c) { return !c.act; }).map(function (c) {
      var action, rank;
      if (c.payDate || c.pay != null) { action = "Проверить наличие акта"; rank = 1; }
      else if (c.close) { action = "Уточнить оплату и её дату"; rank = 2; }
      else if (c.open) { action = "Проверить статус сбора"; rank = 3; }
      else { action = "Уточнить этап и даты"; rank = 4; }
      return { id: c.id, registry: c.registry, year: c.year, institution: c.institution, manager: c.manager || "—", action: action, rank: rank };
    }).sort(function (a, b) { return a.rank - b.rank || b.year.localeCompare(a.year) || a.registry.localeCompare(b.registry, "ru"); });

    var missingGeo = filled.filter(function (c) { return c.geo === "Не определена"; }).length;
    var noInstitution = filled.filter(function (c) { return c.institution === "Учреждение не указано"; }).length;
    var noManager = managerRows.filter(function (c) { return !c.manager; }).length;
    var checks = [
      { check: "Черновые строки", count: rows.length - filled.length }, { check: "Нет даты акта", count: queue.length },
      { check: "Числовая сумма оплаты заполнена", count: payValues.length + " / " + filled.length }, { check: "География не определена", count: missingGeo },
      { check: "Не указан менеджер в 2026", count: noManager }, { check: "Не указано учреждение или прочерк", count: noInstitution },
      { check: "Оплата выше суммы сбора", count: anomalies.length }, { check: "Возраст требует проверки", count: filled.length - ageKnown },
      { check: "Адрес удалён из географии", count: filled.filter(function (c) { return c.addressSuppressed; }).length },
      { check: "Нет распознанной даты письма", count: filled.filter(function (c) { return !c.letter; }).length },
      { check: "Сумма сбора не заполнена числом", count: filled.length - collectValues.length }
    ];
    var caveats = [];
    if (withoutDate.length) caveats.push("Суммы оплат без даты платежа (" + mln(sum(withoutDate, "pay")) + " по " + withoutDate.length + " " + plural(withoutDate.length, "кейсу", "кейсам", "кейсам") + ") не попадают в помесячную динамику.");
    if (STATE.year === "all" || STATE.year === "2026") caveats.push("2026 год неполный: исходный срез датирован 09.12.2026.");
    if (STATE.year === "all" || STATE.year === "2024") caveats.push("В 2024 году география заполнена преимущественно федеральными округами; их нельзя сравнивать напрямую с субъектами РФ.");
    if (STATE.year === "all" || STATE.year === "2023") caveats.push("АП и ЗД за 2023 год объединены в «Старые проекты»; внутренняя детализация в фильтрах не используется.");
    caveats.push("Менеджер указан только в листе 2026 года; более ранние кейсы не приписываются сотрудникам задним числом.");
    caveats.push("Остаток активных кейсов по месяцам не показан: ежемесячных снимков реестра не вели.");

    return { rows: rows, filledRows: filled, periodLabel: period, cohort: { rows: rows.length, filled: filled.length }, kpi: kpis,
      funnel: { base: filled.length, stages: funnelStages }, programs: { rows: programs }, dynamics: dynamics,
      beneficiaries: { age: age, ageKnown: ageKnown, ageTotal: filled.length, children: children, adults: adults, childrenPct: ageKnown ? round1(children / ageKnown * 100) : 0, map: { units: units, unitCount: units.length } },
      partners: { institutions: institutions.slice(0, 6), all: institutions, detail: detail, managers: managers, managerRows: managerRows.length },
      operations: { stages: speeds, queue: queue }, quality: { checks: checks }, caveats: caveats };
  }

  function aggregateBy(rows, keyFn) { var groups = {}, order = []; rows.forEach(function (c) { var k = keyFn(c); if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(c); }); return order.map(function (k) { return { key: k, rows: groups[k] }; }); }
  function kpiByKey(d) { var m = {}; d.kpi.forEach(function (k) { m[k.key] = k; }); return m; }

  function svgOpen(w, h, label) { return '<svg class="chart-svg" viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + esc(label || "График") + '">'; }
  function chip(x, y, text) { var cw = Math.max(18, 10 + String(text).length * 7); return '<rect class="chart-chip" x="' + (x - cw / 2) + '" y="' + (y - 20) + '" width="' + cw + '" height="18" rx="5"></rect><text class="chart-chip__text" x="' + x + '" y="' + (y - 7) + '" text-anchor="middle">' + esc(text) + "</text>"; }

  function chartEvents(d) {
    if (!d.filledRows.length) return empty("Нет кейсов для выбранного сочетания фильтров.");
    var rows = d.dynamics.months, W = 960, H = 340, ml = 48, mr = 16, mt = 32, mb = 52, iw = W - ml - mr, ih = H - mt - mb;
    var maxV = 3; rows.forEach(function (m) { maxV = Math.max(maxV, m.appeals, m.paymentEvents); }); maxV = Math.ceil(maxV / 5) * 5;
    var gw = iw / Math.max(rows.length, 1), bw = Math.min(32, (gw - 20) / 2), s = svgOpen(W, H, "Обращения и оплаты по периодам");
    for (var i = 0; i <= 5; i++) { var v = maxV * i / 5, y = mt + ih - i / 5 * ih; s += '<line class="grid-line" x1="' + ml + '" y1="' + y + '" x2="' + (ml + iw) + '" y2="' + y + '"/><text class="axis-label" x="' + (ml - 10) + '" y="' + (y + 4) + '" text-anchor="end">' + Math.round(v) + "</text>"; }
    rows.forEach(function (m, i) { var gx = ml + i * gw; if (m.flags.indexOf("partial") >= 0) s += '<rect class="partial-bg" x="' + (gx + 3) + '" y="' + mt + '" width="' + (gw - 6) + '" height="' + ih + '"/>';
      [{ k: "appeals", n: "Обращения", color: "var(--series-1)" }, { k: "paymentEvents", n: "Оплаты", color: "var(--series-2)" }].forEach(function (sr, j) { var v = m[sr.k], x = gx + (gw - bw * 2 - 8) / 2 + j * (bw + 8); if (v > 0) { var h = v / maxV * ih, by = mt + ih - h; s += '<rect x="' + x + '" y="' + by + '" width="' + bw + '" height="' + h + '" rx="4" fill="' + sr.color + '"><title>' + esc(m.label + " · " + sr.n + ": " + v) + "</title></rect>" + chip(x + bw / 2, by, v); } else s += '<text class="axis-label" x="' + (x + bw / 2) + '" y="' + (mt + ih - 5) + '" text-anchor="middle">×</text>'; });
      s += '<text class="axis-label" x="' + (gx + gw / 2) + '" y="' + (mt + ih + 25) + '" text-anchor="middle">' + esc(m.short) + "</text>"; });
    return s + '<text class="axis-title" x="' + ml + '" y="15">События в период</text></svg>';
  }

  function niceStep(max, target) { var raw = Math.max(max, 1) / target, pow = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), n = raw / pow; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow; }
  function chartPayments(d) {
    if (!d.filledRows.length) return empty("Нет данных для графика оплат.");
    var rows = d.dynamics.months, W = 960, H = 340, ml = 66, mr = 64, mt = 32, mb = 52, iw = W - ml - mr, ih = H - mt - mb;
    var maxSum = 0, maxCases = 0; rows.forEach(function (m) { maxSum = Math.max(maxSum, m.paymentSum); maxCases = Math.max(maxCases, m.paymentNumeric); });
    var step = niceStep(maxSum, 5), topSum = Math.max(step, Math.ceil(maxSum / step) * step), caseTop = Math.max(2, Math.ceil(maxCases / 5) * 5), gw = iw / Math.max(rows.length, 1), bw = Math.min(46, gw - 20), pts = [];
    var s = svgOpen(W, H, "Суммы и число оплат по периодам");
    for (var i = 0; i <= 5; i++) { var y = mt + ih - i / 5 * ih; s += '<line class="grid-line" x1="' + ml + '" y1="' + y + '" x2="' + (ml + iw) + '" y2="' + y + '"/><text class="axis-label" x="' + (ml - 10) + '" y="' + (y + 4) + '" text-anchor="end">' + round1(topSum * i / 5 / 1000000) + "</text><text class=\"axis-label\" x=\"" + (ml + iw + 10) + "\" y=\"" + (y + 4) + "\">" + Math.round(caseTop * i / 5) + "</text>"; }
    rows.forEach(function (m, i) { var gx = ml + i * gw, x = gx + (gw - bw) / 2; if (m.flags.indexOf("partial") >= 0) s += '<rect class="partial-bg" x="' + (gx + 3) + '" y="' + mt + '" width="' + (gw - 6) + '" height="' + ih + '"/>'; if (m.paymentNumeric) { var h = m.paymentSum / topSum * ih, by = mt + ih - h; s += '<rect x="' + x + '" y="' + by + '" width="' + bw + '" height="' + h + '" rx="4" fill="var(--series-1)"><title>' + esc(m.label + ": " + mln(m.paymentSum)) + "</title></rect>"; } pts.push({ x: gx + gw / 2, y: mt + ih - m.paymentNumeric / caseTop * ih, v: m.paymentNumeric, label: m.label, sum: m.paymentSum }); s += '<text class="axis-label" x="' + (gx + gw / 2) + '" y="' + (mt + ih + 25) + '" text-anchor="middle">' + esc(m.short) + "</text>"; });
    s += '<path d="' + pts.map(function (p, i) { return (i ? "L" : "M") + p.x + " " + p.y; }).join(" ") + '" fill="none" stroke="var(--series-3)" stroke-width="2.5" stroke-dasharray="7 4"/>';
    pts.forEach(function (p) { s += '<circle cx="' + p.x + '" cy="' + p.y + '" r="4.5" fill="var(--series-3)" stroke="#fff" stroke-width="2"><title>' + esc(p.label + ": " + p.v + " оплат, " + mln(p.sum)) + "</title></circle>"; });
    return s + '<text class="axis-title" x="' + ml + '" y="15">Сумма, млн ₽</text><text class="axis-title" x="' + (ml + iw) + '" y="15" text-anchor="end">Кейсов с оплатой</text></svg>';
  }

  function chartAge(d) { var rows = d.beneficiaries.age; if (!d.beneficiaries.ageKnown) return empty("Возраст в выбранном срезе не заполнен."); var W = 560, H = 270, ml = 104, mr = 46, mt = 12, mb = 30, iw = W - ml - mr, ih = H - mt - mb, max = 1; rows.forEach(function (r) { max = Math.max(max, r.cases); }); var rh = ih / rows.length, bh = 23, s = svgOpen(W, H, "Возрастные группы"); rows.forEach(function (r, i) { var y = mt + i * rh + (rh - bh) / 2, w = r.cases / max * iw; s += '<text class="axis-label" x="' + (ml - 12) + '" y="' + (y + 16) + '" text-anchor="end">' + r.group + '</text><rect x="' + ml + '" y="' + y + '" width="' + w + '" height="' + bh + '" rx="5" fill="var(--series-1)"/><text x="' + (ml + w + 10) + '" y="' + (y + 17) + '" class="bar-number">' + r.cases + "</text>"; }); return s + "</svg>"; }
  function chartSpeeds(d) { var rows = d.operations.stages; if (!rows.some(function (r) { return r.n; })) return empty("Нет пар заполненных дат для расчёта скорости."); var W = 620, H = 270, ml = 214, mr = 60, mt = 12, mb = 30, iw = W - ml - mr, ih = H - mt - mb, max = 10; rows.forEach(function (r) { max = Math.max(max, r.median, r.p90); }); max = Math.ceil(max / 10) * 10; var rh = ih / rows.length, bh = 15, gap = 5, s = svgOpen(W, H, "Медиана и p90 длительности этапов"); rows.forEach(function (r, i) { var y = mt + i * rh + (rh - (bh * 2 + gap)) / 2, wm = r.median / max * iw, wp = r.p90 / max * iw; s += '<text class="axis-label" x="' + (ml - 12) + '" y="' + (y + bh + 2) + '" text-anchor="end">' + esc(r.transition) + '</text><rect x="' + ml + '" y="' + y + '" width="' + wm + '" height="' + bh + '" rx="4" fill="var(--series-1)"/><rect x="' + ml + '" y="' + (y + bh + gap) + '" width="' + wp + '" height="' + bh + '" rx="4" fill="var(--series-3)"/><text class="bar-number" x="' + (ml + Math.max(wm, wp) + 10) + '" y="' + (y + bh + 4) + '">' + r.median + " / " + r.p90 + "</text>"; }); return s + "</svg>"; }

  function donut(rows) { if (!rows.length) return empty("Нет проектов в выбранном срезе."); var size = 260, r = 110, cx = 130, cy = 130, sw = 34, total = rows.reduce(function (a, p) { return a + p.cases; }, 0), angle = -Math.PI / 2, s = svgOpen(size, size, "Доли проектов"); rows.forEach(function (p, i) { var frac = p.cases / total, a2 = angle + frac * Math.PI * 2, large = frac > .5 ? 1 : 0, x1 = cx + r * Math.cos(angle), y1 = cy + r * Math.sin(angle), x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2), x3 = cx + (r - sw) * Math.cos(a2), y3 = cy + (r - sw) * Math.sin(a2), x4 = cx + (r - sw) * Math.cos(angle), y4 = cy + (r - sw) * Math.sin(angle); s += '<path d="M' + x1 + " " + y1 + " A" + r + " " + r + " 0 " + large + " 1 " + x2 + " " + y2 + " L" + x3 + " " + y3 + " A" + (r - sw) + " " + (r - sw) + " 0 " + large + " 0 " + x4 + " " + y4 + ' Z" fill="' + COLORS[i % COLORS.length] + '" stroke="#fff" stroke-width="2"><title>' + esc(p.name + ": " + p.cases) + "</title></path>"; angle = a2; }); return s + '<text x="130" y="126" text-anchor="middle" class="donut-total">' + total + '</text><text x="130" y="150" text-anchor="middle" class="axis-label">кейсов</text></svg>'; }

  function renderPeriodTabs() {
    setHtml("#year-tabs", '<button type="button" class="period-tab" data-year="all">Все годы</button>' + DATA.meta.years.map(function (y) { return '<button type="button" class="period-tab" data-year="' + y + '">' + y + "</button>"; }).join(""));
    setHtml("#quarter-tabs", DATA.meta.quarters.map(function (q) { return '<button type="button" class="period-tab" data-quarter="' + q.id + '">' + esc(q.label) + "</button>"; }).join(""));
    $$("#year-tabs button").forEach(function (b) { b.addEventListener("click", function () { STATE.year = b.dataset.year; STATE.quarter = "FY"; mapSel = null; instSel = null; apply(); }); });
    $$("#quarter-tabs button").forEach(function (b) { b.addEventListener("click", function () { if (STATE.year === "all") return; STATE.quarter = b.dataset.quarter; apply(); }); });
  }
  function renderFilters() {
    var mf = $("#manager-filter"), pf = $("#project-filter");
    mf.innerHTML = DATA.filterOptions.managers.map(function (o) { return '<option value="' + esc(o.id) + '">' + esc(o.label) + "</option>"; }).join("");
    pf.innerHTML = DATA.filterOptions.projects.map(function (o) { return '<option value="' + esc(o.id) + '">' + esc(o.label) + "</option>"; }).join("");
    mf.addEventListener("change", function () { STATE.manager = mf.value; instSel = null; apply(); });
    pf.addEventListener("change", function () { STATE.project = pf.value; instSel = null; apply(); });
    $("#filter-reset").addEventListener("click", function () { STATE = { year: "all", quarter: "FY", manager: "all", project: "all" }; mapSel = null; instSel = null; apply(); });
    $("#map-reset").addEventListener("click", resetMapView);
  }

  function renderKpis(d) { setHtml("#kpi-bento", d.kpi.map(function (k) { var cls = "kpi" + (["collected", "paid"].indexOf(k.key) >= 0 ? " kpi--wide" : "") + (k.key === "anomaly" && k.value ? " kpi--warn" : ""); return '<article class="' + cls + '"><span class="kpi-label">' + esc(k.label) + '</span><span class="kpi-value">' + esc(k.valueText) + (k.unit ? '<span class="unit">' + esc(k.unit) + "</span>" : "") + '</span><span class="kpi-coverage">' + esc(k.coverage) + '</span><span class="kpi-note">' + esc(k.note) + "</span></article>"; }).join("")); }
  function renderHero(d) { var k = kpiByKey(d); setHtml("#hero-figure", '<span class="kpi-label">Заполненных адресных кейсов · ' + esc(d.periodLabel) + '</span><span class="kpi-value">' + k.filled.valueText + '</span><span class="kpi-note">' + d.cohort.rows + ' записей реестра в выбранном срезе</span><div class="hero__divider"></div><div class="hero__split hero__split--three"><div><span class="kpi-label">Собрано</span><div class="kpi-value">' + k.collected.valueText + '<span class="unit"> млн ₽</span></div></div><div><span class="kpi-label">Оплачено</span><div class="kpi-value">' + k.paid.valueText + '<span class="unit"> млн ₽</span></div></div><div><span class="kpi-label">Акты в периоде</span><div class="kpi-value">' + k.acts.valueText + "</div></div></div>"); }
  function renderFunnel(d) { setHtml("#funnel-bars", d.funnel.stages.map(function (s) { return '<div class="bar-row"><div class="bar-row__label">' + esc(s.stage) + '</div><div class="bar-track"><div class="bar-fill" style="width:' + s.pct + '%"></div></div><div class="bar-row__value">' + s.cases + "<span>" + s.pct + "% от " + d.funnel.base + "</span></div></div>"; }).join("")); setText("#funnel-title", "Заполненные кейсы: этапы документирования"); setText("#funnel-sub", "Доля от " + d.funnel.base + " заполненных кейсов когорты"); }
  function renderPrograms(d) { setHtml("#programs-table", d.programs.rows.length ? '<table><caption>Портфель по проектам</caption><thead><tr><th>Проект</th><th class="num">Кейсы</th><th class="num">Оплата</th><th class="num">Медиана сбора</th><th class="num">Покрытие оплат</th></tr></thead><tbody>' + d.programs.rows.map(function (p) { return '<tr><td class="strong">' + esc(p.name) + '</td><td class="num">' + p.cases + '</td><td class="num">' + esc(p.paymentText) + '</td><td class="num">' + esc(p.medianText) + '</td><td class="num">' + p.coverageText + "</td></tr>"; }).join("") + "</tbody></table>" : empty("Нет проектов для отображения.")); setHtml("#programs-donut", '<div class="donut-wrap"><div class="donut-chart">' + donut(d.programs.rows) + '</div><div class="donut-legend">' + d.programs.rows.map(function (p, i) { return '<div><span class="legend__swatch" style="background:' + COLORS[i % COLORS.length] + '"></span><span>' + esc(p.name) + "</span><b>" + p.cases + " кс. · " + pctText(p.pctCases) + "</b></div>"; }).join("") + "</div></div>"); setText("#programs-note", "Медиана рассчитана по сумме сбора. Покрытие оплат — доля кейсов с числовой суммой оплаты. АП и ЗД объединены в старые проекты."); setText("#donut-sub", d.cohort.filled + " заполненных кейсов когорты"); }
  function renderMonthsTable(d) { setHtml("#months-table", '<table><caption>' + (STATE.year === "all" ? "События по годам" : "События по месяцам") + '</caption><thead><tr><th>Период</th><th class="num">Обращения</th><th class="num">Сумма оплат</th><th class="num">Кейсов с оплатой</th><th class="num">Открыли сбор</th><th class="num">Закрыли сбор</th></tr></thead><tbody>' + d.dynamics.months.map(function (m) { return '<tr><td class="strong">' + esc(m.label) + (m.flags.indexOf("partial") >= 0 ? ' <span class="tag tag--partial">неполный</span>' : "") + '</td><td class="num">' + m.appeals + '</td><td class="num">' + (m.paymentNumeric ? mln(m.paymentSum) : "—") + '</td><td class="num">' + m.paymentNumeric + '</td><td class="num">' + m.opened + '</td><td class="num">' + m.closed + "</td></tr>"; }).join("") + "</tbody></table>"); }

  function defaultMapView() { if (!map) return; map.fitBounds([[41, 19], [82, 180]], { padding: [12, 12], animate: false }); }
  function resetMapView() { mapSel = null; defaultMapView(); if (current) { var first = current.beneficiaries.map.units.filter(function (u) { return u.latlng; })[0]; if (first) selectUnit(first.name); } }
  function renderMap(d) {
    var box = $("#map-canvas"), units = d.beneficiaries.map.units.filter(function (u) { return u.latlng; }); markerByGeo = {};
    if (!window.L) { box.innerHTML = empty("Карта не загрузилась. Все территории доступны в таблице ниже."); return; }
    if (!map) { map = L.map(box, { zoomControl: true, attributionControl: true, scrollWheelZoom: false, minZoom: 2, maxZoom: 8 }); L.geoJSON(window.REPORT_BASEMAP || { type: "FeatureCollection", features: [] }, { style: function (f) { return { color: f.properties.name_en === "Russia" ? "#8A9A90" : "#BCC8C1", weight: f.properties.name_en === "Russia" ? 1.3 : .7, fillColor: f.properties.name_en === "Russia" ? "#F1F5F1" : "#F7F9F7", fillOpacity: 1 }; }, onEachFeature: function (f, l) { l.bindTooltip(f.properties.name, { sticky: true, direction: "top" }); } }).addTo(map); map.attributionControl.setPrefix(false).addAttribution("Границы: Natural Earth"); }
    if (mapLayer) mapLayer.remove(); mapLayer = L.layerGroup().addTo(map);
    units.forEach(function (u) { var marker = L.circleMarker(u.latlng, { radius: Math.min(24, 6 + Math.sqrt(u.cases) * 3), color: "#0A6E00", weight: 2, fillColor: "#0D9F00", fillOpacity: .68, bubblingMouseEvents: false, title: u.name }).addTo(mapLayer); marker.bindTooltip(esc(u.name) + ": " + u.cases + " " + plural(u.cases, "кейс", "кейса", "кейсов"), { direction: "top", offset: [0, -4] }); marker.bindPopup('<b>' + esc(u.name) + '</b><br>' + u.cases + ' кейсов · ' + esc(u.paymentText)); marker.on("click", function () { selectUnit(u.name); }); markerByGeo[u.name] = marker; });
    defaultMapView(); setTimeout(function () { if (map) map.invalidateSize(false); }, 30);
    var selected = units.filter(function (u) { return u.name === mapSel; })[0] || units[0]; if (selected) selectUnit(selected.name); else setHtml("#map-detail", empty("В выбранном срезе нет геоданных для карты."));
  }
  function selectUnit(name) { if (!current) return; var u = current.beneficiaries.map.units.filter(function (x) { return x.name === name; })[0]; if (!u) return; mapSel = name; Object.keys(markerByGeo).forEach(function (k) { var m = markerByGeo[k]; m.setStyle({ color: k === name ? "#1F2933" : "#0A6E00", weight: k === name ? 4 : 2, fillOpacity: k === name ? .88 : .68 }); }); var html = '<div class="map-detail__head"><span class="map-detail__code">' + esc(u.code) + '</span><div><b>' + esc(u.name) + '</b> <span class="tag">' + esc(u.level) + "</span></div></div>" + '<div class="map-detail__grid"><div><span>Кейсы</span><b>' + u.cases + '</b></div><div><span>Доля кейсов</span><b>' + pctText(u.pctCases) + '</b></div><div><span>Сумма оплат</span><b>' + esc(u.paymentText) + '</b></div><div><span>Доля суммы оплат</span><b>' + pctText(u.pctPayment) + "</b></div></div>"; if (u.cities.length) html += '<div class="map-detail__cities"><span class="map-detail__label">Населённые пункты</span><ul>' + u.cities.map(function (c) { return "<li><b>" + esc(c.name) + "</b><span>" + c.cases + " кс. · " + esc(c.paymentText) + "</span></li>"; }).join("") + "</ul></div>"; else html += '<p class="map-detail__empty">Населённый пункт в источнике не указан или не распознан.</p>'; setHtml("#map-detail", html); }
  function renderGeoTable(d) { var units = d.beneficiaries.map.units; setHtml("#geo-table", units.length ? '<table><caption>Территории выбранного среза; строки работают как клавиатурная альтернатива карте</caption><thead><tr><th>Территория</th><th>Уровень</th><th class="num">Кейсы</th><th class="num">Доля кейсов</th><th class="num">Сумма оплат</th><th class="num">Доля суммы</th><th>Населённые пункты</th></tr></thead><tbody>' + units.map(function (u) { return '<tr class="geo-row" data-geo="' + esc(u.name) + '" tabindex="0"><td class="strong">' + esc(u.name) + '</td><td>' + esc(u.level) + '</td><td class="num">' + u.cases + '</td><td class="num">' + pctText(u.pctCases) + '</td><td class="num">' + esc(u.paymentText) + '</td><td class="num">' + pctText(u.pctPayment) + '</td><td>' + esc(u.cities.length ? u.cities.map(function (c) { return c.name; }).join(", ") : "—") + "</td></tr>"; }).join("") + "</tbody></table>" : empty("География не заполнена.")); $$(".geo-row").forEach(function (tr) { function go() { selectUnit(tr.dataset.geo); if (markerByGeo[tr.dataset.geo]) markerByGeo[tr.dataset.geo].openPopup(); } tr.addEventListener("click", go); tr.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }); }); }

  function instRow(i) { return '<tr class="row-link" data-inst="' + esc(i.name) + '" tabindex="0"><td class="strong">' + esc(i.name) + '</td><td class="num">' + i.cases + '</td><td class="num">' + esc(i.paymentText) + '</td><td class="num">' + pctText(i.pct) + "</td></tr>"; }
  function bindInstRows(root) { $$(".row-link[data-inst]", root).forEach(function (tr) { function go() { showInstitution(tr.dataset.inst); } tr.addEventListener("click", go); tr.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }); }); }
  function renderPartners(d) {
    var top = d.partners.institutions, others = d.partners.all.slice(6), otherPayment = others.reduce(function (a, i) { return a + i.payment; }, 0), otherCases = others.reduce(function (a, i) { return a + i.cases; }, 0);
    setHtml("#institutions-table", top.length ? '<table><caption>Топ-6 учреждений по числу кейсов</caption><thead><tr><th>Учреждение</th><th class="num">Кейсы</th><th class="num">Оплата</th><th class="num">Доля</th></tr></thead><tbody>' + top.map(instRow).join("") + (others.length ? '<tr class="row-link row-link--other" id="other-toggle" tabindex="0"><td class="strong">Прочие учреждения <span class="tag tag--partial">раскрыть</span></td><td class="num">' + otherCases + '</td><td class="num">' + mln(otherPayment) + '</td><td class="num">' + pctText(d.cohort.filled ? otherCases / d.cohort.filled * 100 : 0) + "</td></tr>" : "") + "</tbody></table>" : empty("Нет учреждений в выбранном срезе."));
    setHtml("#other-institutions", others.length ? '<table><caption>Остальные учреждения</caption><thead><tr><th>Учреждение</th><th class="num">Кейсы</th><th class="num">Оплата</th><th class="num">Доля</th></tr></thead><tbody>' + others.map(instRow).join("") + "</tbody></table>" : "");
    $("#other-institutions").hidden = true; var ot = $("#other-toggle"); if (ot) { function toggle() { var ob = $("#other-institutions"); ob.hidden = !ob.hidden; ot.classList.toggle("is-open", !ob.hidden); } ot.addEventListener("click", toggle); ot.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } }); }
    bindInstRows($("#institutions-table")); bindInstRows($("#other-institutions"));
    setHtml("#managers-table", d.partners.managers.length ? '<table><caption>Только кейсы 2026 года с полем менеджера</caption><thead><tr><th>Менеджер</th><th class="num">Кейсы</th><th class="num">Учреждений</th></tr></thead><tbody>' + d.partners.managers.map(function (m) { return '<tr><td class="strong">' + esc(m.name) + '</td><td class="num">' + m.cases + '</td><td class="num">' + m.institutions + "</td></tr>"; }).join("") + "</tbody></table>" : empty("В выбранном срезе нет записей 2026 года с полем менеджера."));
    setText("#managers-note", "В таблице " + d.partners.managers.length + " позиций и " + d.partners.managerRows + " заполненных кейсов 2026 года. Записи 2023–2025 не включаются: там поле менеджера отсутствует.");
    setText("#partners-footnote", "Объединены очевидные варианты написания учреждений. Сумма оплаты — по числовым полям связанных кейсов.");
    var selected = d.partners.detail[instSel] ? instSel : (top[0] && top[0].name); if (selected) showInstitution(selected, false); else setHtml("#inst-detail", empty("Выберите учреждение, чтобы увидеть его кейсы."));
  }
  function showInstitution(name, scroll) { if (!current) return; var info = current.partners.detail[name]; if (!info) return; instSel = name; var rows = info.rows.slice().sort(function (a, b) { return b.year.localeCompare(a.year) || (b.periodFrom || "").localeCompare(a.periodFrom || ""); }); var html = '<div class="inst-detail__header"><div><div class="chart-title" tabindex="-1" id="inst-detail-title">' + esc(name) + '</div><p class="card__sub">Список подопечных представлен реестровыми номерами кейсов: ФИО и диагнозы в публичной версии не выводятся.</p></div><span class="badge badge--light">' + info.cases + " " + plural(info.cases, "кейс", "кейса", "кейсов") + "</span></div>" + '<div class="inst-detail__grid"><div><span>Сумма оплат</span><b>' + esc(info.paymentText) + '</b></div><div><span>Период работы</span><b>' + esc(info.periodFrom || "—") + " — " + esc(info.periodTo || "—") + '</b></div><div><span>Доля кейсов среза</span><b>' + pctText(current.cohort.filled ? info.cases / current.cohort.filled * 100 : 0) + '</b></div><div><span>Менеджеры</span><b>' + esc(info.managers.join(", ")) + "</b></div></div>" + '<div class="inst-detail__list"><span class="inst-detail__label">Проекты</span><ul>' + info.programs.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + '</ul></div><div class="case-list"><div class="case-list__title">Подопечные и кейсы учреждения</div><div class="table-wrap"><table><caption>Реестровый номер, проект, статус, даты и оплата</caption><thead><tr><th>Кейс / подопечный</th><th>Год</th><th>Проект</th><th>Менеджер</th><th>Статус</th><th>Открытие</th><th>Оплата</th><th>Акт</th><th class="num">Сумма оплаты</th></tr></thead><tbody>' + rows.map(function (c) { return '<tr><td class="strong">№ ' + esc(c.registry) + '</td><td>' + c.year + '</td><td>' + esc(c.project) + '</td><td>' + esc(c.manager || "—") + '</td><td><span class="status-chip">' + esc(c.status) + '</span></td><td>' + fmtDate(c.open) + '</td><td>' + fmtDate(c.payDate) + '</td><td>' + fmtDate(c.act) + '</td><td class="num">' + (c.pay == null ? "—" : money(c.pay)) + "</td></tr>"; }).join("") + "</tbody></table></div></div>"; setHtml("#inst-detail", html); $("#inst-detail").classList.add("is-filled"); if (scroll !== false) { $("#inst-detail").scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); setTimeout(function () { var t = $("#inst-detail-title"); if (t) t.focus({ preventScroll: true }); }, 250); } }

  function renderOperations(d) { var q = d.operations.queue, paidNoAct = q.filter(function (x) { return x.rank === 1; }).length; setText("#ops-priority", q.length + " " + plural(q.length, "кейс", "кейса", "кейсов") + " без даты акта; из них " + paidNoAct + " с оплатой. Ниже — до 8 записей для первичной проверки."); setHtml("#ops-queue", q.length ? '<table><caption>Рекомендация не равна подтверждённой просрочке</caption><thead><tr><th>Кейс</th><th>Учреждение</th><th>Менеджер</th><th>Что проверить</th></tr></thead><tbody>' + q.slice(0, 8).map(function (x) { return '<tr><td class="strong">№ ' + esc(x.registry) + '<br><span class="muted">' + x.year + '</span></td><td>' + esc(x.institution) + '</td><td>' + esc(x.manager) + '</td><td>' + esc(x.action) + "</td></tr>"; }).join("") + "</tbody></table>" : empty("В выбранном срезе у всех заполненных кейсов есть дата акта.")); setHtml("#ops-notes", "<li>Сначала сверяйте запись с первичными документами, затем меняйте исходный реестр.</li><li>Не суммируйте разные стадии в категорию «просрочено».</li><li>p90 при малом n — ориентир, а не норматив.</li>"); setHtml("#chart-speeds", chartSpeeds(d)); setHtml("#ops-stages", '<table><caption>Скорость этапов: медиана / p90, дней</caption><thead><tr><th>Переход</th><th class="num">n</th><th class="num">Медиана</th><th class="num">p90</th></tr></thead><tbody>' + d.operations.stages.map(function (s) { return '<tr><td class="strong">' + esc(s.transition) + '</td><td class="num">' + s.n + '</td><td class="num">' + s.median + '</td><td class="num">' + s.p90 + "</td></tr>"; }).join("") + "</tbody></table>"); }

  function renderMethod(d) { setHtml("#method-definitions", DATA.static.definitions.map(function (x) { return '<tr><td class="strong">' + esc(x.term) + '</td><td>' + esc(x.def) + "</td></tr>"; }).join("")); setHtml("#quality-list", d.quality.checks.map(function (c) { return "<li><b>" + esc(c.count) + "</b> — " + esc(c.check) + "</li>"; }).join("")); var policy = DATA.years["2026"].periods.FY.quality.errorPolicy; setHtml("#error-policy", policy.map(function (e) { return '<tr><td class="strong">' + esc(e.what) + '</td><td>' + esc(e.how) + "</td></tr>"; }).join("")); setHtml("#method-caveats", d.caveats.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("")); setHtml("#method-missing", '<table><caption>Показатели, которых нет в исходном реестре</caption><thead><tr><th>Показатель</th><th>Статус</th></tr></thead><tbody>' + DATA.static.missing.map(function (m) { return '<tr><td class="strong">' + esc(m.metric) + '</td><td><span class="tag">' + esc(m.status) + "</span></td></tr>"; }).join("") + "</tbody></table>"); setHtml("#meta-sources", DATA.static.sources.map(function (s) { return "<li><b>" + esc(s.title) + '</b> <span class="tag">' + esc(s.type) + "</span><br>" + esc(s.usedFor) + "</li>"; }).join("")); }
  function renderMeta() { var m = DATA.meta; setText("#meta-cutoff", m.cutoffLabel); setText("#meta-source", m.sourceFile); setText("#meta-version", "Версия данных: " + m.version + " · " + m.dataVersion); setText("#meta-contact", m.contact); setText("#meta-disclaimer", m.disclaimer); $$("[data-cutoff]").forEach(function (n) { n.textContent = m.cutoffLabel; }); }

  function apply() {
    if (STATE.year === "all") STATE.quarter = "FY";
    current = buildView(); var d = current;
    $$("#year-tabs button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.year === STATE.year)); });
    $$("#quarter-tabs button").forEach(function (b) { b.disabled = STATE.year === "all"; b.setAttribute("aria-pressed", String(b.dataset.quarter === STATE.quarter)); });
    $("#quarter-group").classList.toggle("is-disabled", STATE.year === "all"); $("#manager-filter").value = STATE.manager; $("#project-filter").value = STATE.project;
    var notes = []; if (STATE.year === "all") notes.push("Кварталы доступны после выбора конкретного года."); if (STATE.manager !== "all") notes.push("Менеджер заполнен только в 2026 году: записи 2023–2025 исключены из среза."); else if (STATE.year === "all") notes.push("Разбивка по менеджерам доступна только за 2026 год."); if (STATE.project === "old") notes.push("АП и ЗД показаны единым сегментом «Старые проекты»."); setText("#filter-note", notes.join(" "));
    setText("#hero-period", d.periodLabel); setText("#hero-eyebrow", "Аналитика работы проектного отдела · " + d.periodLabel); $("#hero-warn").hidden = !(d.caveats.some(function (c) { return c.indexOf("неполный") >= 0; }) || d.quality.checks.some(function (c) { return c.check === "География не определена" && c.count; }));
    var k = kpiByKey(d); setText("#hero-lead", "В срезе " + k.filled.value + " " + plural(k.filled.value, "заполненный кейс", "заполненных кейса", "заполненных кейсов") + ": сбор " + mln(k.collected.value) + ", оплата " + mln(k.paid.value) + ". Отчёт показывает этапы работы менеджеров, а не только финансовый итог.");
    setText("#chart-events-title", STATE.year === "all" ? "Обращения и оплаты по годам" : "Обращения и оплаты по месяцам"); setText("#chart-events-desc", k.appeals.value + " обращений по дате письма и " + k.payments.value + " оплат по дате платежа в календарном периоде."); setText("#chart-payments-title", STATE.year === "all" ? "Суммы оплат по годам" : "Суммы оплат по месяцам");
    setHtml("#insight-events", d.dynamics.insights.length ? "<strong>Ориентир.</strong> " + esc(d.dynamics.insights.join(" ")) : ""); var cov = d.dynamics.coverage; setHtml("#insight-payments", "<strong>Покрытие сумм по датам.</strong> В календарном периоде распределено <strong>" + mln(cov.sumWithDate) + " из " + mln(cov.sumTotal) + "</strong>. У " + cov.withoutDateCount + " кейсов есть числовая оплата, но нет даты платежа (" + mln(cov.withoutDateSum) + ")."); setText("#footnote-events", d.dynamics.notes.join(" ")); setText("#footnote-months", "Сумма оплат относится к дате платежа. Она не обязана совпадать с суммой оплаты всей когорты.");
    setText("#programs-lead", "Структура портфеля выбранного среза. Это не оценка эффективности проектов; АП и ЗД объединены в сегмент «Старые проекты»."); setText("#age-desc", d.beneficiaries.ageKnown + " из " + d.beneficiaries.ageTotal + " кейсов: " + d.beneficiaries.children + " детских и " + d.beneficiaries.adults + " взрослых (" + d.beneficiaries.childrenPct + "% детей среди известного возраста)."); setText("#map-desc", d.beneficiaries.map.unitCount + " территорий. Размер точки — число кейсов; нажмите на точку или строку таблицы."); setText("#map-note", "Координаты обзорные: центр региона, федерального округа или страны. Это не адреса подопечных. В 2024 году преобладают федеральные округа."); setText("#geo-note", "Смешанная гранулярность источника сохранена: федеральные округа не выдаются за субъекты РФ."); setText("#quality-sub", "Проверки: " + d.periodLabel + ", " + d.cohort.filled + " заполненных кейсов"); setHtml("#cohort-callout", "<strong>Когорта среза.</strong> Год — лист реестра. Для квартала берутся кейсы, у которых самая ранняя распознанная дата внутри года попадает в этот квартал. В срезе " + d.cohort.rows + " записей, из них " + d.cohort.filled + " заполненных кейсов.");
    renderKpis(d); renderHero(d); renderFunnel(d); renderPrograms(d); setHtml("#chart-events", chartEvents(d)); setHtml("#chart-payments", chartPayments(d)); renderMonthsTable(d); setHtml("#chart-age", chartAge(d)); renderMap(d); renderGeoTable(d); renderPartners(d); renderOperations(d); renderMethod(d);
    var params = new URLSearchParams(); params.set("year", STATE.year); params.set("q", STATE.quarter); if (STATE.manager !== "all") params.set("manager", STATE.manager); if (STATE.project !== "all") params.set("project", STATE.project); var url = "?" + params.toString(); setText("#cta-url", url); try { window.history.replaceState(null, "", url); } catch (e) {}
  }

  function readState() { var q = window.location.search || ""; if (!q && window.location.hash.indexOf("?") >= 0) q = window.location.hash.slice(window.location.hash.indexOf("?")); var p = new URLSearchParams(q), y = p.get("y") || p.get("year"); if (y === "all" || DATA.meta.years.indexOf(y) >= 0) STATE.year = y; var quarter = p.get("q"); if (DATA.meta.quarters.some(function (x) { return x.id === quarter; })) STATE.quarter = quarter; var manager = p.get("manager"); if (DATA.filterOptions.managers.some(function (x) { return x.id === manager; })) STATE.manager = manager; var project = p.get("project"); if (DATA.filterOptions.projects.some(function (x) { return x.id === project; })) STATE.project = project; }
  function setupReveal() { var items = $$(".reveal"); if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { items.forEach(function (i) { i.classList.add("is-visible"); }); return; } var io = new IntersectionObserver(function (entries) { entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("is-visible"); io.unobserve(e.target); } }); }, { rootMargin: "0px 0px -5% 0px", threshold: .05 }); items.forEach(function (i) { io.observe(i); }); setTimeout(function () { items.forEach(function (i) { i.classList.add("is-visible"); }); }, 900); }
  function setupSpy() { var links = $$(".nav a"), sections = links.map(function (a) { return $(a.getAttribute("href")); }).filter(Boolean); if (!("IntersectionObserver" in window)) return; var io = new IntersectionObserver(function (entries) { entries.forEach(function (e) { if (e.isIntersecting) links.forEach(function (a) { a.setAttribute("aria-current", a.getAttribute("href") === "#" + e.target.id ? "true" : "false"); }); }); }, { rootMargin: "-45% 0px -50% 0px" }); sections.forEach(function (s) { io.observe(s); }); }
  function boot() { renderMeta(); renderPeriodTabs(); renderFilters(); apply(); setupReveal(); setupSpy(); document.documentElement.setAttribute("data-ready", "1"); }
  function start() { fetch("data/report.json").then(function (r) { if (!r.ok) throw new Error("data"); return r.json(); }).then(function (d) { DATA = d; readState(); boot(); }).catch(function () { $("#data-error").hidden = false; }); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
