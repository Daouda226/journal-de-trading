"""python3 tests/nouveautes.py : hors ligne, clôture, discipline, bilan, PDF et sauvegarde (Playwright et Pillow requis)"""
from playwright.sync_api import sync_playwright
from PIL import Image
from pathlib import Path
from datetime import date
import io, json, subprocess, urllib.request, zipfile
ICI = Path(__file__).parent; SORTIE = ICI / 'sortie'; SORTIE.mkdir(exist_ok=True); U = 'http://localhost:8765'
Image.new('RGB', (900, 600), '#1a9').save(SORTIE / 'c.jpg'); Image.new('RGB', (900, 600), '#d44').save(SORTIE / 'sortie.jpg')
etat = lambda q='': json.load(urllib.request.build_opener(urllib.request.ProxyHandler({})).open(U + '/_test' + q))
erreurs = []; N = lambda s: s.replace('\u202f', ' ').replace('\xa0', ' ')
def attendre(g, js):
    for _ in range(100):
        if g.evaluate(js): return
        g.wait_for_timeout(100)
    raise AssertionError('jamais vrai : ' + js + ' | ' + g.inner_text('#fMsg') + ' | ' + g.inner_text('#noteT') + ' | ' + str(erreurs))
def large(g, quoi): assert g.evaluate('document.documentElement.scrollWidth<=innerWidth'), quoi + ' : la page déborde'
with sync_playwright() as p:
    nav = p.chromium.launch()
    for nom, w, theme in [('ordi', 1100, 'light'), ('mobile', 390, 'dark')]:
        s = subprocess.Popen(['node', '--no-warnings', str(ICI / 'local.mjs'), str(SORTIE / 'c.jpg')], stdout=subprocess.PIPE); s.stdout.readline()
        try:
            c = nav.new_context(viewport={'width': w, 'height': 850}, color_scheme=theme); c.route('**/fonts.*/**', lambda r: r.abort()); g = c.new_page()
            g.on('pageerror', lambda e: erreurs.append(str(e))); g.on('console', lambda m: erreurs.append(m.text) if 'Content Security Policy' in m.text else None)
            g.goto(U); attendre(g, "inT.textContent.includes('administrateur')"); g.fill('#ident', 'daouda')
            for i in ('#mdp', '#mdp2'): g.fill(i, 'mot-de-passe-de-test')
            g.fill('#code', 'cle-secrete-de-test-0123456789'); g.click('#bIn'); attendre(g, "k1.textContent==='0'&&!tete.hidden"); etat('?exemples=daouda'); g.reload(); attendre(g, "k1.textContent==='9'")
            # Discipline
            assert g.is_hidden('#conds') and g.is_hidden('#alerte'); g.click('#t-regl'); g.fill('#d-jour', 'abc'); g.click('#d-ok'); assert 'positif' in g.inner_text('#d-msg')
            g.fill('#d-jour', '50'); g.fill('#d-sem', '5000'); g.fill('#d-cond', 'Dans la tendance\n\nStop placé\nStop placé'); g.click('#d-ok'); attendre(g, "document.getElementById('d-msg').textContent==='Enregistré.'"); assert g.input_value('#d-cond') == 'Dans la tendance\nStop placé'; large(g, 'réglages'); g.screenshot(path=str(SORTIE / f'n-{nom}-regl.png'), full_page=True)
            # Un trade du jour demande les conditions, puis se clôture avec erreurs et photo de sortie
            photo = lambda f='#pick', x='c.jpg', i='prev': (g.set_input_files(f, str(SORTIE / x)), attendre(g, i + '.naturalWidth>0'))
            g.click('#t-trader'); assert g.locator('#conds input').count() == 2; photo('#vPick', 'c.jpg', 'vPrev'); g.select_option('#vActif', 'EUR/USD'); g.check('#conds input >> nth=0'); large(g, 'trader'); g.screenshot(path=str(SORTIE / f'n-{nom}-trader.png'), full_page=True); g.reload(); attendre(g, "k1.textContent==='9'&&document.querySelectorAll('#conds input:checked').length===1&&vActif.value==='EUR/USD'"); photo('#vPick', 'c.jpg', 'vPrev'); g.click('#vGo'); assert '1 sur 2' in g.inner_text('#prepT') and g.evaluate("document.querySelectorAll('#conds input:checked').length") == 0; g.click('#bSave'); attendre(g, "k4.textContent==='1'")
            assert [t for t in etat()['trades'] if t['resu'] == 'ouvert'][0]['conditions'] == {'n': 2, 'manque': ['Stop placé']}
            g.click('#t-histo'); assert 'Conditions respectées : 1 sur 2' in g.inner_text('#list'); g.click('[data-ed]'); assert g.is_hidden('#prepT') and g.is_hidden('#cloture'); g.select_option('#resu', 'perdu'); assert g.is_visible('#finL') and g.input_value('#fin') == str(date.today()); g.fill('#pnl', '45'); g.fill('#risque', '0'); g.click('#bSave'); assert 'plus grande que zéro' in g.inner_text('#fMsg'); g.fill('#risque', '30'); g.check('#errs input[value="Trop de risque"]'); photo('#pick2', 'sortie.jpg', 'prev2'); large(g, 'clôture'); g.screenshot(path=str(SORTIE / f'n-{nom}-trade.png'), full_page=True)
            g.fill('#fin', '2020-01-01'); g.click('#bSave'); assert 'avant la date' in g.inner_text('#fMsg'); g.fill('#fin', str(date.today())); g.click('#bSave'); assert 'Confirmer' in g.inner_text('#bSave'); g.click('#bSave'); attendre(g, "k1.textContent==='10'")
            t = [t for t in etat()['trades'] if t.get('erreurs')][0]; assert t and t['photo2'] and t['fin'] and t['pnl'] == -45 and t['risque'] == 30 and t['conditions']['n'] == 2, t
            g.click('#t-trader'); assert 'approchez' in g.inner_text('#alerte'); g.click('#t-histo'); assert g.locator('#list figure').count() == 2 and 'Trop de risque' in g.inner_text('#list') and '−1,5 fois le risque' in g.inner_text('#list'); attendre(g, "document.querySelectorAll('#list figure img')[1].naturalWidth>0"); g.screenshot(path=str(SORTIE / f'n-{nom}-histo.png'))
            # Annonces : alerte 30 minutes avant, selon la devise
            assert g.is_hidden('#news'); g.click('#t-regl'); g.fill('#n-cle', 'fc_mauvaise-cle-0000000000'); g.click('#n-ok'); attendre(g, "document.getElementById('n-msg').textContent.includes('refuse')"); g.fill('#n-cle', 'fc_cle-de-test-000000000001'); g.click('#n-ok'); attendre(g, "document.getElementById('n-msg').textContent.includes('fonctionne')"); g.click('#t-trader')
            g.select_option('#vActif', 'EUR/GBP'); assert g.inner_text('#newsA') == ''; g.select_option('#vActif', 'XAU/USD'); assert 'USD à' in g.inner_text('#newsA') and 'Nonfarm <Payrolls>' in g.inner_text('#newsA') and 'importante' in g.inner_text('#newsD summary'); g.click('#newsD summary'); assert 'heure inconnue' in g.inner_text('#newsD') and 'Petite' not in g.inner_text('#newsD'); large(g, 'annonces'); g.screenshot(path=str(SORTIE / f'n-{nom}-news.png')); g.click('#newsD summary')
            g.click('#t-trade'); g.select_option('#actif', 'XAU/USD'); photo(); g.click('#bSave'); assert 'Annonce importante USD' in g.inner_text('#fMsg') and g.inner_text('#bSave') == 'Enregistrer quand même'; g.click('#bClr'); g.reload(); attendre(g, "k1.textContent==='10'&&!news.hidden")
            # Hors ligne : trade perdant gardé, relu après rechargement, envoyé une seule fois
            g.evaluate('navigator.serviceWorker.ready.then(()=>1)'); g.wait_for_timeout(500); etat('?panne=1'); g.click('#t-trade'); photo(); g.select_option('#actif', 'EUR/USD')
            g.click('#t-trader')
            g.select_option('#vActif', 'EUR/USD')
            for k in (0, 1): g.check(f'#conds input >> nth={k}')
            photo('#vPick', 'c.jpg', 'vPrev'); g.click('#vGo'); g.click('#vGo') if g.is_visible('#p-trader') else None; assert '2 sur 2' in g.inner_text('#prepT')
            g.select_option('#resu', 'perdu'); g.fill('#pnl', '10'); photo('#pick2', 'sortie.jpg', 'prev2'); g.click('#bSave'); g.click('#bSave'); attendre(g, "fMsg.textContent.includes('gardé sur cet appareil')&&k1.textContent==='11'"); assert len(etat()['trades']) == 10
            g.click('#t-trader'); assert 'atteinte' in g.inner_text('#alerte'); g.reload(); attendre(g, "k1.textContent==='11'"); g.click('#t-histo'); assert "attente d’Internet" in g.inner_text('#list'); attendre(g, "document.querySelector('#list img[data-v]').naturalWidth>0"); g.click('#list img[data-v]'); attendre(g, 'zImg.naturalWidth>0'); g.click('#zClose'); g.screenshot(path=str(SORTIE / f'n-{nom}-attente.png'))
            # Deuxième trade en cours : supprimable tant qu'il attend
            g.click('#t-trade'); photo(); g.select_option('#actif', 'GBP/USD'); g.click('#bSave'); assert 'limite de perte du jour' in g.inner_text('#fMsg'); g.click('#bSave'); attendre(g, "k4.textContent==='1'"); g.click('#t-histo'); assert g.locator('[data-ed]').count() == 0; g.click('[data-rm]'); g.click('[data-rm]'); attendre(g, "k4.textContent==='0'")
            g.click('#bOut'); g.wait_for_selector('#login:visible'); assert '1 trade attend' in g.inner_text('#inMsg') or 'Connexion' in g.inner_text('#inT')
            etat('?panne=0'); g.reload(); g.wait_for_selector('#login:visible'); g.fill('#ident', 'daouda'); g.fill('#mdp', 'mot-de-passe-de-test'); g.click('#bIn'); attendre(g, "k1.textContent==='11'")
            for _ in range(50):
                if len(etat()['trades']) == 11: break
                g.wait_for_timeout(100)
            e = etat(); assert len(e['trades']) == 11 and e['photos'] == 13, (len(e['trades']), e['photos']); g.click('#t-histo'); attendre(g, "!list.textContent.includes('attente')"); g.reload(); attendre(g, "k1.textContent==='11'"); assert len(etat()['trades']) == 11
            # Réponse perdue après l'enregistrement : pas de doublon
            etat('?muet=1'); g.click('#t-trade'); photo(); g.select_option('#actif', 'EUR/USD'); g.click('#bSave'); g.click('#bSave'); attendre(g, "fMsg.textContent.includes('gardé')"); assert len(etat()['trades']) == 12; etat('?muet=0'); g.reload(); attendre(g, "k4.textContent==='1'&&!list.textContent.includes('attente')"); g.wait_for_timeout(500); assert len(etat()['trades']) == 12
            g.click('#t-histo'); assert g.locator('[data-rm]').count() == 1; g.click('[data-rm]'); g.click('[data-rm]'); attendre(g, "k4.textContent==='0'")
            # Bilan
            net = round(sum(t['pnl'] for t in etat()['trades']), 2); g.click('#t-bilan'); g.fill('#capital', '1000'); g.click('#bCap'); attendre(g, "capA.textContent!=='–'"); g.click('#mv summary'); g.fill('#mvM', '0'); g.click('#bMv'); assert 'positif' in g.inner_text('#mvMsg'); g.fill('#mvM', '200'); g.fill('#mvD', '2026-12-05'); g.click('#bMv'); attendre(g, "mvL.textContent.includes('Dépôt')"); g.select_option('#mvT', '-1'); g.fill('#mvM', '50,5'); g.click('#bMv'); attendre(g, "mvL.textContent.includes('Retrait')")
            fr = lambda n: f'{abs(n):,.2f}'.rstrip('0').rstrip('.').replace(',', ' ').replace('.', ',') + ' $'
            assert N(g.inner_text('#capA')) == fr(1000 + net + 149.5), (g.inner_text('#capA'), net)
            b = N(g.inner_text('#bil')); perdants = [t['pnl'] for t in etat()['trades'] if t['pnl'] < 0]; assert '−' + fr(sum(perdants) / len(perdants)) in b and '−45 $' in b and 'Toutes respectées' in b and '2 sur 3' in b and '1 réussi sur 2' in b and '1 perdant sur 1' in b, b
            recul = (date.today().year - 2026) * 12 + date.today().month - 12; [g.click('[data-mois="1"]') for _ in range(recul)]; assert g.locator('.cal [data-jour]').count() >= 8; [g.click('[data-mois="-1"]') for _ in range(recul)]; g.click('.cal .auj'); assert '−45 $' in N(g.inner_text('#bil')); g.click('.cal .auj'); large(g, 'bilan')
            g.locator('#curve').scroll_into_view_if_needed(); r = g.locator('#curve').bounding_box(); g.mouse.move(r['x'] + r['width'] / 2, r['y'] + 90); assert g.is_visible('#bulle'); g.screenshot(path=str(SORTIE / f'n-{nom}-bilan.png'), full_page=True)
            with g.expect_download() as f: g.click('[data-pdf]')
            Path(SORTIE / f'rapport-{nom}.pdf').write_bytes(Path(f.value.path()).read_bytes()); assert f.value.suggested_filename == f'rapport-{str(date.today())[:7]}.pdf'
            [g.click('[data-mois="1"]') for _ in range(recul + 1)]; assert g.is_disabled('[data-pdf]'); [g.click('[data-mois="-1"]') for _ in range(recul + 1)]
            # Sauvegarde complète
            g.click('#t-regl')
            with g.expect_download() as f: g.click('#z-ok')
            z = zipfile.ZipFile(io.BytesIO(Path(f.value.path()).read_bytes())); assert z.testzip() is None; n = z.namelist(); j = json.loads(z.read('donnees.json')); assert len(j['trades']) == 11 and len(j['mouvements']) == 2 and sum(x.startswith('photos/') for x in n) == 13 and len(set(n)) == len(n) and b'Trop de risque' in z.read('trades.csv') and all(x in n for t in j['trades'] for x in t['fichiers'].values()), n
            Image.open(io.BytesIO(z.read([x for x in n if x.endswith('_sortie.webp')][0]))).load(); assert '11 trades, 13 photos' in g.inner_text('#z-msg')
            # Photo de sortie ajoutée après la clôture, une seule fois
            photo_sortie = lambda: g.locator('[data-ph="photo2"]').count(); g.click('#t-histo'); n0 = photo_sortie(); assert n0 > 0 and g.locator('[data-ed]').count() == 0
            g.locator('[data-ph="photo2"]').first.click(); assert g.is_disabled('#fOk') and 'Photo de sortie' in g.inner_text('#fTitre'); g.click('#fNon'); assert not g.evaluate('phot.open') and photo_sortie() == n0; g.locator('[data-ph="photo2"]').first.click()
            with g.expect_file_chooser() as fc: g.click('#fPick')
            fc.value.set_files(str(SORTIE / 'sortie.jpg')); attendre(g, 'fPrev.naturalWidth>0&&!fOk.disabled'); large(g, 'photo de sortie'); g.click('#fOk'); attendre(g, '!phot.open'); attendre(g, f"document.querySelectorAll('[data-ph=\"photo2\"]').length==={n0 - 1}"); assert etat()['photos'] == 14; large(g, 'historique')
            # Restauration : rien en double, puis tout revient dans un journal vidé
            zf = SORTIE / f'{nom}.zip'; zf.write_bytes(Path(f.value.path()).read_bytes()); g.click('#t-regl'); (SORTIE / 'faux.zip').write_bytes(b'x' * 100)
            g.set_input_files('#v-zip', str(SORTIE / 'faux.zip')); attendre(g, "document.getElementById('v-msg').textContent.includes('pas une sauvegarde')"); g.set_input_files('#v-zip', str(zf)); attendre(g, "document.getElementById('v-msg').textContent.startsWith('0 trade à restaurer, 11 déjà')")
            avant = {t['pnl']: t for t in etat()['trades']}; etat('?vider=1'); g.reload(); attendre(g, "k1.textContent==='0'"); g.click('#t-regl')
            dz = SORTIE / f'{nom}-refait.zip' # refait par l'ordinateur : compressé, dans un dossier
            with zipfile.ZipFile(zf) as a, zipfile.ZipFile(dz, 'w', zipfile.ZIP_DEFLATED) as b2: [b2.writestr('sauvegarde/' + x, a.read(x)) for x in a.namelist()]
            g.set_input_files('#v-zip', str(dz)); attendre(g, "document.getElementById('v-msg').textContent.startsWith('11 trades à restaurer')"); g.check('#v-regl'); large(g, 'restauration'); g.click('#v-ok'); attendre(g, "document.getElementById('v-msg').textContent.includes('Terminé : 11 trades')"); attendre(g, "k1.textContent==='11'")
            e = etat(); assert e['photos'] == 13 and {t['pnl'] for t in e['trades']} == set(avant) and sum(bool(t['photo2']) for t in e['trades']) == 2 and any(t['erreurs'] == ['Trop de risque'] for t in e['trades']); g.click('#t-histo'); attendre(g, "document.querySelector('#list img').naturalWidth>0")
            g.click('#t-bilan'); b = N(g.inner_text('#bil')); assert 'Jour d’entrée' in b and '9 h à 10 h' in b; large(g, 'bilan'); g.locator('.mom').first.scroll_into_view_if_needed(); g.screenshot(path=str(SORTIE / f'n-{nom}-moments.png'))
            g.click('#t-regl'); attendre(g, "!document.getElementById('p-ok').hidden"); assert g.is_hidden('#p-non')
            g.click('#t-bilan'); g.click('#mv summary') if g.locator('#mv[open]').count() == 0 else None; g.click('[data-mv]'); g.click('[data-mv]'); attendre(g, "document.querySelectorAll('[data-mv]').length===1")
        finally: s.terminate(); s.wait()
    nav.close()
assert not erreurs, erreurs
print('Nouveautés : tests réussis')
