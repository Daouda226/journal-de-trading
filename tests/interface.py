"""python3 tests/interface.py : parcours complet dans un navigateur, avec le vrai code du serveur (Playwright et Pillow requis)"""
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw
from pathlib import Path
import io, json, random, subprocess, urllib.request
ICI = Path(__file__).parent; SORTIE = ICI / 'sortie'; SORTIE.mkdir(exist_ok=True); U = 'http://localhost:8765'
random.seed(4); im = Image.new('RGB', (900, 600), '#fff'); d = ImageDraw.Draw(im); y = 400
for x in range(30, 870, 20):
    n = max(60, min(540, y + random.randint(-45, 38))); d.rectangle([x, min(y, n), x + 11, max(y, n) + 2], fill='#1a9' if n < y else '#d44'); y = n
im.save(SORTIE / 'c.jpg')
etat = lambda q='': json.load(urllib.request.build_opener(urllib.request.ProxyHandler({})).open(U + '/_test' + q))
erreurs = []
def attendre(g, js): # la politique de sécurité de la page interdit wait_for_function
    for _ in range(100):
        if g.evaluate(js): return
        g.wait_for_timeout(100)
    raise AssertionError('jamais vrai : ' + js + ' | ' + g.inner_text('#cmpT') + ' | ' + g.inner_text('#noteT') + ' | ' + str(erreurs))
with sync_playwright() as p:
    nav = p.chromium.launch()
    for nom, w, theme in [('ordi', 1100, 'light'), ('mobile', 390, 'dark')]:
        s = subprocess.Popen(['node', '--no-warnings', str(ICI / 'local.mjs'), str(SORTIE / 'c.jpg')], stdout=subprocess.PIPE); s.stdout.readline()
        try:
            c = nav.new_context(viewport={'width': w, 'height': 850}, color_scheme=theme); c.route('**/fonts.*/**', lambda r: r.abort()); g = c.new_page()
            g.on('pageerror', lambda e: erreurs.append(str(e))); g.on('console', lambda m: erreurs.append(m.text) if 'Content Security Policy' in m.text else None)
            g.goto(U); g.fill('#mdp', 'faux'); g.click('#bIn'); attendre(g, "inMsg.textContent.includes('incorrect')")
            g.fill('#mdp', 'mot-de-passe-de-test'); g.click('#bIn'); attendre(g, "k1.textContent==='9'")
            assert 'Réglages' in g.inner_text('#cmpT'); g.click('#t-regl'); assert g.is_hidden('#ia-detail'); g.check('#ia-gemini')
            g.fill('#ia-cle', 'AIza-mauvaise-cle-000000000'); g.click('#ia-save'); attendre(g, "document.getElementById('ia-msg').textContent.includes('refusée')")
            g.fill('#ia-cle', 'AIza-cle-de-test-gemini-0001'); g.click('#ia-test'); attendre(g, "document.getElementById('ia-msg').textContent.includes('2 modèles')")
            g.select_option('#ia-modele', 'gemini-3.5-flash-lite'); g.fill('#ia-limite', '30'); g.click('#ia-save'); attendre(g, "document.getElementById('ia-msg').textContent.includes('Gemini servira')")
            assert '…0001' in g.inner_text('#ia-etat') and g.input_value('#ia-cle') == ''; g.screenshot(path=str(SORTIE / f'{nom}3.png'), full_page=True)
            g.reload(); attendre(g, "k1.textContent==='9'"); g.click('#t-regl'); assert g.is_checked('#ia-gemini') and g.input_value('#ia-modele') == 'gemini-3.5-flash-lite' and g.input_value('#ia-limite') == '30'
            assert g.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'réglages : la page déborde'; g.click('#t-trade')
            g.set_input_files('#pick', str(SORTIE / 'c.jpg')); attendre(g, "cmpT.textContent.includes('Choisissez la devise et l’unité')"); assert g.is_disabled('#bCmp'); g.select_option('#actif', 'EUR/USD'); assert g.is_disabled('#bCmp'); g.select_option('#ut', 'H1'); g.wait_for_selector('#bCmp:enabled'); g.click('#bCmp'); g.wait_for_selector('#verdict')
            assert '3 réussis sur 5' in g.inner_text('#verdict'), g.inner_text('#verdict')
            a = etat()['appels']; assert '[5]' in a[1]['t'] and '[6]' not in a[1]['t'], 'autre devise ou unité comparée'; assert 'XAU' not in g.inner_text('#res'); assert [x['n'] for x in a] == [1, 1, 5]; assert not any(m in x['t'] for x in a for m in ('gagne', 'perdu', '65')), 'résultat transmis à Claude'
            attendre(g, "document.querySelector('.m img').naturalWidth>0"); g.screenshot(path=str(SORTIE / f'{nom}1.png'), full_page=True)
            g.select_option('#actif', 'autre'); g.fill('#autre', 'gbpusd'); J = g.evaluate("new Date().toLocaleDateString('sv')"); assert g.input_value('#date') == J and g.locator('#strat,#entree,#sl,#tp').count() == 0; g.select_option('#resu', 'perdu'); g.fill('#pnl', '30,5'); g.click('#bSave'); attendre(g, "k1.textContent==='10'")
            assert any(t['actif'] == 'GBP/USD' and t['date'][:10] == J and t['pnl'] == -30.5 and t['photo'] and not t['avis'] for t in etat()['trades']) and etat()['photos'] == 10
            g.select_option('#actif', 'USD/JPY'); g.select_option('#ut', 'H4'); g.click('#bSave'); assert 'obligatoire' in g.inner_text('#fMsg') and len(etat()['trades']) == 10 and g.input_value('#ut') == 'H4', 'enregistré sans photo'
            g.select_option('#actif', 'EUR/JPY'); g.select_option('#ut', 'M15'); g.fill('#date', '2026-11-03'); g.reload(); attendre(g, "k1.textContent==='10'&&actif.value==='EUR/JPY'&&ut.value==='M15'&&date.value==='2026-11-03'")
            g.click('#t-histo'); assert g.inner_text('#cats').split('\n') == ['Toutes (10)', 'EUR/USD (7)', 'XAU/USD (2)', 'GBP/USD (1)'], g.inner_text('#cats'); g.click('[data-cat="XAU/USD"]'); assert g.locator('#list .t').count() == 2; attendre(g, "document.querySelector('#list img').naturalWidth>0"); g.screenshot(path=str(SORTIE / f'{nom}4.png')); g.click('[data-cat=""]'); g.select_option('#fu', 'M5'); assert g.locator('#list .t').count() == 1; g.select_option('#fu', '')
            g.click('[data-ed]'); attendre(g, "prev.naturalWidth>0"); g.fill('#com', 'modifié'); D = g.input_value('#date'); g.click('#bSave'); attendre(g, "fMsg.textContent==='Trade enregistré.'"); assert len(etat()['trades']) == 10 and any(t['com'] == 'modifié' and t['date'][:10] == D for t in etat()['trades']) and g.input_value('#date') == J;
            g.click('#t-histo')
            with g.expect_download() as f: g.click('#bCsv')
            assert '"XAU/USD"' in Path(f.value.path()).read_text(encoding='utf-8')
            g.click('[data-rm]'); g.click('[data-rm]'); attendre(g, "k1.textContent==='9'"); g.wait_for_timeout(200); assert etat()['photos'] == 9
            g.click('#t-bilan'); assert g.is_visible('#curve'); g.click('#t-regl'); g.fill('#r-n', '20'); g.click('#bRules'); attendre(g, "rMsg.textContent.includes('enregistrées')")
            assert g.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'la page déborde'
            g.evaluate('navigator.serviceWorker.ready.then(()=>1)'); g.wait_for_timeout(500); etat('?panne=1'); g.reload(); attendre(g, "noteT.textContent.includes('dernière copie')&&k1.textContent==='9'"); assert g.is_disabled('#bSave')
            etat('?panne=0'); g.reload(); attendre(g, "note.hidden&&k1.textContent==='9'"); g.click('#bOut'); g.wait_for_selector('#login')
            assert not g.evaluate("Object.keys(localStorage).some(k=>k.startsWith('journal:'))"); g.reload(); g.wait_for_selector('#login'); g.screenshot(path=str(SORTIE / f'{nom}2.png'))
        finally: s.terminate(); s.wait()
    nav.close()
assert not erreurs, erreurs
print('Interface : tests réussis')
