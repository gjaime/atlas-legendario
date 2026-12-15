"""Browser smoke checks for standalone and cross-origin embed. Requires Playwright."""
import functools,http.server,json,threading
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(ROOT/'web')))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
class Host(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  html=f'''<!doctype html><meta name="viewport" content="width=device-width"><style>body{{margin:0}}iframe{{width:100%;height:1000px;border:0;display:block}}</style><iframe data-atlas src="{base}/?embed=1" title="Atlas"></iframe><script>window.interactions=[];document.addEventListener('atlas:interaction',e=>interactions.push(e.detail));</script><script src="{base}/assets/embed-loader.js"></script>'''
  self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.end_headers();self.wfile.write(html.encode())
host=http.server.ThreadingHTTPServer(('127.0.0.1',0),Host)
threading.Thread(target=host.serve_forever,daemon=True).start()
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':390,'height':844});errors=[];requests=[]
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:requests.append(r.url))
 page.goto(base);page.wait_for_function("document.querySelectorAll('.cell').length===428")
 assert not any('googletagmanager' in url or 'google-analytics' in url for url in requests)
 for width in [320,390,600,1440]:
  page.set_viewport_size({'width':width,'height':844})
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.set_viewport_size({'width':390,'height':844})
 page.locator('#search').fill('testgios jehoba')
 assert page.locator('.cell[data-id="2WqgtAaqNXo"]').count()==1
 page.locator('#search').fill('764')
 assert page.locator('.cell[aria-label*="764"]').count()==1
 page.locator('#search').fill('4.5')
 assert page.locator('.cell').count()==1
 assert page.locator('.cell').inner_text()=='E4.5'
 page.locator('#search').fill('29')
 assert page.locator('.cell').count()==0
 assert page.locator('.archive-gap').count()==1
 page.locator('#search').fill('Los Testigos')
 page.locator('.cell[data-id="2WqgtAaqNXo"]').click()
 assert page.locator('#dialog-detail .official-page').get_attribute('href').endswith('/406')
 page.locator('#dialog-detail .ficha-panels summary').click()
 assert page.locator('#dialog-detail .ficha-shownotes li, #dialog-detail .ficha-sources li').count()==11
 assert page.locator('#dialog-detail .ficha-chapters li').count()>0
 assert page.locator('#dialog-detail .episode-summary').count()==1
 page.keyboard.press('Escape');page.locator('#search').fill('Penton')
 assert page.locator('.cell[data-id="2WqgtAaqNXo"]').count()==1
 page.locator('#search').fill('')
 assert page.locator('.archive-gap').count()==1
 page.set_viewport_size({'width':390,'height':844});page.locator('.cell').first.click()
 assert page.locator('.episode-dialog').is_visible();page.keyboard.press('Escape')
 page.goto(f'http://127.0.0.1:{host.server_port}/')
 frame=page.frame_locator('iframe');frame.locator('.cell').first.wait_for()
 page.wait_for_function("parseFloat(document.querySelector('iframe').style.height)>1000")
 assert not frame.locator('.intro').is_visible()
 frame.locator('.cell').first.click();assert frame.locator('#detail').is_visible()
 assert not frame.locator('.episode-dialog').is_visible()
 page.wait_for_function("interactions.some(e=>e.event==='atlas_select_episode')")
 frame.locator('#metric').select_option('like_count')
 assert frame.locator('#detail').count()==1
 frame.locator('#search').fill('paco stnaley');assert frame.locator('.archive-gap').count()==1
 assert not errors,errors
 browser.close()
server.shutdown();host.shutdown()
print('PASS standalone and cross-origin embed: responsive, no default analytics, inline detail, resize and events.')
