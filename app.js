import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot, setDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyA4rhVuIrwCaoGKpyy4WXD-HFAJrKt_yNw",
  authDomain: "progamari-salon.firebaseapp.com",
  projectId: "progamari-salon",
  storageBucket: "progamari-salon.firebasestorage.app",
  messagingSenderId: "377623505017",
  appId: "1:377623505017:web:c919b0a0b9068e92604ca8"
};

const MONTHS_RO = ["Ianuarie","Februarie","Martie","Aprilie","Mai","Iunie","Iulie","August","Septembrie","Octombrie","Noiembrie","Decembrie"];
const SERVICES = [
  { id: "manichiura_semipermanenta", name: "Manichiură cu oja semipermanentă / gel pe unghia naturală", price: 80 },
  { id: "intretinere_gel_1_2", name: "Întreținere gel mărimea 1-2", price: 100 },
  { id: "intretinere_gel_3_4", name: "Întreținere gel mărimea 3-4", price: 120 },
  { id: "constructie_gel_1_2", name: "Construcție gel mărimea 1-2", price: 130 },
  { id: "constructie_gel_3_4", name: "Construcție gel mărimea 3-4", price: 160 },
  { id: "demontat_curatat", name: "Demontat + curățat", price: 50 },
  { id: "pedichiura", name: "Pedichiură", price: 80 },
  { id: "personalizat", name: "Personalizat", price: "" },
];
const DEFAULT_SERVICE_PRICES = Object.freeze(Object.fromEntries(
  SERVICES.filter(service => service.price !== "").map(service => [service.id, service.price])
));

function pad(n) { return n.toString().padStart(2, "0"); }
function dateKey(y, m, d) { return `${y}-${pad(m + 1)}-${pad(d)}`; }
function timeToMinutes(t) { const [h, m] = t.split(":").map(Number); return h * 60 + m; }
function minutesToTime(mins) { return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`; }
function escapeHtml(s) { const d = document.createElement("div"); d.textContent = s; return d.innerHTML; }

const EMPTY_ICON = `<svg class="empty-glyph" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 9V6.5a1.5 1.5 0 0 1 1.5-1.5h3a1.5 1.5 0 0 1 1.5 1.5V9"/><rect x="6.5" y="9" width="11" height="12.5" rx="3"/><line x1="9.5" y1="12.5" x2="9.5" y2="18"/></svg>`;

function todayDateKey() {
  const today = new Date();
  return dateKey(today.getFullYear(), today.getMonth(), today.getDate());
}
function dateFromKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function shiftDateKey(key, days) {
  const date = dateFromKey(key);
  date.setDate(date.getDate() + days);
  return dateKey(date.getFullYear(), date.getMonth(), date.getDate());
}
function agendaDateLabel(key) {
  const label = new Intl.DateTimeFormat("ro-RO", { weekday: "long", day: "numeric", month: "long" }).format(dateFromKey(key));
  return label.charAt(0).toUpperCase() + label.slice(1);
}
function durationLabel(minutes) {
  const value = Number(minutes) || 0;
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  if (hours && rest) return `${hours}h ${rest} min`;
  if (hours) return `${hours}h`;
  return `${rest} min`;
}

function timestampDate(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function bucharestDateKey(value) {
  const date = timestampDate(value);
  if (!date) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Bucharest",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const part = type => parts.find(item => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function daysBetweenDateKeys(startKey, endKey) {
  const [startYear, startMonth, startDay] = startKey.split("-").map(Number);
  const [endYear, endMonth, endDay] = endKey.split("-").map(Number);
  return Math.round((Date.UTC(endYear, endMonth - 1, endDay) - Date.UTC(startYear, startMonth - 1, startDay)) / 86400000);
}

function bookingLeadDays(appointment) {
  const createdKey = bucharestDateKey(appointment.createdAt);
  if (!createdKey || !appointment.date) return null;
  const days = daysBetweenDateKeys(createdKey, appointment.date);
  return days >= 0 ? days : null;
}

function bookingLeadStats(items = appointments) {
  const values = items.map(bookingLeadDays).filter(value => value !== null).sort((a, b) => a - b);
  if (values.length === 0) return null;
  const middle = Math.floor(values.length / 2);
  const median = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
  const buckets = [
    { label: "În aceeași zi", min: 0, max: 0 },
    { label: "1–3 zile", min: 1, max: 3 },
    { label: "4–7 zile", min: 4, max: 7 },
    { label: "8–14 zile", min: 8, max: 14 },
    { label: "Peste 14 zile", min: 15, max: Infinity }
  ].map(bucket => {
    const count = values.filter(value => value >= bucket.min && value <= bucket.max).length;
    return { ...bucket, count, percent: Math.round((count / values.length) * 100) };
  });
  return {
    count: values.length,
    average: values.reduce((sum, value) => sum + value, 0) / values.length,
    median,
    values,
    buckets
  };
}

function formatLeadDays(value) {
  return new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 1 }).format(value);
}

let db = null;
let appointments = [];
let year = new Date().getFullYear();
let month = new Date().getMonth();
let selectedDate = null;
let expandedClient = null;
let editingId = null;
let editingSurface = null;
let formDate = null;
let agendaDate = todayDateKey();
let calendarMode = "today";
let prefillClient = null;
let clientSearchQuery = "";
let expenses = [];
let expFormOpen = false;
let expYear = new Date().getFullYear();
let expMonth = new Date().getMonth();
let servicePricesOpen = false;

const els = {
  errorBanner: document.getElementById("errorBanner"),
  setupBanner: document.getElementById("setupBanner"),
  statCount: document.getElementById("statCount"),
  statRevenue: document.getElementById("statRevenue"),
  occupancyKpi: document.getElementById("occupancyKpi"),
  monthLabel: document.getElementById("monthLabel"),
  calGrid: document.getElementById("calGrid"),
  dayCard: document.getElementById("dayCard"),
  todayAgenda: document.getElementById("todayAgenda"),
  calendarMonthView: document.getElementById("calendarMonthView"),
  showToday: document.getElementById("showToday"),
  showCalendar: document.getElementById("showCalendar"),
  clientListInner: document.getElementById("clientListInner"),
  statsWrap: document.getElementById("statsWrap"),
  tabCalendar: document.getElementById("tabCalendar"),
  tabClients: document.getElementById("tabClients"),
  tabStats: document.getElementById("tabStats"),
  viewCalendar: document.getElementById("view-calendar"),
  viewClients: document.getElementById("view-clients"),
  viewStats: document.getElementById("view-stats"),
  tabExpenses: document.getElementById("tabExpenses"),
  viewExpenses: document.getElementById("view-expenses"),
  expensesWrap: document.getElementById("expensesWrap"),
  navAddBtn: document.getElementById("navAddBtn"),
};

const primaryViews = {
  calendar: { tab: els.tabCalendar, view: els.viewCalendar },
  clients: { tab: els.tabClients, view: els.viewClients },
  stats: { tab: els.tabStats, view: els.viewStats },
  expenses: { tab: els.tabExpenses, view: els.viewExpenses },
};

const SPLASH_MIN_MS = 400;
const splashStartedAt = Date.now();
let splashHidden = false;
function hideSplash() {
  if (splashHidden) return;
  splashHidden = true;
  const splash = document.getElementById("splash");
  if (!splash) return;
  const elapsed = Date.now() - splashStartedAt;
  const wait = Math.max(0, SPLASH_MIN_MS - elapsed);
  setTimeout(() => {
    splash.classList.add("hide");
    setTimeout(() => splash.remove(), 400);
  }, wait);
}
setTimeout(hideSplash, 3000);

function activateView(name) {
  if (name !== "clients" && expandedClient !== null) {
    expandedClient = null;
    document.body.classList.remove("client-profile-open");
    const search = document.getElementById("clientSearch");
    if (search) search.hidden = false;
    renderClients();
  }
  document.body.classList.toggle("calendar-view-open", name === "calendar");
  document.body.classList.toggle("stats-view-open", name === "stats");
  document.body.classList.toggle("clients-view-open", name === "clients");
  document.body.classList.toggle("expenses-view-open", name === "expenses");
  Object.entries(primaryViews).forEach(([viewName, item]) => {
    const isActive = viewName === name;
    item.tab.classList.toggle("active", isActive);
    item.tab.setAttribute("aria-pressed", String(isActive));
    item.view.classList.toggle("active", isActive);
  });
  if (name === "stats") {
    requestAnimationFrame(() => {
      const scrollEl = document.getElementById("weekChartScroll");
      if (scrollEl) scrollEl.scrollLeft = scrollEl.scrollWidth;
    });
  }
}

if (firebaseConfig.apiKey.startsWith("PASTE_")) {
  els.setupBanner.classList.add("show");
  hideSplash();
} else {
  try {
    const app = initializeApp(firebaseConfig);
    db = getFirestore(app);
    onSnapshot(collection(db, "appointments"), (snap) => {
      appointments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      renderAll();
      hideSplash();
    }, (err) => {
      console.error(err);
      showError(true);
      hideSplash();
    });
    onSnapshot(collection(db, "expenses"), (snap) => {
      expenses = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      renderExpenses();
    }, (err) => {
      console.error(err);
      showError(true);
    });
    onSnapshot(doc(db, "settings", "servicePrices"), async (snap) => {
      if (!snap.exists()) {
        const created = await saveServicePrices(DEFAULT_SERVICE_PRICES);
        if (!created) showError(true);
        return;
      }
      applyServicePrices(snap.data().prices || {});
      renderAll();
    }, (err) => {
      console.error(err);
      showError(true);
    });
  } catch (e) {
    console.error(e);
    els.setupBanner.classList.add("show");
    hideSplash();
  }
}

function showError(show) { els.errorBanner.classList.toggle("show", show); }

function applyServicePrices(prices) {
  SERVICES.forEach(service => {
    if (service.price === "") return;
    const configuredPrice = Number(prices[service.id]);
    service.price = Number.isFinite(configuredPrice) && configuredPrice >= 0
      ? configuredPrice
      : DEFAULT_SERVICE_PRICES[service.id];
  });
}

async function saveServicePrices(prices) {
  if (!db) return false;
  try {
    await setDoc(doc(db, "settings", "servicePrices"), {
      prices,
      updatedAt: new Date().toISOString()
    }, { merge: true });
    showError(false);
    return true;
  } catch (error) {
    console.error(error);
    showError(true);
    return false;
  }
}

async function saveAppointment(data, id) {
  if (!db) return false;
  try {
    if (id) {
      await updateDoc(doc(db, "appointments", id), { ...data, updatedAt: serverTimestamp() });
    } else {
      await addDoc(collection(db, "appointments"), {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
    showError(false);
    return true;
  } catch (error) {
    console.error(error);
    showError(true);
    return false;
  }
}
async function removeAppointment(id) {
  if (!db) return false;
  try {
    await deleteDoc(doc(db, "appointments", id));
    showError(false);
    return true;
  } catch (error) {
    console.error(error);
    showError(true);
    return false;
  }
}
async function saveExpense(data) {
  if (!db) return false;
  try {
    await addDoc(collection(db, "expenses"), data);
    showError(false);
    return true;
  } catch (error) {
    console.error(error);
    showError(true);
    return false;
  }
}
async function removeExpense(id) {
  if (!db) return false;
  try {
    await deleteDoc(doc(db, "expenses", id));
    showError(false);
    return true;
  } catch (error) {
    console.error(error);
    showError(true);
    return false;
  }
}

function apptsByDay() {
  const map = {};
  for (const a of appointments) {
    (map[a.date] ||= []).push(a);
  }
  for (const k in map) map[k].sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
  return map;
}

function monthStats() {
  const prefix = `${year}-${pad(month + 1)}`;
  const inMonth = appointments.filter(a => a.date.startsWith(prefix));
  const now = new Date();
  const currentTodayKey = dateKey(now.getFullYear(), now.getMonth(), now.getDate());
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  let revenuePast = 0;
  let revenueTotal = 0;
  let countPast = 0;
  for (const a of inMonth) {
    const costValue = Number(a.cost) || 0;
    revenueTotal += costValue;
    if (a.date < currentTodayKey) {
      revenuePast += costValue;
      countPast++;
    } else if (a.date === currentTodayKey) {
      if (timeToMinutes(a.time) <= currentMinutes) {
        revenuePast += costValue;
        countPast++;
      }
    }
  }
  return { count: inMonth.length, countPast, revenuePast, revenueTotal };
}

function monthlyOccupancy(targetYear, targetMonth) {
  const prefix = `${targetYear}-${pad(targetMonth + 1)}`;
  const count = appointments.filter(appointment => appointment.date.startsWith(prefix)).length;
  const daysInMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  let weekdays = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const weekday = new Date(targetYear, targetMonth, day).getDay();
    if (weekday >= 1 && weekday <= 5) weekdays += 1;
  }
  const capacity = weekdays * 4;
  return { count, capacity, percent: capacity ? (count / capacity) * 100 : 0 };
}

function occupancyHistory() {
  const now = new Date();
  const currentPrefix = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const prefixes = appointments
    .map(appointment => appointment.date.slice(0, 7))
    .filter(prefix => /^\d{4}-\d{2}$/.test(prefix));
  const firstPrefix = prefixes.reduce((first, prefix) => prefix < first ? prefix : first, currentPrefix);
  const lastPrefix = prefixes.reduce((last, prefix) => prefix > last ? prefix : last, currentPrefix);
  const [firstYear, firstMonth] = firstPrefix.split("-").map(Number);
  const [lastYear, lastMonth] = lastPrefix.split("-").map(Number);
  const history = [];

  for (let date = new Date(firstYear, firstMonth - 1, 1); date <= new Date(lastYear, lastMonth - 1, 1); date.setMonth(date.getMonth() + 1)) {
    const metrics = monthlyOccupancy(date.getFullYear(), date.getMonth());
    history.push({ year: date.getFullYear(), month: date.getMonth(), ...metrics });
  }
  return history.reverse();
}

function clientsList() {
  const map = {};
  for (const a of appointments) {
    const key = a.client.trim().toLowerCase();
    (map[key] ||= { name: a.client.trim(), visits: [], total: 0 });
    map[key].visits.push(a);
    map[key].total += Number(a.cost) || 0;
  }
  const list = Object.values(map);
  for (const c of list) c.visits.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  list.sort((a, b) => a.name.localeCompare(b.name, "ro"));
  return list;
}

function firstVisitIdsSet() {
  const set = new Set();
  for (const c of clientsList()) {
    const earliest = c.visits[c.visits.length - 1];
    if (earliest) set.add(earliest.id);
  }
  return set;
}

function newClientsThisMonth() {
  const now = new Date();
  const prefix = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  let count = 0;
  for (const c of clientsList()) {
    const firstDate = c.visits.reduce((min, v) => (v.date < min ? v.date : min), c.visits[0].date);
    if (firstDate.startsWith(prefix)) count++;
  }
  return count;
}

function retentionRate() {
  const now = new Date();
  const curPrefix = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const prevD = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevPrefix = `${prevD.getFullYear()}-${pad(prevD.getMonth() + 1)}`;
  const all = clientsList();
  const prevClients = all.filter(c => c.visits.some(v => v.date.startsWith(prevPrefix)));
  if (prevClients.length === 0) return null;
  const retained = prevClients.filter(c => c.visits.some(v => v.date.startsWith(curPrefix)));
  return { pct: Math.round((retained.length / prevClients.length) * 100), base: prevClients.length, retained: retained.length };
}

function revenueByMonth(monthsBack = 6) {
  const now = new Date();
  const series = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const prefix = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    const monthAppointments = appointments.filter(a => a.date.startsWith(prefix));
    const total = monthAppointments.reduce((s, a) => s + (Number(a.cost) || 0), 0);
    series.push({ label: MONTHS_RO[d.getMonth()].slice(0, 3), total, appointmentCount: monthAppointments.length, isCurrent: d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() });
  }
  return series;
}

function revenueByWeek() {
  if (appointments.length === 0) return [];
  const getMonday = (dateStr) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    const day = date.getDay();
    date.setDate(date.getDate() + (day === 0 ? -6 : 1 - day));
    return date;
  };
  const sorted = appointments.map(a => a.date).sort();
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
  const curMonday = getMonday(todayStr);
  const startMonday = getMonday(sorted[0]);
  const curMondayStr = `${curMonday.getFullYear()}-${pad(curMonday.getMonth()+1)}-${pad(curMonday.getDate())}`;
  const series = [];
  for (let d = new Date(startMonday); d <= curMonday; d.setDate(d.getDate() + 7)) {
    const ws = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
    const we = new Date(d); we.setDate(we.getDate() + 6);
    const wesStr = `${we.getFullYear()}-${pad(we.getMonth()+1)}-${pad(we.getDate())}`;
    const weekAppointments = appointments.filter(a => a.date >= ws && a.date <= wesStr);
    const total = weekAppointments.reduce((s, a) => s + (Number(a.cost)||0), 0);
    series.push({ label: `${d.getDate()} ${MONTHS_RO[d.getMonth()].slice(0,3)}`, total, appointmentCount: weekAppointments.length, isCurrent: ws === curMondayStr });
  }
  return series;
}

function averageRebookingDays() {
  let totalDays = 0;
  let gapCount = 0;
  for (const c of clientsList()) {
    if (c.visits.length < 2) continue;
    const asc = [...c.visits].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    for (let i = 1; i < asc.length; i++) {
      const d1 = new Date(asc[i - 1].date);
      const d2 = new Date(asc[i].date);
      const days = Math.round((d2 - d1) / 86400000);
      if (days >= 0) { totalDays += days; gapCount++; }
    }
  }
  if (gapCount === 0) return null;
  return { avgDays: Math.round(totalDays / gapCount), gapCount };
}

function topClientsBySpend(limit = 5) {
  return clientsList().sort((a, b) => b.total - a.total).slice(0, limit);
}

function topServicesByCount(limit = 5) {
  const map = {};
  for (const a of appointments) {
    const name = (a.service && a.service.trim()) || "Personalizat";
    (map[name] ||= { name, count: 0, total: 0 });
    map[name].count += 1;
    map[name].total += Number(a.cost) || 0;
  }
  return Object.values(map).sort((a, b) => b.count - a.count).slice(0, limit);
}

function overlaps(dayMap, dateStr, time, duration, ignoreId) {
  const start = timeToMinutes(time), end = start + Number(duration);
  const list = dayMap[dateStr] || [];
  return list.find(a => {
    if (a.id === ignoreId) return false;
    const aStart = timeToMinutes(a.time), aEnd = aStart + Number(a.duration);
    return start < aEnd && aStart < end;
  });
}

function dayIntensity(count) {
  if (count === 0) return "";
  if (count === 1) return "c1";
  if (count === 2) return "c2";
  if (count === 3) return "c4";
  return "c5";
}

function renderAll() {
  const stats = monthStats();
  const occupancyDate = calendarMode === "today" ? dateFromKey(agendaDate) : new Date(year, month, 1);
  const occupancy = monthlyOccupancy(occupancyDate.getFullYear(), occupancyDate.getMonth());
  els.occupancyKpi.textContent = `${Math.round(occupancy.percent)}%`;
  els.statCount.innerHTML = `<span class="calendar-summary-label">Programări</span><strong>${stats.countPast}</strong><small>Efectuate la zi</small><div><b>${stats.count}</b><span>Total în ${MONTHS_RO[month].toLowerCase()}</span></div>`;
  els.statRevenue.innerHTML = `<span class="calendar-summary-label">Încasări</span><strong>${formatStatsMoney(stats.revenuePast)}</strong><small>Încasați la zi</small><div><b>${formatStatsMoney(stats.revenueTotal)}</b><span>Total lunar programat</span></div>`;
  renderCalendarMode();
  renderTodayAgenda();
  renderCalendar();
  renderDayCard();
  renderClients();
  renderStats();
  renderExpenses();
}

function setCalendarMode(mode) {
  calendarMode = mode;
  localStorage.setItem("calendarViewMode", mode);
  renderAll();
}

function quickAddAppointment() {
  activateView("calendar");
  if (calendarMode === "calendar") {
    if (!selectedDate) {
      const today = new Date();
      selectedDate = dateKey(today.getFullYear(), today.getMonth(), today.getDate());
      year = today.getFullYear();
      month = today.getMonth();
    }
    editingId = "new";
    editingSurface = "calendar";
    formDate = selectedDate;
    renderAll();
  } else {
    calendarMode = "today";
    localStorage.setItem("calendarViewMode", "today");
    selectedDate = agendaDate;
    editingId = "new";
    editingSurface = "today";
    formDate = selectedDate;
    renderAll();
  }
}

function renderCalendarMode() {
  const isTodayMode = calendarMode === "today";
  els.showToday.classList.toggle("active", isTodayMode);
  els.showToday.setAttribute("aria-pressed", String(isTodayMode));
  els.showCalendar.classList.toggle("active", !isTodayMode);
  els.showCalendar.setAttribute("aria-pressed", String(!isTodayMode));
  els.todayAgenda.hidden = !isTodayMode;
  els.calendarMonthView.hidden = isTodayMode;
  const summaryPanel = document.querySelector(".calendar-summary-panel");
  if (summaryPanel) summaryPanel.hidden = !isTodayMode;
}

function nextAppointmentAfter(dateStr) {
  return appointments.filter(a => `${a.date} ${a.time}` > dateStr).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))[0] || null;
}

function renderTodayAgenda() {
  if (!els.todayAgenda) return;
  const list = apptsByDay()[agendaDate] || [];
  const revenue = list.reduce((sum, appointment) => sum + (Number(appointment.cost) || 0), 0);
  const todayKey = todayDateKey();
  const isToday = agendaDate === todayKey;
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nextToday = isToday ? list.find(a => timeToMinutes(a.time) + Number(a.duration || 0) > nowMinutes) : null;
  const isEditingHere = editingId !== null && editingSurface === "today";

  if (isEditingHere) {
    const appointment = editingId === "new" ? null : appointments.find(a => a.id === editingId);
    els.todayAgenda.innerHTML = formHtml(appointment);
    wireForm(() => { editingId = null; editingSurface = null; formDate = null; renderAll(); });
    return;
  }

  const firstVisitIds = firstVisitIdsSet();
  const appointmentsHtml = list.length === 0 ? "" : `<ol class="agenda-list">${list.map(a => {
    const start = timeToMinutes(a.time);
    const end = start + Number(a.duration || 0);
    const isPast = isToday && end <= nowMinutes;
    const isNext = nextToday && nextToday.id === a.id;
    return `<li class="agenda-row swipe-item ${isPast ? "past" : ""} ${isNext ? "next" : ""}"><div class="agenda-time"><strong>${a.time}</strong><span>${minutesToTime(end)}</span></div><div class="agenda-timeline"><span class="tl-dot"></span></div><div class="agenda-appointment"><button class="agenda-appointment-main" type="button" data-agenda-edit="${a.id}"><span class="agenda-client-line"><strong>${escapeHtml(a.client)}</strong><span class="agenda-cost">${Number(a.cost).toFixed(0)} lei</span></span><span class="agenda-service">${escapeHtml(a.service || "Serviciu personalizat")} · ${durationLabel(a.duration)}</span>${a.notes ? `<span class="agenda-notes">${escapeHtml(a.notes)}</span>` : ""}${firstVisitIds.has(a.id) ? `<span class="agenda-new-client">Clientă nouă</span>` : ""}</button></div><div class="swipe-actions"><button class="icon-btn" type="button" data-agenda-edit="${a.id}" aria-label="Editează programarea"><svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button><button class="icon-btn danger" type="button" data-agenda-delete="${a.id}" aria-label="Șterge programarea"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg></button></div></li>`;
  }).join("")}</ol>`;

  let emptyHtml = "";
  if (list.length === 0) {
    const next = nextAppointmentAfter(`${agendaDate} 23:59`);
    let nextHtml = "";
    if (next) {
      const nextDate = dateFromKey(next.date);
      const nextLabel = new Intl.DateTimeFormat("ro-RO", { weekday: "long", day: "numeric", month: "long" }).format(nextDate);
      nextHtml = `<button class="next-appointment" type="button" data-jump-date="${next.date}"><span>Următoarea programare</span><strong>${nextLabel.charAt(0).toUpperCase() + nextLabel.slice(1)}, ${next.time}</strong><small>${escapeHtml(next.client)} · ${escapeHtml(next.service || "Serviciu personalizat")}</small></button>`;
    }
    emptyHtml = `<div class="agenda-empty">${EMPTY_ICON}<h3>Nicio programare</h3><p>Ziua este liberă.</p></div>${nextHtml}`;
  }

  els.todayAgenda.innerHTML = `<div class="agenda-header"><div class="agenda-date-nav"><button class="nav-btn" type="button" data-agenda-day="-1" aria-label="Ziua precedentă"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button><div class="agenda-date-copy"><h2>${agendaDateLabel(agendaDate)}</h2><p>${list.length} ${list.length === 1 ? "programare" : "programări"} · ${formatStatsMoney(revenue)} estimați</p></div><button class="nav-btn" type="button" data-agenda-day="1" aria-label="Ziua următoare"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button></div>${!isToday ? `<button class="today-return-btn" type="button" data-agenda-today>Azi</button>` : ""}</div>${appointmentsHtml}${emptyHtml}`;

  els.todayAgenda.querySelectorAll("[data-agenda-day]").forEach(button => {
    button.addEventListener("click", () => { agendaDate = shiftDateKey(agendaDate, Number(button.dataset.agendaDay)); selectedDate = agendaDate; renderAll(); });
  });
  els.todayAgenda.querySelector("[data-agenda-today]")?.addEventListener("click", () => { agendaDate = todayKey; selectedDate = agendaDate; renderAll(); });
  els.todayAgenda.querySelectorAll("[data-agenda-edit]").forEach(button => {
    button.addEventListener("click", () => { selectedDate = agendaDate; editingId = button.dataset.agendaEdit; editingSurface = "today"; formDate = agendaDate; renderTodayAgenda(); });
  });
  els.todayAgenda.querySelectorAll("[data-agenda-delete]").forEach(button => {
    button.addEventListener("click", () => showConfirm(button.dataset.agendaDelete));
  });
  els.todayAgenda.querySelector("[data-jump-date]")?.addEventListener("click", event => { agendaDate = event.currentTarget.dataset.jumpDate; selectedDate = agendaDate; renderAll(); });
  setupSwipeActions(els.todayAgenda);
}

function renderCalendar() {
  els.monthLabel.textContent = `${MONTHS_RO[month]} ${year}`;
  const today = new Date();
  const todayKey = dateKey(today.getFullYear(), today.getMonth(), today.getDate());
  const firstOfMonth = new Date(year, month, 1);
  const startWeekday = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dayMap = apptsByDay();
  let html = "";
  for (let i = 0; i < startWeekday; i++) html += `<div class="day-cell empty"></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const key = dateKey(year, month, d);
    const count = (dayMap[key] || []).length;
    const intensity = dayIntensity(count);
    const classes = ["day-cell"];
    if (key === todayKey) classes.push("today");
    if (key === selectedDate) classes.push("selected");
    html += `<button class="${classes.join(" ")}" data-day="${d}"><span>${d}</span>${intensity ? `<span class="swatch ${intensity}"></span>` : ""}</button>`;
  }
  els.calGrid.innerHTML = html;
  els.calGrid.querySelectorAll(".day-cell:not(.empty)").forEach(btn => {
    btn.addEventListener("click", () => { selectedDate = dateKey(year, month, Number(btn.dataset.day)); editingId = null; editingSurface = null; formDate = null; renderAll(); });
  });
}

function renderDayCard() {
  if (!selectedDate) {
    els.dayCard.innerHTML = `<div class="empty-state">${EMPTY_ICON}<p class="empty-text">Alege o zi din calendar ca să vezi sau să adaugi o programare.</p></div>`;
    return;
  }
  const [y, m, d] = selectedDate.split("-").map(Number);
  const label = `${d} ${MONTHS_RO[m - 1]} ${y}`;
  const dayMap = apptsByDay();
  const list = dayMap[selectedDate] || [];
  const revenue = list.reduce((sum, appointment) => sum + (Number(appointment.cost) || 0), 0);
  const isEditingHere = editingId !== null && editingSurface === "calendar";
  let bodyHtml;
  if (isEditingHere) {
    bodyHtml = formHtml(editingId === "new" ? null : appointments.find(a => a.id === editingId));
  } else if (list.length === 0) {
    bodyHtml = `<p class="no-appts">Nicio programare în această zi.</p>`;
  } else {
    const firstVisitIds = firstVisitIdsSet();
    const todayKey = todayDateKey();
    const isToday = selectedDate === todayKey;
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const nextAppointment = isToday ? list.find(appointment => timeToMinutes(appointment.time) + Number(appointment.duration || 0) > nowMinutes) : null;
    bodyHtml = `<ol class="agenda-list">${list.map(appointment => {
      const end = timeToMinutes(appointment.time) + Number(appointment.duration || 0);
      const isPast = isToday && end <= nowMinutes;
      const isNext = nextAppointment && nextAppointment.id === appointment.id;
      return `<li class="agenda-row swipe-item ${isPast ? "past" : ""} ${isNext ? "next" : ""}"><div class="agenda-time"><strong>${appointment.time}</strong><span>${minutesToTime(end)}</span></div><div class="agenda-timeline"><span class="tl-dot"></span></div><div class="agenda-appointment"><button class="agenda-appointment-main" type="button" data-calendar-edit="${appointment.id}"><span class="agenda-client-line"><strong>${escapeHtml(appointment.client)}</strong><span class="agenda-cost">${Number(appointment.cost).toFixed(0)} lei</span></span><span class="agenda-service">${escapeHtml(appointment.service || "Serviciu personalizat")} · ${durationLabel(appointment.duration)}</span>${appointment.notes ? `<span class="agenda-notes">${escapeHtml(appointment.notes)}</span>` : ""}${firstVisitIds.has(appointment.id) ? `<span class="agenda-new-client">Clientă nouă</span>` : ""}</button></div><div class="swipe-actions"><button class="icon-btn" type="button" data-calendar-edit="${appointment.id}" aria-label="Editează programarea"><svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button><button class="icon-btn danger" type="button" data-calendar-delete="${appointment.id}" aria-label="Șterge programarea"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg></button></div></li>`;
    }).join("")}</ol>`;
  }
  els.dayCard.innerHTML = `<div class="day-card-header"><div><h2 class="day-card-title">${label}</h2><p>${list.length} ${list.length === 1 ? "programare" : "programări"} · ${formatStatsMoney(revenue)}</p></div></div>${bodyHtml}`;
  if (!isEditingHere) {
    els.dayCard.querySelectorAll("[data-calendar-edit]").forEach(button => button.addEventListener("click", () => { editingId = button.dataset.calendarEdit; editingSurface = "calendar"; formDate = selectedDate; renderDayCard(); }));
    els.dayCard.querySelectorAll("[data-calendar-delete]").forEach(button => button.addEventListener("click", () => showConfirm(button.dataset.calendarDelete)));
  } else {
    wireForm(() => { editingId = null; editingSurface = null; formDate = null; renderDayCard(); });
  }
  setupSwipeActions(els.dayCard);
}

function formHtml(appt) {
  const service = appt ? (SERVICES.find(s => s.name === appt.service) ? appt.service : "Personalizat") : SERVICES[0].name;
  const cost = appt ? appt.cost : SERVICES[0].price;
  const clientValue = appt ? appt.client : (prefillClient || "");
  prefillClient = null;
  const dateValue = appt ? appt.date : (formDate || selectedDate || todayDateKey());
  const isEditing = Boolean(appt);
  const icon = (name) => {
    const paths = {
      client: '<path d="M15.5 20v-1.5a4 4 0 0 0-4-4h-5a4 4 0 0 0-4 4V20M9 10.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z"/>',
      service: '<path d="M7 2v3M17 2v3M3.5 9h17M5.5 4h13a2 2 0 0 1 2 2v13.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/>',
      calendar: '<path d="M7 2v3M17 2v3M3.5 9h17M5.5 4h13a2 2 0 0 1 2 2v13.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/>',
      time: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
      duration: '<path d="M8 3h8M8 21h8M9 3c0 4 1 6 3 9-2 3-3 5-3 9M15 3c0 4-1 6-3 9 2 3 3 5 3 9"/>',
      price: '<path d="M20 13 13 20a2 2 0 0 1-2.8 0L4 13.8V4h9.8L20 10.2a2 2 0 0 1 0 2.8Z"/><path d="M8.5 8.5h.01"/>',
      notes: '<path d="M5 3.5h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"/><path d="M7 8h10M7 12h7M7 16h5"/>'
    };
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
  };

  return `<div class="appointment-modal" role="dialog" aria-modal="true" aria-labelledby="appointmentFormTitle"><div class="appointment-backdrop" aria-hidden="true"></div><form id="apptForm" class="appointment-sheet"><div class="sheet-handle" aria-hidden="true"></div><header class="appointment-sheet-header"><div><h2 id="appointmentFormTitle">${isEditing ? "Editează programarea" : "Programare nouă"}</h2><p>${isEditing ? "Actualizează detaliile programării" : "Adaugă o nouă programare"}</p></div><button type="button" class="sheet-close" id="f_cancel" aria-label="Închide formularul"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header><div class="appointment-sheet-body"><label class="appointment-field appointment-field-full client-picker"><span class="field-icon">${icon("client")}</span><span class="field-copy"><span class="field-label">Client</span><input type="text" id="f_client" value="${escapeHtml(clientValue)}" placeholder="Alege clientul" autocomplete="off" required></span><span class="field-chevron" aria-hidden="true">›</span><ul id="clientSuggestions" class="suggestions-list" style="display:none;"></ul></label><label class="appointment-field appointment-field-full"><span class="field-icon">${icon("service")}</span><span class="field-copy"><span class="field-label">Serviciu</span><select id="f_service">${SERVICES.map(s => `<option value="${escapeHtml(s.name)}" ${s.name === service ? "selected" : ""}>${escapeHtml(s.name)}${s.price !== "" ? ` — ${s.price} lei` : ""}</option>`).join("")}</select></span><span class="field-chevron" aria-hidden="true">›</span></label><div class="appointment-split-card"><label class="appointment-field"><span class="field-icon">${icon("calendar")}</span><span class="field-copy"><span class="field-label">Data</span><input type="date" id="f_date" value="${dateValue}" required></span></label><label class="appointment-field"><span class="field-icon">${icon("time")}</span><span class="field-copy"><span class="field-label">Ora</span><input type="time" id="f_time" value="${appt ? appt.time : "09:00"}" required></span></label></div><div class="appointment-split-card"><label class="appointment-field"><span class="field-icon">${icon("duration")}</span><span class="field-copy"><span class="field-label">Durată (minute)</span><input type="number" id="f_duration" min="15" step="15" value="${appt ? appt.duration : 60}" required></span></label><label class="appointment-field money-field"><span class="field-icon">${icon("price")}</span><span class="field-copy"><span class="field-label">Preț (lei)</span><input type="number" id="f_cost" min="0" step="1" value="${cost}" placeholder="ex: 120"></span></label></div><label class="appointment-field appointment-notes"><span class="field-icon">${icon("notes")}</span><span class="field-copy"><span class="field-label">Notițe <span>(opțional)</span></span><textarea id="f_notes" placeholder="Adaugă o notiță...">${appt ? escapeHtml(appt.notes || "") : ""}</textarea></span></label><div id="f_error" class="appointment-error-slot" aria-live="polite"></div></div><div class="appointment-sheet-footer"><button type="submit" class="save-btn appointment-save-btn">${isEditing ? "Salvează modificarea" : "Salvează programarea"}</button></div></form></div>`;
}

function wireForm(onClose = renderDayCard) {
  const serviceSelect = document.getElementById("f_service");
  const costInput = document.getElementById("f_cost");
  const clientInput = document.getElementById("f_client");
  const suggestionsList = document.getElementById("clientSuggestions");
  const uniqueClients = clientsList().map(c => c.name);
  function renderSuggestions() {
    const val = clientInput.value.toLowerCase();
    const filtered = uniqueClients.filter(c => c.toLowerCase().includes(val));
    if (filtered.length === 0) { suggestionsList.style.display = 'none'; }
    else { suggestionsList.innerHTML = filtered.map(c => `<li class="suggestion-item">${escapeHtml(c)}</li>`).join(''); suggestionsList.style.display = 'block'; }
  }
  clientInput.addEventListener("focus", renderSuggestions);
  clientInput.addEventListener("input", renderSuggestions);
  suggestionsList.addEventListener("mousedown", (e) => {
    const item = e.target.closest(".suggestion-item");
    if (item) { e.preventDefault(); clientInput.value = item.textContent; suggestionsList.style.display = 'none'; }
  });
  let selectedServiceName = serviceSelect.value;
  serviceSelect.addEventListener("change", () => {
    if (serviceSelect.value === selectedServiceName) return;
    selectedServiceName = serviceSelect.value;
    const svc = SERVICES.find(s => s.name === serviceSelect.value);
    if (svc && svc.price !== "") costInput.value = svc.price;
  });
  document.getElementById("f_cancel").addEventListener("click", () => { editingId = null; editingSurface = null; onClose(); });
  const form = document.getElementById("apptForm");
  let isSubmitting = false;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    const errorEl = document.getElementById("f_error");
    errorEl.innerHTML = "";
    const client = document.getElementById("f_client").value.trim();
    const chosenDate = document.getElementById("f_date").value;
    const time = document.getElementById("f_time").value;
    const duration = Number(document.getElementById("f_duration").value) || 60;
    if (!client) { errorEl.innerHTML = `<div class="form-error">Adaugă numele clientei.</div>`; return; }
    if (!chosenDate) { errorEl.innerHTML = `<div class="form-error">Alege data programării.</div>`; return; }
    if (!time) { errorEl.innerHTML = `<div class="form-error">Alege ora programării.</div>`; return; }
    if (duration <= 0) { errorEl.innerHTML = `<div class="form-error">Durata trebuie să fie mai mare de 0.</div>`; return; }
    const realId = editingId === "new" ? null : editingId;
    const clash = overlaps(apptsByDay(), chosenDate, time, duration, realId);
    if (clash) {
      const clashEnd = minutesToTime(timeToMinutes(clash.time) + Number(clash.duration));
      errorEl.innerHTML = `<div class="form-error">Interval ocupat: ${escapeHtml(clash.client)} are programare ${clash.time}–${clashEnd}.</div>`;
      return;
    }
    const data = { date: chosenDate, time, duration, client, service: document.getElementById("f_service").value, cost: Number(document.getElementById("f_cost").value) || 0, notes: document.getElementById("f_notes").value.trim() };
    const submitButton = form.querySelector(".appointment-save-btn");
    const submitLabel = submitButton.textContent;
    isSubmitting = true;
    submitButton.disabled = true;
    submitButton.textContent = "Se salvează...";
    const saved = await saveAppointment(data, realId);
    if (!saved) {
      errorEl.innerHTML = `<div class="form-error">Programarea nu a fost salvată. Verifică internetul și încearcă din nou.</div>`;
      isSubmitting = false;
      submitButton.disabled = false;
      submitButton.textContent = submitLabel;
      return;
    }
    selectedDate = chosenDate;
    agendaDate = chosenDate;
    const chosen = dateFromKey(chosenDate);
    year = chosen.getFullYear();
    month = chosen.getMonth();
    showToast(realId ? "✓ Programare actualizată" : "✓ Programare salvată");
    editingId = null;
    editingSurface = null;
    onClose();
  });
}

function clientInitials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("") || "C";
}

function clientDateLabel(dateStr) {
  const label = new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "long", year: "numeric" }).format(dateFromKey(dateStr));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function openClientRebooking(clientName) {
  prefillClient = clientName;
  if (!selectedDate) {
    const today = new Date();
    selectedDate = dateKey(today.getFullYear(), today.getMonth(), today.getDate());
    year = today.getFullYear();
    month = today.getMonth();
  }
  editingId = "new";
  editingSurface = "calendar";
  formDate = selectedDate;
  calendarMode = "calendar";
  localStorage.setItem("calendarViewMode", calendarMode);
  const selected = dateFromKey(selectedDate);
  year = selected.getFullYear();
  month = selected.getMonth();
  activateView("calendar");
  renderAll();
}

function openClientAppointment(appointmentId) {
  const appointment = appointments.find(item => item.id === appointmentId);
  if (!appointment) return;
  selectedDate = appointment.date;
  agendaDate = appointment.date;
  formDate = appointment.date;
  editingId = appointment.id;
  editingSurface = "calendar";
  calendarMode = "calendar";
  localStorage.setItem("calendarViewMode", calendarMode);
  const selected = dateFromKey(appointment.date);
  year = selected.getFullYear();
  month = selected.getMonth();
  activateView("calendar");
  renderAll();
}

function closeClientProfile() {
  expandedClient = null;
  renderClients();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function enableClientProfileSwipe(profile) {
  let startX = 0;
  let startY = 0;
  let deltaX = 0;
  let gestureMode = null;
  let gestureActive = false;

  const resetPosition = () => {
    profile.style.transition = "transform 0.18s ease, opacity 0.18s ease";
    profile.style.transform = "";
    profile.style.opacity = "";
  };

  profile.addEventListener("touchstart", event => {
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    startX = touch.clientX;
    startY = touch.clientY;
    deltaX = 0;
    gestureMode = null;
    gestureActive = true;
    profile.style.transition = "none";
  }, { passive: true });

  profile.addEventListener("touchmove", event => {
    if (!gestureActive || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;

    if (gestureMode === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      gestureMode = dx > 0 && Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
    }
    if (gestureMode !== "horizontal") return;

    event.preventDefault();
    deltaX = Math.max(0, dx);
    profile.style.transform = `translateX(${Math.min(deltaX, 180)}px)`;
    profile.style.opacity = String(1 - Math.min(deltaX / 520, 0.22));
  }, { passive: false });

  profile.addEventListener("touchend", () => {
    gestureActive = false;
    if (gestureMode === "horizontal" && deltaX >= 72) {
      profile.style.transition = "transform 0.18s ease, opacity 0.18s ease";
      profile.style.transform = "translateX(100vw)";
      profile.style.opacity = "0";
      setTimeout(closeClientProfile, 170);
      return;
    }
    resetPosition();
  }, { passive: true });

  profile.addEventListener("touchcancel", () => {
    gestureActive = false;
    resetPosition();
  }, { passive: true });
}

function renderClientProfile(client) {
  const search = document.getElementById("clientSearch");
  if (search) search.hidden = true;
  document.body.classList.add("client-profile-open");

  const now = new Date();
  const currentStamp = `${todayDateKey()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const futureVisits = [...client.visits].filter(visit => `${visit.date} ${visit.time}` >= currentStamp).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const nextVisit = futureVisits[0] || null;
  const historyVisits = client.visits;
  const money = new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 });
  const initials = clientInitials(client.name);
  const leadStats = bookingLeadStats(client.visits);
  let leadTimeHtml = `<div class="client-profile-stat lead-time"><span class="client-stat-icon lead"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg></span><small class="lead-label">Se programează în medie cu</small><strong>—</strong><small class="lead-count">Nu sunt încă date eligibile</small></div>`;
  if (leadStats?.count === 1) {
    const days = leadStats.values[0];
    leadTimeHtml = `<div class="client-profile-stat lead-time"><span class="client-stat-icon lead"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg></span><small class="lead-label">Ultima programare a fost făcută cu</small><strong>${days} ${days === 1 ? "zi" : "zile"} înainte</strong><small class="lead-count">1 programare eligibilă</small></div>`;
  } else if (leadStats) {
    leadTimeHtml = `<div class="client-profile-stat lead-time"><span class="client-stat-icon lead"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg></span><small class="lead-label">Se programează în medie cu</small><strong>${formatLeadDays(leadStats.average)} zile înainte</strong><small class="lead-count">${leadStats.count} programări eligibile</small></div>`;
  }

  const nextHtml = nextVisit
    ? `<button type="button" class="client-next-card" data-client-appointment="${nextVisit.id}"><span class="client-next-date">${escapeHtml(clientDateLabel(nextVisit.date))}</span><span class="client-next-time">${escapeHtml(nextVisit.time)}</span><span class="client-next-service">${escapeHtml(nextVisit.service || "Serviciu personalizat")} · ${escapeHtml(durationLabel(nextVisit.duration))}</span>${nextVisit.notes ? `<span class="client-next-note">${escapeHtml(nextVisit.notes)}</span>` : ""}<span class="client-next-price">${money.format(Number(nextVisit.cost) || 0)} lei</span><span class="client-profile-chevron" aria-hidden="true">›</span></button>`
    : `<div class="client-profile-empty"><p>Nu există programări viitoare.</p><button type="button" data-profile-reschedule="${escapeHtml(client.name)}">Programează clienta</button></div>`;

  const historyHtml = historyVisits.length
    ? `<ol class="client-profile-history">${historyVisits.map(visit => `<li><button type="button" class="client-history-row" data-client-appointment="${visit.id}"><span class="client-history-line" aria-hidden="true"></span><span class="client-history-copy"><span class="client-history-date">${escapeHtml(clientDateLabel(visit.date))} · ${escapeHtml(visit.time)}</span><span class="client-history-service">${escapeHtml(visit.service || "Serviciu personalizat")}</span>${visit.notes ? `<span class="client-history-note">${escapeHtml(visit.notes)}</span>` : ""}</span><span class="client-history-price">${money.format(Number(visit.cost) || 0)} lei</span><span class="client-profile-chevron" aria-hidden="true">›</span></button></li>`).join("")}</ol>`
    : `<div class="client-profile-empty compact"><p>Nu există programări în istoric.</p></div>`;

  els.clientListInner.innerHTML = `<article class="client-profile-page"><header class="client-profile-header"><button type="button" class="client-profile-back" data-client-back aria-label="Înapoi la lista de cliente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button><span>Profil clientă</span></header><section class="client-profile-hero"><div class="client-avatar" aria-hidden="true">${escapeHtml(initials)}</div><div class="client-profile-identity"><h2>${escapeHtml(client.name)}</h2><p>${client.visits.length} ${client.visits.length === 1 ? "vizită înregistrată" : "vizite înregistrate"}</p></div></section><button type="button" class="client-primary-action" data-profile-reschedule="${escapeHtml(client.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Programare nouă</span></button><section class="client-profile-stats" aria-label="Rezumat clientă"><div class="client-profile-stat"><span class="client-stat-icon purple"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2v3M17 2v3M3.5 9h17M5.5 4h13a2 2 0 0 1 2 2v13.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/></svg></span><strong>${client.visits.length}</strong><small>Programări</small></div><div class="client-profile-stat money"><span class="client-stat-icon green"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M8 15h.01"/></svg></span><strong>${money.format(client.total)} lei</strong><small>Total cheltuit</small></div>${leadTimeHtml}</section><section class="client-profile-section"><div class="client-profile-section-head"><h3>Următoarea programare</h3>${nextVisit ? `<button type="button" data-client-appointment="${nextVisit.id}">Vezi detalii</button>` : ""}</div>${nextHtml}</section><section class="client-profile-section history-section"><div class="client-profile-section-head"><h3>Istoric programări</h3><span>${historyVisits.length}</span></div>${historyHtml}</section></article>`;

  const profile = els.clientListInner.querySelector(".client-profile-page");
  if (profile) enableClientProfileSwipe(profile);
  els.clientListInner.querySelector("[data-client-back]")?.addEventListener("click", closeClientProfile);
  els.clientListInner.querySelectorAll("[data-profile-reschedule]").forEach(button => {
    button.addEventListener("click", () => openClientRebooking(button.dataset.profileReschedule));
  });
  els.clientListInner.querySelectorAll("[data-client-appointment]").forEach(button => {
    button.addEventListener("click", () => openClientAppointment(button.dataset.clientAppointment));
  });
}

function renderClients() {
  const allClients = clientsList();
  const search = document.getElementById("clientSearch");
  if (expandedClient !== null) {
    const client = allClients.find(item => item.name === expandedClient);
    if (client) {
      renderClientProfile(client);
      return;
    }
    expandedClient = null;
  }

  document.body.classList.remove("client-profile-open");
  if (search) search.hidden = false;
  const q = clientSearchQuery.trim().toLowerCase();
  const clients = q ? allClients.filter(c => c.name.toLowerCase().includes(q)) : allClients;
  if (allClients.length === 0) {
    els.clientListInner.innerHTML = `<div class="empty-state">${EMPTY_ICON}<p class="empty-text">Nicio clientă înregistrată încă. Adaugă o programare din Calendar.</p></div>`;
    return;
  }
  if (clients.length === 0) {
    els.clientListInner.innerHTML = `<p class="no-appts">Nicio clientă găsită pentru „${escapeHtml(clientSearchQuery)}".</p>`;
    return;
  }
  els.clientListInner.innerHTML = `<ul class="client-list">${clients.map(c => `<li class="client-card"><button class="client-row" data-client="${escapeHtml(c.name)}"><div><div class="appt-client">${escapeHtml(c.name)}</div><div class="client-meta">${c.visits.length} ${c.visits.length === 1 ? "vizită" : "vizite"}</div></div><div class="client-total">${c.total.toFixed(0)} lei</div><div class="client-chevron">›</div></button></li>`).join("")}</ul>`;
  els.clientListInner.querySelectorAll("[data-client]").forEach(button => {
    button.addEventListener("click", () => {
      expandedClient = button.dataset.client;
      renderClients();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });
}

let statsSubTab = "revenue";
let selectedRetentionIndex = null;
const clientStatsDisclosures = { lead: false, top: false };

function formatStatsMoney(value) {
  return `${new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 }).format(Number(value) || 0)} lei`;
}

function retentionByMonth(monthsBack = 6) {
  const allClients = clientsList();
  const now = new Date();
  const series = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const current = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const previous = new Date(current.getFullYear(), current.getMonth() - 1, 1);
    const currentPrefix = `${current.getFullYear()}-${pad(current.getMonth() + 1)}`;
    const previousPrefix = `${previous.getFullYear()}-${pad(previous.getMonth() + 1)}`;
    const previousClients = allClients.filter(client => client.visits.some(visit => visit.date.startsWith(previousPrefix)));
    const retained = previousClients.filter(client => client.visits.some(visit => visit.date.startsWith(currentPrefix)));
    series.push({
      label: MONTHS_RO[current.getMonth()].slice(0, 3),
      month: MONTHS_RO[current.getMonth()],
      year: current.getFullYear(),
      retained: previousClients.length ? retained.length : null,
      base: previousClients.length,
      value: previousClients.length ? Math.round((retained.length / previousClients.length) * 100) : null,
      isCurrent: i === 0
    });
  }
  return series;
}

function allServicesStats() {
  const map = {};
  for (const appointment of appointments) {
    const name = (appointment.service && appointment.service.trim()) || "Personalizat";
    (map[name] ||= { name, count: 0, total: 0 });
    map[name].count += 1;
    map[name].total += Number(appointment.cost) || 0;
  }
  return Object.values(map);
}

function statsBarChart(items, options = {}) {
  const maxValue = Math.max(1, ...items.map(item => Number(item.value) || 0));
  const valueFormatter = options.money ? formatStatsMoney : value => String(Number(value) || 0);
  return `<div class="stats-bar-chart ${options.compact ? "compact" : ""}" role="img" aria-label="${escapeHtml(options.ariaLabel || "Grafic cu bare")}">${items.map(item => {
    const value = Number(item.value) || 0;
    const height = value > 0 ? Math.max(5, (value / maxValue) * 100) : 2;
    return `<div class="stats-bar-item ${item.isCurrent ? "current" : ""}"><div class="stats-bar-area"><span class="stats-bar-tooltip">${escapeHtml(valueFormatter(value))}</span><span class="stats-bar" style="height:${height}%"></span></div>${item.meta !== undefined ? `<span class="stats-bar-meta">${escapeHtml(String(item.meta))}</span>` : ""}<span class="stats-bar-label">${escapeHtml(item.label)}</span></div>`;
  }).join("")}</div>`;
}

function retentionLineChart(series, selectedIndex) {
  const values = series.map(item => item.retained).filter(value => value !== null);
  if (values.length === 0) return `<div class="stats-chart-empty">Nu există suficiente date pentru evoluția clientelor revenite.</div>`;
  const maxScale = Math.max(5, Math.ceil(Math.max(...values) / 5) * 5);
  const points = series.map((item, index) => ({
    ...item,
    index,
    x: series.length === 1 ? 150 : 24 + (index * 252 / (series.length - 1)),
    y: item.retained === null ? null : 88 - ((item.retained / maxScale) * 64)
  }));
  let path = "";
  let drawing = false;
  for (const point of points) {
    if (point.y === null) { drawing = false; continue; }
    path += `${drawing ? " L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
    drawing = true;
  }
  return `<div class="stats-line-chart"><svg viewBox="0 0 300 118" role="img" aria-label="Evoluția numărului de cliente revenite în ultimele 6 luni"><line x1="24" y1="24" x2="276" y2="24"/><line x1="24" y1="56" x2="276" y2="56"/><line x1="24" y1="88" x2="276" y2="88"/><text x="2" y="27">${maxScale}</text><text x="7" y="59">${Math.round(maxScale / 2)}</text><text x="12" y="91">0</text><path class="stats-line-path" d="${path}"/>${points.map(point => `${point.y === null ? "" : `<g class="stats-line-point ${point.index === selectedIndex ? "selected" : ""}" data-retention-index="${point.index}" tabindex="0" role="button" aria-pressed="${point.index === selectedIndex}" aria-label="${escapeHtml(`${point.month} ${point.year}: ${point.retained} cliente revenite, retenție ${point.value === null ? "indisponibilă" : `${point.value}%`}`)}"><circle class="stats-line-hit" cx="${point.x}" cy="${point.y}" r="14"/><text class="stats-line-value" x="${point.x}" y="${Math.max(11, point.y - 8)}" text-anchor="middle">${point.retained}</text><circle class="stats-line-marker ${point.isCurrent ? "current" : ""}" cx="${point.x}" cy="${point.y}" r="${point.isCurrent || point.index === selectedIndex ? 4 : 3}"><title>${escapeHtml(`${point.month} ${point.year}: ${point.retained} cliente revenite${point.value === null ? "" : ` · ${point.value}% retenție`}`)}</title></circle></g>`}<text class="stats-line-label" x="${point.x}" y="110" text-anchor="middle">${escapeHtml(point.label)}</text>`).join("")}</svg></div>`;
}

function servicePricesFormHtml() {
  const editableServices = SERVICES.filter(service => service.price !== "");
  return `<div class="service-prices-modal" role="dialog" aria-modal="true" aria-labelledby="servicePricesTitle"><div class="service-prices-backdrop" id="servicePricesBackdrop" aria-hidden="true"></div><form class="service-prices-sheet" id="servicePricesForm"><div class="sheet-handle" aria-hidden="true"></div><header class="service-prices-header"><div><span>Catalog fix</span><h2 id="servicePricesTitle">Prețuri servicii</h2><p>Modificările se aplică numai programărilor noi.</p></div><button type="button" class="sheet-close" id="servicePricesClose" aria-label="Închide setările"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header><div class="service-prices-body">${editableServices.map(service => `<label class="service-price-row"><span>${escapeHtml(service.name)}</span><span class="service-price-input"><input type="number" min="1" step="1" inputmode="decimal" value="${service.price}" data-service-price="${service.id}" required><b>lei</b></span></label>`).join("")}<div id="servicePricesError" aria-live="polite"></div></div><footer class="service-prices-footer"><button type="submit" class="service-prices-save">Salvează prețurile</button></footer></form></div>`;
}

function renderStats() {
  const subTabsHtml = `<div class="stats-subtabs" role="tablist" aria-label="Categorii statistici"><button class="subtab-btn ${statsSubTab === "revenue" ? "active" : ""}" type="button" role="tab" aria-selected="${statsSubTab === "revenue"}" data-substat="revenue">Încasări</button><button class="subtab-btn ${statsSubTab === "clients" ? "active" : ""}" type="button" role="tab" aria-selected="${statsSubTab === "clients"}" data-substat="clients">Cliente</button><button class="subtab-btn ${statsSubTab === "services" ? "active" : ""}" type="button" role="tab" aria-selected="${statsSubTab === "services"}" data-substat="services">Servicii</button><button class="subtab-btn ${statsSubTab === "occupancy" ? "active" : ""}" type="button" role="tab" aria-selected="${statsSubTab === "occupancy"}" data-substat="occupancy">Ocupare</button></div>`;
  let content = "";
  if (statsSubTab === "revenue") content = renderRevenueSection();
  else if (statsSubTab === "clients") content = renderClientsStatsSection();
  else if (statsSubTab === "services") content = renderServicesStatsSection();
  else content = renderOccupancyStats();
  const pricesModal = servicePricesOpen ? servicePricesFormHtml() : "";
  els.statsWrap.innerHTML = `<div class="stats-sticky-header"><div class="stats-page-header"><div><span>Analiză salon</span><h2>Statistici</h2></div><div class="stats-page-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2v3M17 2v3M3.5 9h17M5.5 4h13a2 2 0 0 1 2 2v13.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/></svg></div></div>${subTabsHtml}</div><div class="stats-page-content">${content}</div>${pricesModal}`;
  els.statsWrap.querySelectorAll("[data-substat]").forEach(button => {
    button.addEventListener("click", () => { statsSubTab = button.dataset.substat; renderStats(); });
  });
  els.statsWrap.querySelectorAll("[data-client-stats-disclosure]").forEach(details => {
    details.addEventListener("toggle", () => {
      clientStatsDisclosures[details.dataset.clientStatsDisclosure] = details.open;
    });
  });
  els.statsWrap.querySelectorAll("[data-retention-index]").forEach(point => {
    const selectPeriod = () => {
      selectedRetentionIndex = Number(point.dataset.retentionIndex);
      renderStats();
    };
    point.addEventListener("click", selectPeriod);
    point.addEventListener("keydown", event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      selectPeriod();
    });
  });
  els.statsWrap.querySelector("[data-service-prices-open]")?.addEventListener("click", () => {
    servicePricesOpen = true;
    renderStats();
  });
  if (servicePricesOpen) {
    const closePrices = () => { servicePricesOpen = false; renderStats(); };
    document.getElementById("servicePricesClose").addEventListener("click", closePrices);
    document.getElementById("servicePricesBackdrop").addEventListener("click", closePrices);
    const pricesForm = document.getElementById("servicePricesForm");
    let isSubmitting = false;
    pricesForm.addEventListener("submit", async event => {
      event.preventDefault();
      if (isSubmitting) return;
      const errorEl = document.getElementById("servicePricesError");
      errorEl.innerHTML = "";
      const prices = {};
      for (const input of pricesForm.querySelectorAll("[data-service-price]")) {
        const price = Number(input.value);
        if (!Number.isFinite(price) || price <= 0) {
          errorEl.innerHTML = `<div class="form-error">Completează toate prețurile cu valori valide.</div>`;
          input.focus();
          return;
        }
        prices[input.dataset.servicePrice] = price;
      }
      const submitButton = pricesForm.querySelector(".service-prices-save");
      const submitLabel = submitButton.textContent;
      isSubmitting = true;
      submitButton.disabled = true;
      submitButton.textContent = "Se salvează...";
      const saved = await saveServicePrices(prices);
      if (!saved) {
        errorEl.innerHTML = `<div class="form-error">Prețurile nu au fost salvate. Verifică internetul și încearcă din nou.</div>`;
        isSubmitting = false;
        submitButton.disabled = false;
        submitButton.textContent = submitLabel;
        return;
      }
      applyServicePrices(prices);
      servicePricesOpen = false;
      showToast("Prețuri actualizate");
      renderStats();
    });
  }
  const scrollEl = document.getElementById("weekChartScroll");
  if (scrollEl) scrollEl.scrollLeft = scrollEl.scrollWidth;
}

function renderOccupancyStats() {
  const history = occupancyHistory();
  return `<section class="occupancy-history" aria-label="Istoric lunar al gradului de ocupare">${history.map(item => {
    const percent = Math.round(item.percent);
    const countLabel = item.count === 1 ? "programare" : "programări";
    return `<article class="occupancy-history-row"><div class="occupancy-history-heading"><strong>${MONTHS_RO[item.month]} ${item.year}</strong><b>${percent}%</b></div><div class="occupancy-history-track" aria-hidden="true"><span style="width:${Math.min(100, percent)}%"></span></div><small>${item.count} ${countLabel} · capacitate ${item.capacity}</small></article>`;
  }).join("")}</section>`;
}

function renderRevenueSection() {
  const now = new Date();
  const series = revenueByMonth(6);
  const current = series[series.length - 1] || { total: 0 };
  const previous = series[series.length - 2] || { total: 0 };
  const change = previous.total > 0 ? Math.round(((current.total - previous.total) / previous.total) * 100) : null;
  const changeClass = change !== null && change < 0 ? "negative" : "positive";
  const currentYear = now.getFullYear();
  const yearlyMonths = Array.from({ length: 12 }, (_, index) => {
    const prefix = `${currentYear}-${pad(index + 1)}`;
    return { name: MONTHS_RO[index], total: appointments.filter(item => item.date.startsWith(prefix)).reduce((sum, item) => sum + (Number(item.cost) || 0), 0) };
  });
  const yearTotal = yearlyMonths.reduce((sum, item) => sum + item.total, 0);
  const closedMonths = yearlyMonths.slice(0, now.getMonth()).filter(item => item.total > 0);
  const closedMonthsTotal = closedMonths.reduce((sum, item) => sum + item.total, 0);
  const monthlyAverage = closedMonths.length ? closedMonthsTotal / closedMonths.length : 0;
  const weekSeries = revenueByWeek();
  const closedWeeks = weekSeries.filter(item => !item.isCurrent && item.appointmentCount >= 3);
  const weeklyAverage = closedWeeks.length
    ? closedWeeks.reduce((sum, item) => sum + item.total, 0) / closedWeeks.length
    : 0;

  return `<section class="stats-metric-hero"><span class="stats-period-label">${MONTHS_RO[now.getMonth()]} ${currentYear}</span><strong class="stats-primary-money">${formatStatsMoney(current.total)}</strong><small class="stats-change ${changeClass}">${change === null ? "Comparația lunară nu este disponibilă" : `${change >= 0 ? "+" : ""}${change}% față de luna trecută`}</small></section><section class="stats-panel stats-main-chart"><div class="stats-section-heading"><h3>Încasări lunare</h3><span>Ultimele 6 luni</span></div>${statsBarChart(series.map(item => ({ label: item.label, value: item.total, meta: item.appointmentCount, isCurrent: item.isCurrent })), { money: true, ariaLabel: "Încasări în ultimele 6 luni" })}</section><section class="stats-summary-strip"><div><small>Total în ${currentYear}</small><strong class="money">${formatStatsMoney(yearTotal)}</strong></div><div><small>Media lunară</small><strong>${formatStatsMoney(monthlyAverage)}</strong></div><div><small>Media săptămânală</small><strong class="accent">${formatStatsMoney(weeklyAverage)}</strong></div></section>${weekSeries.length ? `<section class="stats-panel"><div class="stats-section-heading"><h3>Încasări pe săptămâni</h3><span>${weekSeries.length} intervale</span></div><div class="stats-week-scroll" id="weekChartScroll">${statsBarChart(weekSeries.map(item => ({ label: item.label, value: item.total, meta: item.appointmentCount, isCurrent: item.isCurrent })), { money: true, compact: true, ariaLabel: "Încasări pe săptămâni" })}</div></section>` : ""}`;
}

function recurringClientsCount() {
  const today = dateFromKey(todayDateKey());
  const cutoff = new Date(today);
  cutoff.setMonth(cutoff.getMonth() - 6);
  const latestVisitCutoff = new Date(today);
  latestVisitCutoff.setDate(latestVisitCutoff.getDate() - 75);
  let count = 0;

  for (const client of clientsList()) {
    const visits = client.visits
      .filter(visit => {
        const visitDate = dateFromKey(visit.date);
        return visitDate <= today && visitDate >= cutoff;
      })
      .sort((a, b) => a.date.localeCompare(b.date));
    if (visits.length < 3) continue;

    const lastVisitDate = dateFromKey(visits[visits.length - 1].date);
    if (lastVisitDate < latestVisitCutoff) continue;

    const intervals = [];
    for (let index = 1; index < visits.length; index++) {
      intervals.push(daysBetweenDateKeys(visits[index - 1].date, visits[index].date));
    }
    intervals.sort((a, b) => a - b);
    const middle = Math.floor(intervals.length / 2);
    const medianInterval = intervals.length % 2
      ? intervals[middle]
      : (intervals[middle - 1] + intervals[middle]) / 2;
    if (medianInterval <= 70) count++;
  }

  return count;
}

function newClientsByMonth(monthsBack = 12) {
  const allClients = clientsList();
  const now = new Date();
  const series = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const prefix = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    let count = 0;
    for (const client of allClients) {
      const firstDate = client.visits.reduce((min, visit) => (visit.date < min ? visit.date : min), client.visits[0].date);
      if (firstDate.startsWith(prefix)) count++;
    }
    series.push({ label: MONTHS_RO[d.getMonth()].slice(0, 3), count, isCurrent: d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() });
  }
  return series;
}

function renderNewClientsChart() {
  const series = newClientsByMonth(6);
  return `<section class="stats-panel"><div class="stats-section-heading"><h3>Cliente noi pe luni</h3><span>Ultimele 6 luni</span></div>${statsBarChart(series.map(item => ({ label: item.label, value: item.count, isCurrent: item.isCurrent })), { ariaLabel: "Cliente noi în ultimele 6 luni" })}</section>`;
}

function renderClientStatsDisclosure(key, title, content, extraClass = "") {
  return `<details class="stats-panel stats-collapsible ${extraClass}" data-client-stats-disclosure="${key}" ${clientStatsDisclosures[key] ? "open" : ""}><summary>${escapeHtml(title)}</summary><div class="stats-disclosure-content">${content}</div></details>`;
}

function renderBookingLeadStatsCard() {
  const leadStats = bookingLeadStats();
  if (!leadStats) {
    return renderClientStatsDisclosure("lead", "Anticiparea programărilor", `<p class="stats-empty-copy">Statistica va deveni disponibilă după înregistrarea programărilor noi.</p>`, "stats-lead-panel");
  }
  const content = `<div class="stats-section-heading"><div><span>Cât de devreme se fac programările</span></div><span>${leadStats.count} eligibile</span></div><div class="stats-lead-summary"><div><small>Media</small><strong>${formatLeadDays(leadStats.average)} zile</strong></div><div><small>Mediana</small><strong>${formatLeadDays(leadStats.median)} zile</strong></div></div><div class="stats-lead-distribution" aria-label="Distribuția anticipării programărilor">${leadStats.buckets.map(bucket => `<div class="stats-lead-row"><div><span>${bucket.label}</span><b>${bucket.count}</b></div><div class="stats-lead-track"><span style="width:${bucket.count ? Math.max(4, bucket.percent) : 0}%"></span></div><small>${bucket.percent}%</small></div>`).join("")}</div>`;
  return renderClientStatsDisclosure("lead", "Anticiparea programărilor", content, "stats-lead-panel");
}

function renderClientsStatsSection() {
  const top = topClientsBySpend(5);
  const newCount = newClientsThisMonth();
  const recurringCount = recurringClientsCount();
  const retentionSeries = retentionByMonth(6);
  const defaultRetentionIndex = Math.max(0, retentionSeries.length - 1);
  const activeRetentionIndex = Number.isInteger(selectedRetentionIndex) && selectedRetentionIndex >= 0 && selectedRetentionIndex < retentionSeries.length
    ? selectedRetentionIndex
    : defaultRetentionIndex;
  const retention = retentionSeries[activeRetentionIndex];
  const totalClients = clientsList().length;
  const totalAppointments = appointments.length;
  const retentionExplanation = !retention || retention.base === 0
    ? "Nu sunt suficiente date din luna anterioară pentru a calcula retenția."
    : `${retention.value}% din ${retention.base} cliente active în luna anterioară au revenit în ${retention.month.toLowerCase()}.`;
  const retentionPeriod = retention ? `${retention.month} ${retention.year}` : "Perioadă indisponibilă";
  const topClientsContent = top.length
    ? `<ol class="stats-ranking-list">${top.map((client, index) => `<li><span class="stats-rank-number">${index + 1}</span><span><strong>${escapeHtml(client.name)}</strong><small>${client.visits.length} ${client.visits.length === 1 ? "vizită" : "vizite"}</small></span><b>${formatStatsMoney(client.total)}</b></li>`).join("")}</ol>`
    : `<p class="stats-empty-copy">Nicio clientă înregistrată încă.</p>`;

  return `<section class="stats-summary-strip two stats-client-overview"><div><small>Cliente unice</small><strong class="accent">${totalClients}</strong></div><div><small>Programări totale</small><strong>${totalAppointments}</strong></div></section><section class="stats-metric-hero retention-hero"><span class="stats-period-label">Cliente revenite · ${escapeHtml(retentionPeriod)}</span><strong class="stats-primary-count">${!retention || retention.retained === null ? "—" : retention.retained}</strong><small>${escapeHtml(retentionExplanation)}</small></section><section class="stats-panel stats-retention-panel">${retentionLineChart(retentionSeries, activeRetentionIndex)}</section><section class="stats-highlight-card stats-client-highlight"><div class="stats-highlight-item"><small>Cliente noi</small><strong>${newCount}</strong><span>în ${MONTHS_RO[new Date().getMonth()].toLowerCase()} ${new Date().getFullYear()}</span></div><div class="stats-highlight-item"><small>Cliente recurente</small><strong>${recurringCount}</strong><span>3+ vizite în 6 luni</span></div></section>${renderNewClientsChart()}${renderBookingLeadStatsCard()}${renderClientStatsDisclosure("top", "Top 5 cliente după încasări", topClientsContent)}`;
}

function renderServicesStatsSection() {
  const rebooking = averageRebookingDays();
  const services = allServicesStats();
  const sorted = [...services].sort((a, b) => b.total - a.total).slice(0, 5);
  const totalRevenue = services.reduce((sum, item) => sum + item.total, 0) || 1;
  const rebookingText = rebooking === null
    ? "Nu sunt încă suficiente cliente cu minimum 2 programări pentru a calcula media."
    : `În medie, o clientă revine la programare după aproximativ ${rebooking.avgDays} zile.`;
  const calculationText = rebooking === null
    ? "Calculul va deveni disponibil după ce există vizite consecutive."
    : `Calculat din ${rebooking.gapCount} intervale între vizite consecutive, la clientele cu minimum 2 programări.`;

  return `<section class="stats-services-toolbar"><span>Servicii după venit</span><button type="button" class="service-prices-open" data-service-prices-open aria-label="Modifică prețurile serviciilor"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.86 2.86-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1.4 1.5v.1H9.5v-.1A1.7 1.7 0 0 0 8 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06-2.86-2.86.06-.06A1.7 1.7 0 0 0 3.6 15a1.7 1.7 0 0 0-1.5-1.4H2V9.5h.1A1.7 1.7 0 0 0 3.6 8a1.7 1.7 0 0 0-.34-1.88l-.06-.06L6.06 3.2l.06.06A1.7 1.7 0 0 0 8 3.6a1.7 1.7 0 0 0 1.5-1.4V2h4.1v.2A1.7 1.7 0 0 0 15 3.6a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.86 2.86-.06.06A1.7 1.7 0 0 0 19.4 8a1.7 1.7 0 0 0 1.5 1.5h.1v4.1h-.1a1.7 1.7 0 0 0-1.5 1.4Z"/></svg></button></section><section class="stats-panel services-panel">${sorted.length ? `<ol class="stats-services-list">${sorted.map((service, index) => {
    const percent = Math.round((service.total / totalRevenue) * 100);
    return `<li><span class="stats-rank-number">${index + 1}</span><div class="stats-service-main"><div><strong>${escapeHtml(service.name)}</strong><b>${formatStatsMoney(service.total)}</b></div><div class="stats-service-meta"><span>${service.count} ${service.count === 1 ? "rezervare" : "rezervări"}</span><span>${percent}% din venit</span></div><div class="stats-service-track"><span style="width:${Math.max(2, percent)}%"></span></div></div></li>`;
  }).join("")}</ol>` : `<p class="stats-empty-copy">Nicio programare înregistrată încă.</p>`}</section><section class="stats-rebooking-card"><div><small>Durată medie între programări</small><strong>${rebooking === null ? "—" : `${rebooking.avgDays} zile`}</strong><p>${escapeHtml(rebookingText)}</p></div><span class="stats-rebooking-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2v3M17 2v3M3.5 9h17M5.5 4h13a2 2 0 0 1 2 2v13.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/></svg></span></section><div class="stats-calculation-note"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg><span>${escapeHtml(calculationText)}</span></div>`;
}

function expenseFormHtml(todayStr) {
  return `<div class="expense-modal" role="dialog" aria-modal="true" aria-labelledby="expenseFormTitle"><div class="expense-backdrop" id="expenseBackdrop" aria-hidden="true"></div><form id="expForm" class="expense-sheet"><div class="sheet-handle" aria-hidden="true"></div><header class="expense-sheet-header"><div><span>Cheltuială nouă</span><h2 id="expenseFormTitle">Adaugă cheltuială</h2><p>Înregistrează un cost al salonului</p></div><button type="button" class="sheet-close" id="expFormClose" aria-label="Închide formularul"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header><div class="expense-sheet-body"><label class="expense-field"><span>Articol / descriere</span><input type="text" id="exp_item" placeholder="ex: Gel UV, pensule, folie..." autocomplete="off" required></label><div class="expense-form-row"><label class="expense-field money"><span>Sumă (lei)</span><input type="number" id="exp_amount" min="0.01" step="0.01" placeholder="ex: 85" required></label><label class="expense-field"><span>Data</span><input type="date" id="exp_date" value="${todayStr}" required></label></div><div id="exp_error" aria-live="polite"></div></div><footer class="expense-sheet-footer"><button type="submit" class="expense-submit-btn">Adaugă cheltuiala</button></footer></form></div>`;
}

function renderExpenses() {
  if (!els.expensesWrap) return;
  const prefix = `${expYear}-${pad(expMonth + 1)}`;
  const monthItems = expenses.filter(expense => expense.date.startsWith(prefix)).sort((a, b) => b.date.localeCompare(a.date));
  const totalExpenses = monthItems.reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0);
  const totalRevenue = appointments.filter(appointment => appointment.date.startsWith(prefix)).reduce((sum, appointment) => sum + (Number(appointment.cost) || 0), 0);
  const profit = totalRevenue - totalExpenses;
  const profitClass = profit >= 0 ? "profit-positive" : "profit-negative";
  const profitSign = profit > 0 ? "+" : "";
  const yearPrefix = `${expYear}-`;
  const yearExpenses = expenses.filter(expense => expense.date.startsWith(yearPrefix)).reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0);
  const yearRevenue = appointments.filter(appointment => appointment.date.startsWith(yearPrefix)).reduce((sum, appointment) => sum + (Number(appointment.cost) || 0), 0);
  const yearProfit = yearRevenue - yearExpenses;
  const yearProfitClass = yearProfit >= 0 ? "profit-positive" : "profit-negative";
  const yearProfitSign = yearProfit > 0 ? "+" : "";
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  // Monthly net average: only months with at least MIN_MONTH_REVENUE_FOR_AVG lei revenue count,
  // and each counted month contributes its own net profit (revenue - expenses of that month).
  const MIN_MONTH_REVENUE_FOR_AVG = 2000;
  const yearRevenueByMonth = new Map();
  appointments
    .filter(appointment => appointment.date && appointment.date.startsWith(yearPrefix))
    .forEach(appointment => {
      const month = appointment.date.slice(5, 7);
      yearRevenueByMonth.set(month, (yearRevenueByMonth.get(month) || 0) + (Number(appointment.cost) || 0));
    });
  const yearExpensesByMonth = new Map();
  expenses
    .filter(expense => expense.date && expense.date.startsWith(yearPrefix))
    .forEach(expense => {
      const month = expense.date.slice(5, 7);
      yearExpensesByMonth.set(month, (yearExpensesByMonth.get(month) || 0) + (Number(expense.amount) || 0));
    });
  const qualifyingMonths = [...yearRevenueByMonth.entries()].filter(([, revenue]) => revenue >= MIN_MONTH_REVENUE_FOR_AVG);
  const yearMonthsCount = qualifyingMonths.length;
  const qualifyingProfit = qualifyingMonths.reduce((sum, [month, revenue]) => sum + revenue - (yearExpensesByMonth.get(month) || 0), 0);
  const yearMonthlyAvg = yearMonthsCount > 0 ? qualifyingProfit / yearMonthsCount : 0;
  const yearMonthlyAvgClass = yearMonthsCount === 0 ? "" : (yearMonthlyAvg >= 0 ? "profit-positive" : "profit-negative");
  const yearMonthlyAvgSign = yearMonthlyAvg > 0 ? "+" : "";
  const yearMonthlyAvgText = yearMonthsCount === 0 ? "—" : `${yearMonthlyAvgSign}${formatStatsMoney(yearMonthlyAvg)}`;
  const formatExpenseRatio = ratio => `${ratio.toLocaleString("ro-RO", { maximumFractionDigits: 1 })}%`;
  const expenseRatioBarWidth = ratio => ratio === null ? 0 : Math.min(100, Math.max(0, ratio));
  const expenseRatioBarHtml = (ratio, modifier, label) => {
    const width = expenseRatioBarWidth(ratio);
    return `<div class="expenses-meter-bar ${modifier}" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(width)}"><span style="width: ${width}%"></span></div>`;
  };
  // Monthly ratio: month expenses / month revenue (null when there is no revenue).
  const monthExpenseRatio = totalRevenue > 0 ? (totalExpenses / totalRevenue) * 100 : null;
  const monthExpenseRatioText = monthExpenseRatio === null ? "—" : formatExpenseRatio(monthExpenseRatio);
  // Annual ratio: computed only from yearly totals, independent of the monthly ratio.
  const yearExpenseRatio = yearRevenue > 0 ? (yearExpenses / yearRevenue) * 100 : null;
  const yearExpenseRatioText = yearExpenseRatio === null ? "—" : formatExpenseRatio(yearExpenseRatio);
  const yearExpenseRatioNote = yearExpenseRatio === null
    ? "Nu există încasări în acest an."
    : `Aproximativ ${Math.round(yearExpenseRatio)} lei din fiecare 100 lei încasați.`;

  const monthCardHtml = `<section class="expenses-month-card" aria-label="Rezumat lunar"><span class="expenses-card-label">Profit net · ${MONTHS_RO[expMonth]}</span><strong class="expenses-month-profit ${profitClass}">${profitSign}${formatStatsMoney(profit)}</strong><div class="expenses-month-split"><div><small>Încasări</small><strong class="profit-positive">${formatStatsMoney(totalRevenue)}</strong></div><div><small>Cheltuieli</small><strong class="profit-negative">${formatStatsMoney(totalExpenses)}</strong></div><div><small>Procent cheltuieli</small><strong class="profit-negative">${monthExpenseRatioText}</strong></div></div></section>`;
  const yearCardHtml = `<section class="expenses-year-card" aria-label="Rezumat anual"><div class="expenses-year-heading"><h3>Rezumat ${expYear}</h3></div><div class="expenses-year-grid"><div><small>Profit total</small><strong class="${yearProfitClass}">${yearProfitSign}${formatStatsMoney(yearProfit)}</strong></div><div><small>Cheltuieli totale</small><strong class="profit-negative">${formatStatsMoney(yearExpenses)}</strong></div><div><small>Media lunară netă</small><strong class="${yearMonthlyAvgClass}">${yearMonthlyAvgText}</strong></div></div><div class="expenses-meter"><div class="expenses-meter-head"><small>Din încasări, cheltuieli</small><strong>${yearExpenseRatioText}</strong></div>${expenseRatioBarHtml(yearExpenseRatio, "is-income", "Procent din încasările anuale cheltuit")}<p class="expenses-meter-note">${yearExpenseRatioNote}</p></div></section>`;

  const listHtml = monthItems.length === 0
    ? `<div class="expenses-empty">${EMPTY_ICON}<h3>Nicio cheltuială</h3><p>Nu există cheltuieli în ${MONTHS_RO[expMonth].toLowerCase()} ${expYear}.</p></div>`
    : `<ol class="expenses-list">${monthItems.map(expense => `<li class="expense-list-item swipe-item"><div class="swipe-content expense-swipe-content"><span class="expense-list-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 7.5V5.8a2 2 0 0 0-2-2h-13a3 3 0 0 0 0 6h15v10.4h-15a3 3 0 0 1-3-3V6.8M16.5 14.8h.01"/></svg></span><span class="expense-list-copy"><strong>${escapeHtml(expense.item)}</strong><small>${escapeHtml(clientDateLabel(expense.date))}</small></span><b>-${formatStatsMoney(expense.amount)}</b></div><div class="swipe-actions"><button class="icon-btn danger" type="button" data-delexp="${expense.id}" aria-label="Șterge cheltuiala"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg></button></div></li>`).join("")}</ol>`;

  els.expensesWrap.innerHTML = `<div class="expenses-sticky-header"><div class="section-page-header"><div><span>Salon acasă</span><h2>Cheltuieli</h2></div><div class="section-page-icon expense"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 7.5V5.8a2 2 0 0 0-2-2h-13a3 3 0 0 0 0 6h15v10.4h-15a3 3 0 0 1-3-3V6.8M16.5 14.8h.01"/></svg></div></div><div class="expenses-month-nav"><button type="button" id="expPrevMonth" aria-label="Luna anterioară"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button><strong>${MONTHS_RO[expMonth]} ${expYear}</strong><button type="button" id="expNextMonth" aria-label="Luna următoare"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button></div></div><div class="expenses-page-content">${monthCardHtml}${yearCardHtml}<section class="expenses-list-panel"><div class="expenses-section-heading"><div><h3>Cheltuieli recente</h3><span>${monthItems.length} ${monthItems.length === 1 ? "înregistrare" : "înregistrări"}</span></div><button type="button" id="expFormOpenBtn" aria-label="Adaugă cheltuială"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div>${listHtml}</section></div>${expFormOpen ? expenseFormHtml(todayStr) : ""}`;

  document.getElementById("expPrevMonth").addEventListener("click", () => {
    if (expMonth === 0) { expMonth = 11; expYear -= 1; }
    else expMonth -= 1;
    renderExpenses();
  });
  document.getElementById("expNextMonth").addEventListener("click", () => {
    if (expMonth === 11) { expMonth = 0; expYear += 1; }
    else expMonth += 1;
    renderExpenses();
  });
    document.getElementById("expFormOpenBtn").addEventListener("click", () => {
      expFormOpen = true;
      renderExpenses();
    });

  if (expFormOpen) {
    const closeExpenseForm = () => { expFormOpen = false; renderExpenses(); };
    document.getElementById("expFormClose").addEventListener("click", closeExpenseForm);
    document.getElementById("expenseBackdrop").addEventListener("click", closeExpenseForm);
    const expenseForm = document.getElementById("expForm");
    let isSubmitting = false;
    expenseForm.addEventListener("submit", async event => {
      event.preventDefault();
      if (isSubmitting) return;
      const item = document.getElementById("exp_item").value.trim();
      const amount = Number(document.getElementById("exp_amount").value);
      const date = document.getElementById("exp_date").value;
      const errorEl = document.getElementById("exp_error");
      errorEl.innerHTML = "";
      if (!item) { errorEl.innerHTML = `<div class="form-error">Adaugă descrierea articolului.</div>`; return; }
      if (!amount || amount <= 0) { errorEl.innerHTML = `<div class="form-error">Adaugă o sumă validă.</div>`; return; }
      if (!date) { errorEl.innerHTML = `<div class="form-error">Selectează data.</div>`; return; }
      const submitButton = expenseForm.querySelector(".expense-submit-btn");
      const submitLabel = submitButton.textContent;
      isSubmitting = true;
      submitButton.disabled = true;
      submitButton.textContent = "Se salvează...";
      const saved = await saveExpense({ item, amount, date });
      if (!saved) {
        errorEl.innerHTML = `<div class="form-error">Cheltuiala nu a fost salvată. Verifică internetul și încearcă din nou.</div>`;
        isSubmitting = false;
        submitButton.disabled = false;
        submitButton.textContent = submitLabel;
        return;
      }
      expFormOpen = false;
      showToast("✓ Cheltuială adăugată");
      renderExpenses();
    });
  }

  els.expensesWrap.querySelectorAll("[data-delexp]").forEach(button => {
    button.addEventListener("click", () => showConfirmExpense(button.dataset.delexp));
  });
  setupSwipeActions(els.expensesWrap);
}

function showConfirmExpense(id) {
  const overlay = document.getElementById("confirmOverlay");
  document.querySelector(".confirm-title").textContent = "Ştergi cheltuiala?";
  overlay.style.display = "flex";
  document.getElementById("confirmOk").onclick = async () => { overlay.style.display = "none"; document.querySelector(".confirm-title").textContent = "Ştergi programarea?"; await removeExpense(id); };
  document.getElementById("confirmCancel").onclick = () => { overlay.style.display = "none"; document.querySelector(".confirm-title").textContent = "Ştergi programarea?"; };
  overlay.onclick = (e) => { if (e.target === overlay) { overlay.style.display = "none"; document.querySelector(".confirm-title").textContent = "Ştergi programarea?"; } };
}

document.addEventListener("click", (e) => {
  const list = document.getElementById("clientSuggestions");
  const input = document.getElementById("f_client");
  if (list && input && e.target !== input && !list.contains(e.target)) { list.style.display = 'none'; }
});
document.getElementById("prevMonth").addEventListener("click", () => { if (month === 0) { month = 11; year -= 1; } else month -= 1; renderAll(); });
document.getElementById("nextMonth").addEventListener("click", () => { if (month === 11) { month = 0; year += 1; } else month += 1; renderAll(); });
els.showToday.addEventListener("click", () => { agendaDate = todayDateKey(); selectedDate = agendaDate; editingId = null; editingSurface = null; setCalendarMode("today"); });
els.showCalendar.addEventListener("click", () => { const date = dateFromKey(agendaDate); year = date.getFullYear(); month = date.getMonth(); selectedDate = agendaDate; editingId = null; editingSurface = null; setCalendarMode("calendar"); });
document.getElementById("clientSearch").addEventListener("input", (e) => { clientSearchQuery = e.target.value; renderClients(); });
els.tabCalendar.addEventListener("click", () => activateView("calendar"));
els.tabClients.addEventListener("click", () => activateView("clients"));
els.tabStats.addEventListener("click", () => activateView("stats"));
els.tabExpenses.addEventListener("click", () => activateView("expenses"));
els.occupancyKpi.addEventListener("click", () => { statsSubTab = "occupancy"; activateView("stats"); renderStats(); });
if (els.navAddBtn) els.navAddBtn.addEventListener("click", quickAddAppointment);

function showConfirm(id) {
  const overlay = document.getElementById("confirmOverlay");
  overlay.style.display = "flex";
  document.getElementById("confirmOk").onclick = async () => { overlay.style.display = "none"; await removeAppointment(id); };
  document.getElementById("confirmCancel").onclick = () => { overlay.style.display = "none"; };
  overlay.onclick = (e) => { if (e.target === overlay) overlay.style.display = "none"; };
}

let toastTimer = null;
function showToast(msg) {
  const toast = document.getElementById("successToast");
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2500);
}

function setupSwipeActions(root = document) {
  const rows = root.querySelectorAll(".swipe-item");

  rows.forEach(row => {
    if (row.dataset.swipeReady === "1") return;
    row.dataset.swipeReady = "1";

    let startX = 0;
    let startY = 0;

    row.addEventListener("touchstart", (e) => {
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
    }, { passive: true });

    row.addEventListener("touchend", (e) => {
      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;

      document.querySelectorAll(".swipe-item.open").forEach(item => {
        if (item !== row) item.classList.remove("open");
      });

      if (dx < 0) row.classList.add("open");
      else row.classList.remove("open");
    }, { passive: true });
  });
}


renderAll();