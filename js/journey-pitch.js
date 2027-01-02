import {trWorkspace as L} from './research-workspace.js';

export function mountPitch({state,data,members,block,button,item,field,hint,set,draw,commit}){
  const final=state.final, f=final.fields;
  const locked=!!state.drafts[14]?.source?.finalized;
  const sections=[
    ['פתיחה והבעיה','المقدمة والمشكلة',30,[1,6]],
    ['קהל יעד','الجمهور',20,[7]],
    ['המיזם והפתרון','المبادرة والحل',40,[5,16]],
    ['אופן פעולה וחקר','آلية العمل والبحث',55,[8,12,17,18,19]],
    ['הערך וסיום','القيمة والختام',35,[20,22,23]],
  ];
  const box=block(L('הפיץ׳ שלנו · פוסטר ','عرضنا · ملصق ')+final.revision);
  const summary=hint(box,'');summary.role='status';
  const isReady=()=>data.groupPracticeConfirmed==='yes' && Array.from({length:6}).every((_,i)=>data['seen'+(i+1)]==='yes') &&
    Array.from({length:6},(_,i)=>data['practiced'+(i+1)]).includes('yes');
  if(!data.segments){
    if(!isReady())hint(box,L('הכירו את ששת הכללים, תרגלו אחד ואשרו השתתפות.','تعرّفن على القواعد الست وتدرّبن على إحداها وأكّدن المشاركة.'));
    button(box,L('בניית פיץ׳ מהפוסטר','إعداد العرض من الملصق'),()=>{
      if(!isReady()){summary.textContent=L('השלימו את התרגול','أكملن التدريب');return;}
      set('posterRef',String(final.revision));
      set('locale',final.locale);
      sections.forEach(([,,,ids],i)=>set('part'+(i+1),ids.map(n=>f[n-1]).join(' · ')));
      set('segments',JSON.stringify(sections.map(([, ,seconds],i)=>({section:i+1,seconds,speaker:'',keywords:'',transition:''}))));
      draw();
    },true);
    return;
  }
  const rows=JSON.parse(data.segments);
  const store=()=>{set('segments',JSON.stringify(rows));count();};
  function count(){
    const total=rows.reduce((s,r)=>s+Number(r.seconds),0);
    const missing=members.filter((_,i)=>!rows.some(r=>r.speaker===String(i+1)));
    summary.textContent=total+'/180 '+L('שניות','ثانية')+(missing.length?L(' · טרם שובצו ',' · لم يتم الإسناد ')+missing.join(', '):'');
  }
  const cards=item(box,'div','','journey-cards');
  function control(parent,title,value,action,options){
    const label=item(parent,'label',title),input=item(label,options?'select':'input');
    if(options)['',...options].forEach((name,i)=>input.add(new Option(name||L('בחירה','اختيار'),i?String(i):'')));
    else if(typeof value==='number'){input.type='number';input.min=1;input.max=180;}
    else input.maxLength=130;
    input.value=value;input.disabled=locked;
    input.oninput=()=>{action(input.value);store();};
    return input;
  }
  sections.forEach(([he,ar,,sources],idx)=>{
    const section=idx+1,card=item(cards,'section');
    item(card,'h4',section+' · '+L(he,ar));
    hint(card,L('בפוסטר · ','في الملصق · ')+sources.join(', '));
    const wording=field(card,'part'+section,'נוסח לדיבור','نص العرض');wording.readOnly=locked;
    rows.forEach((row,i)=>{
      if(row.section!==section)return;
      const unit=item(card,'div','','journey-unit');
      control(unit,L('דוברת','المتحدثة'),row.speaker,v=>row.speaker=v,members);
      control(unit,L('שניות','ثوانٍ'),row.seconds,v=>row.seconds=Number(v));
      control(unit,L('מילות מפתח · 2–4','كلمات مفتاحية · 2–4'),row.keywords,v=>row.keywords=v);
      control(unit,L('משפט מעבר','جملة انتقالية'),row.transition,v=>row.transition=v);
      if(locked)return;
      button(unit,L('פיצול','تقسيم'),()=>{
        if(row.seconds<2||rows.length>=16)return;
        const seconds=Math.floor(row.seconds/2);row.seconds-=seconds;
        rows.splice(i+1,0,{section,seconds,speaker:'',keywords:'',transition:''});store();draw();
      });
      if(rows[i+1]?.section===section){
        button(unit,L('החלפת סדר','تبديل الترتيب'),()=>{
          [rows[i],rows[i+1]]=[rows[i+1],rows[i]];store();draw();
        });
        button(unit,L('חיבור ליחידה הבאה','دمج مع التالية'),()=>{
          if(!confirm(L('לחבר את הזמנים ולשמור את פרטי היחידה הראשונה?','دمج الوقت والإبقاء على تفاصيل الوحدة الأولى؟')))return;
          row.seconds+=rows.splice(i+1,1)[0].seconds;store();draw();
        });
      }
    });
  });
  count();
  button(box,L('הדפסת כרטיסיות','طباعة البطاقات'),()=>{
    const print=item(box,'section','','practice-summary');
    rows.forEach(r=>{
      const p=item(print,'article');
      item(p,'h3',members[Number(r.speaker)-1]||'—');
      item(p,'p',L(...sections[r.section-1].slice(0,2))+' · '+r.seconds+'s · '+r.keywords);
      item(p,'p',L('בפוסטר · ','في الملصق · ')+sections[r.section-1][3].join(', '));
      item(p,'p',r.transition);
    });
    try{window.print();}finally{print.remove();}
  });
  const rehearsal=block(L('חזרות · 18 דקות','تدريب · 18 دقيقة'));
  hint(rehearsal,L('התארגנות 2 · חזרה 4 · דיוק 3 · חזרה 4 · מעלית 3 · שמירה 2','استعداد 2 · تدريب 4 · تحسين 3 · تدريب 4 · عرض قصير 3 · حفظ 2'));
  const elevator=item(rehearsal,'p');
  const refresh=()=>{elevator.textContent=L('נאום מעלית · ','عرض قصير · ')+[1,3,5].map(n=>data['part'+n]).join(' · ');};
  cards.addEventListener('input',refresh);refresh();
  const timer=item(rehearsal,'output','0:00');
  let interval;
  for(const duration of [180,45])button(rehearsal,L('תרגול ','تدريب ')+duration+'s',()=>{
    clearInterval(interval);
    const start=Date.now();
    interval=setInterval(()=>{
      if(!timer.isConnected)return clearInterval(interval);
      const elapsed=Math.floor((Date.now()-start)/1000);
      timer.textContent=Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0')+' / '+duration+'s';
    },300);
  });
  button(rehearsal,L('עצירה','توقّف'),()=>clearInterval(interval));
  hint(rehearsal,L('שאלות הקהל · 7 דקות. מקשיבות, חושבות, עונות ומדייקות. למי הפתרון מתאים? איך בדקנו? מה עדיין לא בדקנו?','أسئلة الجمهور · 7 دقائق. نستمع ونفكر ونجيب وندقق. لمن الحل؟ كيف اختبرناه؟ ما الذي لم نختبره بعد؟'));
  if(locked){hint(rehearsal,L('הפיץ׳ הסופי שמור ונעול','حُفظ العرض النهائي وأُقفل'));return;}
  const error=hint(rehearsal,'');
  button(rehearsal,L('אישור ושמירת פיץ׳ סופי','اعتماد العرض النهائي وحفظه'),async()=>{
    if(!isReady()||rows.some(r=>!r.speaker||!Number.isInteger(r.seconds)||r.seconds<=0||!r.transition.trim()||!/^\S+(\s+\S+){1,3}$/.test(r.keywords.trim()))||
      rows.reduce((s,r)=>s+r.seconds,0)!==180||members.some((_,i)=>!rows.some(r=>r.speaker===String(i+1)))||
      sections.some((_,i)=>!data['part'+(i+1)]?.trim())){
      error.textContent=L('בדקו את התרגול, התוכן, השיבוץ, הזמנים ומילות המפתח בכל יחידה.','راجعن التدريب والنص والأدوار والأوقات والكلمات في كل وحدة.');return;
    }
    if(confirm(L('הקבוצה מאשרת לנעול את הפיץ׳?','هل تعتمد المجموعة إقفال العرض؟')))await commit();
  },true);
}
