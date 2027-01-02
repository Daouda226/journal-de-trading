"""Rejeu du passé de bout en bout : application, vrai serveur local et programme MT5 simulé."""
import subprocess
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
ICI = Path(__file__).resolve().parent; SORTIE = ICI / 'sortie'; SORTIE.mkdir(exist_ok=True)
Image.new('RGB', (90, 60), '#0a7').save(SORTIE / 'c.jpg'); Image.effect_noise((1000, 560), 60).save('/tmp/mt5-photo.png'); erreurs = []; U = 'http://localhost:8765'
def attendre(g, js, n=600):
    for _ in range(n):
        if g.evaluate(js): return
        g.wait_for_timeout(100)
    raise AssertionError('jamais vrai : ' + js + ' | ' + g.inner_text('#rj-msg') + ' | ' + (g.text_content('#fMsg') or '') + str(erreurs))
with sync_playwright() as p:
    nav = p.chromium.launch()
    for nom, l in (('ordi', 1440), ('mobile', 390)):
        s = subprocess.Popen(['node', '--no-warnings', str(ICI / 'local.mjs'), str(SORTIE / 'c.jpg')], stdout=subprocess.PIPE); s.stdout.readline()
        try:
            g = nav.new_context(viewport={'width': l, 'height': 900}).new_page(); g.on('pageerror', lambda e: erreurs.append(str(e))); g.route('**/fonts.*/**', lambda r: r.abort()); g.goto(U); g.wait_for_timeout(1000)
            for a, b in (('#ident', 'daouda'), ('#mdp', 'mot-de-passe-de-test'), ('#mdp2', 'mot-de-passe-de-test'), ('#code', 'cle-secrete-de-test-0123456789')): g.fill(a, b)
            g.click('#bIn'); g.wait_for_selector('#conds input'); g.request.get(U + '/_test?exemples=daouda'); g.reload(); attendre(g, "k1.textContent==='9'"); k3 = g.inner_text('#k3')
            g.click('#t-regl'); assert g.is_hidden('#rj-bloc'); g.click('#x-lier'); attendre(g, "document.getElementById('x-code').textContent.length===48"); assert g.is_visible('#rj-bloc') and g.is_disabled('#rj-ok') and 'Ouvrez MT5' in g.inner_text('#rj-msg')
            m = subprocess.Popen(['sh', str(ICI / 'mt5.sh'), U, g.inner_text('#x-code'), '240', '3'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            attendre(g, "!document.getElementById('rj-ok').disabled"); g.select_option('#rj-mois', '3'); g.click('#rj-ok'); attendre(g, "document.getElementById('rj-msg').textContent.includes('Photo')"); assert g.is_visible('#rj-stop') and g.is_hidden('#rj-ok')
            attendre(g, "document.getElementById('rj-msg').textContent.includes('terminé')"); attendre(g, "document.querySelectorAll('#rj-res tbody tr').length>1"); t = g.inner_text('#rj-res'); assert 'EUR/USD' in t and 'Total' in t and '1 / 1,5' in t and 'Taux nécessaire' in t and ('Trop peu' in t) == (int(t.split('Total')[1].split()[0]) < 20), t
            g.click('#rj-res summary'); assert 'Cassures des bandes' in g.inner_text('#rj-res'); g.wait_for_timeout(3500); assert g.is_visible('#rj-res details table'), 'détail refermé'; assert g.evaluate('document.documentElement.scrollWidth<=innerWidth'); g.locator('#rj-bloc').screenshot(path=str(SORTIE / f'rj-{nom}.png'))
            assert g.inner_text('#k1') == '9' and g.inner_text('#k3') == k3, 'le Rejeu compte dans les résultats'
            g.click('#t-histo'); assert 'Rejeu du passé' not in g.inner_text('#list'); g.check('#hRej'); attendre(g, "list.textContent.includes('Rejeu du passé')"); n = g.locator('#list .t').count(); assert n >= 5 and g.locator('#list [data-ph],#list [data-rm],#list [data-ed]').count() == 0; attendre(g, "document.querySelector('#list img').naturalWidth>0"); g.screenshot(path=str(SORTIE / f'rj-{nom}-histo.png')); g.uncheck('#hRej'); assert 'Rejeu du passé' not in g.inner_text('#list')
            g.click('#t-regl'); assert g.is_hidden('#rj-ok'); g.click('#rj-non'); g.click('#rj-non'); attendre(g, "document.getElementById('rj-res').textContent===''&&!document.getElementById('rj-ok').hidden"); g.click('#t-histo'); assert g.is_hidden('#hRejL') and g.locator('#list .t').count() == 9
            g.click('#t-trader'); assert g.is_hidden('#vGo') and 's’enregistrent tout seuls' in g.inner_text('#vGoT'); g.select_option('#vActif', 'EUR/USD'); g.select_option('#vSens', 'vente'); g.evaluate("Backend.noterAvis({actif:'EUR/USD',sens:'vente',avis:null,conditions:{n:3,manque:['Patience','Calme']},age:0})"); g.click('#t-histo')
            # Trade ouvert à la main dans MT5 : inscrit seul, photo de MT5, puis résultat, risque et gain à la fermeture
            [Path('/tmp/mt5-sans').write_text('') for _ in range(nom == 'mobile')]; Path('/tmp/mt5-main').write_text(''); attendre(g, "document.querySelectorAll('#list .t').length===10"); attendre(g, "document.querySelector('#list .t img')?.naturalWidth>400"); t = g.inner_text('#list .t >> nth=0'); assert 'EUR/USD · Vente · M30' in t and 'ouvert à la main, compte démo' in t and 'Conditions respectées : 1 sur' in t and 'Se clôture tout seul' in t, t
            Path('/tmp/mt5-fermer').write_text(''); attendre(g, "document.querySelector('#list .t').textContent.includes('Réussi')")
            if nom == 'mobile': assert 'fois le risque' not in g.inner_text('#list .t >> nth=0'); g.click('#list .t >> nth=0 >> [data-cpl]'); g.fill('#cplR', '-3'); g.click('#cplOk'); assert 'plus grand que zéro' in g.inner_text('#cplM'); g.fill('#cplR', ''); g.screenshot(path=str(SORTIE / 'auto-dialogue.png')); g.click('#cplOk'); attendre(g, "document.querySelector('#list .t [data-cpl]')?.textContent==='Ajouter la somme risquée'"); g.click('#list .t >> nth=0 >> [data-cpl]'); assert g.is_hidden('#cplC') and g.is_hidden('#cplE') and g.is_visible('#cplR'); g.fill('#cplR', '19,8'); g.click('#cplOk'); attendre(g, "!cpl.open")
            attendre(g, "document.querySelector('#list .t').textContent.includes('fois le risque')"); t = g.inner_text('#list .t >> nth=0'); assert 'Réussi' in t and '+29,8 $' in t and '+1,5 fois le risque' in t, t; g.locator('#list .t >> nth=0').screenshot(path=str(SORTIE / f'auto-{nom}.png'))
            if nom == 'mobile': assert g.locator('#list .t >> nth=0 >> [data-cpl]').count() == 0; continue
            g.click('#list .t >> nth=0 >> [data-cpl]'); assert g.is_hidden('#cplR'); g.fill('#cplC', 'Entrée au bon moment'); g.click('#cplOk'); attendre(g, "document.querySelector('#list .t').textContent.includes('Entrée au bon moment')")
            # Même trade saisi à la main : prévenu avant, réuni, ou gardé à part
            def saisir(com): g.click('#t-trade'); g.select_option('#actif', 'EUR/USD'); g.select_option('#sens', 'vente'); g.set_input_files('#pick', str(SORTIE / 'c.jpg')); attendre(g, 'prev.naturalWidth>0'); g.fill('#com', com); g.click('#bSave'); g.wait_for_selector('#dbl', state='visible'); assert 'EUR/USD, vente, le ' in g.inner_text('#dblT')
            n = g.locator('#list .t').count(); saisir('Ma note'); g.screenshot(path=str(SORTIE / 'dbl.png')); g.click('#dblR'); attendre(g, "fMsg.textContent.includes('ajoutée au trade de MT5')"); g.click('#t-histo'); attendre(g, "list.textContent.includes('Ma note')"); assert g.locator('#list .t').count() == n and g.is_hidden('#dbls') and 'Entrée au bon moment' in g.inner_text('#list .t >> nth=0')
            saisir('Autre trade'); g.click('#dblN'); attendre(g, "fMsg.textContent==='Trade enregistré.'||bSave.textContent==='Enregistrer quand même'"); g.click('#bSave') if 'quand même' in g.inner_text('#bSave') else None; attendre(g, "fMsg.textContent==='Trade enregistré.'"); g.click('#t-histo'); attendre(g, "list.textContent.includes('Autre trade')"); assert g.locator('#list .t').count() == n + 1 and g.is_hidden('#dbls')
            g.evaluate("fetch('/api/trades/'+crypto.randomUUID(),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({actif:'EUR/USD',sens:'vente',ut:'M30',date:new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,16),resu:'ouvert',com:'Troisième'})})"); g.wait_for_timeout(500); g.reload(); attendre(g, "document.getElementById('list').textContent.includes('Troisième')"); g.click('#t-histo'); assert 'Doublon possible : EUR/USD, vente' in g.inner_text('#dbls'); g.locator('#p-histo').screenshot(path=str(SORTIE / 'dbls.png')); g.click('#dbls [data-un]'); g.click('#dbls [data-un]'); attendre(g, "document.getElementById('dbls').hidden"); assert g.locator('#list .t').count() == n + 1 and 'Troisième' in g.inner_text('#list')
        finally: subprocess.run(['pkill', '-x', 'essais']); s.terminate(); s.wait()
    nav.close()
assert not erreurs, erreurs
print('Rejeu de bout en bout : tests réussis')
