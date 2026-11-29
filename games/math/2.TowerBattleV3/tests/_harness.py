"""Shared test harness for TowerBattle V3: serves the game folder over local HTTP
(assets are separate files, and Canvas pixel reads need same-origin images) and finds a Chromium binary."""
import functools, os, shutil, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class _Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
def serve():
    httpd=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(_Quiet,directory=str(ROOT)))
    threading.Thread(target=httpd.serve_forever,daemon=True).start()
    return httpd,f'http://127.0.0.1:{httpd.server_address[1]}/index.html'
def chrome():
    for p in [os.environ.get('CHROME_PATH'),'/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome']:
        if p and Path(p).exists(): return p
    return None  # fall back to Playwright's bundled Chromium
ARGS=['--no-sandbox','--autoplay-policy=no-user-gesture-required','--disable-audio-output']  # fake audio sink: Web Audio clock runs without a sound device
def launch(p):
    return p.chromium.launch(executable_path=chrome(),args=ARGS)
def open_game(page,url):
    page.goto(url);page.wait_for_function('window.TB_READY===true',timeout=60000)
    page.wait_for_timeout(400)  # loading overlay fade-out
