import {dashboardLogin,SUPABASE_URL,PUBLISHABLE_KEY} from '../inspiration/common.js';
const $=s=>document.querySelector(s),app=$('#app'),q=new URLSearchParams(location.search);
const student=q.has('join'),code=(q.get('join')||'').toUpperCase();
let revealed=false;let room=student?null:q.get('room'),token=null,lang=localStorage.getItem('dessertLang')||'he',state=null,busy=false,last='',stamp=0,authorized=false,pollTimer;
const T=(h,a)=>lang==='ar'?a:h,tr=a=>T(...a),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
if(student){const key='conflict:player:'+code;token=localStorage.getItem(key);if(!/^[0-9a-f]{64}$/.test(token||'')){token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');localStorage.setItem(key,token)}}
const cards=[null,
['#cf347d',['הטעם לפני הכול','الطعم قبل كل شيء'],['מבחינתך, קינוח טוב חייב להיות עשיר ומפנק.','بالنسبة إليكِ، يجب أن تكون الحلوى غنيّة ولذيذة.'],[['מתוק במיוחד','حلوى شديدة الحلاوة'],['לפחות שישה מרכיבים','ستة مكوّنات على الأقل'],['מנה גדולה ומרשימה','حصة كبيرة ومميّزة']]],
['#008b9d',['פחות זה יותר','البساطة أجمل'],['מבחינתך, קינוח יפה הוא קינוח פשוט ואלגנטי.','بالنسبة إليكِ، جمال الحلوى يكمن في بساطتها وأناقتها.'],[['קינוח בגודל ביס','حلوى بحجم لقمة واحدة'],['שני צבעים בלבד','لونان فقط'],['עיצוב נקי ומינימליסטי','تصميم بسيط وأنيق']]],
['#8250b5',['בלי גבולות לדמיון','خيال بلا حدود'],['מבחינתך, קינוח צריך להפתיע ולמשוך תשומת לב.','بالنسبة إليكِ، يجب أن تكون الحلوى مفاجئة وملفتة للنظر.'],[['לפחות ארבעה צבעים','أربعة ألوان على الأقل'],['שילוב טעמים לא שגרתי','مزيج غير مألوف من النكهات'],['צורה מקורית ומפתיעה','شكل مبتكر ومفاجئ']]],
['#ac7b13',['פשוט ומהיר','بسيطة وسريعة'],['מבחינתך, אין צורך להסתבך כדי ליצור קינוח מוצלח.','بالنسبة إليكِ، لا حاجة إلى التعقيد لتحضير حلوى ناجحة.'],[['עד שלושה מרכיבים','ثلاثة مكوّنات كحدّ أقصى'],['עד חמש דקות הכנה','خمس دقائق للتحضير كحدّ أقصى'],['ללא קישוטים מורכבים','دون زينة معقّدة']]],
['#308461',['בריא ומפתיע','صحّية ومفاجئة'],['מבחינתך, קינוח יכול להיות טעים גם בלי הרבה סוכר.','بالنسبة إليكِ، يمكن أن تكون الحلوى لذيذة دون الكثير من السكر.'],[['מעט סוכר','كمية قليلة من السكر'],['שילוב פירות טריים','استخدام الفواكه الطازجة'],['קישוט מושקע ומיוחד','زينة مميّزة ومبتكرة']]]];
function language(){document.documentElement.lang=lang;$('#lang').textContent=T('العربية','עברית');$('#back').textContent=T('פורצות דרך','رائدات الطريق');localStorage.setItem('dessertLang',lang)}
$('#lang').onclick=()=>{lang=lang==='he'?'ar':'he';language();render(true)};language();
async function api(action,payload={}){
 const headers={'Content-Type':'application/json',apikey:PUBLISHABLE_KEY};
 if(action.startsWith('teacher.')){const access=sessionStorage.getItem('inspiration-teacher-access');if(!access)throw Error('unauthorized');headers.Authorization='Bearer '+access}
 const r=await fetch(SUPABASE_URL+'/functions/v1/dessert-challenge',{method:'POST',headers,body:JSON.stringify({action,payload:{mode:'conflict',room,code,...payload},token}),cache:'no-store',referrerPolicy:'no-referrer'});
 const j=await r.json();if(!r.ok)throw Error(j.error||'server_error');return j
}
function error(e){const codes={unauthorized:T('יש להתחבר מחדש דרך הדשבורד.','يجب تسجيل الدخول مجددًا.'),forbidden:T('אין הרשאה לפעולה.','لا يوجد إذن للعملية.'),room_unavailable:T('החדר אינו זמין.','الغرفة غير متاحة.'),room_closed:T('המשחק כבר התחיל וההצטרפות נסגרה.','بدأت اللعبة وأُغلق الانضمام.'),room_full:T('כל המקומות בחדר תפוסים.','الغرفة ممتلئة.'),not_ready:T('מספר המצטרפות אינו תואם למספר שהוגדר.','عدد المنضمات لا يطابق العدد المحدد.'),invalid_request:T('בדקי שמספר המשתתפות בין 8 ל־35.','تحققي من أن العدد بين 8 و35.'),stale:T('המצב השתנה, נסי שוב.','تغيرت الحالة، حاولي مجددًا.')};$('#error').textContent=codes[e.message]||T('לא ניתן להשלים את הפעולה. נסו שוב.','تعذّر إتمام العملية. حاولن مجددًا.')}
const btn=(act,label,disabled=false)=>'<button type="button" data-act="'+act+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
function cardHTML(id){let c=cards[id];return '<section class="panel card" style="--accent:'+c[0]+'"><h2 style="color:'+c[0]+'">'+tr(c[1])+'</h2><p>'+tr(c[2])+'</p><ul>'+c[3].map(x=>'<li>'+tr(x)+'</li>').join('')+'</ul></section>'}

function sizes(n){return Array.from({length:Math.floor(n/3)},(_,i)=>3+(i<n%3?1:0))}
function summary(n){return sizes(n).map((v,i)=>'<span class="team">'+T('צוות','فريق')+' '+(i+1)+' · '+v+'</span>').join('')}
function loginPanel(){app.innerHTML='<section class="panel center"><h1>'+T('קונפליקט','تضارب المصالح')+'</h1><p>'+T('כניסה לממשק ניהול המדריכה','الدخول إلى واجهة إدارة المرشدة')+'</p>'+btn('login',T('התחברות דרך הדשבורד','الدخول عبر لوحة التحكم'))+'</section>'}
let isAdmin=false,demo=null;
function home(){app.innerHTML='<section class="panel hero"><h1>'+T('קונפליקט','تضارب المصالح')+'</h1><h2>'+T('עפות לחלל','نحلّق إلى الفضاء')+'</h2></section><section class="panel"><h2>'+T('משחק חדש','لعبة جديدة')+'</h2><label>'+T('מספר המשתתפות בכיתה','عدد الطالبات في الصف')+'<input id="count" type="number" min="8" max="35" step="1" value="24"></label><p id="preview"></p><div id="sizes" class="grid"></div><p>'+btn('create',T('יצירת קוד הצטרפות','إنشاء رمز الانضمام'))+'</p></section>';
 const update=()=>{const n=+$('#count').value,valid=Number.isInteger(n)&&n>=8&&n<=35;$('#sizes').innerHTML=valid?summary(n):'';$('#preview').textContent=valid?T('חלוקה צפויה: ','التقسيم المتوقع: ')+sizes(n).length+T(' צוותים',' فرق'):T('יש להזין מספר בין 8 ל־35','أدخلي عدداً بين 8 و35');$('[data-act=create]').disabled=!valid};$('#count').oninput=update;update();if(isAdmin)app.insertAdjacentHTML('beforeend','<section class="panel"><h2>'+T('מצב הדגמה – אדמין בלבד','وضع العرض التجريبي – للمسؤول فقط')+'</h2><p>'+T('התנסות בחלוקת צוותים וכרטיסים עם 8 משתתפות מדומות.','تجربة فردية مع 8 مشاركات افتراضيات دون غرفة حقيقية.')+'</p>'+btn('demo-open',T('פתיחת הדגמה','فتح العرض التجريبي'))+'</section>')}
function invite(){const u=new URL(location.pathname,location.origin);u.searchParams.set('join',state.code);return u.href}
function lobby(){
 if(student){app.innerHTML='<section class="panel center"><h1>'+T('הצטרפת בהצלחה!','انضممتِ بنجاح!')+'</h1><p>'+T('המתיני להפעלת המשחק על ידי המדריכה.','انتظري بدء اللعبة من قبل المرشدة.')+'</p><p>'+T('הצוות והכרטיס יופיעו לאחר ההפעלה.','سيظهر فريقكِ وبطاقتكِ بعد بدء اللعبة.')+'</p></section>';return}
 let link=invite();
 app.innerHTML='<section class="panel center"><h1>'+T('חדר המתנה','غرفة الانتظار')+'</h1><div class="clock">'+state.joined+' / '+state.expected+'</div><p>'+T('תלמידות הצטרפו','طالبات انضممن')+'</p><div id="qr" aria-label="QR"></div><h2 dir="ltr">'+esc(state.code)+'</h2><a dir="ltr" style="overflow-wrap:anywhere" href="'+esc(link)+'" target="_blank" rel="noopener">'+esc(link)+'</a><p>'+btn('copy',T('העתקת קישור','نسخ الرابط'))+'</p>'+btn('activate',T('הפעלת המשחק וחלוקת צוותים','بدء اللعبة وتقسيم الفرق'),state.joined!==state.expected)+'</section><section class="panel"><label>'+T('עדכון מספר המשתתפות','تحديث عدد الطالبات')+'<input id="expected" type="number" min="'+Math.max(8,state.joined)+'" max="35" value="'+state.expected+'"></label><p>'+btn('expected',T('עדכון מספר','تحديث العدد'))+'</p><div class="grid">'+summary(state.expected)+'</div><p>'+btn('close',T('סגירת המשחק','إغلاق اللعبة'))+'</p></section>';
 try{const qr=window.qrcode(0,'M');qr.addData(link);qr.make();$('#qr').innerHTML=qr.createSvgTag(5,20)}catch{$('#qr').textContent=T('אפשר להשתמש בקישור הישיר.','يمكن استخدام الرابط المباشر.')}
}
function studentCard(p){
 return '<section class="panel center team-number"><p>'+T('הצוות שלך','فريقكِ')+'</p><h1>'+p.team+'</h1></section><button type="button" class="secret-card '+(revealed?'is-revealed':'')+'" data-act="toggle-card" aria-expanded="'+revealed+'">'+(revealed?cardHTML(p.card)+'<span>'+T('לחצי להסתרת הכרטיס','اضغطي لإخفاء البطاقة')+'</span>':'<span class="secret-lock" aria-hidden="true">🔒</span><strong>'+T('האינטרס הסודי שלי','مصلحتي السرّية')+'</strong><span>'+T('לחצי לחשיפת הכרטיס','اضغطي لكشف البطاقة')+'</span>')+'</button><p class="center muted">'+T('שמרי על הכרטיס בסוד. המשיכי בהתאם להנחיות המדריכה.','حافظي على سرية البطاقة وتابعي وفق تعليمات المرشدة.')+'</p>';
}
function teacherTeams(teams,resetAct='reset',closeAct='close'){
 return '<section class="panel"><h2>'+T('חלוקת הצוותים','تقسيم الفرق')+'</h2><div class="grid">'+teams.map(t=>'<div class="team">'+T('צוות','فريق')+' '+t.id+' · '+t.size+'</div>').join('')+'</div><p>'+T('החלוקה הושלמה. ממשיכות בפעילות בכיתה בהנחיית המדריכה.','اكتمل التقسيم. تابعي النشاط في الصف بإرشاد المرشدة.')+'</p><div class="row">'+btn(resetAct,T('איפוס החלוקה','إعادة التقسيم'))+btn(closeAct,T('סגירת המשחק','إغلاق اللعبة'))+'</div></section>';
}
function closed(admin,newAct='new'){
 return '<section class="panel center"><h1>'+T('המשחק הסתיים','انتهت اللعبة')+'</h1>'+(admin?btn(newAct,T('משחק חדש','لعبة جديدة')):'')+'</section>';
}
function render(force=false){
 if(demo){renderDemo();return}
 if(!student&&!authorized){loginPanel();return}
 if(!room&&!student){home();return}
 if(!state){app.innerHTML='<section class="panel center">'+T('מתחברות למשחק…','جارٍ الاتصال باللعبة…')+'</section>';return}
 const phase=state.stage===7?7:state.stage<0?-1:0;
 const k=JSON.stringify([lang,phase,state.revision,state.team,state.joined,state.expected,state.card,state.teams,revealed]);
 if(!force&&k===last)return;last=k;
 if(phase===-1){lobby();return}
 if(phase===7){app.innerHTML=closed(state.admin);return}
 app.innerHTML=state.admin?teacherTeams(state.teams):studentCard(state);
}
function accept(s){
 if(!state||state.revision!==s.revision||state.team!==s.team||state.card!==s.card||s.stage<0||s.stage===7)revealed=false;
 state=s;room=s.room||room;render();
}
async function authenticate(){const me=await api('teacher.me');isAdmin=me.is_admin===true;authorized=true;render(true);if(room)await refresh()}
async function refresh(){if(demo)return;if(busy||(!student&&(!authorized||!room)))return;if(document.hidden)return;busy=true;try{accept(await api(student?(room?'player.state':'player.join'):'teacher.state'));$('#error').textContent=''}catch(e){error(e);if(e.message==='unauthorized'&&!student){authorized=false;loginPanel()}}finally{busy=false}}

function renderDemo(){
 if(!isAdmin||!demo)return;
 const d=demo,p=d.players.find(x=>x.id===d.view),teacher=!p;
 const selector='<label>'+T('תצוגה','العرض')+' <select id="demo-view"><option value="0">'+T('מדריכה','المرشدة')+'</option>'+d.players.map(x=>'<option value="'+x.id+'" '+(d.view===x.id?'selected':'')+'>'+T('תלמידה','طالبة')+' '+x.id+'</option>').join('')+'</select></label>';
 app.innerHTML='<section class="panel"><h2>'+T('מצב הדגמה – אדמין בלבד','وضع العرض التجريبي – للمسؤول فقط')+'</h2><p>'+T('8 משתתפות מדומות · ללא משחק אמיתי','8 مشاركات افتراضيات · دون لعبة حقيقية')+'</p>'+btn('demo-exit',T('יציאה מהדגמה','الخروج من العرض'))+'<p>'+selector+'</p></section>';
 if(d.stage===-1)app.insertAdjacentHTML('beforeend','<section class="panel center"><h2>'+T('חדר המתנה – הדגמה','غرفة الانتظار – عرض تجريبي')+'</h2><p>'+T(teacher?'8 / 8 משתתפות הצטרפו':'הצטרפת בהצלחה! המתיני להפעלת המשחק.',teacher?'8 / 8 مشاركات انضممن':'انضممتِ بنجاح! انتظري بدء اللعبة.')+'</p>'+(teacher?btn('demo-activate',T('הפעלת המשחק וחלוקת צוותים','بدء اللعبة وتقسيم الفرق'))+btn('demo-close',T('סגירת המשחק','إغلاق اللعبة')):'')+'</section>');
 else if(d.stage===7)app.insertAdjacentHTML('beforeend',closed(teacher,'demo-reset'));
 else app.insertAdjacentHTML('beforeend',teacher?teacherTeams([1,2].map(id=>({id,size:d.players.filter(x=>x.team===id).length})),'demo-reset','demo-close'):studentCard(p));
 $('#demo-view').onchange=e=>{d.view=+e.target.value;revealed=false;renderDemo()};
}
async function openDemo(){if(!isAdmin||!authorized||student)throw Error('forbidden');const data=await api('teacher.demo');demo={players:data.players,stage:-1,view:0};revealed=false;renderDemo()}
app.addEventListener('click',async e=>{
 let b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act;
 if(a==='toggle-card'){revealed=!revealed;render(true);return}
 if(a==='copy'){try{await navigator.clipboard.writeText(invite());b.textContent=T('הועתק','تم النسخ')}catch{prompt(T('העתיקי את הקישור','انسخي الرابط'),invite())}return}
 if(busy)return;busy=true;try{
 if(a==='demo-open'||a==='demo-reset'){if(a==='demo-reset'&&demo?.stage===0&&!confirm(T('לאפס את החלוקה?','إعادة التقسيم؟')))return;await openDemo()}
 else if(a==='demo-exit'){demo=null;last='';render(true)}
 else if(demo){if(a==='demo-activate')demo.stage=0;else if(a==='demo-close'){if(!confirm(T('לסגור את המשחק?','إغلاق اللعبة؟')))return;demo.stage=7}revealed=false;renderDemo()}
 else if(a==='login'){await dashboardLogin();await authenticate()}
 else if(a==='create'){const n=+$('#count').value;if(!Number.isInteger(n)||n<8||n>35)throw Error('invalid_request');const s=await api('teacher.create',{expected:n});history.replaceState(null,'',location.pathname+'?room='+s.room);accept(s)}
 else if(a==='new'){location.href=location.pathname}
 else{if(a==='reset'&&!confirm(T('לאפס את החלוקה ולהחזיר את כולן לחדר ההמתנה?','إعادة التقسيم وإرجاع الجميع إلى غرفة الانتظار؟')))return;if(a==='close'&&!confirm(T('לסגור את המשחק לכל המשתתפות?','إغلاق اللعبة لجميع المشاركات؟')))return;accept(await api('teacher.control',{command:a,revision:state.revision,...(a==='expected'?{expected:+$('#expected').value}:{})}))}
 $('#error').textContent='';
 }catch(e){error(e)}finally{busy=false}
});
if(student){render(true);refresh()}else{render(true);if(sessionStorage.getItem('inspiration-teacher-access'))authenticate().catch(error)}
pollTimer=setInterval(refresh,5000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
