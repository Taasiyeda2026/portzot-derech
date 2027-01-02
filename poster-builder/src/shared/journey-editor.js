import { requireWorkspace, workspaceRequest, journeyMedia, hideOnRestore, trWorkspace as L } from '../../../js/research-workspace.js';
import { mappedPoster, posterIds, slots } from '../../../js/journey-model.js';

const byId=id=>document.getElementById(id);
const dataURL=file=>new Promise((resolve,reject)=>{
  const r=new FileReader();
  r.onload=()=>resolve(r.result);
  r.onerror=()=>reject(r.error);
  r.readAsDataURL(file);
});
async function checksum(blob){
  const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
}
export async function bindJourneyEditor(render,generate){
  const ar=new URLSearchParams(location.search).get('lang')==='ar';
  document.documentElement.lang=ar?'ar':'he';
  const back=byId('btn-back'),pdf=byId('btn-print-local'),approve=byId('btn-finish');
  const status=document.querySelector('.poster-bar-title');
  status.role='status';
  status.textContent=L('טוענת את מקורות הקבוצה','جارٍ تحميل مصادر المجموعة');
  back.textContent=L('חזרה למרחב','العودة للمساحة');
  back.onclick=()=>location.assign(new URL('../../../'+(ar?'ar/':'')+'steps/prd-card.html',import.meta.url));
  pdf.disabled=approve.disabled=true;
  pdf.textContent=L('הפקת PDF לבדיקה','إنشاء PDF للمراجعة');
  approve.textContent=L('אישור פוסטר סופי','اعتماد الملصق النهائي');
  hideOnRestore(document.querySelector('.poster-page'));
  try {
    const {state}=await requireWorkspace('portzot_card_load');
    const j=state.journey,brand=j?.drafts[13]?.data||{},visual=j?.drafts[9]?.data;
    let url;
    function download(blob){
      if(url)URL.revokeObjectURL(url);
      url=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=url;link.download='poster.pdf';link.click();
    }
    window.addEventListener('pagehide',()=>{if(url)URL.revokeObjectURL(url);},{once:true});
    if(j?.final){
      if(!j.currentFinal)throw Error('stale');
      const saved=await workspaceRequest('portzot_export',{mode:'read'});
      const blob=new Blob([Uint8Array.from(atob(saved.pdf),ch=>ch.charCodeAt(0))],{type:'application/pdf'});
      if(await checksum(blob)!==j.final.checksum)throw Error('pdf');
      pdf.textContent=L('הורדת PDF סופי','تنزيل PDF النهائي');
      pdf.onclick=()=>download(blob);pdf.disabled=false;approve.hidden=true;
      status.textContent=L('גרסה נעולה ','نسخة مقفلة ')+j.final.revision;
      return;
    }
    if(!j?.available[5] || !['physical','app','website'].includes(visual?.route))throw Error('locked');
    const content=mappedPoster(state),fields=posterIds.map(id=>content[id]);
    const media=await journeyMedia();
    const images={};
    await Promise.all(slots[visual.route].map(async(_,i)=>{
      const ref=visual['image'+(i+1)];
      if(ref)images['visual_'+(i+1)]=await dataURL(await media.read(ref));
    }));
    render(content,visual.route,'IBM Plex Sans Hebrew',brand.primary,null,null,images);
    if(brand.logo){
      const logo=document.createElement('img');
      logo.src=await dataURL(await media.read(brand.logo));
      logo.alt=L('לוגו הקבוצה','شعار المجموعة');
      logo.style.cssText='height:44px;max-width:80px;object-fit:contain;position:absolute;inset-inline-start:8px';
      byId('ph-footer').append(logo);
      await logo.decode();
    }
    const missing=fields.flatMap((v,i)=>v.trim()?[]:[i+1]);
    if(missing.length || !j.visual || !brand.logo || fields[4]===fields[15]){
      status.textContent=L('תצוגה מקדימה · יש לבדוק מקורות, לוגו והדמיות ','معاينة · راجعن المصادر والشعار والصور ')+missing.join(', ');
      return;
    }
    status.textContent=L('בדקו את כל 23 השדות והתמונות','راجعن الحقول الـ23 والصور');
    let payload;
    pdf.disabled=false;
    pdf.onclick=async()=>{
      approve.disabled=pdf.disabled=true;
      try{
        const blob=await generate({returnBlob:true});
        if(!blob || await blob.slice(0,5).text()!=='%PDF-')throw Error('pdf');
        payload={version:state.version,draftVersion:j.drafts[13].version,fields,locale:ar?'ar':'he',
          checksum:await checksum(blob),requestId:crypto.randomUUID(),pdf:(await dataURL(blob)).split(',')[1]};
        download(blob);
        status.textContent=L('פתחו את הקובץ ובדקו קריאות לפני אישור','افتحن الملف وتحقّقن من وضوحه قبل الاعتماد');
        approve.disabled=false;
      }catch{status.textContent=L('הייצוא נכשל. הטיוטה נשמרה','تعذّر التصدير. حُفظت المسودة');}
      finally{pdf.disabled=false;}
    };
    approve.onclick=async()=>{
      if(!payload || !confirm(L('פתחתן את ה־PDF ובדקתן את כל הפרטים והתמונות? האישור ינעל את הפוסטר.','هل فتحتن الملف وراجعتن كل التفاصيل والصور؟ الاعتماد يقفل الملصق.')))return;
      approve.disabled=pdf.disabled=true;
      try{
        await workspaceRequest('portzot_export',{...payload,opened:'yes'});
        location.reload();
      }catch(err){
        status.textContent=err.message==='conflict'?L('המקור השתנה. טענו מחדש','تغيّر المصدر. أعدن التحميل'):L('הקובץ לא ננעל. בדקו את המקורות ונסו שוב','لم يُقفل الملف. راجعن المصادر وحاولن مجددًا');
        approve.disabled=pdf.disabled=false;
      }
    };
  }catch{status.textContent=L('לא ניתן לפתוח גרסה זו. חזרו למרחב','تعذّر فتح هذه النسخة. عُدن للمساحة');}
}
