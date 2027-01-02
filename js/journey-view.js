import { mountPitch } from './journey-pitch.js';
import { stages, slots, prompts, scenario, posterFields } from './journey-model.js';
import { trWorkspace as L, journeyMedia } from './research-workspace.js';

const ar=document.documentElement.lang==='ar';
const $=id=>document.getElementById(id);
const item=(parent,tag,text='',cls='')=>{
  const el=document.createElement(tag);
  el.className=cls; el.textContent=text;
  parent.append(el);
  return el;
};
function button(parent,text,handler,primary=false) {
  const el=item(parent,'button',text,primary?'btn journey-primary':'btn');
  el.type='button';
  el.onclick=handler;
  return el;
}

export function installJourney(initial,{collect,schedule,flush,navigate,overview,save,refresh}) {
  let state=initial.journey, step=0, data={}, changed=false, send=false, edit=0, busy=false;
  const host=$('card-workspace'), form=$('product-form');
  host.dataset.journey='14';
  const panel=item($('card-editor'),'section','','journey-content');
  panel.hidden=true;
  const nav=host.querySelector('nav.progress');
  const tabs=[...nav.querySelectorAll('.step-tab')].slice(0,7);
  nav.querySelector('[data-stage-id="visualization"]').remove();
  for (const [i,[id,meet,he,arabic]] of stages.entries()) {
    const el=button(nav,'',()=>open(i+8));
    el.dataset.stageId=id;
    el.className='step-tab';
    item(el,'span',L('שלב ','المرحلة ')+(i+8)+' · '+L('מפגש ','اللقاء ')+meet,'step-no');
    item(el,'strong',L(he,arabic));
    item(el,'small','','step-status');
    tabs.push(el);
  }
  function available(n) {
    return n<=6 || (n===7 ? state.meeting>=7 : state.available[n-8]);
  }
  function paint(progress) {
    if (!state) return;
    const confirmed=state.drafts[7]?.data;
    const ok=progress.stages.slice(0,6).map(x=>x.status==='completed');
    ok.push(Boolean(state.go || (confirmed?.team_decision==='no_go' && collect().team_decision==='no_go')),
      state.research && !state.partial,state.visual,state.sent && !!state.received);
    let count=0;
    tabs.forEach((tab,i)=>{
      const n=i+1, lock=!available(n);
      tab.disabled=lock;
      if (ok[i]) count++;
      if(n<7) return;
      let label=tab.querySelector('.step-status') || item(tab,'small','','step-status');
      label.textContent=lock ? L('נעול · ','مغلق · ')+(
        n===8 && state.meeting>=8?L('נדרשת הכרעת GO','يلزم قرار GO'):
        n===9 && state.meeting>=8?L('השלימו את החקר','أكملن البحث'):
        n===10 && state.meeting>=9?L('ממתינות להקצאה','بانتظار التخصيص'):
        n===11 && state.meeting>=9?L('ממתינות למשוב','بانتظار الملاحظات'):
        L('מפגש ','اللقاء ')+(n===7?7:stages[i-7][1]))
        : n===8 && state.partial?L('חקר חלקי','بحث جزئي'):
        ok[i]?L('✓ הושלם','✓ اكتمل'):state.drafts[n]?L('בתהליך','قيد العمل'):L('טרם התחיל','لم نبدأ');
      tab.dataset.complete=String(Boolean(ok[i]));
      tab.dataset.status=ok[i]?'completed':state.drafts[n]?'in_progress':'not_started';
    });
    $('journey-meter-count').textContent=count+L(' מתוך ',' من ')+'14';
    $('journey-meter-fill').style.width=count/14*100+'%';
    const track=$('journey-meter-track');
    track.setAttribute('aria-valuemax','14');track.setAttribute('aria-valuenow',count);
    track.setAttribute('aria-valuetext',$('journey-meter-count').textContent);
    const next=tabs.findIndex((tab,i)=>!tab.disabled && !ok[i]);
    const cont=$('continue-card');
    cont.dataset.target=tabs[next<0?0:next].dataset.stageId;
    cont.textContent=next<0?L('חזרה לתשובות','العودة للإجابات'):L('המשך לשלב ','متابعة المرحلة ')+(next+1);
    if(!step && $('step-counter')) $('step-counter').textContent=$('step-counter').textContent.replace(/8$/, '14');
  }
  function mark() { changed=true;edit++;schedule(); }
  function set(k,value) {data[k]=value;mark();}
  function field(parent,key,he,arabic,choices,fn) {
    const wrap=item(parent,'label',L(he,arabic));
    const input=item(wrap,Array.isArray(choices)?'select':choices?'input':'textarea');
    input.dataset.key=key;
    if(Array.isArray(choices)) {
      input.add(new Option(L('בחרו','اخترن'),''));
      for(const [id,h,a] of choices) input.add(new Option(L(h,a),id));
    } else if(choices) input.type=choices;
    else {input.rows=2;input.maxLength=5000;input.dir='auto';}
    if(choices==='checkbox') { input.checked=data[key]==='yes';wrap.prepend(input); }
    else input.value=data[key]??'';
    input.oninput=()=>{
      set(key,choices==='checkbox'?(input.checked?'yes':'no'):input.value);
      fn?.(input);
    };
    return input;
  }
  function block(title) {
    const b=item(panel,'article');
    item(b,'h3',title);
    return b;
  }
  function summary(parent,title,values) {
    const d=item(parent,'details'); item(d,'summary',title);
    for (const [key,value] of values) if(value) item(d,'p',key+' · '+value);
  }
  function hint(parent,text) {return item(parent,'p',text,'journey-hint');}
  function research(card) {
    const q=block(L('01 · שאלת החקר','01 · سؤال البحث'));
    if(card.tech_to_check) {
      hint(q,L('מתוך שלב 5 · ','من المرحلة 5 · ')+card.tech_to_check);
      if(!Object.hasOwn(data,'question')) button(q,L('השתמשו בנושא כטיוטה','استخدمن الموضوع كمسودة'),()=>{
        set('question',card.tech_to_check); draw();
      });
    }
    field(q,'question','מהי שאלת החקר הטכנולוגית שלנו?','ما سؤال بحثنا التكنولوجي؟',null,()=>{
      data.approved='no';q.querySelector('input').checked=false;
    });
    field(q,'approved','אישרנו את שאלת החקר','أكّدنا سؤال البحث','checkbox');
    for(let i=1;i<=3;i++) {
      const group=block(L('פעולת חקר ','خطوة بحث ')+i);
      const selector=field(group,'status'+i,'מצב הפעולה','حالة الخطوة',[
        ['done','בוצעה','نُفذت'],['missing','חסר מידע','معلومات ناقصة'],['not_done','לא בוצעה','لم تُنفذ']],sync);
      const details=item(group,'div');
      field(details,'action'+i,'מה בדקנו במסגרת פעולת החקר '+['הראשונה','השנייה','השלישית'][i-1]+'?','ماذا فحصنا في خطوة البحث '+i+'؟');
      field(details,'source'+i,'מקור או תיעוד בדיקה עצמית','مصدر أو توثيق الفحص الذاتي');
      field(details,'date'+i,'מועד הבדיקה, אם ידוע','تاريخ الفحص إن عُرف','date');
      const reason=field(group,'reason'+i,'מה הסיבה לחסר?','ما سبب النقص؟');
      function sync(){details.hidden=selector.value!=='done';reason.parentElement.hidden=!['missing','not_done'].includes(selector.value);}
      sync();
    }
    field(block(L('ממצאים','النتائج')),'findings','מה גילינו בעקבות החקר וכיצד הממצאים משפיעים על הפתרון שלנו?','ماذا اكتشفنا وكيف تؤثر النتائج في حلّنا؟');
  }
  function upload(parent,key,ratio) {
    const picker=item(parent,'input');
    picker.type='file';picker.accept='image/png,image/jpeg,image/webp';
    picker.setAttribute('aria-label',L('בחירת תמונה ','اختيار صورة ')+key);
    const img=item(parent,'img');img.hidden=true;img.alt=key;
    const message=item(parent,'p');message.role='status';
    async function show(file) {
      const url=URL.createObjectURL(file);
      img.src=url;
      try {await img.decode();img.hidden=false;} finally {URL.revokeObjectURL(url);}
    }
    if(data[key]) journeyMedia().then(api=>api.read(data[key])).then(show).catch(()=>{
      message.textContent=L('לא ניתן לפתוח את התמונה','تعذّر فتح الصورة');
    });
    picker.onchange=async()=>{
      const file=picker.files[0];if(!file || busy)return;
      busy=true;picker.disabled=true;
      try {
        const bmp=await createImageBitmap(file);
        const [w,h]=ratio?ratio.split(':').map(Number):[bmp.width,bmp.height];
        const valid=Math.abs(bmp.width*h/(bmp.height*w)-1)<0.015;
        bmp.close();
        if(!valid)throw Error('ratio');
        const api=await journeyMedia();
        const hash=await api.upload(file);
        await show(await api.read(hash));
        if(!picker.isConnected)return;
        set(key,hash);
        if(step===9){data.quality='no';panel.querySelector('[data-key=quality]').checked=false;}
        message.textContent=L('התמונה נטענה לבדיקה','الصورة جاهزة للفحص');
      } catch(e) {message.textContent=e.message==='ratio'?L('נדרש יחס ','النسبة المطلوبة ')+ratio:L('העלאה נכשלה. הבחירה הקודמת נשמרה','تعذّر الرفع. بقي الاختيار السابق');}
      finally {busy=false;picker.disabled=false;}
    };
  }
  function visual(card) {
    const plan=block(L('01 · תכנון ההדמיה','01 · تخطيط التصوّر'));
    const r=state.drafts[8]?.data||{};
    hint(plan,[r.question,r.findings].filter(Boolean).join('\n'));
    const digital=card.product_type==='digital';
    if(!digital) data.route=card.product_type;
    const options=[['app','אפליקציה','تطبيق'],['website','אתר','موقع']];
    function invalidate() {
      data.plan=data.quality='no';
      for(const k of ['plan','quality']) {
        const el=panel.querySelector('[data-key='+k+']');
        if(el) el.checked=false;
      }
    }
    if(digital) field(plan,'route','סוג המוצר הדיגיטלי','نوع المنتج الرقمي',options,()=>{invalidate();draw();});
    if(!slots[data.route]) return;
    const hybrid=data.route==='hybrid';
    const screens=[
      ['מה חשוב שהמשתמשת תראה במסך הזה?','ماذا يجب أن ترى المستخدِمة؟'],
      ['אילו כפתורים, רכיבים או כלים צריכים להופיע במסך?','ما الأزرار أو العناصر أو الأدوات التي يجب أن تظهر؟'],
      ['איזו פעולה או איזה מידע צריכים לבלוט במיוחד?','ما الإجراء أو المعلومات التي يجب إبرازها؟']];
    const questions=digital?[...screens,...screens,...screens]:[
      [hybrid?'איך נראה המוצר הפיזי מבחוץ?':'איך המוצר שלכן נראה מבחוץ? תארו את הצורה, המבנה והגודל היחסי שלו.','كيف يبدو المنتج من الخارج؟ صِفن الشكل والبنية والحجم النسبي.'],
      ['מאילו חומרים המוצר עשוי או צפוי להיות עשוי?','ما المواد التي يُصنع منها المنتج؟'],
      ['אילו רכיבים חשוב שנראה בהדמיה של המוצר?','ما المكونات التي يجب إظهارها؟'],
      ...(hybrid?[
        ['מהו המסך המרכזי בממשק הדיגיטלי שנרצה להמחיש?','ما الشاشة الرئيسية للواجهة؟'],
        ['מה המשתמשת רואה במסך הזה?','ماذا ترى المستخدِمة على الشاشة؟'],
        ['אילו רכיבים או כפתורים צריכים להופיע במסך?','ما العناصر أو الأزرار التي يجب أن تظهر؟'],
        ['כיצד נרצה להמחיש את החיבור בין המוצר הפיזי לממשק הדיגיטלי בזמן השימוש?','كيف نوضح الترابط بين المنتج والواجهة أثناء الاستخدام؟']
      ]:[
        ['איפה ובאיזה מצב נרצה להראות את המוצר בשימוש?','أين وفي أي حالة نعرض المنتج أثناء الاستخدام؟'],
        ['איזה מאפיין או רכיב במוצר חשוב במיוחד להבליט?','ما الميزة أو المكوّن الذي يجب إبرازه؟']])];
    if(hybrid)field(plan,'interface','ממשק','الواجهة',options,()=>{invalidate();draw();});
    const flow=Array.from({length:6},(_,i)=>card['flow_'+(i+1)]).filter(Boolean);
    questions.forEach(([h,a],i)=>{
      if(digital && i%3===0)item(plan,'h3',L('מסך ','شاشة ')+(1+i/3)+' · '+[flow[0],flow[1],flow.at(-1)][i/3]);
      field(plan,'visual'+(i+1),h,a,null,invalidate);
    });
    if(data.route==='website') {
      data.flow??=flow.join(' ← ');
      field(plan,'flow','זרימת האתר ממסלול השימוש','تسلسل الموقع من خطوات الاستخدام',null,invalidate);
    }
    field(plan,'style','איזו תחושה ואיזה סגנון נרצה שהמוצר שלנו ישדר?','ما الانطباع والأسلوب المطلوبان؟','text',invalidate);
    field(plan,'colors','האם יש צבעים או מאפיינים חזותיים שחשוב לשמור בכל ההדמיות?','هل توجد ألوان أو سمات بصرية موحّدة؟','text',invalidate);
    button(plan,L('אישור התכנון והכנת פרומפטים','تأكيد التخطيط وإعداد الموجّهات'),()=>{
      if(!data.style?.trim() || (hybrid&&!data.interface) || (data.route==='website'&&!data.flow?.trim())) {
        hint(plan,L('השלימו את הסגנון ופרטי המסלול','أكملن الأسلوب وتفاصيل المسار'));return;
      }
      const generated=prompts(card,r,data,ar);
      if(generated.some((v,i)=>data['prompt'+(i+1)] && data['prompt'+(i+1)]!==v) &&
        !confirm(L('להחליף את הפרומפטים בטיוטה החדשה?','استبدال الموجّهات بالمسودة الجديدة؟')))return;
      generated.forEach((v,i)=>{data['prompt'+(i+1)]=v;});
      data.quality='no';set('plan','yes');draw();panel.querySelector('[data-key=prompt1]').focus();
    },true);
    const outputs=block(L('02 · הפרומפטים שלנו','02 · الموجّهات'));
    hint(outputs,L('הדמיה בלבד. אין לכלול פרטים אישיים. שימוש בכלי חיצוני רק באישור ובהנחיית המדריכה.','تصوّر فقط. لا تضفن بيانات شخصية. استخدمن أداة خارجية بإذن المرشدة وإشرافها فقط.'));
    const gallery=block(L('03 · ההדמיות שלנו','03 · صورنا'));
    slots[data.route].forEach(([id,ratio],i)=>{
      if(hybrid && i===1 && data.interface==='website')ratio='16:9';
      const k=i+1;
      field(outputs,'prompt'+k,'תוצר '+k,'الناتج '+k,null,()=>{data.quality='no';panel.querySelector('[data-key=quality]').checked=false;});
      button(outputs,L('העתקה','نسخ'),async e=>{
        try {await navigator.clipboard.writeText(data['prompt'+k]||'');e.target.textContent=L('הועתק','نُسخ');}
        catch {panel.querySelector('[data-key=prompt'+k+']').select();}
      });
      item(gallery,'h3',id+' · '+ratio);
      upload(gallery,'image'+k,ratio);
      field(gallery,'gap'+k,'פער או דיוק ממוקד, אם נדרש','نقص أو تعديل إن لزم','text');
    });
    hint(gallery,L('התאמה לתכנון · ללא יכולות חדשות · עקביות בין התמונות · ללא טעויות או שיבושי טקסט · בהירות וקריאות','مطابقة التخطيط · دون قدرات جديدة · تناسق الصور · دون أخطاء · وضوح وسهولة قراءة'));
    field(gallery,'quality','ההדמיות נבדקו ונבחרו','تمّ فحص الصور واختيارها','checkbox');
  }
  function feedback() {
    const snap=state.snapshot;
    const source=block(L('המיזם שנבחן','المشروع قيد المراجعة'));
    hint(source,Object.values(snap.card).filter(Boolean).join('\n'));
    hint(source,[snap.research.question,snap.research.findings].join('\n'));
    for(const [i,hash] of (snap.images||[]).entries()){
      const img=item(source,'img');img.hidden=true;
      img.alt=L('הדמיה ','صورة ')+(i+1);
      journeyMedia().then(api=>api.readReview(hash)).then(async file=>{
        if(!img.isConnected)return;
        const url=URL.createObjectURL(file);
        try{img.src=url;await img.decode();img.hidden=false;}finally{URL.revokeObjectURL(url);}
      }).catch(()=>hint(source,L('ההדמיה אינה זמינה','الصورة غير متاحة')));
    }
    const b=block(L('משוב אחד של הקבוצה · ללא ציון','ملاحظات جماعية واحدة بلا تقييم رقمي'));
    [['התאמה לצורך ולקהל היעד','ملاءمة الحاجة والجمهور'],['שימושיות','سهولة الاستخدام'],['היתכנות טכנולוגית','الجدوى التكنولوجية'],
      ['ערך וייחודיות','القيمة والتميّز'],['בהירות ההמחשה','وضوح التصوّر'],['סיכונים ומגבלות','المخاطر والقيود']].forEach(([h,a],i)=>
      field(b,'rating'+(i+1),h,a,[['strength','נקודת חוזקה','نقطة قوة'],['improve_or_clarify','נדרש שיפור או בירור','بحاجة لتحسين أو توضيح'],['insufficient_information','אין מספיק מידע','معلومات غير كافية']]));
    field(b,'strength','מהי החוזקה המרכזית של המיזם ומדוע כדאי לשמר אותה?','ما نقطة القوة الرئيسية ولماذا نحافظ عليها؟');
    field(b,'gap','מהו הפער המשמעותי ביותר שזיהיתן ועל מה הוא מבוסס?','ما النقص الأهم وما أساسه؟');
    field(b,'suggestion','מה אתן מציעות לצוות לשפר או לבדוק?','ما الذي تقترحن تحسينه أو فحصه؟');
    if(state.sent) {
      b.querySelectorAll('textarea,select').forEach(el=>el.disabled=true);
      hint(b,L('המשוב נמסר וננעל','أُرسلت الملاحظات وأُقفلت'));
    } else button(b,L('שליחה ונעילה','إرسال وإقفال'),async()=>{
      if(!confirm(L('למסור את המשוב הסופי?','إرسال الملاحظات النهائية؟')))return;
      send=true;mark();panel.inert=true;
      try { if(await flush())draw(); } finally { send=false;panel.inert=false; }
    },true);
    received();
  }
  function received(){
    const f=state.received;
    hint(panel,f?[f.strength,f.gap,f.suggestion].join('\n'):L('ממתינות למשוב','بانتظار الملاحظات'));
  }
  function improve(){
    received();
    function task(i){
      const b=block(L('שיפור ','تحسين ')+i);
      field(b,'decision'+i,'החלטה','القرار',[['now','עכשיו','الآن'],['later','במפגש 11','في اللقاء 11'],['check','נדרשת בדיקה','بحاجة لفحص'],['reject','לא מאמצות','لا نعتمد']]);
      for(const [k,h,a] of [['reason','נימוק','التعليل'],['target','מה מושפע?','ما الذي يتأثر؟'],['task','משימה','المهمة'],['owner','אחריות','المسؤولة'],['due','מועד','الموعد'],['change','מה ביצענו בפועל?','ماذا نفذنا؟'],['effect','לפני ואחרי · השפעת השינוי','قبل وبعد · أثر التغيير']])field(b,k+i,h,a);
      field(b,'state'+i,'מצב','الحالة',[['pending','בתכנון','مخطط'],['done','בוצע','نُفّذ']]);
    }
    task(1);
    if(data.decision2||data.task2)task(2);
    else button(panel,L('הוספת שיפור שני','إضافة تحسين ثانٍ'),e=>{e.target.remove();task(2);});
  }
  function economics(){
    const b=block(L('תרחיש בסיס · סימולציה בלבד','سيناريو أساسي · محاكاة فقط'));
    const model=data.model||state.drafts[9]?.data.route;
    data.model=model||'';
    field(b,'model','מודל','النموذج',[['physical','פיזי','مادي'],['app','אפליקציה','تطبيق'],['website','אתר','موقع'],['hybrid','משולב','مدمج'],['social','חברתי','اجتماعي']],()=>{data.vary='';draw();});
    field(b,'period','תקופה והיקף','المدة والنطاق','text');
    field(b,'evidence','מקור, הנחה או חסר מנומק','مصدر أو افتراض أو نقص معلّل','text');
    const fields=[['fixed','פיתוח חד־פעמי ₪','التطوير مرة واحدة ₪']];
    if(['physical','hybrid'].includes(model))fields.push(['unit','ייצור ליחידה ₪','كلفة الوحدة ₪'],['produced','מיוצרות','عدد الوحدات المنتجة'],['sold','נמכרות','الوحدات المباعة'],['price','מחיר ליחידה ₪','سعر الوحدة ₪']);
    if(['app','website','hybrid'].includes(model))fields.push(['users','משתמשות','المستخدمات'],['paying','משלמות','الدافعات'],['rate','מחיר לתקופה ₪','السعر للفترة ₪'],['months','מספר תקופות','عدد الفترات'],['service','תפעול לתקופה ₪','التشغيل للفترة ₪']);
    if(model==='social')fields.push(['funding','מימון ₪','التمويل ₪']);
    const grid=item(b,'div','','journey-grid');
    fields.forEach(([k,h,a])=>field(grid,k,h,a,'text',compute).inputMode='decimal');
    const output=hint(b,'');
    const compare=block(L('מה יקרה אם נשנה נתון אחד?','ماذا يحدث إذا غيّرنا قيمة واحدة؟'));
    field(compare,'vary','נתון להשוואה','القيمة للمقارنة',fields,compute);
    field(compare,'alternative','ערך חלופי','قيمة بديلة','text',compute);
    const result=hint(compare,'');
    field(compare,'conclusion','מה למדנו מההשוואה?','ماذا تعلّمنا من المقارنة؟');
    function compute(){
      function format(x) {
        return x?[L('עלות','التكلفة')+' ₪'+x.cost,L('הכנסה או מימון','الدخل أو التمويل')+' ₪'+x.income,
          L('יתרה','الرصيد')+' ₪'+x.balance,L('מלאי','المخزون')+' '+x.inventory].join(' · '):L('חסר נתון או שהכמויות אינן תקינות','بيانات ناقصة أو كميات غير صحيحة');
      }
      output.textContent=format(scenario(data));
      result.textContent=data.vary?format(scenario({...data,[data.vary]:data.alternative})):'';
    }
    compute();
  }
  function branding(card) {
    if(state.final){
      hint(panel,state.currentFinal?L('הפוסטר הסופי נעול','الملصق النهائي مقفل'):L('מקורות הפוסטר השתנו. נדרשת בדיקה','تغيّرت المصادر. تلزم المراجعة'));
      if(state.currentFinal)button(panel,L('פתיחת הפוסטר הסופי','فتح الملصق النهائي'),openEditor);
      return;
    }
    function openEditor(){
      location.assign(new URL('../poster-builder/product/editor.html?workspace=journey&lang='+(ar?'ar':'he'),import.meta.url));
    }
    const identity=block(L('זהות המיזם','هوية المشروع'));
    hint(identity,card.product_name);
    button(identity,L('דיוק שם בשלב 1','تعديل الاسم في المرحلة 1'),()=>navigate('idea'));
    field(identity,'primary','צבע מרכזי','اللون الرئيسي','color');
    field(identity,'secondary','צבע משלים','اللون المكمّل','color');
    field(identity,'slogan','סלוגן','الشعار النصي','text',el=>{panel.querySelector('[data-key=poster23]').value=el.value;});
    item(identity,'h3',L('לוגו','الشعار'));upload(identity,'logo');
    const poster=block(L('פוסטר · בדיקת מקורות','الملصق · مراجعة المصادر'));
    const route=state.drafts[9]?.data.route;
    const labels=L('שם המיזם|חברות הקבוצה|כיתה|בית ספר|תיאור קצר|בעיה|קהל|שאלת חקר|פעולה 1|פעולה 2|פעולה 3|ממצאים|דרישה 1|דרישה 2|דרישה 3|פתרון|שימוש 1|שימוש 2|שימוש 3|ערך|משוב שהתקבל|שיפור שבוצע|סלוגן',
      'الاسم|المجموعة|الصف|المدرسة|وصف قصير|المشكلة|الجمهور|سؤال البحث|خطوة 1|خطوة 2|خطوة 3|النتائج|متطلب 1|متطلب 2|متطلب 3|الحل|استخدام 1|استخدام 2|استخدام 3|القيمة|الملاحظات الواردة|التحسين المنفذ|الشعار النصي').split('|');
    const limits=route==='app'?[25,80,30,50,70,120,75,90,45,45,45,120,45,45,45,120,45,45,45,90,90,90,60]:
      [20,80,30,50,75,130,75,90,42,42,42,110,42,42,42,130,42,42,42,110,110,110,60];
    const values=posterFields(card,state,initial);
    values[22]=data.slogan||'';
    values.forEach((value,i)=>{
      const k='poster'+(i+1);
      const input=field(poster,k,(i+1)+' · '+labels[i],(i+1)+' · '+labels[i]);
      input.value=data[k]??value;
      input.readOnly=i<4 || i===22 || !value;
      if(!value) input.placeholder=L('חסר במקור','ناقص في المصدر');
      const counter=item(input.parentElement,'small');
      const count=()=>{counter.textContent=input.value.length+(route==='hybrid'?'':' / '+limits[i]);counter.style.color=input.value.length>limits[i]?'#963824':'';};
      input.addEventListener('input',count); count();
      if(data[k]!==undefined && data[k]!==value) hint(poster,L('מקור נוכחי · ','المصدر الحالي · ')+value);
    });
    if(route==='hybrid'||!route)hint(poster,L('אין תבנית מאומתת למסלול זה','لا يوجد قالب معتمد لهذا المسار'));
    else button(poster,L('שמירה ומעבר לעורך הפוסטר','حفظ وفتح محرر الملصق'),async()=>{
      if(await flush())openEditor();
    },true);
  }
  function pitch(card) {
    const b=block(L('קתימב״ה · 8 דקות','تدريب العرض · 8 دقائق'));
    hint(b,L('2 דקות הדגמת מדריכה · 3 דקות היכרות · 3 דקות תרגול בזוגות','دقيقتان للعرض · 3 دقائق للتعرّف · 3 دقائق للتدريب الثنائي'));
    const rules=[
      ['ק · קול','الصوت','דיבור ברור, קצב והדגשות','وضوح وإيقاع وتأكيد'],
      ['ת · תנועה','الحركة','נוכחות ומעבר טבעי','حركة طبيعية'],
      ['י · ידיים','اليدان','מחווה שמסייעת להבנה','إشارة تساعد على الفهم'],
      ['מ · מבט','النظر','מבט לקהל וחזרה לפוסטר','النظر للجمهور ثم الملصق'],
      ['ב · ביטחון','الثقة','עצירה והמשך אחרי טעות','توقّف ومتابعة بعد الخطأ'],
      ['ה · התלהבות','الحماس','עניין ואנרגיה','اهتمام وحيوية']];
    const avoid=[
      ['דיבור מהיר או חלש שמקשה להבין','كلام سريع أو منخفض يصعب فهمه'],
      ['תנועה מסיחה. אפשר גם לשבת ביציבות','حركة مشتتة. يمكن الجلوس بثبات'],
      ['מחווה מסיחה. אפשר להצביע רק אם נוח','إشارة مشتتة. يمكن الإشارة عند الراحة فقط'],
      ['קריאה רציפה. אין חובה ליצור קשר עין','قراءة متواصلة. التواصل البصري اختياري'],
      ['המשך מבולבל בלי רגע לעצירה','الاستمرار بارتباك دون توقف'],
      ['אמירה שטוחה ללא הדגשת הערך','كلام رتيب دون إبراز القيمة']];
    const status=hint(b,'');
    const active=item(b,'div');
    const selectors=[];
    function count(){
      const total=k=>rules.filter((_,i)=>data[k+(i+1)]==='yes').length;
      const seen=total('seen'),done=total('practiced');
      status.textContent=L('הכרנו ','تعرّفنا ')+seen+'/6 · '+L('תרגלנו ','تدرّبنا ')+done+'/6'+
        (seen===6 && done && data.groupPracticeConfirmed==='yes'?L(' · הכרנו ותרגלנו',' · تعرّفنا وتدرّبنا'):'');
    }
    const nav=item(active,'div');
    function choose(i){
      selectors.forEach((d,n)=>{d.open=n===i;});
      selectors[i].querySelector('summary').focus();
    }
    button(nav,L('מתחילות','لنبدأ'),()=>choose(0),true);
    rules.forEach(([h,a,tip,tipAr],i)=>{
      const n=i+1,d=item(active,'details');
      selectors.push(d);
      button(nav,L(h,a),()=>choose(i));
      item(d,'summary',L(h,a));
      d.ontoggle=()=>{if(d.open)selectors.forEach(other=>{if(other!==d)other.open=false;});};
      const zoom=button(d,'',()=>{pic.width=pic.width===140?420:140;});
      zoom.setAttribute('aria-label',L('הגדלה והקטנה','تكبير وتصغير'));
      const pic=item(zoom,'img');
      pic.src=new URL('../assets/practice/'+n+'.webp',import.meta.url);
      pic.alt=L(h,a);pic.width=140;pic.style.maxWidth='100%';
      item(d,'p',L('כדאי · ','يُفضّل · ')+L(tip,tipAr));
      item(d,'p',L('פחות כדאי · ','يُستحسن تجنّب · ')+L(...avoid[i]));
      field(d,'seen'+n,'הכרנו','تعرّفنا','checkbox',count);
      const practice=item(d,'div');practice.hidden=true;
      const phrases=[card.solution,card.unique_value,card.problem,card.essential_1].filter(Boolean);
      let idx=0;
      const phrase=item(practice,'blockquote',phrases[0]||L('זה המיזם שלנו.','هذه مبادرتنا.'));
      const replace=button(practice,L('משפט אחר','جملة أخرى'),()=>{
        idx=(idx+1)%phrases.length;phrase.textContent=phrases[idx];
      });
      replace.hidden=phrases.length<2;
      const first=button(practice,L('סיימנו סיבוב 1 · בדרך פחות ברורה','أتممنا الجولة الأولى بطريقة أقل وضوحًا'),()=>{
        replace.disabled=first.disabled=true;second.disabled=false;
      });
      const second=button(practice,L('סיימנו סיבוב 2 · שיפרנו באותו משפט','أتممنا الجولة الثانية بتحسين الجملة نفسها'),()=>{
        second.disabled=true;reveal.disabled=false;
      });
      const reveal=button(practice,L('מה גילינו?','ماذا اكتشفنا؟'),()=>{
        conclusion.hidden=false;reveal.disabled=true;
        set('practiced'+n,'yes');count();
      });
      const conclusion=item(practice,'p',L(tip,tipAr));
      conclusion.hidden=second.disabled=reveal.disabled=true;
      button(d,L('עכשיו תורכן!','الآن دوركنّ!'),()=>{
        practice.hidden=false;first.focus();
      },true);
      d.append(practice);
      if(i)button(d,L('הקודם','السابق'),()=>choose(i-1));
      if(i<5)button(d,L('הבא','التالي'),()=>choose(i+1));
    });
    field(b,'groupPracticeConfirmed','כולנו דיברנו לפחות פעם אחת','تحدثت كل مشاركة مرة واحدة على الأقل','checkbox',count);
    count();
    button(b,L('סיכום והדפסה','ملخص وطباعة'),()=>{
      const summary=item(b,'section','','practice-summary');
      item(summary,'h2',status.textContent);
      rules.forEach(([h,a,t,ta])=>item(summary,'p',L(h,a)+' · '+L(t,ta)));
      try {window.print();} finally {summary.remove();}
    });
    const parts=block(L('מבנה הפיץ׳ · 180 שניות לתרגול','بنية العرض · 180 ثانية للتدريب'));
    [['פתיחה והבעיה','المقدمة والمشكلة',30],['קהל יעד','الجمهور',20],['המיזם והפתרון','المبادرة والحل',40],['אופן פעולה, חקר והדמיה','آلية العمل والبحث والصور',55],['הערך וסיום','القيمة والختام',35]].forEach(([h,a,time],i)=>item(parts,'p',(i+1)+' · '+L(h,a)+' · '+time+L(' שניות',' ثانية')));
    if(state.drafts[14]?.source?.finalized)b.querySelectorAll('input,button').forEach(el=>el.disabled=true);
    if(state.currentFinal){
      mountPitch({state,data,members:initial.members,block,button,item,field,hint,set,draw,commit:async()=>{
        if(!await flush())return;
        send=true;set('requestId',crypto.randomUUID());panel.inert=true;
        try {if(await flush())draw();} finally {send=false;panel.inert=false;}
      }});
      return;
    }
    hint(parts,L('בניית הפיץ׳ הסופי דורשת פוסטר סופי וקובץ PDF מאומת.','يتطلب العرض النهائي ملصقًا نهائيًا وملف PDF تم التحقق منه.'));
  }
  function draw(){
    panel.replaceChildren();
    const [,meet,h,a]=stages[step-8],card=collect();
    item(panel,'h2',step+' · '+L(h,a));
    item(panel,'small',L('מפגש ','اللقاء ')+meet+' · '+L('גרסה ','نسخة ')+(state.drafts[step]?.version||0));
    const src=state.drafts[step]?.source;
    if(src && Object.entries(src.card||{}).some(([k,v])=>card[k]!==v))
      hint(panel,L('האפיון השתנה. בדקו את המידע לפני המשך.','تغيّر التوصيف. راجعن المعلومات قبل المتابعة.'));
    summary(panel,L('האפיון שלנו','توصيفنا'),[
      [L('מוצר','المنتج'),card.product_name],[L('צורך','الحاجة'),card.problem],
      [L('קהל','الجمهور'),card.audience],[L('פתרון','الحل'),card.solution],
      [L('יכולות','القدرات'),[card.essential_1,card.essential_2,card.essential_3].join(' · ')],
      [L('טכנולוגיה','التقنية'),[card.input_data,card.processing,card.output_data].join(' · ')]]);
    [research,visual,feedback,improve,economics,branding,pitch][step-8](card);
    button(panel,L('שמירה וחזרה למרחב','حفظ وعودة'),async()=>{if(!busy && await flush())overview();});
    if(step<14)button(panel,L('שמירה והמשך','الحفظ والمتابعة'),async()=>{
      if(busy || !await flush())return;
      if(available(step+1))await open(step+1);
      else hint(panel,L('הטיוטה נשמרה. השלב הבא עדיין נעול.','حُفظت المسودة. المرحلة التالية مغلقة.'));
    },true);
  }
  async function open(n){
    if(busy || !await flush() || !available(n))return;
    step=n;data={...state.drafts[n]?.data};send=false;
    host.dataset.view='editor';$('card-editor').hidden=false;
    $('card-overview-heading').hidden=$('card-continue-row').hidden=true;
    form.hidden=true;$('resume-field').hidden=true;panel.hidden=false;
    draw();panel.scrollIntoView({block:'start',behavior:'instant'});
  }
  return {
    paint,available,get active(){return step;},get busy(){return busy;},
    jump(id){const idx=stages.findIndex(s=>s[0]===id);if(idx<0)return false;void open(idx+8);return true;},
    close(){step=0;panel.hidden=true;form.hidden=false;panel.replaceChildren();},
    update(next){if(next) state=next;},
    async persist(){
      if(!changed)return;
      const savedEdit=edit;
      const result=await save(step,{...data},send);
      state=result.journey;
      if(savedEdit===edit)changed=false;
      send=false;refresh();
    },
  };
}
