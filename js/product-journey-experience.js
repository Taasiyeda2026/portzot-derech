/* Visual state only; does not read/write any stored drafts.
   Group data remains owned by the connected questionnaire script. */
(function () {
  "use strict";
  if (!document.body.classList.contains("prd-card-page")) return;
  const tabs = Array.from(document.querySelectorAll(".step-tab"));
  const sections = Array.from(document.querySelectorAll("#product-form .step"));
  const meter = document.getElementById("journey-meter");
  const fill = document.getElementById("journey-meter-fill");
  const count = document.getElementById("journey-meter-count");
  const progress = document.getElementById("journey-meter-track");
  if (!meter || !fill || !count || !progress || tabs.length !== 6 || sections.length !== 6) return;
  const ar = document.documentElement.lang === "ar";
  const necessary = [
    ["product_name", "problem", "audience", "solution"],
    ["product_type"],
    ["essential_1", "essential_2", "essential_3"],
    ["flow_1", "flow_2", "flow_3", "flow_4", "friction_fix"],
    ["input_data", "processing", "output_data"],
    ["check_problem", "check_features", "check_flow", "check_tech"]
  ];
  function filled(id) {
    const el = document.getElementById(id) ||
      document.querySelector('#product-form input[name="' + id + '"]:checked');
    if (!el) return false;
    if (el.type === "radio") {
      return !!document.querySelector('#product-form input[name="' + id + '"]:checked');
    }
    if (el.type === "checkbox") return el.checked;
    return !!String(el.value || "").trim();
  }
  function started(section) {
    return Array.from(section.querySelectorAll("[data-save]")).some(el => {
      if (el.type === "checkbox" || el.type === "radio") return el.checked;
      return !!String(el.value || "").trim();
    });
  }
  function refresh() {
    let finished = 0;
    sections.forEach((section, i) => {
      const complete = necessary[i].every(filled);
      const begun = started(section);
      let label = tabs[i].querySelector('.step-status');
      if (!label) {
        label = document.createElement('span');
        label.className = 'step-status';
        tabs[i].append(label);
      }
      const answered = necessary[i].filter(filled).length;
      label.textContent = (complete ? (ar ? 'مكتمل' : 'הושלם') : begun
        ? (ar ? 'قيد العمل' : 'בתהליך') : (ar ? 'لم يبدأ' : 'טרם התחיל'))
        + ' · ' + answered + '/' + necessary[i].length;
      tabs[i].dataset.complete = String(complete);
      tabs[i].dataset.started = String(begun);
      if (complete) finished += 1;
    });
    const ratio = Math.round(finished / 6 * 100);
    fill.style.width = ratio + "%";
    progress.setAttribute("aria-valuenow", String(finished));
    progress.setAttribute("aria-valuetext", ar ?
      "اكتملت " + finished + " من 6 مراحل" : "הושלמו " + finished + " מתוך 6 שלבים");
    count.textContent = ar ? "اكتملت " + finished + " من 6" : "הושלמו " + finished + " מתוך 6";
    document.dispatchEvent(new Event('product-card-progress'));
  }
  document.getElementById("product-form").addEventListener("input", refresh);
  document.getElementById("product-form").addEventListener("change", refresh);
  document.addEventListener("product-card-restored", refresh);
  window.updateProductJourney = refresh;
  refresh();
})();