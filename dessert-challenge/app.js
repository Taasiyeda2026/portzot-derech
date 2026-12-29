import {dashboardLogin,SUPABASE_URL,PUBLISHABLE_KEY} from '../inspiration/common.js';
const $=s=>document.querySelector(s),app=$('#app'),q=new URLSearchParams(location.search);
const student=q.has('join'),code=(q.get('join')||'').toUpperCase();
let revealed=false;let room=student?null:q.get('room'),token=null,lang=localStorage.getItem('dessertLang')||'he',state=null,busy=false,last='',stamp=0,authorized=false,pollTimer;
const T=(h,a)=>lang==='ar'?a:h,tr=a=>T(...a),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
if(student){const key='conflict:player:'+code;token=localStorage.getItem(key);if(!/^[0-9a-f]{64}$/.test(token||'')){token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');localStorage.setItem(key,token)}}
const cards=[null,["#cf347d",["הטעם לפני הכול","الطعم قبل كل شيء"],["מבחינתך, הסועדים צריכים לזכור את הטעם גם הרבה אחרי הארוחה.","بالنسبة إليكِ، يجب أن يتذكّر الضيوف الطعم حتى بعد انتهاء الوجبة بوقت طويل."],[["טעם מתוק ועשיר","طعم حلو وغني"],["לפחות 6 מרכיבים","ستة مكوّنات على الأقل"],["מנה גדולה ומפנקת","حصة كبيرة وفاخرة"]]],["#008b9d",["פחות זה יותר","البساطة أجمل"],["את מאמינה שקינוח קטן ומדויק יכול להרשים יותר מקינוח עמוס.","تؤمنين بأن حلوى صغيرة ومتقنة قد تكون أكثر إبهارًا من حلوى مزدحمة بالتفاصيل."],[["מנה בגודל ביס","حصة بحجم لقمة واحدة"],["שני צבעים בלבד","لونان فقط"],["מראה נקי ומינימליסטי","مظهر بسيط وأنيق"]]],["#8250b5",["בלי גבולות לדמיון","خيال بلا حدود"],["את רוצה להציע קינוח שאף מסעדה אחרת לא הייתה חושבת עליו.","تريدين تقديم حلوى لم يفكّر فيها أي مطعم آخر."],[["לפחות 4 צבעים","أربعة ألوان على الأقل"],["שילוב טעמים לא שגרתי","مزيج غير مألوف من النكهات"],["צורה מקורית וייחודית","شكل مبتكر وفريد"]]],["#ac7b13",["פשוט ומהיר","بسيطة وسريعة"],["חשוב לך שהלקוחות לא יחכו זמן רב לקבלת הקינוח.","يهمّكِ ألّا ينتظر الزبائن طويلًا للحصول على الحلوى."],[["עד 3 מרכיבים","ثلاثة مكوّنات كحد أقصى"],["עד 5 דקות הכנה","خمس دقائق للتحضير كحد أقصى"],["ללא קישוטים מורכבים","دون زينة معقّدة"]]],["#308461",["בריא ומפתיע","صحّية ومفاجئة"],["את רוצה להוכיח שקינוח יכול להיות מפנק גם בלי הרבה סוכר.","تريدين إثبات أن الحلوى يمكن أن تكون لذيذة دون الكثير من السكر."],[["מעט סוכר","كمية قليلة من السكر"],["שילוב פירות טריים","استخدام الفواكه الطازجة"],["הגשה מעוצבת ומושכת","تقديم جميل وجذّاب"]]],["#a77c24",["חושבת עסקית","تفكّرين بطريقة تجارية"],["חשוב לך שהקינוח יהיה משתלם למסעדה.","يهمّكِ أن تكون الحلوى مجدية اقتصاديًا للمطعم."],[["עלות הכנה נמוכה","تكلفة تحضير منخفضة"],["מרכיבים זמינים","مكوّنات متوفرة"],["הכנה קלה בכמויות","سهولة التحضير بكميات كبيرة"]]],["#bf497a",["כוכבת הרשת","نجمة التواصل الاجتماعي"],["את רוצה קינוח שכולם ירצו לצלם ולשתף ברשתות החברתיות.","تريدين حلوى يرغب الجميع في تصويرها ومشاركتها على شبكات التواصل الاجتماعي."],[["קינוח גבוה ומרשים","حلوى مرتفعة ومبهرة"],["קישוט בולט לעין","زينة ملفتة للنظر"],["אפקט הפתעה בהגשה","عنصر مفاجأة عند التقديم"]]],["#45699d",["הולכת על בטוח","تختارين المضمون"],["את מעדיפה קינוח שרוב הסועדים יאהבו וירצו להזמין.","تفضّلين حلوى يحبّها معظم الضيوف ويرغبون في طلبها."],[["טעמים מוכרים ואהובים","نكهات مألوفة ومحبوبة"],["מרכיבים נפוצים וזמינים","مكوّنات شائعة ومتوفرة"],["צורת הגשה קלאסית","طريقة تقديم كلاسيكية"]]]];
const dessertNames=[null,["פיצוץ שוקולד","انفجار الشوكولاتة"],["ביס מושלם","لقمة مثالية"],["גלקסיה מתוקה","مجرّة حلوة"],["ענן של פירות","سحابة الفواكه"],["טבעת שבתאי","حلقة زحل"],["כוכב וניל","نجمة الفانيلا"],["קפסולת קרמל","كبسولة الكراميل"],["מסלול מנגו","مدار المانجو"],["פנינת הירח","لؤلؤة القمر"],["סופרנובה","سوبرنوفا"],["אורורה","الشفق القطبي"],["שביט פריך","مذنّب مقرمش"]];
const cardAsset=(kind,id)=>['interest','dessert'].includes(kind)&&Number.isInteger(id)&&id>=1&&id<=(kind==='interest'?8:12)?kind+'/'+kind+'_'+String(id).padStart(2,'0')+'.webp':null;
function language(){document.documentElement.lang=lang;$('#lang').textContent=T('العربية','עברית');$('#back').textContent=T('פורצות דרך','رائدات الطريق');localStorage.setItem('dessertLang',lang)}
$('#lang').onclick=()=>{lang=lang==='he'?'ar':'he';language();render(true)};language();
async function api(action,payload={}){
 const headers={'Content-Type':'application/json',apikey:PUBLISHABLE_KEY};
 if(action.startsWith('teacher.')){const access=sessionStorage.getItem('inspiration-teacher-access');if(!access)throw Error('unauthorized');headers.Authorization='Bearer '+access}
 const r=await fetch(SUPABASE_URL+'/functions/v1/dessert-challenge',{method:'POST',headers,body:JSON.stringify({action,payload:{mode:'conflict',room,code,...payload},token}),cache:'no-store',referrerPolicy:'no-referrer'});
 const j=await r.json();if(!r.ok)throw Error(j.error||'server_error');return j
}
function error(e){const codes={unauthorized:T('יש להתחבר מחדש דרך הדשבורד.','يجب تسجيل الدخول مجددًا.'),forbidden:T('אין הרשאה לפעולה.','لا يوجد إذن للعملية.'),room_unavailable:T('החדר אינו זמין.','الغرفة غير متاحة.'),room_closed:T('המשחק כבר התחיל וההצטרפות נסגרה.','بدأت اللعبة وأُغلق الانضمام.'),room_full:T('כל המקומות בחדר תפוסים.','الغرفة ممتلئة.'),not_ready:T('מספר המצטרפות אינו תואם למספר שהוגדר.','عدد المنضمات لا يطابق العدد المحدد.'),invalid_request:T('בדקי שמספר המשתתפות בין 1 ל־35.','تحققي من أن العدد بين 1 و35.'),stale:T('המצב השתנה, נסי שוב.','تغيرت الحالة، حاولي مجددًا.')};$('#error').textContent=codes[e.message]||T('לא ניתן להשלים את הפעולה. נסו שוב.','تعذّر إتمام العملية. حاولن مجددًا.')}
const btn=(act,label,disabled=false)=>'<button type="button" data-act="'+act+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
function cardHTML(id){
 const c=cards[id],src=cardAsset('interest',id);
 if(!c||!src)return '<span>'+T('הכרטיס אינו זמין.','البطاقة غير متاحة.')+'</span>';
 const mission=T('בחרי קינוח, נמקי את עמדתך ונסי לשכנע את חברות הצוות!','اختاري حلوى وبرّري موقفكِ وحاولي إقناع زميلاتكِ!');
 const secret=T('שמרי על האינטרס שלך בסוד!','حافظي على سرّية مصلحتكِ!');
 const alt=[tr(c[1]),tr(c[2]),...c[3].map(tr),mission,secret].join('. ');
 return '<section class="panel card interest-card" style="--accent:'+c[0]+'">'+(lang==='he'?'<img class="interest-art" src="'+src+'" alt="'+esc(alt)+'" hidden>':'')+'<div class="interest-copy"><h2 style="color:'+c[0]+'">'+esc(tr(c[1]))+'</h2><p>'+esc(tr(c[2]))+'</p><ul>'+c[3].map(x=>'<li>'+esc(tr(x))+'</li>').join('')+'</ul><p>'+esc(mission)+'</p><p><strong>'+esc(secret)+'</strong></p></div></section>';
}
// Keep readable text until the artwork is confirmed visible.
app.addEventListener('load',event=>{
 const img=event.target;
 if(!img.matches?.('.interest-art'))return;
 try{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=32;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,32,32);
  const pixels=ctx.getImageData(0,0,32,32).data;let visible=0;
  for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>64&&Math.max(pixels[i],pixels[i+1],pixels[i+2])>16)visible++;
  if(visible>=64){img.hidden=false;img.nextElementSibling.hidden=true;}
 }catch{/* Keep readable text. */}
},true);
function teamDesserts(ids){
 if(!Array.isArray(ids)||ids.length!==3||new Set(ids).size!==3||ids.some(id=>!cardAsset('dessert',id)))return '';
 return '<div class="team-desserts">'+ids.map((id,i)=>'<button type="button" class="dessert-preview" data-dessert-index="'+i+'" aria-haspopup="dialog" aria-label="'+esc(T('הגדלת כרטיס ','تكبير بطاقة ')+tr(dessertNames[id]))+'"><img loading="lazy" src="'+cardAsset('dessert',id)+'" alt="'+esc(tr(dessertNames[id]))+'"><span>'+String(id).padStart(2,'0')+' · '+esc(tr(dessertNames[id]))+'</span></button>').join('')+'</div>';
}

// Native modal stays outside the polling-driven app markup. No new tab or navigation.
const dessertDialog=document.createElement('dialog');
dessertDialog.className='dessert-dialog';
dessertDialog.setAttribute('aria-labelledby','dessert-view-title');
document.body.append(dessertDialog);
let dessertView=null,touchStart=null;
function showDessertView(){
 if(!dessertView)return;
 const {ids,index,zoom}=dessertView,id=ids[index];
 dessertDialog.innerHTML='<div class="dessert-modal"><div class="dessert-modal-head"><div><h2 id="dessert-view-title">'+esc(tr(dessertNames[id]))+'</h2><p class="dessert-position" aria-live="polite">'+T('קינוח ','الحلوى ')+(index+1)+T(' מתוך ',' من ')+ids.length+' · '+clockHTML()+'</p></div><button type="button" data-view="close" class="dessert-close" aria-label="'+T('סגירה','إغلاق')+'">×</button></div><div class="dessert-image-scroll'+(zoom?' is-zoomed':'')+'"><img class="dessert-large" src="'+cardAsset('dessert',id)+'" alt="'+esc(tr(dessertNames[id]))+'" draggable="false"></div><div class="dessert-modal-controls"><button type="button" data-view="prev" aria-label="'+T('הקינוח הקודם','الحلوى السابقة')+'">→</button><div class="dessert-dots" aria-label="'+T('מיקום בסדרה','الموضع في المجموعة')+'">'+ids.map((v,i)=>'<button type="button" data-view="jump" data-index="'+i+'" aria-label="'+T('קינוח ','الحلوى ')+(i+1)+'" aria-current="'+(i===index?'true':'false')+'">'+(i===index?'●':'○')+'</button>').join('')+'</div><button type="button" data-view="next" aria-label="'+T('הקינוח הבא','الحلوى التالية')+'">←</button></div><div class="dessert-modal-footer"><button type="button" data-view="zoom" aria-pressed="'+zoom+'">'+(zoom?T('הקטנה −','تصغير −'):T('הגדלה +','تكبير +'))+'</button><button type="button" data-view="close">'+T('חזרה למשחק','العودة إلى اللعبة')+'</button></div></div>';
 paintClocks();
 const scroll=dessertDialog.querySelector('.dessert-image-scroll');
 scroll.scrollTop=0;
}
function openDessertView(button){
 const grid=button.closest('.team-desserts');
 if(!grid||!state||state.stage<0||state.stage===7)return;
 const ids=Array.from(grid.querySelectorAll('[data-dessert-index]'),el=>{
  const match=el.querySelector('img')?.getAttribute('src')?.match(/^dessert\/dessert_(\d{2})\.webp$/);
  return match?Number(match[1]):null;
 });
 const index=Number(button.dataset.dessertIndex);
 if(ids.length!==3||new Set(ids).size!==3||ids.some(id=>!cardAsset('dessert',id))||!Number.isInteger(index)||index<0||index>=ids.length)return;
 dessertView={ids,index,zoom:false,trigger:button,revision:state.revision};
 showDessertView();
 dessertDialog.showModal();
 document.body.classList.add('dessert-modal-open');
 dessertDialog.querySelector('.dessert-close').focus({preventScroll:true});
}
function closeDessertView(){
 if(dessertDialog.open)dessertDialog.close();
}
function moveDessertView(index,focusAction){
 if(!dessertView)return;
 dessertView.index=(index+dessertView.ids.length)%dessertView.ids.length;
 dessertView.zoom=false;showDessertView();
 if(focusAction)dessertDialog.querySelector('[data-view="'+focusAction+'"]')?.focus({preventScroll:true});
}
dessertDialog.addEventListener('close',()=>{
 const trigger=dessertView?.trigger;
 dessertView=null;touchStart=null;
 document.body.classList.remove('dessert-modal-open');
 if(trigger?.isConnected)trigger.focus({preventScroll:true});
});
dessertDialog.addEventListener('click',e=>{
 if(e.target===dessertDialog){closeDessertView();return;}
 const b=e.target.closest('[data-view]');if(!b||!dessertView)return;
 switch(b.dataset.view){
  case 'close':closeDessertView();break;
  case 'prev':moveDessertView(dessertView.index-1,'prev');break;
  case 'next':moveDessertView(dessertView.index+1,'next');break;
  case 'jump':moveDessertView(Number(b.dataset.index));dessertDialog.querySelector('[data-view="jump"][aria-current="true"]')?.focus({preventScroll:true});break;
  case 'zoom':dessertView.zoom=!dessertView.zoom;showDessertView();dessertDialog.querySelector('[data-view="zoom"]')?.focus({preventScroll:true});break;
 }
});
dessertDialog.addEventListener('keydown',e=>{
 if(!dessertView||dessertView.zoom)return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();moveDessertView(dessertView.index+(e.key==='ArrowLeft'?1:-1),e.key==='ArrowLeft'?'next':'prev');}
});
dessertDialog.addEventListener('touchstart',e=>{
 touchStart=null;
 if(!dessertView||dessertView.zoom||e.touches.length!==1||!e.target.closest('.dessert-image-scroll'))return;
 touchStart={x:e.touches[0].clientX,y:e.touches[0].clientY};
},{passive:true});
dessertDialog.addEventListener('touchend',e=>{
 if(!touchStart||!dessertView||dessertView.zoom)return;
 const t=e.changedTouches[0],dx=t.clientX-touchStart.x,dy=t.clientY-touchStart.y;touchStart=null;
 if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.5)moveDessertView(dessertView.index+(dx>0?1:-1));
},{passive:true});
dessertDialog.addEventListener('touchcancel',()=>{touchStart=null;});

function sizes(n){const k=n===5?2:Math.max(1,Math.floor(n/3));return Array.from({length:k},(_,i)=>Math.floor(n/k)+(i<n%k?1:0))}
function summary(n){return sizes(n).map((v,i)=>'<span class="team">'+T('צוות','فريق')+' '+(i+1)+' · '+v+'</span>').join('')}
function loginPanel(){app.innerHTML='<section class="panel center"><h1>'+T('קונפליקט','تضارب المصالح')+'</h1><p>'+T('כניסה לממשק ניהול המדריכה','الدخول إلى واجهة إدارة المرشدة')+'</p>'+btn('login',T('התחברות דרך הדשבורד','الدخول عبر لوحة التحكم'))+'</section>'}
function home(){app.innerHTML='<section class="panel hero"><h1>'+T('קונפליקט','تضارب المصالح')+'</h1><h2>'+T('עפות לחלל','نحلّق إلى الفضاء')+'</h2></section><section class="panel"><h2>'+T('משחק חדש','لعبة جديدة')+'</h2><label>'+T('מספר המשתתפות בכיתה','عدد الطالبات في الصف')+'<input id="count" type="number" min="1" max="35" step="1" value="24"></label><p id="preview"></p><div id="sizes" class="grid"></div><p>'+btn('create',T('יצירת קוד הצטרפות','إنشاء رمز الانضمام'))+'</p></section>';
 const update=()=>{const n=+$('#count').value,valid=Number.isInteger(n)&&n>=1&&n<=35;$('#sizes').innerHTML=valid?summary(n):'';$('#preview').textContent=valid?T('חלוקה צפויה: ','التقسيم المتوقع: ')+sizes(n).length+T(' צוותים',' فرق'):T('יש להזין מספר בין 1 ל־35','أدخلي عدداً بين 1 و35');$('[data-act=create]').disabled=!valid};$('#count').oninput=update;update()}
function invite(){const u=new URL(location.pathname,location.origin);u.searchParams.set('join',state.code);return u.href}
function lobby(){
 if(student){app.innerHTML='<section class="panel center"><h1>'+T('הצטרפת בהצלחה!','انضممتِ بنجاح!')+'</h1><p>'+T('המתיני להפעלת המשחק על ידי המדריכה.','انتظري بدء اللعبة من قبل المرشدة.')+'</p><p>'+T('הצוות והכרטיס יופיעו לאחר ההפעלה.','سيظهر فريقكِ وبطاقتكِ بعد بدء اللعبة.')+'</p></section>';return}
 let link=invite();
 app.innerHTML='<section class="panel center"><h1>'+T('חדר המתנה','غرفة الانتظار')+'</h1><div class="clock">'+state.joined+' / '+state.expected+'</div><p>'+T('תלמידות הצטרפו','طالبات انضممن')+'</p><div id="qr" aria-label="QR"></div><h2 dir="ltr">'+esc(state.code)+'</h2><a dir="ltr" style="overflow-wrap:anywhere" href="'+esc(link)+'" target="_blank" rel="noopener">'+esc(link)+'</a><p>'+btn('copy',T('העתקת קישור','نسخ الرابط'))+'</p>'+btn('activate',T('הפעלת המשחק וחלוקת צוותים','بدء اللعبة وتقسيم الفرق'),state.joined!==state.expected)+'</section><section class="panel"><label>'+T('עדכון מספר המשתתפות','تحديث عدد الطالبات')+'<input id="expected" type="number" min="'+Math.max(1,state.joined)+'" max="35" value="'+state.expected+'"></label><p>'+btn('expected',T('עדכון מספר','تحديث العدد'))+'</p><div class="grid">'+summary(state.expected)+'</div><p>'+btn('close',T('סגירת המשחק','إغلاق اللعبة'))+'</p></section>';
 try{const qr=window.qrcode(0,'M');qr.addData(link);qr.make();$('#qr').innerHTML=qr.createSvgTag(5,20)}catch{$('#qr').textContent=T('אפשר להשתמש בקישור הישיר.','يمكن استخدام الرابط المباشر.')}
}
function challengeIntro(){
 return '<section class="panel challenge-intro"><img src="restaurant.webp" alt="'+T('מסעדת עפות לחלל','مطعم نحلّق إلى الفضاء')+'" width="1646" height="928">'+(lang==='ar'?'<div class="translated-title"><h1>'+T('מתכון לקונפליקט','وصفة لتضارب المصالح')+'</h1><h2>'+T('מסעדת ״עפות לחלל״','مطعم «نحلّق إلى الفضاء»')+'</h2></div>':'')+'<div class="intro-copy"><p><strong>'+T('ברוכה הבאה למסעדה הכי מדוברת בחלל!','أهلًا بكِ في أكثر المطاعم التي يتحدّث عنها الجميع في الفضاء!')+'</strong></p><p>'+T('לקראת השקת התפריט החדש, המסעדה מחפשת קינוח דגל מקורי ומפתיע. אתן צוות הקונדיטוריות שנבחר למשימה, אבל יש טוויסט בעלילה...','استعدادًا لإطلاق قائمة الطعام الجديدة، يبحث المطعم عن حلوى مميّزة ومبتكرة ومفاجئة تكون علامةً فارقةً له. أنتنّ فريق صانعات الحلويات الذي اختير لهذه المهمة، لكن هناك مفاجأة في القصة...')+'</p><p>'+T('כל אחת מכן תיכנס לנעליה של דמות אחרת בצוות. בכרטיס הסודי שלך תגלי מי את, מה חשוב לך ואיזה קינוח היית רוצה שייבחר. במהלך המשחק תצטרכי לייצג את הדמות שלך ולשכנע את חברות הצוות להתחשב ברצונות שלה.','ستتقمّص كل واحدة منكنّ دور شخصية مختلفة في الفريق. في بطاقتكِ السرّية ستكتشفين من أنتِ، وما الذي يهمّكِ، وأيّ حلوى ترغبين في اختيارها. خلال اللعبة، ستمثّلين شخصيتكِ وتحاولين إقناع زميلاتكِ بمراعاة رغباتها.')+'</p><p>'+T('ומה מסתתר בכרטיסים של חברות הצוות? את זה תצטרכי לגלות במהלך המשחק...','وماذا تخفي بطاقات زميلاتكِ في الفريق؟ هذا ما ستكتشفينه خلال اللعبة...')+'</p><div class="intro-section"><h2>'+T('האתגר שלכן','تحدّيكنّ')+'</h2><p>'+T('לבחור קינוח אחד מתוך שלושת הקינוחים שקיבלתן ולהגיע להחלטה שכולכן מסכימות עליה.','اختيار حلوى واحدة من الحلويات الثلاث التي حصلتنّ عليها والتوصّل إلى قرار توافقن عليه جميعًا.')+'</p></div><div class="intro-section"><h2>'+T('איך מתחילים?','كيف نبدأ؟')+'</h2><p>'+T('מצאי את הצוות שלך והתיישבי עם חברות הצוות. פתחי את הכרטיס הסודי, קראי אותו בשקט ואל תראי אותו לאף אחת.','اعثري على فريقكِ واجلسي مع زميلاتكِ. افتحي بطاقتكِ السرّية واقرئيها بصمت ولا تريها لأيّ واحدة.')+'</p><p>'+T('המתיני להנחיית המדריכה לתחילת האתגר.','انتظري تعليمات المرشدة لبدء التحدّي.')+'</p></div></div></section>';
}
const gameStages=[
 {name:['הבחירה האישית','الاختيار الشخصي'],minutes:5,task:['קראי את האינטרס הסודי ובחרי את הקינוח המתאים לדמות שלך. עדיין לא משתפות.','اقرئي مصلحتكِ السرّية واختاري الحلوى الأنسب لشخصيتكِ. لا تشاركي اختياركِ بعد.']},
 {name:['משא ומתן','التفاوض'],minutes:8,task:['כל אחת מציגה את בחירתה ומנמקת. נסו להגיע להחלטה משותפת בלי לחשוף את הכרטיסים.','تعرض كل واحدة اختيارها وتبرّره. حاولن التوصّل إلى قرار مشترك دون كشف البطاقات.']},
 {name:['תפנית בעלילה','مفاجأة في القصة'],minutes:6,task:['בחנו מחדש את ההחלטה בהתאם לדרישות החדשות של המסעדה.','أعدن النظر في قراركنّ وفق المتطلّبات الجديدة للمطعم.']},
 {name:['רגע החשיפה','لحظة الكشف'],minutes:6,task:['חשפו את האינטרסים שלכן ושוחחו על הדרך שבה קיבלתן את ההחלטה.','اكشفن عن مصالحكنّ وتحدّثن عن كيفية التوصّل إلى القرار.']}
];
let clockAnchor=0,clockBase=0,clockRunning=false;
const remainingMs=()=>Math.max(0,clockBase-(clockRunning?performance.now()-clockAnchor:0));
const clockText=()=>{const n=Math.ceil(remainingMs()/1000);return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')};
function syncClock(s){
 clockAnchor=performance.now();clockRunning=Boolean(s.running);
 clockBase=clockRunning&&Number.isFinite(s.deadline_ms)&&Number.isFinite(s.server_ms)?Math.max(0,s.deadline_ms-s.server_ms):Math.max(0,Number(s.remaining)||0)*1000;
}
function paintClocks(){
 const zero=remainingMs()<=0;
 document.querySelectorAll('[data-game-clock]').forEach(el=>{el.textContent=clockText();el.classList.toggle('time-up',zero)});
 document.querySelectorAll('[data-clock-status]').forEach(el=>{el.textContent=zero?T('הזמן הסתיים','انتهى الوقت'):clockRunning?T('הטיימר פועל','المؤقّت يعمل'):T('מושהה','متوقّف مؤقتًا')});
 const control=app.querySelector('[data-timer-control]');
 if(control){const running=clockRunning&&!zero;control.dataset.act=running?'timer_pause':'timer_start';control.textContent=running?T('השהיה','إيقاف مؤقت'):T('הפעלה','تشغيل');control.disabled=zero;}
}
const clockHTML=()=>'<span class="game-clock" data-game-clock dir="ltr">'+clockText()+'</span>';
const activeStage=()=>gameStages[state?.stage]||gameStages[0];
function twistContent(){
 return '<p>'+T('הביקוש לקינוח שלכן צפוי להיות גבוה במיוחד. הנהלת המסעדה מציבה בפניכן דרישות חדשות:','من المتوقّع أن يكون الطلب على حلواكنّ مرتفعًا جدًا. تضع إدارة المطعم أمامكنّ متطلّبات جديدة:')+'</p><ul><li>'+T('הפחיתו את עלות ההכנה ב־25%.','خفّضن تكلفة التحضير بنسبة 25%.')+'</li><li>'+T('קצרו את זמן ההכנה.','قلّصن وقت التحضير.')+'</li><li>'+T('שמרו על הייחודיות של הקינוח.','حافظن على تميّز الحلوى.')+'</li></ul><p>'+T('האם תישארו עם הקינוח שבחרתן או שתשנו את ההחלטה?','هل ستبقين على الحلوى التي اخترتنّها أم ستغيّرن القرار؟')+'</p>';
}
function twistReminder(){
 return state?.twist_revision!=null?'<section class="twist-reminder"><h3>'+T('תפנית בעלילה!','مفاجأة في القصة!')+'</h3>'+twistContent()+'</section>':'';
}
function studentStage(){
 const s=activeStage();
 return '<section class="student-stage"><div><span class="stage-kicker">'+T('שלב ','المرحلة ')+(state.stage+1)+T(' מתוך 4',' من 4')+'</span><h2>'+tr(s.name)+'</h2></div>'+clockHTML()+'<p>'+tr(s.task)+'</p><span class="stage-status" data-clock-status></span></section>';
}
function teacherDashboard(teams){
 const stage=activeStage();
 return '<section class="panel game-dashboard"><h1>'+T('מתכון לקונפליקט','وصفة لتضارب المصالح')+'</h1><div class="game-metrics">'+[[state.expected,T('משתתפות','مشاركات')],[teams.length,T('צוותים','فرق')],[state.joined+'/'+state.expected,T('הצטרפו','انضممن')]].map(([n,label])=>'<div><strong dir="ltr">'+n+'</strong><span>'+label+'</span></div>').join('')+'</div><div class="game-timer-panel"><span class="stage-kicker">'+T('שלב ','المرحلة ')+(state.stage+1)+T(' מתוך 4',' من 4')+'</span><h2>'+tr(stage.name)+'</h2>'+clockHTML()+'<span data-clock-status class="stage-status"></span><div class="timer-actions">'+btn('timer_reset',T('איפוס הטיימר','إعادة ضبط المؤقّت'))+'<button type="button" data-timer-control data-act="timer_start">'+T('הפעלה','تشغيل')+'</button></div></div><div class="game-stages">'+gameStages.map((item,i)=>'<button type="button" data-act="'+(i===2?'twist':'stage_'+i)+'" '+(i===state.stage?'disabled aria-current="step"':'')+'><strong>'+(i+1)+'. '+tr(item.name)+'</strong><span>'+item.minutes+T(' דקות',' دقائق')+'</span></button>').join('')+'</div>'+btn('twist',T('⚡ הפעלת הטוויסט','⚡ إطلاق المفاجأة'),state.stage===2)+twistReminder()+'</section>';
}
// The twist is a persisted server event; dismissing it is local to each device.
const twistDialog=document.createElement('dialog');
twistDialog.className='twist-dialog';twistDialog.setAttribute('aria-labelledby','twist-title');document.body.append(twistDialog);
let displayedTwist=null;
const twistKey=()=>state?.twist_revision==null?null:'conflict:twist:'+state.room+':'+state.twist_revision;
function maybeShowTwist(){
 if(!student)return;
 const key=state?.stage>=2&&state.stage<=3?twistKey():null;
 if(!key){if(twistDialog.open)twistDialog.close();return;}
 if(displayedTwist===key&&twistDialog.open)return;
 if(sessionStorage.getItem(key)==='seen')return;
 if(dessertDialog.open)closeDessertView();
 displayedTwist=key;
 twistDialog.innerHTML='<div class="twist-modal"><div class="twist-kicker">'+T('הודעה מהנהלת המסעדה','رسالة من إدارة المطعم')+'</div><h2 id="twist-title">'+T('⚡ תפנית בעלילה!','⚡ مفاجأة في القصة!')+'</h2>'+twistContent()+clockHTML()+'<button type="button" data-twist-dismiss>'+T('הבנתי, חוזרת לצוות','فهمت، أعود إلى فريقي')+'</button></div>';
 if(!twistDialog.open)twistDialog.showModal();
 twistDialog.querySelector('button').focus({preventScroll:true});paintClocks();
}
twistDialog.addEventListener('click',e=>{if(e.target.closest('[data-twist-dismiss]'))twistDialog.close()});
twistDialog.addEventListener('close',()=>{if(displayedTwist)sessionStorage.setItem(displayedTwist,'seen');displayedTwist=null});

function studentDesserts(ids){
 const previews=teamDesserts(ids);
 return previews?'<section class="panel student-desserts"><h2>'+T('הקינוחים של הצוות שלך','حلويات فريقكِ')+'</h2><p>'+T('לחצי על קינוח כדי להגדיל את הכרטיס. אפשר לעבור בין שלושת הקינוחים ולחזור למשחק.','اضغطي على الحلوى لتكبير بطاقتها. يمكنكِ التنقّل بين الحلويات الثلاث والعودة إلى اللعبة.')+'</p>'+previews+'</section>':'';
}
function studentCard(p){
 return '<div class="participant-screen">'+studentStage()+challengeIntro()+'<section class="team-number"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg><span>'+T('הצוות שלך','فريقكِ')+'</span><strong>'+String(p.team).padStart(2,'0')+'</strong></section><button type="button" class="secret-card '+(revealed?'is-revealed':'')+'" data-act="toggle-card" aria-expanded="'+revealed+'">'+(revealed?cardHTML(p.card)+'<span>'+T('לחצי להסתרת הכרטיס','اضغطي لإخفاء البطاقة')+'</span>':'<span class="secret-lock" aria-hidden="true"><svg viewBox="0 0 48 48" width="48" height="48" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="10" y="21" width="28" height="22" rx="5"/><path d="M16 21v-7a8 8 0 0 1 16 0v7"/><circle cx="24" cy="30" r="2"/><path d="M24 32v4"/></svg></span><strong>'+T('האינטרס הסודי שלי','مصلحتي السرّية')+'</strong><span class="reveal-label">'+T('לחצי לחשיפת הכרטיס','اضغطي لكشف البطاقة')+'</span>')+'</button><p class="center muted">'+T('שמרי על הכרטיס בסוד. המשיכי בהתאם להנחיות המדריכה.','حافظي على سرية البطاقة وتابعي وفق تعليمات المرشدة.')+'</p>'+twistReminder()+studentDesserts(p.desserts)+'</div>';
}
function teacherTeams(teams,resetAct='reset',closeAct='close'){
 const assigned=teams.every(t=>Array.isArray(t.desserts)&&t.desserts.length===3);
 return teacherDashboard(teams)+'<section class="panel teacher-teams"><h2>'+T('חלוקת הצוותים','تقسيم الفرق')+'</h2><div class="grid">'+teams.map(t=>'<div class="team"><div class="team-heading"><strong>'+T('צוות','فريق')+' '+String(t.id).padStart(2,'0')+'</strong><span>'+t.size+T(' משתתפות',' مشاركات')+'</span></div>'+teamDesserts(t.desserts)+'</div>').join('')+'</div><p>'+(assigned?T('החלוקה הושלמה. שלושת כרטיסי הקינוחים מופיעים גם אצל כל משתתפת בצוות. אפשר להיעזר בכרטיסים מודפסים ולהמשיך בהנחיית הפעילות בכיתה.','اكتمل التقسيم. تظهر بطاقات الحلويات الثلاث أيضًا لدى كل مشاركة في الفريق. يمكنكِ الاستعانة بالبطاقات المطبوعة ومتابعة إرشاد النشاط في الصف.'):T('לחדר הזה טרם שויכו קינוחים. איפוס החלוקה יאפשר חלוקה חדשה לאחר עדכון המערכת.','لم تُخصّص حلويات لهذه الغرفة بعد. تتيح إعادة التقسيم تخصيصًا جديدًا بعد تحديث النظام.'))+'</p><div class="row">'+btn(resetAct,T('איפוס החלוקה','إعادة التقسيم'))+btn(closeAct,T('סגירת המשחק','إغلاق اللعبة'))+'</div></section>';
}
function closed(admin,newAct='new'){
 return '<section class="panel center"><h1>'+T('המשחק הסתיים','انتهت اللعبة')+'</h1>'+(admin?btn(newAct,T('משחק חדש','لعبة جديدة')):'')+'</section>';
}
function render(force=false){
 if(!student&&!authorized){loginPanel();return}
 if(!room&&!student){home();return}
 if(!state){app.innerHTML='<section class="panel center">'+T('מתחברות למשחק…','جارٍ الاتصال باللعبة…')+'</section>';return}
 const phase=state.stage===7?7:state.stage<0?-1:0;
 const k=JSON.stringify([lang,phase,state.stage,state.revision,state.team,state.joined,state.expected,state.card,state.teams,state.desserts,state.twist_revision,revealed]);
 document.body.classList.toggle('teacher-active',Boolean(state.admin&&phase===0));
 if(!force&&k===last){paintClocks();return;}last=k;
 if(phase===-1){lobby();return}
 if(phase===7){app.innerHTML=closed(state.admin);return}
 app.innerHTML=state.admin?teacherTeams(state.teams):studentCard(state);paintClocks();
}
function accept(s){
 const assignmentChanged=!state||state.room!==s.room||state.team!==s.team||state.card!==s.card||JSON.stringify(state.desserts)!==JSON.stringify(s.desserts)||JSON.stringify(state.teams)!==JSON.stringify(s.teams);
 if(dessertView&&(assignmentChanged||s.stage<0||s.stage===7))closeDessertView();
 if(assignmentChanged||s.stage<0||s.stage===7||state?.stage<0)revealed=false;
 syncClock(s);state=s;room=s.room||room;render();maybeShowTwist();paintClocks();
}
async function authenticate(){await api('teacher.me');authorized=true;render(true);if(room)await refresh()}
async function refresh(){if(busy||(!student&&(!authorized||!room)))return;if(document.hidden)return;busy=true;try{accept(await api(student?(room?'player.state':'player.join'):'teacher.state'));$('#error').textContent=''}catch(e){error(e);if(e.message==='unauthorized'&&!student){authorized=false;loginPanel()}}finally{busy=false}}

app.addEventListener('click',async e=>{
 const dessert=e.target.closest('[data-dessert-index]');if(dessert){openDessertView(dessert);return;}
 let b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act;
 if(a==='toggle-card'){revealed=!revealed;render(true);return}
 if(a==='copy'){try{await navigator.clipboard.writeText(invite());b.textContent=T('הועתק','تم النسخ')}catch{prompt(T('העתיקי את הקישור','انسخي الرابط'),invite())}return}
 if(busy)return;busy=true;try{
 if(a==='login'){await dashboardLogin();await authenticate()}
 else if(a==='create'){const n=+$('#count').value;if(!Number.isInteger(n)||n<1||n>35)throw Error('invalid_request');const s=await api('teacher.create',{expected:n});history.replaceState(null,'',location.pathname+'?room='+s.room);accept(s)}
 else if(a==='new'){location.href=location.pathname}
 else{if(a==='reset'&&!confirm(T('לאפס את החלוקה ולהחזיר את כולן לחדר ההמתנה?','إعادة التقسيم وإرجاع الجميع إلى غرفة الانتظار؟')))return;if(a==='close'&&!confirm(T('לסגור את המשחק לכל המשתתפות?','إغلاق اللعبة لجميع المشاركات؟')))return;accept(await api('teacher.control',{command:a,revision:state.revision,...(a==='expected'?{expected:+$('#expected').value}:{})}))}
 $('#error').textContent='';
 }catch(e){error(e)}finally{busy=false}
});
if(student){render(true);refresh()}else{render(true);if(sessionStorage.getItem('inspiration-teacher-access'))authenticate().catch(error)}
pollTimer=setInterval(refresh,2000);setInterval(paintClocks,250);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
