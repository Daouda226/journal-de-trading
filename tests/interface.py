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
for e in ('png', 'gif', 'bmp', 'webp', 'avif'):
    try: im.save(SORTIE / f'c.{e}')
    except Exception as x: print('non testé :', e, x)
Image.effect_noise((4200, 3100), 90).convert('RGB').save(SORTIE / 'enorme.png')
(SORTIE / 'c.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="#fff"/><path d="M5 90L60 40L120 60L190 10" fill="none" stroke="red" stroke-width="4"/></svg>')
(SORTIE / 'c.heic').write_bytes(b'\0\0\0\x18ftypheic' + b'\0' * 200)
etat = lambda q='': json.load(urllib.request.build_opener(urllib.request.ProxyHandler({})).open(U + '/_test' + q))
erreurs = []
import re
PUB = ICI.parent / 'public'; V = re.search(r'journal-v(\d+)', (PUB / 'sw.js').read_text()).group(1)
assert re.findall(r'\?v=(\d+)', (PUB / 'index.html').read_text() + (PUB / 'sw.js').read_text()) == [V] * 6, 'numéros de version différents : un navigateur pourrait garder un ancien fichier'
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
            c = nav.new_context(viewport={'width': w, 'height': 850}, color_scheme=theme); c.route('**/fonts.*/**', lambda r: r.abort()); c.add_init_script('const o=URL.createObjectURL;URL.createObjectURL=b=>{window.DERNIER=[b.size,b.type];return o.call(URL,b)}'); g = c.new_page()
            g.on('pageerror', lambda e: erreurs.append(str(e))); g.on('console', lambda m: erreurs.append(m.text) if 'Content Security Policy' in m.text else None)
            g.goto(U); attendre(g, "inT.textContent.includes('administrateur')"); g.fill('#ident', 'daouda'); g.fill('#mdp', 'court'); g.fill('#mdp2', 'court'); g.fill('#code', 'cle-secrete-de-test-0123456789'); g.click('#bIn'); assert '10 caractères' in g.inner_text('#inMsg')
            g.fill('#mdp', 'mot-de-passe-de-test'); g.fill('#mdp2', 'mot-de-passe-de-test'); g.click('#bIn'); attendre(g, "k1.textContent==='0'&&!tete.hidden"); etat('?exemples=daouda'); g.click('#bOut'); g.wait_for_selector('#login')
            g.fill('#ident', 'daouda'); g.fill('#mdp', 'faux'); g.click('#bIn'); attendre(g, "inMsg.textContent.includes('incorrect')")
            g.fill('#mdp', 'mot-de-passe-de-test'); g.click('#bIn'); attendre(g, "k1.textContent==='9'")
            assert 'Réglages' in g.inner_text('#cmpT'); g.click('#t-regl'); assert g.is_hidden('#ia-detail'); g.check('#ia-gemini')
            g.fill('#ia-cle', 'AIza-mauvaise-cle-000000000'); g.click('#ia-save'); attendre(g, "document.getElementById('ia-msg').textContent.includes('refusée')")
            g.fill('#ia-cle', 'AIza-cle-de-test-gemini-0001'); g.click('#ia-test'); attendre(g, "document.getElementById('ia-msg').textContent.includes('2 modèles')")
            g.select_option('#ia-modele', 'gemini-3.5-flash-lite'); g.fill('#ia-limite', '30'); g.click('#ia-save'); attendre(g, "document.getElementById('ia-msg').textContent.includes('Gemini servira')")
            assert '…0001' in g.inner_text('#ia-etat') and g.input_value('#ia-cle') == ''; g.screenshot(path=str(SORTIE / f'{nom}3.png'), full_page=True)
            g.reload(); attendre(g, "k1.textContent==='9'"); g.click('#t-regl'); assert g.is_checked('#ia-gemini') and g.input_value('#ia-modele') == 'gemini-3.5-flash-lite' and g.input_value('#ia-limite') == '30'
            assert g.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'réglages : la page déborde'; g.click('#t-trade')
            for e in ('c.png', 'c.gif', 'c.bmp', 'c.webp', 'c.avif', 'c.svg', 'enorme.png'):
                if not (SORTIE / e).exists(): continue
                g.evaluate("prev.removeAttribute('src')"); g.set_input_files('#pick', str(SORTIE / e)); attendre(g, "prev.naturalWidth>0"); n = g.evaluate("DERNIER"); assert n[0] <= 1e6 and n[1] == 'image/webp', (e, n); print(nom, e, n[0] // 1000, 'Ko')
            g.set_input_files('#pick', str(SORTIE / 'c.heic')); attendre(g, "fMsg.textContent.includes('HEIC')"); g.click('#bClr'); assert g.locator('#p-trade #bCmp,#p-trade #conds,#p-trade #mt').count() == 0 and g.inner_text('nav').split() == ['Trader', 'Mes', 'trades', 'Historique', 'Bilan', 'Réglages']; g.click('#t-trader')
            g.set_input_files('#vPick', str(SORTIE / 'c.jpg')); attendre(g, "cmpT.textContent.includes('Choisissez la devise')"); assert g.is_disabled('#bCmp') and g.input_value('#vUt') == 'M30' and g.input_value('#fu') == ''; g.select_option('#vActif', 'EUR/USD'); g.wait_for_selector('#bCmp:enabled'); g.select_option('#vUt', 'H1'); g.wait_for_selector('#bCmp:enabled'); g.click('#bCmp'); g.wait_for_selector('#verdict')
            assert '4 / 6\nréussis' in g.inner_text('#verdict'), g.inner_text('#verdict')
            a = etat()['appels']; assert '[5]' in a[1]['t'] and '[6]' not in a[1]['t'], 'autre devise ou unité comparée'; assert 'XAU' not in g.inner_text('#res'); assert [x['n'] for x in a] == [1, 1, 5, 3]; assert 'Pas concluant' in g.inner_text('#verdict') and 'entre 35 % et 88 %' in g.inner_text('#verdict') and 'Seuil de 55 % : votre réglage' in g.inner_text('#verdict'), g.inner_text('#verdict'); assert not any(m in x['t'] for x in a for m in ('gagne', 'perdu', '65')), 'résultat transmis à Claude'
            attendre(g, "document.querySelector('.m img').naturalWidth>0"); g.screenshot(path=str(SORTIE / f'{nom}1.png'), full_page=True)
            g.click('#vGo'); attendre(g, "prev.naturalWidth>0"); assert g.is_visible('#p-trade') and g.input_value('#actif') == 'EUR/USD' and g.input_value('#ut') == 'H1' and 'Pas concluant' in g.inner_text('#prepT') and g.is_hidden('#res')
            g.select_option('#actif', 'autre'); assert 'Pas concluant' not in g.inner_text('#prepT'); g.fill('#autre', 'gbpusd'); J = g.evaluate("new Date().toLocaleDateString('sv')"); assert g.input_value('#date') == J and g.locator('#strat,#entree,#sl,#tp').count() == 0; g.select_option('#resu', 'perdu'); g.click('#bSave'); assert 'montant perdu' in g.inner_text('#fMsg')
            g.fill('#pnl', '31'); g.click('#bSave'); assert 'Confirmer : Perdant' in g.inner_text('#bSave') and len(etat()['trades']) == 9; g.fill('#pnl', '30,5'); assert g.inner_text('#bSave') == 'Enregistrer le trade'
            g.click('#bSave'); g.click('#bSave'); attendre(g, "k1.textContent==='10'")
            assert any(t['actif'] == 'GBP/USD' and t['date'][:10] == J and t['pnl'] == -30.5 and t['photo'] and not t['avis'] for t in etat()['trades']) and etat()['photos'] == 10
            assert g.input_value('#ut') == 'M30'; g.select_option('#actif', 'USD/JPY'); g.select_option('#ut', 'H4'); g.click('#bSave'); assert 'obligatoire' in g.inner_text('#fMsg') and len(etat()['trades']) == 10 and g.input_value('#ut') == 'H4', 'enregistré sans photo'
            g.select_option('#actif', 'EUR/JPY'); g.select_option('#ut', 'M15'); g.fill('#date', '2026-11-03'); g.reload(); attendre(g, "k1.textContent==='10'&&!document.getElementById('p-trade').hidden&&actif.value==='EUR/JPY'&&ut.value==='M15'&&date.value==='2026-11-03'")
            g.click('#t-histo'); assert 'Commentaires\nEntrée après confirmation' in g.inner_text('#list') and g.inner_text('#list').count('Commentaires') == 9; assert g.inner_text('#cats').split('\n') == ['Toutes (10)', 'EUR/USD (7)', 'XAU/USD (2)', 'GBP/USD (1)'], g.inner_text('#cats'); g.click('[data-cat="XAU/USD"]'); assert g.locator('#list .t').count() == 2; attendre(g, "document.querySelector('#list img').naturalWidth>0"); g.click('#list img'); attendre(g, "zImg.naturalWidth>0&&zImg.src.endsWith('/grande')"); g.click('#zClose'); g.screenshot(path=str(SORTIE / f'{nom}4.png')); g.click('[data-cat=""]'); g.select_option('#fu', 'M5'); assert g.locator('#list .t').count() == 1; g.select_option('#fu', '')
            assert g.locator('[data-ed],[data-rm]').count() == 0, 'trade clôturé modifiable'
            g.click('#t-trade'); g.set_input_files('#pick', str(SORTIE / 'c.jpg')); attendre(g, "prev.naturalWidth>0"); g.fill('#date', J); g.click('#bSave'); attendre(g, "k4.textContent==='1'"); assert etat()['photos'] == 11
            g.click('#t-histo'); assert g.locator('[data-ed]').count() == 1; g.click('[data-ed]'); attendre(g, "prev.naturalWidth>0"); g.fill('#com', 'modifié'); g.click('#bSave'); attendre(g, "fMsg.textContent==='Trade enregistré.'"); assert len(etat()['trades']) == 11 and any(t['com'] == 'modifié' and t['date'][:10] == J for t in etat()['trades'])
            g.click('#t-histo')
            with g.expect_download() as f: g.click('#bCsv')
            assert '"XAU/USD"' in Path(f.value.path()).read_text(encoding='utf-8')
            g.click('[data-rm]'); g.click('[data-rm]'); attendre(g, "k4.textContent==='0'"); g.wait_for_timeout(200); assert etat()['photos'] == 10 and len(etat()['trades']) == 10
            g.click('#t-bilan'); assert g.is_visible('#curve') and 'Réussite par' not in g.inner_text('#p-bilan')
            T = [(t['date'][:10], t['pnl']) for t in etat()['trades'] if t['pnl'] is not None]; net = sum(x for _, x in T); fr = lambda n: ('+' if n > 0 else '−' if n < 0 else '') + f'{abs(n):.2f}'.rstrip('0').rstrip('.').replace('.', ',') + ' $'
            N = lambda s: s.replace('\u202f', '').replace('\xa0', ' '); from datetime import date, timedelta; A = date.today(); lundi = str(A - timedelta(A.weekday()))
            for k, debut in enumerate([lundi, str(A)[:8] + '01', str(A)[:5] + '01-01']):
                w = [x for d, x in T if d >= debut]; c = N(g.locator('.per article').nth(k).inner_text()); assert ('Aucun trade' if not w else 'Gagnant' if sum(w) > 0 else 'Perdant') in c and (not w or fr(sum(w)) in c), (debut, c, w)
            g.fill('#capital', 'abc'); g.click('#bCap'); assert 'positif' in g.inner_text('#capP')
            g.fill('#capital', '1 000'); g.click('#bCap'); attendre(g, "capA.textContent!=='–'"); assert N(g.inner_text('#capA')) == fr(1000 + net)[1:] and fr(net) in N(g.inner_text('#capP')), g.inner_text('#cap')
            g.click('[data-per=tout]'); assert 'Entrée après confirmation' not in g.inner_text('#p-bilan'); tot = [N(x) for x in g.locator('.gp.tot').all_inner_texts()]; assert fr(sum(x for _, x in T if x > 0)) in tot[0] and fr(sum(x for _, x in T if x < 0)) in tot[1], tot
            g.click('[data-per=mois]'); g.click('[data-va="1"]'); assert 'novembre' in g.inner_text('.nav:has([data-va])').lower() or A.month != 12; g.click('[data-va="-1"]'); assert g.is_disabled('[data-va="-1"]')
            assert g.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'bilan : la page déborde'; g.screenshot(path=str(SORTIE / f'{nom}5.png'), full_page=True)
            g.reload(); attendre(g, "k1.textContent==='10'"); g.click('#t-bilan'); assert g.input_value('#capital') == '1000'
            g.click('#t-regl'); assert g.is_checked('#r-auto'); g.fill('#r-n', '20'); g.click('#bRules'); attendre(g, "rMsg.textContent.includes('enregistrées')")
            assert g.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'la page déborde'
            g.evaluate('navigator.serviceWorker.ready.then(()=>1)'); g.wait_for_timeout(500); etat('?panne=1'); g.reload(); attendre(g, "noteT.textContent.includes('dernière copie')&&k1.textContent==='10'"); assert g.evaluate('!bSave.disabled&&bCmp.disabled')
            etat('?panne=0'); g.reload(); attendre(g, "note.hidden&&k1.textContent==='10'"); g.click('#bOut'); g.wait_for_selector('#login')
            assert not g.evaluate("Object.keys(localStorage).some(k=>k.startsWith('journal:'))"); g.reload(); g.wait_for_selector('#login'); g.screenshot(path=str(SORTIE / f'{nom}2.png'))
            g.click('#bOubli'); assert g.is_visible('#code') and 'oublié' in g.inner_text('#inT'); g.click('#bMode'); assert g.inner_text('#inT') == 'Connexion' and g.is_hidden('#code') and g.is_visible('#bOubli')
            # Deuxième utilisateur : journal vide, puis administration
            def entrer(nom, mdp): g.fill('#ident', nom); g.fill('#mdp', mdp); g.click('#bIn'); attendre(g, "!tete.hidden&&note.hidden")
            entrer('daouda', 'mot-de-passe-de-test'); g.click('#t-regl'); attendre(g, "document.getElementById('a-code').textContent.length===8"); code = g.inner_text('#a-code'); g.click('#bOut'); g.wait_for_selector('#login')
            attendre(g, "!bMode.hidden"); g.click('#bMode'); g.fill('#ident', 'awa'); g.fill('#mdp', 'awa-mot-de-passe'); g.fill('#mdp2', 'awa-mot-de-passe'); g.fill('#code', 'FAUX'); g.click('#bIn'); attendre(g, "inMsg.textContent.includes('invitation incorrect')"); g.screenshot(path=str(SORTIE / f'{nom}6.png'))
            g.fill('#code', code); g.click('#bIn'); attendre(g, "!tete.hidden&&note.hidden"); assert g.inner_text('#k1') == '0'; g.click('#t-histo'); assert 'vide' in g.inner_text('#list'); g.click('#t-regl'); assert g.is_hidden('#a-bloc') and g.is_visible('#c-del') and g.is_checked('#ia-aucune')
            g.click('#bOut'); g.wait_for_selector('#login'); entrer('daouda', 'mot-de-passe-de-test'); assert g.inner_text('#k1') == '10'; g.click('#t-regl'); attendre(g, "document.querySelectorAll('#a-liste li').length===2"); assert g.is_hidden('#c-del')
            g.fill('#s-id', '005a1b2c3d4e5f60000000001'); g.fill('#s-cle', 'K005mauvaise-cle-000000000'); g.click('#s-ok'); attendre(g, "document.getElementById('s-msg').textContent.includes('refuse')")
            g.fill('#s-cle', 'K005abcdefghijklmnopqrstuvwxyz0'); g.click('#s-ok'); attendre(g, "document.getElementById('s-msg').textContent.includes('est connecté')"); assert 'Déplacer 10 photos' in g.inner_text('#s-dep'); g.click('#s-dep'); attendre(g, "document.getElementById('s-msg').textContent.includes('Toutes les photos')"); assert etat()['b2'] == 10 and g.is_hidden('#s-dep')
            g.click('[data-reinit]'); g.click('[data-reinit]'); attendre(g, "document.getElementById('a-msg').textContent.includes('provisoire de awa')"); prov = g.inner_text('#a-msg').split(' : ')[1].split(' ')[0]; assert g.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'comptes : la page déborde'; g.screenshot(path=str(SORTIE / f'{nom}7.png'), full_page=True)
            g.click('#bOut'); g.wait_for_selector('#login'); entrer('awa', prov); g.click('#t-regl'); assert g.is_visible('#c-prov'); g.fill('#c-old', prov); g.fill('#c-new', 'nouveau-mot-de-passe'); g.fill('#c-new2', 'nouveau-mot-de-passe'); g.click('#c-save'); attendre(g, "document.getElementById('c-msg').textContent.includes('changé')"); assert g.is_hidden('#c-prov')
            g.click('#bOut'); g.wait_for_selector('#login'); entrer('daouda', 'mot-de-passe-de-test'); g.click('#t-regl'); attendre(g, "document.querySelectorAll('#a-liste li').length===2"); g.click('[data-suppr]'); g.click('[data-suppr]'); attendre(g, "document.querySelectorAll('#a-liste li').length===1"); assert len(etat()['trades']) == 10
        finally: s.terminate(); s.wait()
    nav.close()
assert not erreurs, erreurs
print('Interface : tests réussis')
