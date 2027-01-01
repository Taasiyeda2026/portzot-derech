// The original numeric positions are never interpreted as target stage IDs.
export const stages = [
  ['research',8,'החקר שלנו','بحثنا'],
  ['visualization',8,'מרעיון למציאות','من الفكرة إلى الواقع'],
  ['industrial-feedback',9,'משוב תעשייתי','ملاحظات صناعية'],
  ['improvement',9,'שיפור המוצר','تحسين المنتج'],
  ['economics',10,'חשיבה כלכלית','التفكير الاقتصادي'],
  ['branding-poster',11,'מיתוג ופוסטר','الهوية والملصق'],
  ['pitch',12,'הפיץ׳ שלנו','عرضنا'],
];

export const slots = {
  physical: [['physical-main','1:1'],['physical-use','1:1']],
  app: [1,2,3].map(i=>['screen-'+i,'9:16']),
  website: [1,2,3].map(i=>['screen-'+i,'16:9']),
  hybrid: [['hybrid-product','1:1'],['hybrid-interface','9:16'],['hybrid-interaction','16:9']],
};

export function unresolved(card, proposal) {
  const result={...card};
  for (const [key,value] of Object.entries(proposal)) {
    if (!(key in result) && value && !Object.hasOwn(result,key+'_detail') &&
        !Object.hasOwn(result,key+'_choices')) result[key]=value;
  }
  return result;
}

export function prompts(card, research, plan, ar=false) {
  const route=plan.route;
  const flow=Array.from({length:6},(_,i)=>card['flow_'+(i+1)]).filter(Boolean);
  const context = ['product_name','problem','audience','solution','unique_value','essential_1',
    'essential_2','essential_3','input_data','processing','output_data','friction_fix'].map(k=>card[k]);
  const common=[...context,...flow,research.question,research.findings,plan.style,plan.colors].filter(Boolean).join(' · ');
  return (slots[route]||[]).map(([key,ratio],index)=>{
    const digital=['app','website'].includes(route);
    const detail=Array.from({length:digital?3:route==='physical'?5:7},
      (_,i)=>plan['visual'+(1+i+(digital?3*index:0))]).filter(Boolean);
    const purpose={
      'physical-main': ar?'المنتج وحده':'המוצר עצמו',
      'physical-use': ar?'المنتج أثناء الاستخدام':'המוצר בשימוש',
      'hybrid-product': ar?'الجزء المادي':'החלק הפיזי',
      'hybrid-interface': ar?'الواجهة الرقمية':'הממשק הדיגיטלי',
      'hybrid-interaction': ar?'التفاعل بين الجزأين':'החיבור בין המוצר לממשק בשימוש',
    }[key] || (ar?'الشاشة ':'מסך ')+(index+1);
    return [route+' · '+purpose+' · '+(route==='hybrid' && index===1 && plan.interface==='website'?'16:9':ratio),
      common,...detail,route==='website' && plan.flow,
      ar?'حافظي على هوية موحّدة بلا شعارات حقيقية أو نص طويل أو قدرات غير مخططة. هذا تصوّر فقط.':
      'צרי הדמיה בלבד. שמרי על זהות אחידה בין התוצרים. ללא לוגו אמיתי, עומס, טקסט ארוך או יכולות שלא תוכננו.'].filter(Boolean).join('\n');
  });
}

function amount(raw, money=false) {
  const text=String(raw??'').trim().replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15)).replace('٫','.');
  if (!(money?/^\d{1,10}(\.\d{1,2})?$/:/^\d{1,9}$/).test(text)) throw Error('number');
  const [whole,fraction='']=text.split('.');
  return BigInt(whole+(money?fraction.padEnd(2,'0'):''));
}

export function scenario(data) {
  const {model}=data;
  if (!['physical','app','website','hybrid','social'].includes(model)) return null;
  try {
    let cost=amount(data.fixed,true),income=0n,inventory=0n;
    if (['physical','hybrid'].includes(model)) {
      const units=amount(data.produced),sold=amount(data.sold);
      if (sold>units) return null;
      inventory=units-sold;
      cost+=units*amount(data.unit,true);
      income+=sold*amount(data.price,true);
    }
    if (['app','website','hybrid'].includes(model)) {
      const users=amount(data.users),paying=amount(data.paying),months=amount(data.months);
      if (paying>users || !months) return null;
      cost+=amount(data.service,true)*months;
      income+=amount(data.rate,true)*paying*months;
    }
    if (model==='social') income=amount(data.funding,true);
    if ([cost,income].some(v=>v>9007199254740991n)) return null;
    return {cost:Number(cost)/100,income:Number(income)/100,balance:Number(income-cost)/100,inventory:Number(inventory)};
  } catch { return null; }
}

export function posterFields(card,state,identity) {
  const drafts=state.drafts, r=drafts[8]?.data||{}, imp=drafts[11]?.data||{};
  const actions=[1,2,3].map(i=>r['status'+i]==='done'?r['action'+i]:'');
  const actual=[1,2].map(i=>imp['state'+i]==='done'?imp['change'+i]:'').filter(Boolean);
  const steps=Array.from({length:6},(_,i)=>card['flow_'+(i+1)]).filter(Boolean);
  const detail=key=>[card[key],card[key+'_detail']].filter(Boolean).join(' · ');
  const solution=[card.solution,card.processing,card.output_data].filter(Boolean).join(' · ');
  return [card.product_name,identity.members?.join(', '),identity.className,identity.school,
    card.solution,card.problem,detail('audience'),r.question,...actions,r.findings,detail('essential_1'),
    detail('essential_2'),detail('essential_3'),solution===card.solution?'':solution,steps[0],steps[1],steps.length>2?steps.at(-1):'',detail('unique_value'),
    state.received && [state.received.strength,state.received.gap,state.received.suggestion].filter(Boolean).join(' · '),
    actual.join(' · '),drafts[13]?.data.slogan].map(x=>x||'');
}

export const posterIds=['projectName','studentNames','className','schoolName','description','problem','audience',
 'researchQuestion','research_1','research_2','research_3','findings','requirements_1','requirements_2','requirements_3',
 'solution','howItWorks_1','howItWorks_2','howItWorks_3','value','feedbackReceived','improvementsAfterFeedback','slogan'];

export function mappedPoster(identity) {
  const {card,journey}=identity;
  const source=posterFields(card,journey,identity);
  return Object.fromEntries(posterIds.map((key,i)=>[key,i<4 || i===22 || !source[i] ? source[i] : journey.drafts[13]?.data['poster'+(i+1)]??source[i]]));
}
