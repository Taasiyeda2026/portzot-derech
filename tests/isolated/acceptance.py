"""Browser to real isolated PostgreSQL RPC. Roll back all fixture changes on exit."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from subprocess import Popen,PIPE
import json,base64
out=Path(__file__).resolve().parent
db=Popen(['docker','exec','-i','biomimicry-p0-db','psql','-XqAt','-U','postgres','-d','journey2027','-v','ON_ERROR_STOP=1'],stdin=PIPE,stdout=PIPE,text=True)
def sql(text):
 db.stdin.write(text+'\n\\echo ENDRESULT\n');db.stdin.flush()
 result=[]
 while True:
  line=db.stdout.readline()
  if not line: raise RuntimeError('fixture failed')
  if line.strip()=='ENDRESULT':return result[-1] if result else ''
  if line.strip():result.append(line.strip())
def rpc(action,p,staff=False):
 role="set local role authenticated;select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);" if staff else "set local role anon;select set_config('request.jwt.claim.sub','',true);"
 def val(x):
  return "convert_from(decode('"+base64.b64encode(x.encode()).decode()+"','base64'),'UTF8')"
 return json.loads(sql("reset role;"+role+"select public.research_group_workspace("+val(action)+","+val(json.dumps(p))+"::jsonb);"))
class Local(SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Local)
Thread(target=server.serve_forever,daemon=True).start()
host=f'http://127.0.0.1:{server.server_port}/'
cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,content-type','Access-Control-Allow-Methods':'POST,GET,OPTIONS'}
def request(route):
 req=route.request
 if req.url.startswith(host):return route.continue_()
 if req.url.endswith('cloud-runtime.json'):return route.fulfill(headers=cors,json={'url':'https://szinlhjuwyiyszdpsdop.supabase.co','publishableKey':'synthetic'})
 if req.url.endswith('/research_group_workspace'):
  if req.method=='OPTIONS':return route.fulfill(status=204,headers=cors)
  q=req.post_data_json
  if q['p_action']=='portzot_stage_save' and offline[0]: return route.abort('internetdisconnected')
  result=rpc(q['p_action'],q['p'])
  if 'error' in result:print(q['p_action'],result['error'])
  return route.fulfill(headers=cors,json=result)
 return route.abort()
offline=[False]
try:
 setup='\n'.join(Path('P0/portzot-boundary.sql').read_text().splitlines()[:30])
 code=sql(setup+"\nselect value from portzot_test where key='code';")
 args={'program':'portzot-derech','activityId':'portzot-test'}
 assert len(code)==6
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
  page=browser.new_page(viewport={'width':1320,'height':950},service_workers='block')
  page.set_default_timeout(6500)
  page.route('**/*',request)
  page.on('pageerror',lambda err: print('ERROR',err))
  page.goto(host+'portzot-derech/steps/prd-card.html')
  page.expose_function('callMeeting',lambda aid,op,meeting=None:rpc('journey_'+op,{**args,'meeting':meeting},True))
  page.evaluate("""async()=>{const {bindResearchMeeting}=await import('/dashboard_system/frontend/src/activity-ideas/research-meetings.js');
  document.body.replaceChildren();const node=document.createElement('section');document.body.append(node);
  node.dataset.journeyActivity='portzot-test';await bindResearchMeeting(node,window.callMeeting)}""")
  page.locator('select').select_option('8')
  page.get_by_role('button',name='פתיחת שלבי המפגש לכל הקבוצות').click()
  expect(page.locator('[role=status]')).to_contain_text('שלבי המפגש נפתחו')
  print('PASS instructor component class opening via existing PostgreSQL RPC')
  page.goto(host+'portzot-derech/steps/prd-card.html')
  page.locator('dialog input').first.fill(code)
  page.locator('dialog button[type=submit],dialog button.primary').first.click()
  expect(page.locator('.step-tab')).to_have_count(14)
  def tab(name):return page.locator(f'.step-tab[data-stage-id="{name}"]')
  expect(tab('research')).to_be_disabled()
  session=page.evaluate("JSON.parse(sessionStorage.getItem('portzot-research-session'))")
  card=dict(product_name='מנורת דרך',problem='קשה לראות את השביל בלילה',audience='הולכות רגל',solution='מנורה המופעלת בחושך',product_type='physical',
   essential_1='חיישן אור',essential_2='תאורה',essential_3='כיבוי',flow_1='מצמידות לתיק',flow_2='מפעילות',flow_3='הולכות',flow_4='מכבות',
   friction_fix='מתג גדול',input_data='אור',processing='בדיקת סף',output_data='הארה',check_problem=True,check_features=True,check_flow=True,check_tech=True,
   decision_change='keep',team_decision='go',decision_reason='האור משפר ראות',tech_to_check='מה טווח החיישן?')
  auth={'program':'portzot-derech',**session}
  answer=rpc('portzot_card_save',{**auth,'stage':'decision','step':6,'version':0,'card':card})
  assert answer.get('version')==1,answer.get('error')
  page.reload()
  tab('decision').click()
  page.locator('#next').click()
  expect(tab('research')).to_be_enabled()
  tab('research').click()
  def f(k):return page.locator(f'[data-key="{k}"]')
  f('question').fill('באיזו עוצמת אור תפעל המנורה?')
  f('approved').check()
  f('status1').select_option('done')
  f('action1').fill('בדקנו את החיישן בתנאי תאורה שונים')
  f('source1').fill('יומן ניסוי קבוצתי')
  for i in ['2','3']:
   f('status'+i).select_option('missing')
   f('reason'+i).fill('טרם התקבל ציוד לבדיקה')
  f('findings').fill('בתנאי חושך החיישן הפעיל את המנורה. נדרש אימות נוסף.')
  page.get_by_role('button',name='שמירה והמשך',exact=True).click()
  f('visual1').fill('גוף עגול קטן')
  offline[0]=True
  f('style').fill('נקי')
  page.get_by_role('button',name='שמירה וחזרה למרחב').click()
  expect(page.get_by_text('השמירה נכשלה',exact=False).first).to_be_visible()
  expect(f('style')).to_have_value('נקי')
  offline[0]=False
  print('PASS offline stage save blocks navigation and retains the draft')
  page.get_by_role('button',name='אישור התכנון והכנת פרומפטים').click()
  expect(f('prompt1')).to_have_value(__import__('re').compile('מנורת דרך'))
  page.get_by_role('button',name='שמירה וחזרה למרחב').click()
  expect(tab('visualization')).to_be_visible()
  page.reload();tab('visualization').click()
  expect(f('visual1')).to_have_value('גוף עגול קטן')
  expect(f('style')).to_have_value('נקי')
  print('PASS 14 stages, GO unlock, partial research, generation, save and reload')
  assert rpc('journey_open',{**args,'meeting':12},True)['meeting']==12
  page.reload();tab('economics').click()
  for k,v in dict(fixed='١٠٠٠',unit='60',produced='20',sold='10',price='120').items():f(k).fill(v)
  f('vary').select_option('sold');f('alternative').fill('20')
  expect(page.locator('.journey-content')).to_contain_text('₪-1000')
  expect(page.locator('.journey-content')).to_contain_text('יתרה ₪200')
  page.locator('#card-overview-back').click()
  tab('branding-poster').click()
  expect(f('poster8')).to_have_value('באיזו עוצמת אור תפעל המנורה?')
  expect(f('poster10')).to_have_value('')
  page.locator('#card-overview-back').click()
  tab('pitch').click()
  expect(page.locator('.journey-content article details')).to_have_count(6)
  def press(s):page.get_by_role('button',name=s,exact=True).click()
  press('מתחילות')
  f('seen1').check()
  press('עכשיו תורכן!')
  expect(page.get_by_role('button',name='מה גילינו?')).to_be_disabled()
  press('סיימנו סיבוב 1 · בדרך פחות ברורה')
  press('סיימנו סיבוב 2 · שיפרנו באותו משפט')
  press('מה גילינו?')
  expect(page.locator('.journey-content')).to_contain_text('תרגלנו 1/6')
  assert page.locator('.journey-content details img').evaluate_all('imgs=>imgs.length===6 && imgs.every(img=>img.naturalWidth>0)')
  page.locator('#card-overview-back').click()
  page.reload();tab('pitch').click()
  expect(page.locator('.journey-content')).to_contain_text('הכרנו 1/6 · תרגלנו 1/6')
  page.goto(host+'portzot-derech/ar/steps/prd-card.html')
  page.set_viewport_size({'width':390,'height':844})
  tab('research').click()
  expect(f('question')).to_have_value('באיזו עוצמת אור תפעל המנורה?')
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  print('PASS economics comparison, source-only poster fields, practice, Arabic mobile re-entry')
  exec((out/'final-flow.py').read_text())
finally:
 if db.poll() is None:sql('rollback;')
 db.stdin.close();db.wait();server.shutdown()
