"""Critères 6 à 10 à l'écran : comparaison avec et sans MT5, test sur les trades passés, points gardés."""
import random, subprocess, time
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
ICI = Path(__file__).resolve().parent; SORTIE = ICI / 'sortie'; SORTIE.mkdir(exist_ok=True); Image.new('RGB', (90, 60), '#0a7').save(SORTIE / 'c.jpg')
random.seed(4); N = 1200; T0 = 1483340400; erreurs = []
def trade(i):
    t = T0 + i * 315360000 // N; e = random.random() * 3; ok = random.random() < (.25 if e < 1 else .65); d = lambda s: time.strftime('%Y-%m-%dT%H:%M', time.gmtime(s))
    return {'id': f'00000000-0000-4000-a000-{i:012d}', 'date': d(t), 'fin': d(t + 3600), 'rejeu': {'r': 1 if ok else -1, 'sortie': 1, 'lots': .5}, 'resu': 'gagne' if ok else 'perdu', 'pnl': 200 if ok else -200, 'actif': ('EUR/USD', 'GBP/USD', 'USD/CHF', 'XAU/USD')[i % 4], 'sens': 'achat' if i % 8 < 4 else 'vente', 'ut': 'M30', 'com': '', 'photo': f'{i:08d}-0000-4000-a000-000000000000.png', 'sig': 'x', 'erreurs': [], 'mes': [round(.25 + random.random() * 3, 2), round(1 + random.random() * 2, 2), round(7 + random.random() * 7, 2), round(1.5 + random.random() * 3, 2), round(e, 2)]}
L = [trade(i) for i in range(N)]; COMPLET = L; SANS = [{k: v for k, v in t.items() if k != 'mes'} for t in L]; vide = [False]; connecte = [True]; appels = []; plus = {}; labo = {}
def attendre(g, js):
    for _ in range(40):
        if g.evaluate('()=>!!(' + js + ')'): return
        g.wait_for_timeout(250)
    raise AssertionError(js + ' | ' + g.inner_text('#rj-msg') + ' | ' + g.inner_text('#rj-suite'))
with sync_playwright() as p:
    nav = p.chromium.launch()
    for nom, l in (('ordi', 1280), ('mobile', 390)):
        s = subprocess.Popen(['node', '--no-warnings', str(ICI / 'local.mjs'), str(SORTIE / 'c.jpg')], stdout=subprocess.PIPE); s.stdout.readline()
        try:
            g = nav.new_context(viewport={'width': l, 'height': 900}).new_page(); g.on('pageerror', lambda e: erreurs.append(str(e))); g.route('**/fonts.*/**', lambda r: r.abort()); g.goto('http://localhost:8765'); g.wait_for_timeout(1000)
            for a, b in (('#ident', 'daouda'), ('#mdp', 'mot-de-passe-de-test'), ('#mdp2', 'mot-de-passe-de-test'), ('#code', 'cle-secrete-de-test-0123456789')): g.fill(a, b)
            g.click('#bIn'); g.wait_for_selector('#conds input')
            def donnees(r): d = r.fetch().json(); d['ia'] = {**(d.get('ia') or {}), 'fournisseur': 'gemini', 'limite': 100, 'utilise': 0}; d['trades'] = L[:]; r.fulfill(json=d)
            def mt5(r): r.fulfill(json={'lie': True, 'connecte': connecte[0], 'suivis': 0, 'ordre': None, 'rejeu': {'statut': 'fini', 'version': 4, 'mois': 120, 'cree': 1, 'fait': N, 'total': N, 'rates': 0, 'filtres': [], 'objectifs': [], 'devises': [['EUR/USD', N, 600, 0, 1483340400]], 'annees': [], 'pire': None, 'm': '', 'mes': False, **plus}, 'labo': labo or None, 'etat': {'labo': 11, 'monnaie': 'USD', 'solde': 10000, 'risque': 2, 'gain': 1, 'reel': False, 'photo': True, 'rejeu': True, 'long': True, 'mes': True, 'plan': True, 'pas': 3, 'annonces': None, 'pause': '', 'blocage': '', 'symboles': [{'s': 'EURUSD', 'n': 'EUR/USD', 'd': 5, 'bid': 1.1, 'ask': 1.1001, 'a': '0' * 9, 'v': '0' * 9, 'sa': 1.09, 'sv': 1.11, 'ca': [1.2, 1.5, 9.5, 2.2, .5], 'cv': None}]}})
            def analyse(r):
                b = r.request.post_data_buffer.decode('latin1'); appels.append(b)
                if 'chercher' in b: return r.fulfill(json={'lisible': True, 'description': 'd', 'semblables': [{'i': i, 'score': 70, 'raison': ''} for i in range(0 if vide[0] else 150)]})
                r.fulfill(json={'comparaisons': [{'n': q, 'score': 0 if q == 1 else 70, 'scoreMt5': 0 if q == 1 else 75, 'commun': '', 'difference': ''} for q in (1, 2, 3, 4)]})
            g.route('**/api/donnees', donnees); g.route(lambda u: '/api/mt5?' in u, mt5); g.route('**/api/analyse*', analyse); large = lambda: g.evaluate('document.documentElement.scrollWidth<=innerWidth')
            def comparer(sens='achat'): g.reload(); g.wait_for_timeout(1500); g.click('#t-trader'); g.locator('#vPick').set_input_files(str(SORTIE / 'c.jpg')); g.wait_for_timeout(500); g.select_option('#vActif', 'EUR/USD'); g.select_option('#vSens', sens); g.wait_for_timeout(200); g.click('#bCmp'); g.wait_for_selector('#mesT'); return g.inner_text('#mesT'), 0 if vide[0] else int(g.inner_text('#res dd >> nth=0').split(',')[0].split()[0]), g
            connecte[0] = True; vide[0] = True; m, _, _ = comparer(); assert 'aucun ancien trade semblable' in m and 'n’ont pas ces mesures' not in m and 'hausse' in m, m; vide[0] = False
            m, n1, _ = comparer(); assert 'avant l’objectif (espace 0,5)' in m and '60 points' in m, (m, g.inner_text('#res')); assert large(); g.locator('#res').screenshot(path=str(SORTIE / f'k-{nom}-avis.png'))
            connecte[0] = False; m, n2, _ = comparer(); assert 'photos seules' in m and n2 > n1 and n2 == 146, (m, n1, n2) # 150 moins 4 graphiques opposés
            # Anciens trades sans mesures : le message dit quoi faire, et le bouton existe vraiment
            connecte[0] = True; L = SANS; m, _, _ = comparer(); assert 'aucun ancien trade' in m and 'Ajouter les mesures des critères' in m, m
            L = COMPLET[:12]; m, _, _ = comparer(); assert '12 trades avec ces mesures' in m and 'Rejeu plus long' in m, m
            L = SANS; plus.update(statut='cours', etape=2); m, _, _ = comparer(); assert 'toutes seules' in m, m; plus.clear()
            g.reload(); g.wait_for_timeout(1500); g.click('#t-regl'); assert g.locator('#k-tab tbody tr').count() == 10 and g.is_hidden('#k-oui') and g.is_hidden('#k-non'); assert g.inner_text('#rj-suite') == 'Ajouter les mesures des critères' and g.is_visible('#rj-suite')
            plus.update(ignores=['XAU/USD'], mes=True); attendre(g, "document.querySelector('#rj-res').textContent.includes('Sans XAU/USD')") and large(); plus.update(statut='cours', etape=1, k=0, bougies=[84000, 126840, 1000]); attendre(g, "document.querySelector('#rj-msg').textContent.includes('calculs faits sur')"); assert 'bougies sur' in g.inner_text('#rj-msg'), g.inner_text('#rj-msg'); plus.clear(); attendre(g, "document.querySelector('#rj-suite').textContent.startsWith('Ajouter')")
            assert g.inner_text('#lb-ok') == 'Lancer le test' and g.is_enabled('#lb-ok'); labo.update(statut='cours', k=1, i=2); attendre(g, "document.querySelector('#lb-msg').textContent.includes('devise 2 sur 1')||document.querySelector('#lb-msg').textContent.includes('idée 3 sur 11')"); assert g.is_visible('#lb-stop')
            cas = lambda n, g, f: [n, g, g * f - (n - g), g * f * f + n - g]; labo.update(statut='fini', ignores=[], symboles=['EUR/USD'], tendance=[[60, 30, 30, 150, -4.5] for _ in range(24)], resultats=[cas(400 if k % 2 else 700, round((400 if k % 2 else 700) * (.62 if k // 6 == 2 and k % 6 < 2 else .46 if k % 6 < 2 else .28)), 1 + (k % 6 // 2) / 2) for k in range(60)]); attendre(g, "document.querySelectorAll('#lb-res tbody tr').length===12"); t = g.inner_text('#lb-res'); assert 'Fausse cassure : gain sur les deux périodes' in t and t.count('Perd') == 9 and 'Suivi de tendance' in t and '12 réglages sur 12 gagnent' in t and 'EUR/USD' in t and 'Dont swap : −4,5 avant 2016' in t, t; assert large(); g.locator('#lb-bloc').screenshot(path=str(SORTIE / f'lb-{nom}.png')); labo.clear()
            L = COMPLET; g.reload(); g.wait_for_timeout(1500); g.click('#t-regl'); assert g.is_hidden('#rj-suite')
            g.click('#k-ok'); g.wait_for_selector('#k-res table'); t = g.inner_text('#k-res'); assert 'Meilleure répartition trouvée' in t and 'Oui' in t and '1 200 trades' in t.replace('\u202f', ' '), t; assert large(); g.locator('#k-bloc').screenshot(path=str(SORTIE / f'k-{nom}.png'))
            g.click('#k-oui'); g.wait_for_selector('#k-non'); assert g.is_hidden('#k-oui') and 'enregistrés' in g.inner_text('#k-msg'); v = [int(x) for x in g.locator('#k-tab tbody tr td:nth-child(3)').all_inner_texts()]; assert sum(v) == 100 and v[9] == max(v), v
            g.reload(); g.wait_for_timeout(1500); g.click('#t-regl'); assert [int(x) for x in g.locator('#k-tab tbody tr td:nth-child(3)').all_inner_texts()] == v; g.click('#k-non'); g.wait_for_selector('#k-non', state='hidden'); assert g.inner_text('#k-tab tbody tr:last-child td:nth-child(3)') == '15'
        finally: s.terminate(); s.wait()
    nav.close()
assert not erreurs, erreurs; print('Critères à l’écran : tests réussis')
