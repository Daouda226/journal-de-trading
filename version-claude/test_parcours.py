from playwright.sync_api import sync_playwright
from PIL import Image,ImageDraw
import io,random
from pathlib import Path
ICI=Path(__file__).parent
SORTIE=ICI/'sortie'
SORTIE.mkdir(exist_ok=True)
ERREURS=[]
def chart(seed):
    random.seed(seed);im=Image.new('RGB',(900,600),'#fff');d=ImageDraw.Draw(im);y=400
    for x in range(30,870,20):
        n=max(60,min(540,y+random.randint(-45,38)));d.rectangle([x,min(y,n),x+11,max(y,n)+2],fill='#1a9' if n<y else '#d44');y=n
    b=io.BytesIO();im.save(b,'PNG');return b.getvalue()
(SORTIE/'c.png').write_bytes(chart(1))
MOCK='''
const M=new Map(window.SEED),L=[];window.CALLS=[];const S=(id,b)=>({id,exists:!!b,data:()=>b,metadata:{fromCache:false}});
const fire=()=>L.forEach(f=>f());let n=0;
const doc=p=>({id:p.split('/')[1],set:async b=>{M.set(p,JSON.parse(JSON.stringify(b)));fire()},update:async b=>{M.set(p,{...M.get(p),...b});fire()},delete:async()=>{M.delete(p);fire()},onSnapshot(f){const g=()=>f(S(p,M.get(p)));L.push(g);setTimeout(g)}});
window.M=M;
const db={doc,collection:c=>({doc:i=>doc(c+'/'+(i||'n'+n++)),onSnapshot(f){const g=()=>f({docs:[...M].filter(x=>x[0].startsWith(c+'/')).map(x=>S(x[0].split('/')[1],x[1])),metadata:{fromCache:false}});L.push(g);setTimeout(g)}})};
const sample=()=>{};sample.limits=async()=>({images:{maxCount:5}});
sample.json=async(p,o)=>{CALLS.push([p,o.images.length]);if(p.startsWith('La première'))return [1,2,3,4].map(n=>({n,score:90-n*5,commun:'Repli sur support puis rejet <b>net</b>.',difference:'Volatilité plus faible.'}));if(p.startsWith('Décris'))return Array(o.images.length).fill('Tendance haussière');return {lisible:true,description:'Tendance haussière, repli',semblables:[0,1,2,3,4,5,6,99].map(i=>({i,score:78-i*4,raison:'Même structure.'}))}};
window.claude={use:async k=>({db,sample,assets:{upload:async()=>({id:'up'+n++}),delete:async()=>{}},downloads:{save:async x=>{window.CSV=x.data}}})[k]||null};
'''
seed=[[f'trades/s{i}',dict(actif=['EUR/USD','eurusd','EUR-USD'][i%3] if i>1 else 'Or',sens='achat',ut='H1',strat=['Rebond','Cassure'][i%2],entree=1.08,sl=1.07,tp=1.1,date=f'2026-12-{i+1:02d}T09:30',resu='perdu' if i%3==0 else 'gagne',pnl=-40 if i%3==0 else 65,com='Entrée après confirmation',photo=f'p{i}',sig='' if i==2 else 'Tendance haussière, repli')] for i in range(9)]
import json
with sync_playwright() as p:
    b=p.chromium.launch()
    for name,w,dark in [('d',1100,0),('m',390,1)]:
        c=b.new_context(viewport={'width':w,'height':850},color_scheme='dark' if dark else 'light');g=c.new_page()
        g.on('pageerror',lambda e:ERREURS.append(str(e)));g.on('console',lambda m:print('LOG',m.text) if m.type=='error' else 0)
        def r(route):
            u=route.request.url
            if '/_blob/' in u: route.fulfill(body=chart(u),content_type='image/png')
            elif 'app.test' in u: route.fulfill(body=(ICI/'index.html').read_text(encoding='utf-8'),content_type='text/html')
            else: route.fulfill(body='',content_type='text/css')
        g.route('**/*',r);g.add_init_script('window.SEED='+json.dumps(seed)+';'+MOCK);g.goto('https://app.test/');g.wait_for_timeout(400)
        g.set_input_files('#pick',str(SORTIE/'c.png'));g.wait_for_timeout(300);g.select_option('#actif','EUR/USD');g.select_option('#ut','H1');g.click('#bCmp');g.wait_for_selector('#verdict')
        print(name,g.inner_text('#verdict'),g.inner_text('#cmpT'),g.evaluate('CALLS.map(x=>x[1])'),'leak résultat:',g.evaluate("CALLS.some(x=>/gagne|perdu|65/.test(x[0]))"))
        g.screenshot(path=str(SORTIE/(name+'1.png')),full_page=True)
        g.select_option('#actif','GBP/USD');g.select_option('#resu','perdu');g.fill('#pnl','30,5');g.click('#bSave');assert 'Confirmer' in g.inner_text('#bSave');g.click('#bSave');g.wait_for_timeout(200)
        print(g.inner_text('#fMsg'),g.evaluate("JSON.stringify([...M].at(-1))"))
        g.click('#t-histo');g.wait_for_timeout(300);g.screenshot(path=str(SORTIE/(name+'2.png')))
        assert g.locator('[data-ed],[data-rm]').count()==0;g.click('#t-trade');g.set_input_files('#pick',str(SORTIE/'c.png'));g.wait_for_timeout(300);g.select_option('#actif','GBP/USD');g.select_option('#ut','H1');g.click('#bSave');g.wait_for_timeout(200);g.click('#t-histo');g.click('[data-ed]');print(g.input_value('#actif'),g.input_value('#pnl'));g.fill('#com','x');g.click('#bSave');g.wait_for_timeout(150);print('n',g.evaluate('M.size'))
        g.click('#t-histo');g.click('#bCsv');print(g.evaluate('CSV.split("\\n")[1]'));g.click('[data-rm]');g.click('[data-rm]');g.wait_for_timeout(100);print('n',g.evaluate('M.size'))
        g.click('#t-bilan');g.wait_for_timeout(200);g.fill('#r-n','20');g.click('#bRules');g.wait_for_timeout(100);print(g.inner_text('#rMsg'));g.screenshot(path=str(SORTIE/(name+'3.png')),full_page=True)
        assert g.evaluate('M.size')==11, 'nombre de documents inattendu'
        assert g.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'la page déborde'
    b.close()
assert not ERREURS, ERREURS
print('Test réussi')
