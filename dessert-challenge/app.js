import {dashboardLogin,SUPABASE_URL,PUBLISHABLE_KEY} from '../inspiration/common.js';
const $=s=>document.querySelector(s),app=$('#app'),q=new URLSearchParams(location.search);
const student=q.has('join'),code=(q.get('join')||'').toUpperCase();
let room=student?null:q.get('room'),token=null,lang=localStorage.getItem('dessertLang')||'he',state=null,busy=false,last='',stamp=0,authorized=false,pollTimer;
const T=(h,a)=>lang==='ar'?a:h,tr=a=>T(...a),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
if(student){const key='conflict:player:'+code;token=localStorage.getItem(key);if(!/^[0-9a-f]{64}$/.test(token||'')){token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');localStorage.setItem(key,token)}}
const titles=[['הצגת האתגר והתארגנות','عرض التحدّي والاستعداد'],['חלוקת הכרטיסים הסודיים','توزيع البطاقات السرّية'],['תכנון ראשוני','التخطيط الأولي'],['שינוי בתוכנית!','تغيير في الخطّة!'],['חשיפת האינטרסים ועיבוד','كشف المصالح ومناقشتها'],['ששת כובעי החשיבה','قبّعات التفكير الستّ'],['הצגת הקינוחים','عرض الحلويات']],dur=[3,2,5,5,5,7,3];
const cards=[null,
['#cf347d',['הטעם לפני הכול','الطعم قبل كل شيء'],['מבחינתך, קינוח טוב חייב להיות עשיר ומפנק.','بالنسبة إليكِ، يجب أن تكون الحلوى غنيّة ولذيذة.'],[['מתוק במיוחד','حلوى شديدة الحلاوة'],['לפחות שישה מרכיבים','ستة مكوّنات على الأقل'],['מנה גדולה ומרשימה','حصة كبيرة ومميّزة']]],
['#008b9d',['פחות זה יותר','البساطة أجمل'],['מבחינתך, קינוח יפה הוא קינוח פשוט ואלגנטי.','بالنسبة إليكِ، جمال الحلوى يكمن في بساطتها وأناقتها.'],[['קינוח בגודל ביס','حلوى بحجم لقمة واحدة'],['שני צבעים בלבד','لونان فقط'],['עיצוב נקי ומינימליסטי','تصميم بسيط وأنيق']]],
['#8250b5',['בלי גבולות לדמיון','خيال بلا حدود'],['מבחינתך, קינוח צריך להפתיע ולמשוך תשומת לב.','بالنسبة إليكِ، يجب أن تكون الحلوى مفاجئة وملفتة للنظر.'],[['לפחות ארבעה צבעים','أربعة ألوان على الأقل'],['שילוב טעמים לא שגרתי','مزيج غير مألوف من النكهات'],['צורה מקורית ומפתיעה','شكل مبتكر ومفاجئ']]],
['#ac7b13',['פשוט ומהיר','بسيطة وسريعة'],['מבחינתך, אין צורך להסתבך כדי ליצור קינוח מוצלח.','بالنسبة إليكِ، لا حاجة إلى التعقيد لتحضير حلوى ناجحة.'],[['עד שלושה מרכיבים','ثلاثة مكوّنات كحدّ أقصى'],['עד חמש דקות הכנה','خمس دقائق للتحضير كحدّ أقصى'],['ללא קישוטים מורכבים','دون زينة معقّدة']]],
['#308461',['בריא ומפתיע','صحّية ومفاجئة'],['מבחינתך, קינוח יכול להיות טעים גם בלי הרבה סוכר.','بالنسبة إليكِ، يمكن أن تكون الحلوى لذيذة دون الكثير من السكر.'],[['מעט סוכר','كمية قليلة من السكر'],['שילוב פירות טריים','استخدام الفواكه الطازجة'],['קישוט מושקע ומיוחד','زينة مميّزة ومبتكرة']]]];
const hats=[['🔵','ניהול הדיון','إدارة النقاش','נבחן יחד את ההחלטה שלנו.','لنفحص قرارنا معًا.'],['⚪','עובדות','المعلومات والحقائق','מהן הדרישות שעלינו לעמוד בהן?','ما الشروط التي يجب علينا الالتزام بها؟'],['🔴','רגשות','المشاعر','איך כל אחת מרגישה לגבי ההחלטה?','كيف تشعر كل واحدة تجاه القرار؟'],['🟡','יתרונות','الإيجابيات','מה מוצלח בהחלטה שקיבלנו?','ما الجوانب الإيجابية في قرارنا؟'],['⚫','ביקורת וזהירות','النقد والحذر','מה עדיין לא עובד או דורש שיפור?','ما الذي لا ينجح بعد أو يحتاج إلى تحسين؟'],['🟢','יצירתיות','الإبداع','איך אפשר לשלב בין הרצונות השונים?','كيف يمكننا الجمع بين الرغبات المختلفة؟'],['🔵','ניהול והכרעה','إدارة التفكير واتّخاذ القرار','מהי ההחלטה הסופית שלנו?','ما قرارنا النهائي؟']];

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

function body(){let s=state.stage;
if(s===0||s===2)return '<section class="panel"><h1>'+T('מתכננות קינוח אחד!','نخطّط لحلوى واحدة!')+'</h1><p>'+T('מסעדת החלל מחפשת את קינוח הדגל שלה. תכננו יחד קינוח אחד על דף המשימה הקבוצתי.','يبحث مطعم الفضاء عن حلوى مميّزة. خطّطن معًا لحلوى واحدة على ورقة العمل الجماعية.')+'</p><p>'+T('שם • מרכיבים • טעם וצבעים • זמן הכנה • מראה הקינוח','الاسم • المكوّنات • النكهة والألوان • مدّة التحضير • شكل الحلوى')+'</p><b>'+T('מותר לשכנע ולהתפשר. אסור לחשוף או להקריא את הכרטיס.','يمكنكنّ الإقناع والتنازل، لكن لا تكشفن البطاقة ولا تقرأنها بصوت عالٍ.')+'</b></section>';
if(s===1)return '<section class="panel center"><h2>'+T('האינטרס הסודי שלי','مصلحتي السرّية')+'</h2>'+(state.admin?'<p>'+T('כל תלמידה קוראת את הכרטיס האישי בטלפון שלה. אין לחשוף אותו לחברות הצוות.','تقرأ كل طالبة بطاقتها على هاتفها دون كشفها لزميلاتها.')+'</p>':cardHTML(state.card)+'<p>'+T('אל תציגי או תקריאי את הכרטיס.','لا تعرضي البطاقة ولا تقرئيها بصوت عالٍ.')+'</p>')+'</section>';
if(s===3)return '<section class="panel card" style="--accent:#d12d70"><h1>'+T('שינוי בתוכנית!','تغيير في الخطّة!')+'</h1><p>'+T('מבקרת המסעדות עדכנה את תנאי התחרות.','حدّثت ناقدة المطاعم شروط المسابقة.')+'</p><ul><li>'+T('עד חמישה מרכיבים','خمسة مكوّنات كحدّ أقصى')+'</li><li>'+T('עד חמש דקות הכנה','خمس دقائق للتحضير كحدّ أقصى')+'</li><li>'+T('אלמנט מקורי ומפתיע','عنصر مبتكر ومفاجئ')+'</li></ul><h2>'+T('האם הקינוח שלכן עדיין מתאים?','هل ما زالت الحلوى التي اخترتنّها مناسبة؟')+'</h2></section>';
if(s===4)return '<section class="panel"><h2>'+T('חושפות את האינטרסים','نكشف المصالح')+'</h2><p>'+T('עכשיו מותר לשתף את הכרטיסים.','الآن يمكنكنّ مشاركة البطاقات.')+'</p><ul>'+[['למה היו ביניכן חילוקי דעות?','لماذا اختلفت آراؤكنّ؟'],['האם כולן הצליחו להביע עמדה?','هل تمكّنت كل واحدة منكنّ من التعبير عن رأيها؟'],['על מה היה קשה לוותר?','ما الذي كان من الصعب التنازل عنه؟'],['האם מצאתן פתרון משותף?','هل توصّلتنّ إلى حلّ مشترك؟']].map(x=>'<li>'+tr(x)+'</li>').join('')+'</ul></section>'+(state.cards?'<div class="grid">'+state.cards.map(cardHTML).join('')+'</div>':'');
if(s===5){let h=hats[state.hat];return '<section class="panel center"><div class="hat">'+h[0]+'</div><h1>'+T(h[1],h[2])+'</h1><h2>'+T(h[3],h[4])+'</h2><p>'+T('כולן חושבות באותה זווית. דונו יחד.','فكّرن جميعًا من الزاوية نفسها وناقشن معًا.')+'</p>'+(state.admin?btn('hat',T('הכובע הבא','القبّعة التالية'),state.hat===6):'')+'</section>'}
return '<section class="panel"><h1>'+T('ההחלטה הסופית','القرار النهائي')+'</h1><p>'+T('הציגו את הקינוח ואת השינוי המרכזי שביצעתן בעקבות הדיון.','اعرضن الحلوى واذكرن التغيير الأساسي الذي أجريتنّه بعد النقاش.')+'</p><b>'+T('חוזרות לצוותי המיזם ומקבלות החלטה לגבי המוצר.','عدن إلى فرق المبادرة واتّخذن قرارًا بشأن المنتج.')+'</b></section>'}

function sizes(n){return Array.from({length:Math.floor(n/3)},(_,i)=>3+(i<n%3?1:0))}
function summary(n){return sizes(n).map((v,i)=>'<span class="team">'+T('צוות','فريق')+' '+(i+1)+' · '+v+'</span>').join('')}
function loginPanel(){app.innerHTML='<section class="panel center"><h1>'+T('קונפליקט','تضارب المصالح')+'</h1><p>'+T('כניסה לממשק ניהול המדריכה','الدخول إلى واجهة إدارة المرشدة')+'</p>'+btn('login',T('התחברות דרך הדשבורד','الدخول عبر لوحة التحكم'))+'</section>'}
let isAdmin=false,demo=null;
function home(){app.innerHTML='<section class="panel hero"><h1>'+T('קונפליקט','تضارب المصالح')+'</h1><h2>'+T('אתגר הקינוח','تحدّي الحلوى')+'</h2></section><section class="panel"><h2>'+T('משחק חדש','لعبة جديدة')+'</h2><label>'+T('מספר המשתתפות בכיתה','عدد الطالبات في الصف')+'<input id="count" type="number" min="8" max="35" step="1" value="24"></label><p id="preview"></p><div id="sizes" class="grid"></div><p>'+btn('create',T('יצירת קוד הצטרפות','إنشاء رمز الانضمام'))+'</p></section>';
 const update=()=>{const n=+$('#count').value,valid=Number.isInteger(n)&&n>=8&&n<=35;$('#sizes').innerHTML=valid?summary(n):'';$('#preview').textContent=valid?T('חלוקה צפויה: ','التقسيم المتوقع: ')+sizes(n).length+T(' צוותים',' فرق'):T('יש להזין מספר בין 8 ל־35','أدخلي عدداً بين 8 و35');$('[data-act=create]').disabled=!valid};$('#count').oninput=update;update();if(isAdmin)app.insertAdjacentHTML('beforeend','<section class="panel"><h2>'+T('מצב הדגמה – אדמין בלבד','وضع العرض التجريبي – للمسؤول فقط')+'</h2><p>'+T('התנסות אישית עם 8 משתתפות מדומות, ללא חדר אמיתי.','تجربة فردية مع 8 مشاركات افتراضيات دون غرفة حقيقية.')+'</p>'+btn('demo-open',T('פתיחת הדגמה','فتح العرض التجريبي'))+'</section>')}
function invite(){const u=new URL(location.pathname,location.origin);u.searchParams.set('join',state.code);return u.href}
function lobby(){
 if(student){app.innerHTML='<section class="panel center"><h1>'+T('הצטרפת בהצלחה!','انضممتِ بنجاح!')+'</h1><p>'+T('המתיני להפעלת המשחק על ידי המדריכה.','انتظري بدء اللعبة من قبل المرشدة.')+'</p><p>'+T('הצוות והכרטיס יופיעו לאחר ההפעלה.','سيظهر فريقكِ وبطاقتكِ بعد بدء اللعبة.')+'</p></section>';return}
 let link=invite();
 app.innerHTML='<section class="panel center"><h1>'+T('חדר המתנה','غرفة الانتظار')+'</h1><div class="clock">'+state.joined+' / '+state.expected+'</div><p>'+T('תלמידות הצטרפו','طالبات انضممن')+'</p><div id="qr" aria-label="QR"></div><h2 dir="ltr">'+esc(state.code)+'</h2><a dir="ltr" style="overflow-wrap:anywhere" href="'+esc(link)+'" target="_blank" rel="noopener">'+esc(link)+'</a><p>'+btn('copy',T('העתקת קישור','نسخ الرابط'))+'</p>'+btn('activate',T('הפעלת המשחק וחלוקת צוותים','بدء اللعبة وتقسيم الفرق'),state.joined!==state.expected)+'</section><section class="panel"><label>'+T('עדכון מספר המשתתפות','تحديث عدد الطالبات')+'<input id="expected" type="number" min="'+Math.max(8,state.joined)+'" max="35" value="'+state.expected+'"></label><p>'+btn('expected',T('עדכון מספר','تحديث العدد'))+'</p><div class="grid">'+summary(state.expected)+'</div></section>';
 try{const qr=window.qrcode(0,'M');qr.addData(link);qr.make();$('#qr').innerHTML=qr.createSvgTag(5,20)}catch{$('#qr').textContent=T('אפשר להשתמש בקישור הישיר.','يمكن استخدام الرابط المباشر.')}
}
function drawClock(){let e=$('#clock');if(!e||!state)return;let n=Math.max(0,state.remaining-(state.running?Math.floor((Date.now()-stamp)/1000):0));e.textContent=String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')}
function render(force=false){
 if(demo){renderDemo();return}
 if(!student&&!authorized){loginPanel();return}
 if(!room&&!student){home();return}
 if(!state){app.innerHTML='<section class="panel center">'+T('מתחברות למשחק…','جارٍ الاتصال باللعبة…')+'</section>';return}
 let k=JSON.stringify([lang,state.stage,state.hat,state.running,state.revision,state.team,state.joined,state.expected,state.cards,state.card,state.teams]);
 if(force||k!==last){last=k;
 if(state.stage===-1){lobby();return}
 if(state.stage===7){app.innerHTML='<section class="panel center"><h1>'+T('המשחק הסתיים','انتهت اللعبة')+'</h1>'+(state.admin?btn('new',T('משחק חדש','لعبة جديدة')):'')+'</section>';return}
 app.innerHTML='<section class="panel center"><p>'+(state.admin?T('מסך מדריכה','شاشة المرشدة'):T('הצוות שלך','فريقكِ')+' '+state.team)+' · '+(state.stage+1)+' / 7</p><h2>'+tr(titles[state.stage])+'</h2><div class="clock" id="clock"></div>'+(state.admin?'<div class="row">'+btn(state.running?'pause':'start',state.running?T('השהיה','إيقاف مؤقت'):T('הפעלת טיימר','بدء المؤقّت'))+btn('reset',T('איפוס זמן','إعادة ضبط الوقت'))+btn('next',state.stage===6?T('סיום המשחק','إنهاء اللعبة'):T('לשלב הבא','المرحلة التالية'))+'</div>':'')+'</section>'+(!state.admin&&state.stage===0?'<section class="panel"><h2>'+T('הכרטיס הסודי שלך','بطاقتكِ السرية')+'</h2>'+cardHTML(state.card)+'<p>'+T('מצאי את חברות הצוות שלך. אל תחשפי את הכרטיס.','ابحثي عن زميلات فريقكِ ولا تكشفي البطاقة.')+'</p></section>':'')+body()+(state.admin?'<section class="panel"><h2>'+T('חלוקת הצוותים','تقسيم الفرق')+'</h2><div class="grid">'+state.teams.map(t=>'<div class="team">'+T('צוות','فريق')+' '+t.id+' · '+t.size+'</div>').join('')+'</div></section><section class="panel">'+titles.map((x,i)=>'<p class="'+(i===state.stage?'active':'muted')+'">'+(i+1)+'. '+tr(x)+' · '+dur[i]+'</p>').join('')+'</section>':'');
 }drawClock()
}
function accept(s){state=s;room=s.room||room;stamp=Date.now();render()}
async function authenticate(){const me=await api('teacher.me');isAdmin=me.is_admin===true;authorized=true;render(true);if(room)await refresh()}
async function refresh(){if(demo)return;if(busy||(!student&&(!authorized||!room)))return;if(document.hidden)return;busy=true;try{accept(await api(student?(room?'player.state':'player.join'):'teacher.state'));$('#error').textContent=''}catch(e){error(e);if(e.message==='unauthorized'&&!student){authorized=false;loginPanel()}}finally{busy=false}}

function renderDemo(){
 if(!isAdmin||!demo)return;
 const d=demo,p=d.players.find(x=>x.id===d.view),teacher=!p;
 const old=state;
 state={stage:d.stage,hat:d.hat,admin:teacher,team:p?.team,card:p?.card,cards:p&&d.stage>=4?d.players.filter(x=>x.team===p.team).map(x=>x.card):undefined};
 try{
 const selector='<label>'+T('תצוגה','العرض')+' <select id="demo-view"><option value="0">'+T('מדריכה','المرشدة')+'</option>'+d.players.map(x=>'<option value="'+x.id+'" '+(d.view===x.id?'selected':'')+'>'+T('תלמידה','طالبة')+' '+x.id+'</option>').join('')+'</select></label>';
 app.innerHTML='<section class="panel"><h2>'+T('מצב הדגמה – אדמין בלבד','وضع العرض التجريبي – للمسؤول فقط')+'</h2><p>'+T('8 משתתפות מדומות · ללא משחק אמיתי','8 مشاركات افتراضيات · دون لعبة حقيقية')+'</p><div class="row">'+btn('demo-reset',T('איפוס והגרלה מחדש','إعادة الضبط والتوزيع'))+btn('demo-exit',T('יציאה מהדגמה','الخروج من العرض'))+'</div><p>'+selector+'</p><div class="row">'+btn('demo-prev',T('שלב קודם','المرحلة السابقة'),d.stage===-1)+btn('demo-next',d.stage===-1?T('הפעלת המשחק','بدء اللعبة'):T('שלב הבא','المرحلة التالية'),d.stage===7)+'</div>'+(d.stage===5?'<p class="row">'+btn('demo-hat-prev',T('כובע קודם','القبعة السابقة'),d.hat===0)+btn('demo-hat-next',T('כובע הבא','القبعة التالية'),d.hat===6)+'</p>':'')+'</section>';
 if(d.stage===-1){app.insertAdjacentHTML('beforeend','<section class="panel center"><h2>'+T('חדר המתנה – הדגמה','غرفة الانتظار – عرض تجريبي')+'</h2><p>'+T(teacher?'8 / 8 משתתפות הצטרפו':'הצטרפת בהצלחה! המתיני להפעלת המשחק.',teacher?'8 / 8 مشاركات انضممن':'انضممتِ بنجاح! انتظري بدء اللعبة.')+'</p></section>')}
 else if(d.stage===7){app.insertAdjacentHTML('beforeend','<section class="panel center"><h2>'+T('המשחק הסתיים','انتهت اللعبة')+'</h2></section>')}
 else{
 app.insertAdjacentHTML('beforeend','<section class="panel center"><p>'+(teacher?T('מסך מדריכה','شاشة المرشدة'):T('תלמידה','طالبة')+' '+p.id+' · '+T('צוות','فريق')+' '+p.team)+'</p><h2>'+tr(titles[d.stage])+'</h2><p>'+dur[d.stage]+' '+T('דקות במצב רגיל','دقائق في الوضع العادي')+'</p></section>'+(!teacher&&d.stage===0?cardHTML(p.card):'')+body()+(teacher?'<section class="panel"><h2>'+T('חלוקת הצוותים','تقسيم الفرق')+'</h2><div class="grid">'+[1,2].map(i=>'<div class="team">'+T('צוות','فريق')+' '+i+' · 4</div>').join('')+'</div></section>':''));
 }
 $('#demo-view').onchange=e=>{d.view=+e.target.value;renderDemo()};
 }finally{state=old}
}
async function openDemo(){if(!isAdmin||!authorized||student)throw Error('forbidden');const data=await api('teacher.demo');demo={players:data.players,stage:-1,hat:0,view:0};renderDemo()}

app.addEventListener('click',async e=>{
 let b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act;
 if(a==='copy'){try{await navigator.clipboard.writeText(invite());b.textContent=T('הועתק','تم النسخ')}catch{prompt(T('העתיקי את הקישור','انسخي الرابط'),invite())}return}
 if(busy)return;busy=true;try{
 if(a==='demo-open'||a==='demo-reset'){await openDemo()}
 else if(a==='demo-exit'){demo=null;last='';render(true)}
 else if(demo){if(a==='demo-next'){demo.stage=Math.min(7,demo.stage+1);demo.hat=0}else if(a==='demo-prev'){demo.stage=Math.max(-1,demo.stage-1);demo.hat=0}else if(a==='demo-hat-next'||a==='hat'){demo.hat=Math.min(6,demo.hat+1)}else if(a==='demo-hat-prev'){demo.hat=Math.max(0,demo.hat-1)}renderDemo()}
 else if(a==='login'){await dashboardLogin();await authenticate()}
 else if(a==='create'){const n=+$('#count').value;if(!Number.isInteger(n)||n<8||n>35)throw Error('invalid_request');const s=await api('teacher.create',{expected:n});history.replaceState(null,'',location.pathname+'?room='+s.room);accept(s)}
 else if(a==='new'){location.href=location.pathname}
 else{accept(await api('teacher.control',{command:a,revision:state.revision,...(a==='expected'?{expected:+$('#expected').value}:{})}))}
 $('#error').textContent='';
 }catch(e){error(e)}finally{busy=false}
});
if(student){render(true);refresh()}else{render(true);if(sessionStorage.getItem('inspiration-teacher-access'))authenticate().catch(error)}
pollTimer=setInterval(refresh,5000);setInterval(drawClock,250);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
