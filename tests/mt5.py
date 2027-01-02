"""python3 tests/mt5.py : du bouton Acheter au programme MT5 simulé (Playwright, Pillow, g++ et curl requis)"""
from playwright.sync_api import sync_playwright
from PIL import Image
from pathlib import Path
import subprocess
ICI = Path(__file__).parent; SORTIE = ICI / 'sortie'; SORTIE.mkdir(exist_ok=True); U = 'http://localhost:8765'
Image.new('RGB', (90, 60), '#1a9').save(SORTIE / 'c.jpg'); Image.effect_noise((1280, 720), 60).save('/tmp/mt5-photo.png'); erreurs = []
def attendre(g, js):
    for _ in range(450):
        if g.evaluate(js): return
        g.wait_for_timeout(100)
    raise AssertionError('jamais vrai : ' + js + ' | ' + g.inner_text('#mt') + str(erreurs))
with sync_playwright() as p:
    nav = p.chromium.launch()
    for nom, w, theme in [('ordi', 1440, 'light'), ('mobile', 390, 'dark')]:
        s = subprocess.Popen(['node', '--no-warnings', str(ICI / 'local.mjs'), str(SORTIE / 'c.jpg')], stdout=subprocess.PIPE); s.stdout.readline(); m = None
        try:
            c = nav.new_context(viewport={'width': w, 'height': 850}, color_scheme=theme); c.route('**/fonts.*/**', lambda r: r.abort()); g = c.new_page(); g.on('pageerror', lambda e: erreurs.append(str(e)))
            g.goto(U); attendre(g, "inT.textContent.includes('administrateur')"); g.fill('#ident', 'daouda')
            for i in ('#mdp', '#mdp2'): g.fill(i, 'mot-de-passe-de-test')
            g.fill('#code', 'cle-secrete-de-test-0123456789'); g.click('#bIn'); attendre(g, "!tete.hidden&&note.hidden&&mtE.textContent.includes('reliez MT5')"); assert 'reliez MT5' in g.inner_text('#mt') and g.is_hidden('#mtO')
            g.click('#t-regl'); g.click('#x-lier'); attendre(g, "document.getElementById('x-code').textContent.length===48"); code = g.inner_text('#x-code'); assert g.evaluate('document.documentElement.scrollWidth<=innerWidth')
            g.locator('#x-bloc').screenshot(path=str(SORTIE / f'm-{nom}-regl.png')); g.click('#t-trader'); assert "n’est pas connecté" in g.inner_text('#mtE') and g.is_hidden('#mtB')
            m = subprocess.Popen(['sh', str(ICI / 'mt5.sh'), U, code, '60'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL); attendre(g, "!mtB.hidden&&mtE.textContent.includes('20 USD')")
            # Taille de la position : prix, capital et lot viennent de MT5
            g.click('#t-taille'); attendre(g, "document.getElementById('q-prix').value==='1,10020'"); assert [b.inner_text() for b in g.locator('nav button').all()] == ['Trader', 'Mes trades', 'Taille', 'Historique', 'Bilan', 'Réglages'] and g.input_value('#q-risk') == '2' and g.input_value('#q-cap') == '1000' and 'donnés par MT5' in g.inner_text('#q-etat') and 'le stop' in g.inner_text('#q-res')
            g.fill('#q-stop', '1,0982'); t = g.inner_text('#q-res'); assert '0,10 lot' in t and '20 USD (2 %)' in t and '20 pips' in t, t
            g.fill('#q-obj', '1.1042'); t = g.inner_text('#q-res'); assert '40 USD' in t and g.evaluate('document.documentElement.scrollWidth<=innerWidth'), t; g.screenshot(path=str(SORTIE / f't-{nom}.png'), full_page=True)
            g.fill('#q-risk', '5'); assert 'vous risquez 5 %' in g.inner_text('#q-res'); g.select_option('#q-unite', 'somme'); assert g.input_value('#q-risk') == '50' and '0,25 lot' in g.inner_text('#q-res'); g.fill('#q-risk', '1'); assert 'Ne prenez pas ce trade' in g.inner_text('#q-res'); g.fill('#q-risk', '20')
            g.fill('#q-obj', ''); g.fill('#q-stop', '1,2'); assert 'le stop doit être sous le prix' in g.inner_text('#q-res'); g.select_option('#q-sens', 'vente'); assert g.input_value('#q-prix') == '1,10000' and g.input_value('#q-stop') == ''; g.fill('#q-prix', '1,2'); g.wait_for_timeout(3500); assert g.input_value('#q-prix') == '1,2'; g.click('#q-mt'); assert g.input_value('#q-prix') == '1,10000'
            g.set_viewport_size({'width': 360, 'height': 740}); assert g.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'menu trop large à 360'; r = g.evaluate("(()=>{const b=[...document.querySelectorAll('nav button')].map(x=>{const r=document.createRange();r.selectNodeContents(x);return r.getBoundingClientRect()});return b.every((x,i)=>!i||x.left-b[i-1].right>3)&&b.at(-1).right<=innerWidth-8})()"); assert r, 'menu serré'; g.locator('header').screenshot(path=str(SORTIE / f't-{nom}-360.png')); g.set_viewport_size({'width': w, 'height': 850}); g.click('#t-trader')
            # Signal du plan : visible dans tous les onglets, terminé à la bougie suivante, retiré après une heure
            attendre(g, "!document.querySelector('#signal').hidden"); t = g.inner_text('#signal'); assert 'Signal : EUR/USD, achat' in t and 'Valable jusqu’à' in t and 'Stop du plan : 1,09' in t, t; g.locator('#signal').screenshot(path=str(SORTIE / f's-{nom}.png'))
            g.click('#t-histo'); assert g.is_visible('#signal') and g.evaluate('document.documentElement.scrollWidth<=innerWidth'); g.click('#signal button'); assert g.is_visible('#p-trader') and g.input_value('#vSens') == 'achat' and g.input_value('#vActif') == 'EUR/USD'
            def plus_tard(**x):
                def r(q): d = q.fetch().json(); d['signaux'] = [{**y, **x} for y in d.get('signaux', [])]; q.fulfill(json=d)
                return r
            vers = lambda u: '/api/mt5?' in u or u.endswith('/api/mt5')
            g.route(vers, plus_tard(valable=0)); attendre(g, "document.querySelector('#signal').innerText.includes('Signal terminé')"); t = g.inner_text('#signal'); assert 'n’entrez plus' in t and 'Ouvrir' not in t, t; g.unroute(vers)
            g.route(vers, plus_tard(valable=0, reste=0)); attendre(g, "document.querySelector('#signal').hidden"); g.unroute(vers)
            assert g.inner_text('#mtC') == 'Compte démo' and g.locator('#mtT .oui').count() > 9 and g.is_disabled('#mtA') and '▲' in g.inner_text('#mtS')
            attendre(g, "!document.getElementById('news').hidden"); g.select_option('#vActif', 'EUR/USD'); assert "Emploi 'US'" in g.inner_text('#newsA') and 'USD à' in g.inner_text('#newsA'), g.inner_text('#news'); g.click('#newsD summary'); assert 'calendrier de MetaTrader 5' in g.inner_text('#newsD'); g.click('#newsD summary')
            g.set_input_files('#vPick', str(SORTIE / 'c.jpg')); attendre(g, 'vPrev.naturalWidth>0'); b = {k: g.locator(k).bounding_box() for k in ('.cmpB', '#conds', '#mt', '#vGoT')}; assert g.is_hidden('#vGo')
            if nom == 'ordi': assert b['.cmpB']['y'] == b['#conds']['y'] == b['#mt']['y'] and b['.cmpB']['width'] > 340 and b['.cmpB']['x'] < b['#conds']['x'] < b['#mt']['x'] and b['#vGoT']['y'] >= max(b[k]['y'] + b[k]['height'] for k in ('#conds', '#mt')) and abs(b['#vGoT']['x'] + b['#vGoT']['width']/2 - b['#conds']['x'] - b['#conds']['width']/2) < 2, b
            else: assert b['.cmpB']['y'] < b['#conds']['y'] < b['#mt']['y'] < b['#vGoT']['y'], b
            if nom == 'ordi':
                assert g.inner_text('#vCamB') == 'Capturer MT5'; g.click('#vClr')
                for ut in ('M30', 'H1'): g.select_option('#vUt', ut); g.click('#vCamB'); assert g.is_disabled('#vCamB') and 'en cours' in g.inner_text('#vCamB'); attendre(g, 'vPrev.naturalWidth===1280&&!vCamB.disabled'); assert g.inner_text('#cmpT') != '' and g.inner_text('#vCamB') == 'Capturer MT5'; g.click('#vClr')
                g.locator('#p-trader').screenshot(path=str(SORTIE / 'm-capture.png')); g.select_option('#vUt', 'M30'); g.click('#t-trade'); g.select_option('#actif', 'GBP/USD'); g.click('#bCam'); attendre(g, "fMsg.textContent.includes('Symboles')"); g.select_option('#actif', 'EUR/USD'); g.click('#bCam'); attendre(g, 'prev.naturalWidth===1280'); g.click('#bClr'); g.select_option('#actif', ''); g.click('#t-trader'); g.set_input_files('#vPick', str(SORTIE / 'c.jpg')); attendre(g, 'vPrev.naturalWidth===90')
            assert g.inner_text('#mtPl') == 'Mettre le stop du plan : 1,09959'; g.click('#mtPl'); assert g.input_value('#mtP') == '1,09959' and g.is_hidden('#mtPl') and 'Objectif' in g.inner_text('#mtI')
            g.fill('#mtP', '1,2'); assert 'une vente' in g.inner_text('#mtI') and g.is_disabled('#mtA') and g.is_disabled('#mtV'); g.fill('#mtP', '1,0952'); assert g.is_disabled('#mtA') and 'reste 10' in g.inner_text('#mtR')
            with g.expect_request('**/api/mt5/avis') as q:
                for k in range(10): assert g.is_disabled('#mtA'); g.check(f'#conds input >> nth={k}')
            q = q.value.post_data_json; assert q['actif'] == 'EUR/USD' and q['sens'] == 'achat' and q['conditions']['n'] == 10, q
            assert g.is_hidden('#mtR'); g.select_option('#vSens', 'vente'); assert g.is_disabled('#mtA') and 'reste 10' in g.inner_text('#mtR'); g.select_option('#vSens', 'achat')
            for k in range(10): g.check(f'#conds input >> nth={k}')
            assert g.is_enabled('#mtA') and g.is_disabled('#mtV') and '1,11020' in g.inner_text('#mtI'); assert g.evaluate('document.documentElement.scrollWidth<=innerWidth')
            g.click('#mtA'); assert 'Confirmer : acheter EUR/USD' in g.inner_text('#mtA'); g.locator('#mt').screenshot(path=str(SORTIE / f'm-{nom}.png')); g.fill('#mtP', '1,0951'); g.click('#mtA'); g.wait_for_timeout(300); assert g.inner_text('#mtM') == '', 'ordre parti sans nouvelle confirmation'; g.fill('#mtP', '1,0952'); g.click('#mtA'); g.click('#mtA')
            attendre(g, "mtM.textContent.includes('Trade ouvert')"); t = g.inner_text('#mtM'); assert '0,04 lot' in t and '1,1002' in t and '1,1102' in t, t; g.locator('#p-trader').screenshot(path=str(SORTIE / f'm-{nom}-tout.png')); attendre(g, "k4.textContent==='1'&&vPrev.hidden&&document.querySelectorAll('#conds input:checked').length===0"); g.click('#t-histo'); attendre(g, "document.querySelector('#list img')?.naturalWidth>0"); t = g.inner_text('#list'); assert 'compte démo' in t and 'Se clôture tout seul' in t and 'Conditions respectées : 10 sur 10' in t, t; g.click('#t-trader')
            attendre(g, "mtT.textContent.length>0&&document.querySelectorAll('#mtT tbody tr')[8].querySelector('.non')"); g.fill('#mtP', '1,0952'); assert g.is_disabled('#mtA'); g.locator('#mt').screenshot(path=str(SORTIE / f'm-{nom}-ok.png'))
            # MT5 ferme la position : le journal se clôture seul, puis se complète une fois
            Path('/tmp/mt5-fermer').write_text(''); attendre(g, "k4.textContent==='0'"); assert g.inner_text('#k1') == '0', 'un trade démo compte dans les résultats'
            g.click('#t-histo'); t = g.inner_text('#list').replace('\u202f', ' '); assert 'Réussi' in t and '+30 $' in t and g.locator('[data-ed],[data-rm]').count() == 0, t; g.locator('#list').screenshot(path=str(SORTIE / f'm-{nom}-histo.png'))
            if nom == 'ordi':
                g.click('[data-ph="photo2"]'); assert g.inner_text('#phCap') == 'Capturer MT5' and 'EUR/USD en M30' in g.inner_text('#fAide'); g.click('#phCap'); assert 'en cours' in g.inner_text('#phCap'); attendre(g, 'fPrev.naturalWidth===1280&&!fOk.disabled'); g.screenshot(path=str(SORTIE / 'm-sortie.png'))
                g.click('#fNon'); g.click('[data-ph="photo2"]'); assert g.is_hidden('#fPrev') and g.is_disabled('#fOk'); g.click('#phCap'); g.click('#fNon'); g.wait_for_timeout(5000); assert not g.evaluate('phot.open'); g.click('[data-ph="photo2"]'); assert g.is_hidden('#fPrev'); attendre(g, '!phCap.disabled'); g.click('#phCap'); attendre(g, '!fOk.disabled'); g.click('#fOk'); attendre(g, "!phot.open&&!document.querySelector('[data-ph=photo2]')&&list.textContent.includes('Sortie')"); attendre(g, "[...document.querySelectorAll('#list figure img')].every(i=>i.naturalWidth>0)")
            g.click('[data-cpl]'); g.check('#cplE input >> nth=0'); g.fill('#cplC', 'Bonne patience'); g.screenshot(path=str(SORTIE / f'm-{nom}-cpl.png')); g.click('#cplOk'); attendre(g, "list.textContent.includes('Bonne patience')"); assert g.locator('[data-cpl]').count() == 0
            g.click('#t-bilan'); assert 'Pas encore de trade' in g.inner_text('#bil'); g.check('#demoC'); attendre(g, "k1.textContent==='1'"); g.uncheck('#demoC'); g.click('#t-trader')
            subprocess.run(['pkill', '-f', 'tests/mt5.sh ' + U]); subprocess.run(['pkill', '-x', 'essais']); attendre(g, "mtB.hidden&&mtE.textContent.includes('pas connecté')")
            g.click('#t-regl'); g.click('#x-delier'); g.click('#x-delier'); attendre(g, "document.getElementById('x-msg').textContent.includes('coupée')"); g.click('#t-trader'); attendre(g, "mtE.textContent.includes('reliez MT5')"); assert 'reliez MT5' in g.inner_text('#mt') and g.is_hidden('#mtO'); attendre(g, "document.getElementById('news').hidden")
        finally:
            subprocess.run(['pkill', '-x', 'essais']); s.terminate(); s.wait()
    nav.close()
assert not erreurs, erreurs
print('MT5 de bout en bout : tests réussis')
