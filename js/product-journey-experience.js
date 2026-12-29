/* Visual state only; does not read/write any stored drafts.
   Group data remains owned by the connected questionnaire script. */
(function () {
  "use strict";
  if (!document.body.classList.contains("prd-card-page")) return;
  const form = document.getElementById("product-form");
  const meter = document.getElementById("journey-meter");
  const fill = document.getElementById("journey-meter-fill");
  const count = document.getElementById("journey-meter-count");
  const progress = document.getElementById("journey-meter-track");
  if (!form || !meter || !fill || !count || !progress) return;
  const ar = document.documentElement.lang === "ar";

  function tabs() {
    return Array.from(document.querySelectorAll(".step-tab[data-stage-id]"));
  }
  function sections() {
    return Array.from(form.querySelectorAll(".step[data-stage-id]"));
  }
  function filled(id) {
    const marked = form.querySelector('[data-question-id="' + id + '"]');
    const el = marked || document.getElementById(id) ||
      form.querySelector('input[name="' + id + '"]:checked');
    const guided = [...form.querySelectorAll('[data-choice-for="' + id + '"]')];
    if (guided.length && !id.startsWith('essential_')) {
      if (guided.some(option => (option.tagName === 'SELECT' ? option.value : option.checked) && option.value !== 'other')) return true;
    }
    if (!el) return false;
    if (el.type === "radio") {
      return !!form.querySelector('[data-question-id="' + id + '"]:checked, input[name="' + id + '"]:checked');
    }
    if (el.type === "checkbox") return el.checked;
    return !!String(el.value || "").trim();
  }
  function started(section) {
    return Array.from(section.querySelectorAll("[data-save], [data-choice-for]")).some(el => {
      if (el.type === "checkbox" || el.type === "radio") return el.checked;
      return !!String(el.value || "").trim();
    });
  }
  function requiredIds(section) {
    const marked = Array.from(section.querySelectorAll("[data-required]")).map(el => el.dataset.questionId || el.name || el.id);
    const ids = marked.length ? marked : Array.from(section.querySelectorAll("[data-save]")).map(el => el.dataset.questionId || el.name || el.id);
    return [...new Set(ids)];
  }
  function refresh() {
    const stageTabs = tabs();
    const stageSections = sections();
    if (!stageTabs.length || !stageSections.length) return;
    const future = stageTabs.find(tab => tab.disabled);
    if (future) {
      let label = future.querySelector('.step-status');
      if (!label) { label = document.createElement('span'); label.className = 'step-status'; future.append(label); }
      label.textContent = ar ? 'لاحقًا' : 'בהמשך';
      future.dataset.status = 'not_started';
      future.dataset.complete = 'false';
    }
    let finished = 0;
    let underway = 0;
    stageSections.forEach(section => {
      const tab = stageTabs.find(item => item.dataset.stageId === section.dataset.stageId);
      if (!tab) return;
      const required = requiredIds(section);
      const complete = required.length > 0 && required.every(filled);
      const begun = started(section);
      let label = tab.querySelector(".step-status");
      if (!label) {
        label = document.createElement("span");
        label.className = "step-status";
        tab.append(label);
      }
      const answered = required.filter(filled).length;
      const status = complete ? "completed" : begun ? "in_progress" : "not_started";
      label.textContent = (status === "completed" ? (ar ? "مكتمل" : "הושלם")
        : status === "in_progress" ? (ar ? "قيد العمل" : "בתהליך")
          : (ar ? "لم يبدأ" : "טרם התחיל"))
        + " · " + answered + "/" + required.length;
      tab.dataset.status = status;
      tab.dataset.complete = String(complete);
      tab.dataset.started = String(begun);
      if (complete) finished += 1;
      else if (begun) underway += 1;
    });
    const total = stageTabs.length;
    const waiting = total - finished - underway;
    fill.style.width = Math.round(finished / total * 100) + "%";
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", String(total));
    progress.setAttribute("aria-valuenow", String(finished));
    progress.setAttribute("aria-valuetext", ar
      ? finished + " مكتملة · " + underway + " قيد العمل · " + waiting + " لم تبدأ"
      : finished + " הושלמו · " + underway + " בתהליך · " + waiting + " טרם החלו");
    count.textContent = ar ? finished + " من " + total : finished + " מתוך " + total;
    document.dispatchEvent(new Event("product-card-progress"));
  }
  form.addEventListener("input", refresh);
  form.addEventListener("change", refresh);
  document.addEventListener("product-card-restored", refresh);
  window.updateProductJourney = refresh;
  refresh();
})();
