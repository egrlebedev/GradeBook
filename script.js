"use strict";

const STORAGE_KEY = "gradebook.data.v1";
const app = document.querySelector("#app");
const subjectDialog = document.querySelector("#subject-dialog");
const subjectForm = document.querySelector("#subject-form");
const subjectNameInput = document.querySelector("#subject-name");
const subjectError = document.querySelector("#subject-error");
const subjectDialogTitle = document.querySelector("#subject-dialog-title");
const gradesDialog = document.querySelector("#grades-dialog");
const gradesForm = document.querySelector("#grades-form");
const gradesInput = document.querySelector("#grades-input");
const gradesError = document.querySelector("#grades-error");
const toast = document.querySelector("#toast");

let editingSubjectId = null;
let activeSubjectId = null;
let toastTimer = null;
let storageHealthy = true;

function emptyData() { return { version: 1, subjects: [] }; }

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyData();
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.subjects)) throw new Error("Неподдерживаемый формат данных.");
    const subjects = parsed.subjects.map((subject) => {
      if (!subject || typeof subject.id !== "string" || typeof subject.name !== "string" || !Array.isArray(subject.grades)) {
        throw new Error("Некорректная запись предмета.");
      }
      const grades = subject.grades.map((grade) => {
        if (!grade || typeof grade.id !== "string" || !Number.isInteger(grade.value) || grade.value < 1 || grade.value > 5) {
          throw new Error("Некорректная запись оценки.");
        }
        return { id: grade.id, value: grade.value, createdAt: Number(grade.createdAt) || Date.now() };
      });
      return { id: subject.id, name: subject.name.trim(), grades };
    });
    return { version: 1, subjects };
  } catch (error) {
    storageHealthy = false;
    console.error("Не удалось прочитать данные GradeBook:", error);
    return emptyData();
  }
}

let data = loadData();

function notify(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3000);
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function average(grades) {
  if (!grades.length) return null;
  return grades.reduce((sum, grade) => sum + grade.value, 0) / grades.length;
}

function formatAverage(value) {
  return value === null ? "—" : new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);
}

function allGrades() { return data.subjects.flatMap((subject) => subject.grades); }
function totalAverage() { return average(allGrades()); }
function findSubject(id) { return data.subjects.find((subject) => subject.id === id); }

function persist(nextData) {
  if (!storageHealthy) {
    notify("Данные не сохранены: хранилище содержит ошибку. Текущая запись защищена.");
    return false;
  }
  try {
    const serialized = JSON.stringify(nextData);
    localStorage.setItem(STORAGE_KEY, serialized);
    if (localStorage.getItem(STORAGE_KEY) !== serialized) throw new Error("Проверка сохранённых данных не прошла.");
    data = nextData;
    return true;
  } catch (error) {
    console.error("Не удалось сохранить данные GradeBook:", error);
    notify("Не удалось сохранить изменения. Проверь свободное место на устройстве.");
    return false;
  }
}

function renderHome() {
  activeSubjectId = null;
  const gradesCount = allGrades().length;
  const total = totalAverage();
  const subjectsMarkup = data.subjects.map((subject) => {
    const count = subject.grades.length;
    const initial = escapeHTML(subject.name.trim().charAt(0).toLocaleUpperCase("ru-RU") || "•");
    return `<article class="subject-card">
      <a class="subject-main" href="#subject/${encodeURIComponent(subject.id)}" data-open-subject="${escapeHTML(subject.id)}" aria-label="Открыть предмет ${escapeHTML(subject.name)}">
        <span class="subject-dot" aria-hidden="true">${initial}</span>
        <span class="subject-copy"><span class="subject-name">${escapeHTML(subject.name)}</span><span class="subject-meta">${count} ${countWord(count)}</span></span>
        <span class="subject-average">${formatAverage(average(subject.grades))}</span>
      </a>
      <span class="subject-actions">
        <button class="icon-button" type="button" data-action="rename-subject" data-id="${escapeHTML(subject.id)}" aria-label="Переименовать ${escapeHTML(subject.name)}" title="Переименовать">✎</button>
        <button class="icon-button danger" type="button" data-action="delete-subject" data-id="${escapeHTML(subject.id)}" aria-label="Удалить ${escapeHTML(subject.name)}" title="Удалить">⌫</button>
      </span>
    </article>`;
  }).join("");

  app.innerHTML = `<section class="summary-card" aria-label="Общий средний балл">
    <div><p class="section-label">Общий средний балл</p><p class="summary-hint">${data.subjects.length} ${subjectWord(data.subjects.length)} · ${gradesCount} ${gradeWord(gradesCount)}</p></div>
    <div class="summary-value">${formatAverage(total)}</div>
  </section>
  <section class="subjects-section" aria-labelledby="subjects-title">
    <div class="section-heading"><div><p class="eyebrow">ТВОЯ УЧЁБА</p><h2 id="subjects-title">Предметы</h2></div><button class="add-button" type="button" data-action="add-subject" aria-label="Добавить предмет" title="Добавить предмет"><span aria-hidden="true">+</span></button></div>
    ${subjectsMarkup ? `<div class="subject-list">${subjectsMarkup}</div>` : `<div class="empty-state"><div class="empty-icon" aria-hidden="true">＋</div><h3>Пока нет предметов</h3><p>Добавь первый предмет, чтобы вести оценки и следить за средним баллом.</p><button class="primary-button" type="button" data-action="add-subject">Добавить предмет</button></div>`}
  </section>`;
}

function renderSubject(id) {
  const subject = findSubject(id);
  if (!subject) { location.hash = ""; renderHome(); return; }
  activeSubjectId = id;
  const count = subject.grades.length;
  const gradesMarkup = [...subject.grades].reverse().map((grade, index) => `<div class="grade-item">
    <div class="grade-left"><span class="grade-badge">${grade.value}</span><span class="grade-number">Оценка ${count - index}</span></div>
    <button class="icon-button danger" type="button" data-action="delete-grade" data-id="${escapeHTML(grade.id)}" aria-label="Удалить оценку ${grade.value}" title="Удалить оценку">⌫</button>
  </div>`).join("");

  app.innerHTML = `<button class="back-button" type="button" data-action="go-home"><span aria-hidden="true">‹</span> Все предметы</button>
    <section class="detail-title"><p class="eyebrow">ПРЕДМЕТ</p><h2>${escapeHTML(subject.name)}</h2></section>
    <section class="detail-summary" aria-label="Сводка по предмету">
      <div class="stat-card"><div class="stat-label">Средний балл</div><div class="stat-value blue">${formatAverage(average(subject.grades))}</div></div>
      <div class="stat-card"><div class="stat-label">Количество оценок</div><div class="stat-value">${count}</div></div>
    </section>
    <div class="grade-heading"><h3>Оценки</h3><span class="subject-meta">${count} ${gradeWord(count)}</span></div>
    <section class="grades-card" aria-label="Оценки по предмету">${gradesMarkup || `<div class="grade-empty">Здесь появятся оценки. Их можно добавить по одной или списком.</div>`}</section>
    <div class="grade-actions"><button class="primary-button" type="button" data-action="add-grades">＋ Добавить оценки</button><button class="secondary-button" type="button" data-action="rename-subject" data-id="${escapeHTML(subject.id)}">Переименовать</button></div>`;
}

function countWord(count) {
  const mod100 = count % 100;
  if (mod100 >= 11 && mod100 <= 14) return "оценок";
  const mod10 = count % 10;
  if (mod10 === 1) return "оценка";
  if (mod10 >= 2 && mod10 <= 4) return "оценки";
  return "оценок";
}
function gradeWord(count) { return countWord(count); }
function subjectWord(count) {
  const mod100 = count % 100;
  if (mod100 >= 11 && mod100 <= 14) return "предметов";
  const mod10 = count % 10;
  if (mod10 === 1) return "предмет";
  if (mod10 >= 2 && mod10 <= 4) return "предмета";
  return "предметов";
}

function renderRoute() {
  const match = location.hash.match(/^#subject\/(.+)$/);
  if (match) renderSubject(decodeURIComponent(match[1]));
  else renderHome();
}

function openSubjectDialog(subject = null) {
  editingSubjectId = subject?.id || null;
  subjectDialogTitle.textContent = subject ? "Переименовать предмет" : "Новый предмет";
  subjectNameInput.value = subject?.name || "";
  subjectError.textContent = "";
  subjectDialog.showModal();
  requestAnimationFrame(() => subjectNameInput.focus());
}

function openGradesDialog() {
  gradesInput.value = "";
  gradesError.textContent = "";
  gradesDialog.showModal();
  requestAnimationFrame(() => gradesInput.focus());
}

app.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  const subject = button.dataset.id ? findSubject(button.dataset.id) : null;
  if (action === "add-subject") openSubjectDialog();
  if (action === "rename-subject" && subject) openSubjectDialog(subject);
  if (action === "delete-subject" && subject && confirm(`Удалить предмет «${subject.name}» и все его оценки?`)) {
    const next = { ...data, subjects: data.subjects.filter((item) => item.id !== subject.id) };
    if (persist(next)) { if (activeSubjectId === subject.id) location.hash = ""; else renderRoute(); }
  }
  if (action === "go-home") location.hash = "";
  if (action === "add-grades") openGradesDialog();
  if (action === "delete-grade" && activeSubjectId) {
    const current = findSubject(activeSubjectId);
    if (!current) return;
    const grades = current.grades.filter((grade) => grade.id !== button.dataset.id);
    const next = { ...data, subjects: data.subjects.map((item) => item.id === current.id ? { ...item, grades } : item) };
    if (persist(next)) renderRoute();
  }
});

subjectForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (event.submitter?.value !== "save") { subjectDialog.close(); return; }
  const name = subjectNameInput.value.trim();
  if (!name) { subjectError.textContent = "Введи название предмета."; subjectNameInput.focus(); return; }
  if (name.length > 60) { subjectError.textContent = "Название должно быть не длиннее 60 символов."; return; }
  if (data.subjects.some((subject) => subject.name.toLocaleLowerCase("ru-RU") === name.toLocaleLowerCase("ru-RU") && subject.id !== editingSubjectId)) {
    subjectError.textContent = "Такой предмет уже есть."; subjectNameInput.focus(); return;
  }
  let next;
  if (editingSubjectId) {
    next = { ...data, subjects: data.subjects.map((subject) => subject.id === editingSubjectId ? { ...subject, name } : subject) };
  } else {
    next = { ...data, subjects: [...data.subjects, { id: makeId(), name, grades: [] }] };
  }
  if (persist(next)) { subjectDialog.close(); renderRoute(); }
});

gradesForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (event.submitter?.value !== "save") { gradesDialog.close(); return; }
  const tokens = gradesInput.value.trim().split(/[\s,;]+/).filter(Boolean);
  if (!tokens.length) { gradesError.textContent = "Введи хотя бы одну оценку."; gradesInput.focus(); return; }
  if (tokens.length > 100) { gradesError.textContent = "За один раз можно добавить не больше 100 оценок."; return; }
  if (tokens.some((token) => !/^[1-5]$/.test(token))) {
    gradesError.textContent = "Используй только целые оценки от 1 до 5, разделяя их пробелами или запятыми.";
    gradesInput.focus(); return;
  }
  const subject = findSubject(activeSubjectId);
  if (!subject) { gradesDialog.close(); renderRoute(); return; }
  const additions = tokens.map((token) => ({ id: makeId(), value: Number(token), createdAt: Date.now() }));
  const next = { ...data, subjects: data.subjects.map((item) => item.id === subject.id ? { ...item, grades: [...item.grades, ...additions] } : item) };
  if (persist(next)) { gradesDialog.close(); renderRoute(); }
});

window.addEventListener("hashchange", renderRoute);
window.addEventListener("storage", (event) => {
  if (event.key === STORAGE_KEY && event.newValue) {
    try {
      const incoming = JSON.parse(event.newValue);
      if (incoming?.version === 1 && Array.isArray(incoming.subjects)) { data = loadData(); renderRoute(); }
    } catch (error) { console.error("Не удалось обновить GradeBook из другой вкладки:", error); }
  }
});

renderRoute();
if (!storageHealthy) notify("Не удалось прочитать сохранённые данные. Они не будут перезаписаны.");

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => {
      console.error("Не удалось подключить офлайн-режим:", error);
    });
  });
}
