"""python3 tests/mt5.py : du bouton Acheter au programme MT5 simulé (Playwright, Pillow, g++ et curl requis)"""
from playwright.sync_api import sync_playwright
from PIL import Image
from pathlib import Path
import subprocess
ICI = Path(__file__).parent; SORTIE = ICI / 'sortie'; SORTIE.mkdir(exist_ok=True); U = 'http://localhost:8765'
Image.new('RGB', (90, 60), '#1a9').save(SORTIE / 'c.jpg'); erreurs = []
def attendre(g, js):
    for _ in range(150):
        if g.evaluate(js): return
        g.wait_for_timeout(100)
    raise AssertionError('jamais vrai : ' + js + ' | ' + g.inner_text('#mt') + str(erreurs))
with sync_playwright() as p:
    nav = p.chromium.launch()
    for nom, w, theme in [('ordi', 1100, 'light'), ('mobile', 390, 'dark')]:
        s = subprocess.Popen(['node', '--no-warnings', str(ICI / 'local.mjs'), str(SORTIE / 'c.jpg')], stdout=subprocess.PIPE); s.stdout.readline(); m = None
        try:
            c = nav.new_context(viewport={'width': w, 'height': 850}, color_scheme=theme); c.route('**/fonts.*/**', lambda r: r.abort()); g = c.new_page(); g.on('pageerror', lambda e: erreurs.append(str(e)))
            g.goto(U); attendre(g, "inT.textContent.includes('administrateur')"); g.fill('#ident', 'daouda')
            for i in ('#mdp', '#mdp2'): g.fill(i, 'mot-de-passe-de-test')
            g.fill('#code', 'cle-secrete-de-test-0123456789'); g.click('#bIn'); attendre(g, "!tete.hidden&&note.hidden&&mtE.textContent.includes('reliez MT5')"); assert 'reliez MT5' in g.inner_text('#mt') and g.is_hidden('#mtO')
            g.click('#t-regl'); g.click('#x-lier'); attendre(g, "document.getElementById('x-code').textContent.length===48"); code = g.inner_text('#x-code'); assert g.evaluate('document.documentElement.scrollWidth<=innerWidth')
            g.locator('#x-bloc').screenshot(path=str(SORTIE / f'm-{nom}-regl.png')); g.click('#t-trader'); assert "n’est pas connecté" in g.inner_text('#mtE') and g.is_hidden('#mtB')
            m = subprocess.Popen(['sh', str(ICI / 'mt5.sh'), U, code, '60'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL); attendre(g, "!mtB.hidden&&mtE.textContent.includes('20 USD')")
            assert g.inner_text('#mtC') == 'Compte démo' and g.locator('#mtT .oui').count() > 9 and g.is_disabled('#mtA') and '▲' in g.inner_text('#mtS')
            attendre(g, "!document.getElementById('news').hidden"); g.select_option('#vActif', 'EUR/USD'); assert "Emploi 'US'" in g.inner_text('#newsA') and 'USD à' in g.inner_text('#newsA'), g.inner_text('#news'); g.click('#newsD summary'); assert 'calendrier de MetaTrader 5' in g.inner_text('#newsD'); g.click('#newsD summary')
            g.fill('#mtP', '1,2'); assert 'une vente' in g.inner_text('#mtI') and g.is_disabled('#mtA') and g.is_disabled('#mtV'); g.fill('#mtP', '1,0952'); assert g.is_disabled('#mtA') and 'reste 10' in g.inner_text('#mtR')
            for k in range(10): assert g.is_disabled('#mtA'); g.check(f'#conds input >> nth={k}')
            assert g.is_hidden('#mtR'); g.select_option('#vSens', 'vente'); assert g.is_disabled('#mtA') and 'reste 10' in g.inner_text('#mtR'); g.select_option('#vSens', 'achat')
            for k in range(10): g.check(f'#conds input >> nth={k}')
            assert g.is_enabled('#mtA') and g.is_disabled('#mtV') and '1,11020' in g.inner_text('#mtI'); assert g.evaluate('document.documentElement.scrollWidth<=innerWidth')
            g.click('#mtA'); assert 'Confirmer : acheter EUR/USD' in g.inner_text('#mtA'); g.locator('#mt').screenshot(path=str(SORTIE / f'm-{nom}.png')); g.fill('#mtP', '1,0951'); g.click('#mtA'); g.wait_for_timeout(300); assert g.inner_text('#mtM') == '', 'ordre parti sans nouvelle confirmation'; g.fill('#mtP', '1,0952'); g.click('#mtA'); g.click('#mtA')
            attendre(g, "mtM.textContent.includes('Trade ouvert')"); t = g.inner_text('#mtM'); assert '0,04 lot' in t and '1,1002' in t and '1,1102' in t, t; g.locator('#p-trader').screenshot(path=str(SORTIE / f'm-{nom}-tout.png')); g.click('#vGo'); assert g.input_value('#actif') == 'EUR/USD' and g.input_value('#sens') == 'achat' and g.input_value('#resu') == 'ouvert'; g.click('#t-trader')
            attendre(g, "mtT.textContent.length>0&&document.querySelectorAll('#mtT tbody tr')[8].querySelector('.non')"); g.fill('#mtP', '1,0952'); assert g.is_disabled('#mtA'); g.locator('#mt').screenshot(path=str(SORTIE / f'm-{nom}-ok.png'))
            subprocess.run(['pkill', '-f', 'tests/mt5.sh ' + U]); subprocess.run(['pkill', '-x', 'essais']); attendre(g, "mtB.hidden&&mtE.textContent.includes('pas connecté')")
            g.click('#t-regl'); g.click('#x-delier'); g.click('#x-delier'); attendre(g, "document.getElementById('x-msg').textContent.includes('coupée')"); g.click('#t-trader'); attendre(g, "mtE.textContent.includes('reliez MT5')"); assert 'reliez MT5' in g.inner_text('#mt') and g.is_hidden('#mtO'); attendre(g, "document.getElementById('news').hidden")
        finally:
            subprocess.run(['pkill', '-x', 'essais']); s.terminate(); s.wait()
    nav.close()
assert not erreurs, erreurs
print('MT5 de bout en bout : tests réussis')
