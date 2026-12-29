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
 dessertDialog.innerHTML='<div class="dessert-modal"><div class="dessert-modal-head"><div><h2 id="dessert-view-title">'+esc(tr(dessertNames[id]))+'</h2><p class="dessert-position" aria-live="polite">'+T('קינוח ','الحلوى ')+(index+1)+T(' מתוך ',' من ')+ids.length+'</p></div><button type="button" data-view="close" class="dessert-close" aria-label="'+T('סגירה','إغلاق')+'">×</button></div><div class="dessert-image-scroll'+(zoom?' is-zoomed':'')+'"><img class="dessert-large" src="'+cardAsset('dessert',id)+'" alt="'+esc(tr(dessertNames[id]))+'" draggable="false"></div><div class="dessert-modal-controls"><button type="button" data-view="prev" aria-label="'+T('הקינוח הקודם','الحلوى السابقة')+'">→</button><div class="dessert-dots" aria-label="'+T('מיקום בסדרה','الموضع في المجموعة')+'">'+ids.map((v,i)=>'<button type="button" data-view="jump" data-index="'+i+'" aria-label="'+T('קינוח ','الحلوى ')+(i+1)+'" aria-current="'+(i===index?'true':'false')+'">'+(i===index?'●':'○')+'</button>').join('')+'</div><button type="button" data-view="next" aria-label="'+T('הקינוח הבא','الحلوى التالية')+'">←</button></div><div class="dessert-modal-footer"><button type="button" data-view="zoom" aria-pressed="'+zoom+'">'+(zoom?T('הקטנה −','تصغير −'):T('הגדלה +','تكبير +'))+'</button><button type="button" data-view="close">'+T('חזרה למשחק','العودة إلى اللعبة')+'</button></div></div>';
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
function studentDesserts(ids){
 const previews=teamDesserts(ids);
 return previews?'<section class="panel student-desserts"><h2>'+T('הקינוחים של הצוות שלך','حلويات فريقكِ')+'</h2><p>'+T('לחצי על קינוח כדי להגדיל את הכרטיס. אפשר לעבור בין שלושת הקינוחים ולחזור למשחק.','اضغطي على الحلوى لتكبير بطاقتها. يمكنكِ التنقّل بين الحلويات الثلاث والعودة إلى اللعبة.')+'</p>'+previews+'</section>':'';
}
function studentCard(p){
 return '<div class="participant-screen">'+challengeIntro()+'<section class="team-number"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg><span>'+T('הצוות שלך','فريقكِ')+'</span><strong>'+String(p.team).padStart(2,'0')+'</strong></section><button type="button" class="secret-card '+(revealed?'is-revealed':'')+'" data-act="toggle-card" aria-expanded="'+revealed+'">'+(revealed?cardHTML(p.card)+'<span>'+T('לחצי להסתרת הכרטיס','اضغطي لإخفاء البطاقة')+'</span>':'<span class="secret-lock" aria-hidden="true"><svg viewBox="0 0 48 48" width="48" height="48" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="10" y="21" width="28" height="22" rx="5"/><path d="M16 21v-7a8 8 0 0 1 16 0v7"/><circle cx="24" cy="30" r="2"/><path d="M24 32v4"/></svg></span><strong>'+T('האינטרס הסודי שלי','مصلحتي السرّية')+'</strong><span class="reveal-label">'+T('לחצי לחשיפת הכרטיס','اضغطي لكشف البطاقة')+'</span>')+'</button><p class="center muted">'+T('שמרי על הכרטיס בסוד. המשיכי בהתאם להנחיות המדריכה.','حافظي على سرية البطاقة وتابعي وفق تعليمات المرشدة.')+'</p>'+studentDesserts(p.desserts)+'</div>';
}
function teacherTeams(teams,resetAct='reset',closeAct='close'){
 const assigned=teams.every(t=>Array.isArray(t.desserts)&&t.desserts.length===3);
 return '<section class="panel"><h2>'+T('חלוקת הצוותים','تقسيم الفرق')+'</h2><div class="grid">'+teams.map(t=>'<div class="team">'+T('צוות','فريق')+' '+t.id+' · '+t.size+teamDesserts(t.desserts)+'</div>').join('')+'</div><p>'+(assigned?T('החלוקה הושלמה. שלושת כרטיסי הקינוחים מופיעים גם אצל כל משתתפת בצוות. אפשר להיעזר בכרטיסים מודפסים ולהמשיך בהנחיית הפעילות בכיתה.','اكتمل التقسيم. تظهر بطاقات الحلويات الثلاث أيضًا لدى كل مشاركة في الفريق. يمكنكِ الاستعانة بالبطاقات المطبوعة ومتابعة إرشاد النشاط في الصف.'):T('לחדר הזה טרם שויכו קינוחים. איפוס החלוקה יאפשר חלוקה חדשה לאחר עדכון המערכת.','لم تُخصّص حلويات لهذه الغرفة بعد. تتيح إعادة التقسيم تخصيصًا جديدًا بعد تحديث النظام.'))+'</p><div class="row">'+btn(resetAct,T('איפוס החלוקה','إعادة التقسيم'))+btn(closeAct,T('סגירת המשחק','إغلاق اللعبة'))+'</div></section>';
}
function closed(admin,newAct='new'){
 return '<section class="panel center"><h1>'+T('המשחק הסתיים','انتهت اللعبة')+'</h1>'+(admin?btn(newAct,T('משחק חדש','لعبة جديدة')):'')+'</section>';
}
function render(force=false){
 if(!student&&!authorized){loginPanel();return}
 if(!room&&!student){home();return}
 if(!state){app.innerHTML='<section class="panel center">'+T('מתחברות למשחק…','جارٍ الاتصال باللعبة…')+'</section>';return}
 const phase=state.stage===7?7:state.stage<0?-1:0;
 const k=JSON.stringify([lang,phase,state.revision,state.team,state.joined,state.expected,state.card,state.teams,state.desserts,revealed]);
 if(!force&&k===last)return;last=k;
 if(phase===-1){lobby();return}
 if(phase===7){app.innerHTML=closed(state.admin);return}
 app.innerHTML=state.admin?teacherTeams(state.teams):studentCard(state);
}
function accept(s){
 if(dessertView&&(s.revision!==dessertView.revision||s.stage<0||s.stage===7||s.team!==state?.team))closeDessertView();
 if(!state||state.revision!==s.revision||state.team!==s.team||state.card!==s.card||s.stage<0||s.stage===7)revealed=false;
 state=s;room=s.room||room;render();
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
pollTimer=setInterval(refresh,5000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
