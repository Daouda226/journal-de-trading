"""python3 tests/interface.py : parcours complet avec un faux Supabase (Playwright et Pillow requis)"""
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw
from pathlib import Path
import io, json, random
ICI = Path(__file__).parent; PUB = ICI.parent / 'public'; SORTIE = ICI / 'sortie'; SORTIE.mkdir(exist_ok=True)
def graphique(g):
    random.seed(g); im = Image.new('RGB', (900, 600), '#fff'); d = ImageDraw.Draw(im); y = 400
    for x in range(30, 870, 20):
        n = max(60, min(540, y + random.randint(-45, 38))); d.rectangle([x, min(y, n), x + 11, max(y, n) + 2], fill='#1a9' if n < y else '#d44'); y = n
    b = io.BytesIO(); im.save(b, 'JPEG'); return b.getvalue()
(SORTIE / 'c.jpg').write_bytes(graphique('n'))
LIB = '''
const G=k=>JSON.parse(localStorage.getItem('faux:'+k)||'null'),P=(k,v)=>localStorage.setItem('faux:'+k,JSON.stringify(v));
if(!G('t'))P('t',SEED);const casse=()=>window.PANNE?{data:null,error:{message:'réseau'}}:null;
const sess=()=>G('s')?{user:{id:'u1'},access_token:'jeton'}:null;
const from=T=>{let op,v,id,q={select:()=>q,order:()=>q,eq:(c,x)=>(id=x,q),range:()=>q,single:()=>q,maybeSingle:()=>q,insert:x=>(op='i',v=x,q),update:x=>(op='u',v=x,q),upsert:x=>(op='p',v=x,q),delete:()=>(op='d',q),
then:(r)=>{const e=casse();if(e)return r(e);if(T==='regles'){if(op)P('r',v);return r({data:G('r'),error:null})}let t=G('t'),d;if(op==='i'){d={id:'n'+Date.now(),...v};t.push(d)}else if(op==='u'){d=t.find(x=>x.id===id);Object.assign(d,v)}else if(op==='d')t=t.filter(x=>x.id!==id);else d=t;P('t',t);r({data:d,error:null})}};return q};
window.supabase={createClient:()=>({from,auth:{getSession:async()=>({data:{session:sess()}}),signInWithPassword:async c=>c.password==='bon'?(P('s',1),{data:{user:{id:'u1'}},error:null}):{data:{},error:{status:400}},signOut:async()=>P('s',null),onAuthStateChange(){}},
storage:{from:()=>({upload:async()=>({data:{},error:null}),remove:async()=>({data:[],error:null}),download:async p=>({data:await(await fetch('/img/'+p)).blob(),error:null}),createSignedUrls:async a=>({data:a.map(p=>({path:p,signedUrl:'/img/'+p})),error:null})})}})};
'''
seed = [dict(id=f's{i}', actif=['EUR/USD', 'Or', 'BTC'][i % 3], sens='achat', ut='H1', strat=['Rebond', 'Cassure'][i % 2], entree=1.08, sl=1.07, tp=1.1, date=f'2026-12-{9-i:02d}T09:30:00', resu='perdu' if i % 3 == 0 else 'gagne', pnl=-40 if i % 3 == 0 else 65, com='Entrée après confirmation', photo=f'u1/p{i}.jpg', sig='' if i == 2 else 'Tendance haussière, repli', avis=None) for i in range(9)]
erreurs = []
with sync_playwright() as p:
    nav = p.chromium.launch()
    for nom, w, theme in [('ordi', 1100, 'light'), ('mobile', 390, 'dark')]:
        c = nav.new_context(viewport={'width': w, 'height': 850}, color_scheme=theme, service_workers='block'); g = c.new_page(); appels = []
        g.on('pageerror', lambda e: erreurs.append(str(e)))
        def route(r):
            u = r.request.url
            if r.request.resource_type == 'stylesheet': return r.fulfill(body='', content_type='text/css')
            if 'supabase-js' in u: return r.fulfill(body='const SEED=' + json.dumps(seed) + ';' + LIB, content_type='text/javascript', headers={'access-control-allow-origin': '*'})
            if '/functions/v1/analyse' in u:
                if r.request.method == 'OPTIONS': return r.fulfill(status=200, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type'})
                b = r.request.post_data_json; appels.append(b)
                rep = {'decrire': {'descriptions': ['Tendance haussière'] * len(b['images'])}, 'chercher': {'lisible': True, 'description': 'Tendance haussière, repli', 'semblables': [{'i': i, 'score': 78 - i * 4, 'raison': 'Même structure.'} for i in [0, 1, 2, 3, 4, 5, 6, 99]]}, 'verifier': {'comparaisons': [{'n': n, 'score': 90 - n * 5, 'commun': 'Rejet <b>net</b>.', 'difference': 'Volatilité.'} for n in range(1, 5)]}}[b['mode']]
                return r.fulfill(json=rep, headers={'access-control-allow-origin': '*'})
            if '/img/' in u: return r.fulfill(body=graphique(u), content_type='image/jpeg')
            f = u.split('app.test')[-1].split('?')[0].lstrip('/') or 'index.html'
            if f == 'config.js': return r.fulfill(body="window.CONFIG={url:'https://faux.supabase.co',cle:'sb_publishable_x'}", content_type='text/javascript')
            x = PUB / f
            r.fulfill(body=x.read_bytes(), content_type={'.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png'}.get(x.suffix, 'application/json'), headers={'content-security-policy': CSP} if f == 'index.html' else {}) if x.exists() else r.fulfill(status=404)
        CSP = next(l.split(': ', 1)[1] for l in (PUB / '_headers').read_text().splitlines() if 'Content-Security-Policy' in l)
        g.on('console', lambda m: erreurs.append(m.text) if 'Content Security Policy' in m.text else None)
        g.route('**/*', route); g.goto('https://app.test/')
        g.fill('#mail', 'a@b.c'); g.fill('#mdp', 'faux'); g.click('#bIn'); g.wait_for_function("inMsg.textContent.includes('incorrect')")
        g.fill('#mdp', 'bon'); g.click('#bIn'); g.wait_for_function("k1.textContent==='9'")
        g.set_input_files('#pick', str(SORTIE / 'c.jpg')); g.wait_for_selector('#bCmp:enabled'); g.click('#bCmp'); g.wait_for_selector('#verdict')
        assert 'Conforme' in g.inner_text('#verdict') and '3 réussis sur 5' in g.inner_text('#verdict'), g.inner_text('#verdict')
        assert [(a['mode'], len(a['images'])) for a in appels] == [('decrire', 1), ('chercher', 1), ('verifier', 5)]
        assert not any(m in json.dumps(a.get('candidats')) for a in appels for m in ('gagne', 'perdu', '65')), 'résultat transmis à Claude'
        g.wait_for_function("document.querySelector('.m img').naturalWidth>0"); g.screenshot(path=str(SORTIE / f'{nom}1.png'), full_page=True)
        g.fill('#actif', 'GBP/USD'); g.select_option('#resu', 'perdu'); g.fill('#pnl', '30,5'); g.click('#bSave'); g.wait_for_function("k1.textContent==='10'")
        assert g.evaluate("JSON.parse(localStorage.getItem('faux:t')).at(-1).pnl") == -30.5
        g.fill('#actif', 'Brouillon'); g.reload(); g.wait_for_function("k1.textContent==='10'"); g.wait_for_function("actif.value==='Brouillon'")
        g.click('#t-histo'); g.wait_for_function("document.querySelector('#list img').naturalWidth>0"); g.screenshot(path=str(SORTIE / f'{nom}2.png'))
        g.click('[data-ed]'); g.wait_for_function("!prev.hidden"); g.fill('#com', 'modifié'); g.click('#bSave'); g.wait_for_function("fMsg.textContent==='Trade enregistré.'")
        g.click('#t-histo'); 
        with g.expect_download() as d: g.click('#bCsv')
        assert '"BTC"' in Path(d.value.path()).read_text(encoding='utf-8')
        g.click('[data-rm]'); g.click('[data-rm]'); g.wait_for_function("k1.textContent==='9'")
        g.click('#t-bilan'); g.fill('#r-n', '20'); g.click('#bRules'); g.wait_for_function("rMsg.textContent.includes('enregistrées')")
        g.evaluate("window.PANNE=1;dispatchEvent(new Event('online'))"); g.wait_for_function("noteT.textContent.includes('dernière copie')"); assert g.is_disabled('#bSave') and g.inner_text('#k1') == '9'
        assert g.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'la page déborde'
        g.click('#bOut'); g.wait_for_selector('#login'); assert not g.evaluate("Object.keys(localStorage).some(k=>k.startsWith('journal:'))"); g.screenshot(path=str(SORTIE / f'{nom}3.png'))
    nav.close()
assert not erreurs, erreurs
print('Interface : tests réussis')
