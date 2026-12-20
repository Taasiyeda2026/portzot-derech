import { interfaceText, questionText } from './lesson-six-ar.js';

const dictionary = { ...interfaceText, ...questionText };
const shape = '(משולש|מעוין|עיגול|ריבוע)';
const rules = [
  [/^שאלה (\d+) מתוך (\d+)$/, ([, n, total]) => `السؤال ${n} من ${total}`],
  [/^(\d+) שאלות$/, ([, n]) => `عدد الأسئلة: ${n}`],
  [/^(\d+) משתתפות בחדר$/, ([, n]) => Number(n) === 1 ? dictionary['משתתפת אחת בחדר'] : `عدد المشاركات في الغرفة: ${n}`],
  [/^(\d+) משתתפות$/, ([, n]) => `عدد المشاركات: ${n}`],
  [/^(\d+) מחוברות$/, ([, n]) => `عدد المتّصلات: ${n}`],
  [/^ענו (\d+)$/, ([, n]) => `عدد المجيبات: ${n}`],
  [/^נותרו (\d+) שניות$/, ([, n]) => `الوقت المتبقّي (بالثواني): ${n}`],
  [/^(.+), ([\d,.]+) נקודות$/, ([, name, n]) => `⁨${name}⁩، النقاط: ${n}`],
  [/^תמונת המוצר: (.+)$/, ([, title]) => `صورة المنتج: ${arabic(title)}`],
  [new RegExp(`^תשובה ${shape}( היא הנכונה)?$`), ([, name, correct]) => correct ?
    `خيار ${arabic(name)} هو الإجابة الصحيحة` : `خيار ${arabic(name)}`],
  [new RegExp(`^${shape}: (.+?)(?: — (.+))?$`), ([, name, answer, tag]) =>
    `${arabic(name)}: ${arabic(answer)}${tag ? ' — ' + arabic(tag) : ''}`],
  [new RegExp(`^${shape} (.+): (\\d+)( \\(נכונה\\))?$`), ([, name, answer, n, correct]) =>
    `${arabic(name)} ${arabic(answer)}: ${n}${correct ? ' (صحيحة)' : ''}`],
  [/^איפוס הכינוי (.+)$/, ([, name]) => `إعادة تعيين الاسم المستعار ⁨${name}⁩`],
  [/^הסרת (.+) מהחדר$/, ([, name]) => `إزالة ⁨${name}⁩ من الغرفة`],
  [/^להחליף את הכינוי „(.+)” בכינוי כללי\?$/, ([, name]) => `هل تريدين استبدال الاسم المستعار «⁨${name}⁩» باسم عامّ؟`],
  [/^להסיר את „(.+)” מהחדר\? לא ניתן יהיה לחזור מאותו מכשיר\.$/, ([, name]) =>
    `هل تريدين إزالة «⁨${name}⁩» من الغرفة؟ لن تتمكّن من العودة باستخدام الجهاز نفسه.`],
  [/^(\d+) שאלות פעילות רשמיות ייכנסו לחדר חדש, לפי סדר ההופעה\. שאלות בדיקה נכנסות רק לחדרי בדיקה \(אדמין\)\.$/, ([, n]) =>
    `عدد الأسئلة الرسميّة النشطة التي ستظهر في الغرفة الجديدة حسب ترتيبها: ${n}. تظهر الأسئلة التجريبيّة فقط في الغرف التجريبيّة (لمسؤولة النظام).`],
  [/^לא ניתן להפעיל: (.+)\. אפשר לשמור כטיוטה\.$/, ([, problems]) =>
    `تعذّر تفعيل السؤال: ${arabic(problems)}. يمكنكِ حفظه مسوّدةً.`],
  [/^(.+) (\([a-z]+\.webp\))$/, ([, title, file]) => `${arabic(title)} ⁦${file}⁩`],
];

function arabic(value) {
  const source = value.trim();
  if (!source) return value;
  let translated = Object.hasOwn(dictionary, source) ? dictionary[source] : null;
  if (translated === null) {
    for (const [pattern, format] of rules) {
      const match = source.match(pattern);
      if (match) { translated = format(match); break; }
    }
  }
  if (translated === null && source.endsWith('.') && Object.hasOwn(questionText, source.slice(0, -1))) {
    const answer = questionText[source.slice(0, -1)];
    translated = /[.!؟]$/.test(answer) ? answer : answer + '.';
  }
  if (translated === null && source.includes(' · ')) translated = source.split(' · ').map(arabic).join(' · ');
  return translated === null || translated === source ? value : value.replace(source, () => translated);
}

let language = 'he';
export const lessonText = value => language === 'ar' ? arabic(value) : value;

const control = document.querySelector('.course-lang-switch');
if (control) {
  // Track source strings per DOM node so language changes preserve the live
  // player, media element, focused controls, form values and running timers.
  const originals = new WeakMap();
  const attributes = ['aria-label', 'alt', 'placeholder', 'title', 'data-play-label'];
  function localize(node, key, read, write) {
    const value = read();
    const record = originals.get(node) || new Map();
    const previous = record.get(key);
    const source = previous?.rendered === value ? previous.source : value;
    const rendered = lessonText(source);
    if (rendered !== value) write(rendered);
    record.set(key, { source, rendered });
    originals.set(node, record);
  }

  function apply(node) {
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!element || element.closest('script, style, textarea, [translate="no"], .course-lang-switch')) return;
    if (node.nodeType === Node.TEXT_NODE) {
      localize(node, 'text', () => node.data, value => { node.data = value; });
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      for (const attribute of attributes) {
        if (node.hasAttribute(attribute)) {
          localize(node, attribute, () => node.getAttribute(attribute), value => node.setAttribute(attribute, value));
        }
      }
      node.childNodes.forEach(apply);
    }
  }

  const observer = new MutationObserver(records => {
    observer.disconnect();
    for (const record of records) {
      if (record.type === 'childList') record.addedNodes.forEach(apply);
      else apply(record.target);
    }
    observe();
  });
  function observe() {
    observer.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: attributes,
    });
  }
  window.CourseLanguage.mount(control, next => {
    language = next;
    observer.disconnect();
    apply(document.documentElement);
    observe();
  });
}
