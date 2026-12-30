"""Capture d'écran sur ordinateur, appareil photo sur téléphone."""
import pathlib, subprocess
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).resolve().parent.parent
FAUX = """(()=>{window.N=0;window.F=null;navigator.mediaDevices.getDisplayMedia=async o=>{N++;window.O=o;if(F)throw F;
const c=document.createElement('canvas');c.width=1600;c.height=900;const x=c.getContext('2d');const d=()=>{x.fillStyle='#0a7';x.fillRect(0,0,1600,900);x.fillStyle='#fff';x.font='90px sans-serif';x.fillText('Graphique MT5',420,480)};d();setInterval(d,50);
const f=c.captureStream(20);window.S=f;return f}})()"""
s = subprocess.Popen(['node', '--no-warnings', 'tests/local.mjs', '/tmp/c.jpg'], cwd=R, stdout=subprocess.PIPE); s.stdout.readline()
try:
    with sync_playwright() as p:
        nav = p.chromium.launch(); err = []
        def page(**k):
            g = nav.new_context(**k).new_page(); g.on('pageerror', lambda e: err.append(str(e))); g.route('**/fonts.*/**', lambda r: r.abort()); g.add_init_script(FAUX); g.goto('http://localhost:8765'); g.wait_for_timeout(1200); return g
        g = page(viewport={'width': 1200, 'height': 900})
        for a, b in (('#ident', 'daouda'), ('#mdp', 'mot-de-passe-de-test'), ('#mdp2', 'mot-de-passe-de-test'), ('#code', 'cle-secrete-de-test-0123456789')): g.fill(a, b)
        g.click('#bIn'); g.wait_for_selector('#conds input')
        assert g.inner_text('#vCamB') == 'Capturer l’écran'
        g.evaluate("F=new DOMException('Permission denied','NotAllowedError')"); g.click('#vCamB'); g.wait_for_timeout(300)
        assert g.is_enabled('#vCamB') and g.is_hidden('#vPrev') and 'Fenêtre introuvable' in g.inner_text('#cmpT')
        g.evaluate("F=new DOMException('Permission denied by system','NotAllowedError')"); g.click('#vCamB'); g.wait_for_timeout(300); assert 'Enregistrement de l’écran' in g.inner_text('#cmpT')
        g.evaluate('F=null'); g.click('#vCamB'); g.wait_for_selector('#vPrev', state='visible')
        def bonne(i):
            r = g.evaluate("""async i=>{const e=document.getElementById(i);await e.decode();const c=document.createElement('canvas');c.width=e.naturalWidth;c.height=e.naturalHeight;const x=c.getContext('2d');x.drawImage(e,0,0);return[c.width,c.height,...x.getImageData(20,20,1,1).data]}""", i)
            assert abs(r[0] / r[1] - 16 / 9) < .01 and r[2] < 30 and 150 < r[3] < 190, r
            assert g.evaluate("S.getTracks().every(t=>t.readyState==='ended')"), 'le partage doit être arrêté'
        bonne('vPrev'); assert 'bloque' not in g.inner_text('#cmpT'); g.screenshot(path='/tmp/cap.png')
        g.click('#vGo'); bonne('prev'); g.click('#bClr'); g.click('#bCam'); g.wait_for_selector('#prev', state='visible'); bonne('prev')
        assert g.inner_text('#bCam') == g.inner_text('#bCam2') == 'Capturer l’écran'
        g.select_option('#resu', index=1); g.click('#bCam2'); g.wait_for_selector('#prev2', state='visible'); bonne('prev2'); g.screenshot(path='/tmp/cap2.png', full_page=True)
        m = page(**p.devices['Pixel 7']); m.fill('#ident', 'daouda'); m.fill('#mdp', 'mot-de-passe-de-test'); m.click('#bIn'); m.wait_for_selector('#conds input')
        assert m.inner_text('#vCamB') == 'Prendre une photo'
        with m.expect_file_chooser(): m.click('#vCamB')
        m.request.get('http://localhost:8765/_test?exemples=daouda'); m.reload(); m.wait_for_timeout(1500); m.click('#t-histo')
        with m.expect_file_chooser(): m.locator('[data-ph="photo2"]').first.click()
        assert not m.evaluate('phot.open'); g.reload(); g.wait_for_timeout(1500); g.click('#t-histo'); n = g.locator('[data-ph="photo2"]').count(); g.locator('[data-ph="photo2"]').first.click(); assert g.inner_text('#phCap') == 'Capturer l’écran'; g.click('#phCap'); g.wait_for_selector('#fPrev', state='visible'); bonne('fPrev'); g.click('#fOk'); g.wait_for_timeout(2500); assert g.locator('[data-ph="photo2"]').count() == n - 1
        assert m.evaluate('N') == 0 and not err, err
        nav.close()
finally: s.terminate(); s.wait()
print('Capture d’écran : tests réussis')
