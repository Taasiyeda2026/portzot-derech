"""Continue the acceptance fixture in the same rollback transaction. No remote reads."""
import os,hashlib,fitz,io
from urllib.parse import parse_qs,urlparse
from PIL import Image
from subprocess import DEVNULL
src=out.parents[1]
script=(src/'server.js').read_text().replace("'0.0.0.0'","'127.0.0.1'").replace("'--disable-gpu',","'--disable-gpu','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',")
node=Popen(['node','-e',script],cwd=src,stdout=DEVNULL,env=dict(os.environ,PORT='18763',PUPPETEER_EXECUTABLE_PATH='/usr/bin/chromium',VITE_SUPABASE_URL='http://127.0.0.1:18763',VITE_SUPABASE_ANON_KEY='fixture',VITE_POSTER_ADMIN_CODE='fixture'))
try:
 from playwright.sync_api import expect
 from pathlib import Path
 files={}
 for color in ['orange','teal','purple']:
  buf=io.BytesIO();Image.new('RGB',(100,100),color).save(buf,format='PNG')
  files[hashlib.sha256(buf.getvalue()).hexdigest()]=buf.getvalue()
 a,b,c=files
 sql("""reset role;
 create schema if not exists storage;
 create table if not exists storage.objects(bucket_id text,name text);
 update public.activities set class_group='6A' where row_id='portzot-test';
 update central_poster_private.research_groups set members='["טל","אור"]' where activity_row_id='portzot-test';
 insert into central_poster_private.journey_assignments(activity,reviewer,recipient,snapshot,delivered)
 select 'portzot-test',r.poster_id,g.poster_id,'{}','{"strength":"ברור","gap":"גודל","suggestion":"להגדיל"}'
 from central_poster_private.research_groups r,central_poster_private.research_groups g
 where r.activity_row_id='portzot-test' and g.activity_row_id='portzot-test' and r.group_no=2 and g.group_no=1;
 """)
 for hash_id in files:sql(f"insert into storage.objects values ('central-posters','{session['id']}/{hash_id}');")
 card['unique_value']='תאורה אוטומטית'
 st=rpc('portzot_card_load',auth)
 v=rpc('portzot_card_save',{**auth,'stage':'decision','step':6,'version':st['version'],'card':card})['version']
 def stage(n,data):
  global v
  res=rpc('portzot_stage_save',{**auth,'step':n,'version':v,'data':data})
  assert 'version' in res,(n,res.get('error'))
  v=res['version']
 stage(7,{})
 stage(8,dict(question='כמה אור נדרש?',approved='yes',findings='יש צורך בתאורה',**{k+str(i):val for i in range(1,4) for k,val in [('status','done'),('action','בדיקה '+str(i)),('source','יומן')]}))
 stage(9,dict(route='physical',image1=a,image2=b,style='simple',prompt1='lamp',prompt2='bag',quality='yes',plan='yes'))
 stage(11,dict(state1='done',change1='הגדלנו את המתג'))
 stage(13,dict(slogan='בדרך מוארת',logo=c,primary='#440044',secondary='#fff000'))
 def local(route):
  req=route.request
  if req.url.startswith('http://127.0.0.1:18763/'):return route.continue_()
  if req.url.endswith('/modules/biomimicry/media.js'):return route.fulfill(headers=cors,content_type='application/javascript',body=Path('poster-prompt-pitch/app/modules/biomimicry/media.js').read_bytes())
  if '/functions/v1/central-poster-media?' in req.url:
   headers={**cors,'Access-Control-Allow-Headers':'apikey,x-poster-session,content-type'}
   if req.method=='OPTIONS':return route.fulfill(status=204,headers=headers)
   p=parse_qs(urlparse(req.url).query)
   assert p['id']==[session['id']] and req.headers['x-poster-session']==session['session']
   return route.fulfill(headers=headers,content_type='image/png',body=files[p['image'][0]])
  return request(route)
 page.route('**/*',local)
 page.set_viewport_size({'width':1250,'height':940})
 import socket,time
 for _ in range(100):
  if node.poll() is not None:raise RuntimeError('Local export server stopped')
  try:
   with socket.create_connection(('127.0.0.1',18763),timeout=.15):break
  except OSError:time.sleep(.1)
 else:raise RuntimeError('Local export server did not start')
 page.goto('http://127.0.0.1:18763/steps/prd-card.html')
 page.evaluate("s=>sessionStorage.setItem('portzot-research-session',JSON.stringify(s))",session)
 page.reload();tab('branding-poster').click()
 page.get_by_role('button',name='שמירה ומעבר לעורך הפוסטר').click()
 page.wait_for_timeout(900)
 print('Editor',page.locator('.poster-bar-title').inner_text())
 expect(page.locator('#btn-print-local')).to_be_enabled()
 with page.expect_download(timeout=40000) as event:
  page.locator('#btn-print-local').click()
 content=event.value.path().read_bytes()
 doc=fitz.open(stream=content,filetype='pdf')
 assert len(doc)==1 and abs(doc[0].rect.width-595)<2 and len(doc[0].get_text())>100
 page.once('dialog',lambda dialog:dialog.accept())
 page.locator('#btn-finish').click()
 expect(page.locator('.poster-bar-title')).to_contain_text('גרסה נעולה',timeout=15000)
 res=rpc('portzot_export',{**auth,'mode':'read'})
 assert base64.b64decode(res['pdf'])==content
 assert rpc('portzot_export',{**auth,'mode':'read','session':'0'*64}).get('error')=='denied'
 assert rpc('portzot_stage_save',{**auth,'step':13,'version':v+1,'data':{}}).get('error')=='locked'
 print('PASS 23-source group editor, local PDF, confirmed final, private readback, lock and denial')
 page.locator('#btn-back').click()
 tab('pitch').click()
 for i in range(2,7):
  page.locator('.journey-content article details summary').nth(i-1).click()
  f('seen'+str(i)).check()
 f('groupPracticeConfirmed').check()
 press('בניית פיץ׳ מהפוסטר')
 expect(f('part1')).to_have_value(__import__('re').compile('מנורת דרך'))
 for i,unit in enumerate(page.locator('.journey-unit').all()):
  unit.locator('select').select_option(str(1+i%2))
  unit.locator('input').nth(1).fill('אור חזק')
  unit.locator('input').nth(2).fill('נעבור להמשך')
 press('שמירה וחזרה למרחב')
 page.reload();tab('pitch').click()
 expect(page.locator('.journey-unit')).to_have_count(5)
 current=rpc('portzot_card_load',auth)
 draft=current['journey']['drafts']['14']['data']
 segments=json.loads(draft['segments'])
 for row in segments:row['speaker']='1'
 bad={**draft,'segments':json.dumps(segments),'requestId':'f'*36}
 assert rpc('portzot_stage_save',{**auth,'step':14,'version':current['version'],'send':'yes','data':bad})['error']=='incomplete'
 page.once('dialog',lambda dialog:dialog.accept())
 press('אישור ושמירת פיץ׳ סופי')
 expect(page.locator('.journey-content')).to_contain_text('הפיץ׳ הסופי שמור ונעול')
 page.reload();tab('pitch').click()
 expect(f('part1')).to_have_attribute('readonly','')
 assert base64.b64decode(rpc('portzot_export',{**auth,'mode':'read'})['pdf'])==content
 print('PASS pitch uses locked poster, restored 5 sections, missing speaker denied, 180s finalized, poster unchanged')
finally:
 node.terminate();node.wait()
page.goto(host+'portzot-derech/steps/prd-card.html')
page.expose_function('staffResult',lambda aid,op,num=None:rpc('journey_'+op,{**args,'activityId':aid,'number':num},True))
page.evaluate("""async()=>{const {bindResearchMeeting}=await import('/dashboard_system/frontend/src/activity-ideas/research-meetings.js');
document.body.replaceChildren();const node=document.createElement('section');document.body.append(node);
node.dataset.journeyActivity='portzot-test';await bindResearchMeeting(node,window.staffResult)}""")
press('פוסטר ופיץ׳ סופיים')
expect(page.locator('li section p')).to_have_count(5)
with page.expect_download() as download:
 page.get_by_role('button',name='הורדת PDF',exact=False).click()
assert download.value.path().read_bytes()==content
assert rpc('journey_result',{**args,'number':2},True).get('error')=='denied'
print('PASS staff activity-scoped read-only pitch, original PDF and unready group denial')
