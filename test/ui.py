# Clicks through the whole test version in a phone-sized browser and fails on any page error or sideways scroll.
import sys, threading, http.server, functools
from playwright.sync_api import sync_playwright
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
s=http.server.ThreadingHTTPServer(('127.0.0.1',8899),functools.partial(Q,directory='dist-preview')); threading.Thread(target=s.serve_forever,daemon=True).start()
shots=sys.argv[1] if len(sys.argv)>1 else None
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); g=b.new_context(viewport={'width':380,'height':780},device_scale_factor=1.5).new_page(); errs=[]
    g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:m.type=='error' and 'net::' not in m.text and 'Failed to load' not in m.text and errs.append(m.text))
    g.goto('http://127.0.0.1:8899/'); g.wait_for_selector('.cats',timeout=60000)
    def look(n):
        g.wait_for_timeout(350); w=g.evaluate('document.documentElement.scrollWidth'); print(('ok ' if w<=380 else 'WIDE %d '%w)+n); 
        if w>380: errs.append('wide '+n+' '+str(w)+' '+g.evaluate("[...document.querySelectorAll('main *')].filter(e=>{const r=e.getBoundingClientRect();return (r.right>381||r.left<-1)&&!e.closest('.scroll,.tw,.photos')}).slice(0,4).map(e=>e.tagName+'.'+e.className).join()"))
        if shots: g.screenshot(path=f'{shots}/{n}.png')
    def to(h,n=None): g.evaluate(f"location.hash='{h}'"); look(n or h)
    def who(v): g.select_option('#who',v); g.wait_for_timeout(700)
    look('home'); to('rates'); to('rate-1-1'); to('buy'); to('listing-8'); to('demands'); to('demand-1'); to('transport'); to('sell','sell-guest'); to('login'); to('register')
    # farmer: answers the waiting offer, posts goods with a photo
    who('03000000001'); look('home-farmer'); to('account'); to('chats'); to('chat-1'); g.click('[data-do=answer][data-a=accepted]'); g.wait_for_selector('.panel'); look('chat-agreed')
    to('sell'); g.select_option('#item_id',label='آلو'); g.set_input_files('#photo','public/icon-512.png'); g.wait_for_selector('#shots img'); g.fill('#qty','60'); g.fill('#price','abc'); g.click('form[data-go=savelisting] button.btn:not([type])'); g.wait_for_function("document.querySelector('.err').textContent.length>3"); look('sell-error')
    g.fill('#price','1750'); g.click('form[data-go=savelisting] button.btn:not([type])'); g.wait_for_function("location.hash.startsWith('#listing-')"); look('listing-pending'); nid=g.evaluate("location.hash").split('-')[1]
    assert g.evaluate("document.querySelector('.photos img')?.naturalWidth")==512; to('mine'); to('notes'); to('profile'); to('edit-'+nid,'edit')
    # admin: approves it, enters rates, looks everywhere
    who('03000000009'); look('admin'); to('admin-posts'); g.click(f'[data-do=mod][data-a=approve][data-id="{nid}"]'); g.wait_for_timeout(500)
    to('admin-rates'); g.fill('#source','Test mandi'); g.fill('[data-min="6"]','400'); g.fill('[data-max="6"]','430'); g.click('form[data-go=saverates] > button'); g.wait_for_function("document.querySelector('[data-min=\"6\"]').closest('tr').querySelector('.tag')"); look('admin-rates-saved')
    for t in ['users','transport','reports','money','lists','options','log']: to('admin-'+t)
    to('admin-lists'); g.click('[data-do=edit]:not([data-id])'); look('dialog'); g.fill('#c_name_en','Yazman 2'); g.fill('#c_name_ur','یزمان 2'); g.click('dialog button[value=ok]'); g.wait_for_timeout(600); assert 'یزمان 2' in g.inner_text('#city')
    # arhti rate -> admin publishes; package payment -> admin approves
    to('admin-rates'); g.click('[data-do=tipmod][data-a=approve]'); g.wait_for_timeout(500); to('rate-12-3','rate-arhti'); assert 'آڑھتی' in g.inner_text('main')
    who('03000000003'); to('tip'); g.fill('[name=min2]','8200'); g.fill('[name=max2]','8400'); g.click('form[data-go=sendtips] button'); g.wait_for_function("location.hash=='#rates'")
    who('03000000001'); to('packages'); g.fill('#ref2','TID 77001122'); g.click('form[data-go=order][data-id="2"] button'); g.wait_for_selector('section .tag.y'); look('packages-sent'); to('chat-1'); g.click('[data-do=block]'); g.click('dialog button[value=ok]'); g.wait_for_timeout(500); look('chat-blocked'); g.click('[data-do=block]'); g.wait_for_timeout(400)
    who('03000000009'); to('admin'); to('admin-money'); g.click('[data-do=ord][data-a=approve]'); g.wait_for_timeout(500); look('money-done')
    who('03000000001'); to('buy'); g.fill('#q','gandom'); g.press('#q','Enter'); g.wait_for_selector('[data-do=try]'); look('did-you-mean'); g.click('[data-do=try]'); g.wait_for_selector('.card'); g.click('a[href="#listing-8"]') if g.locator('a[href="#listing-8"]').count() else None; to('packages','packages-on'); assert 'باقی دن: 30' in g.inner_text('main'); to('privacy'); to('terms'); to('delete'); to('account','account-farmer'); to('mine','mine-deals'); g.click('.rate button:nth-child(5)'); g.wait_for_selector('.rate button.on'); look('rated')
    who('03000000002'); to('listing-4','listing-share'); g.click('[data-do=fav]'); g.wait_for_selector('[data-do=fav][aria-pressed=true]'); to('saved'); assert g.locator('.card').count()==1; to('seller-3'); assert '5' in g.inner_text('.stats')
    # buyer: finds the approved goods by Roman spelling and makes an offer
    who('03000000002'); g.fill('#q','aloo'); g.press('#q','Enter'); g.wait_for_selector(f'a[href="#listing-{nid}"]'); look('search'); g.click(f'a[href="#listing-{nid}"]'); g.wait_for_selector('[data-do=offer]'); look('listing-buyer'); g.click('[data-do=offer]'); g.fill('#oprice','1700'); look('offer'); g.click('dialog button[value=ok]'); g.wait_for_function("location.hash.startsWith('#chat-')"); look('chat-new')
    to('newdemand'); g.select_option('#item_id',label='سرسوں'); g.fill('#qty','20'); g.click('form[data-go=savedemand] button'); g.wait_for_function("/^#demand-/.test(location.hash)"); look('demand-new')
    # a brand-new person, English, reload keeps everything
    who(''); g.click('[data-do=lang]'); g.wait_for_timeout(500); look('home-en'); to('register','register-en'); g.fill('#name','Naya Kisan'); g.fill('#phone','0300 1112223'); g.fill('#password','kisan-2026'); g.click('form[data-go=doregister] button'); g.wait_for_function("document.querySelector('.cats')"); g.wait_for_timeout(900); g.reload(); g.wait_for_selector('.cats'); to('account','account-en'); assert 'Naya Kisan' in g.inner_text('main'); to('rate-1-1','rate-en'); to('listing-8','listing-en'); to('delete','delete-en'); g.fill('#password','kisan-2026'); g.click('form[data-go=dodelete] button'); g.wait_for_function("location.hash=='#home'"); g.wait_for_timeout(400); look('after-delete')
    g.set_viewport_size({'width':1200,'height':850}); g.evaluate("location.hash='home'"); g.wait_for_timeout(500); shots and g.screenshot(path=f'{shots}/wide.png'); g.emulate_media(color_scheme='dark'); g.set_viewport_size({'width':380,'height':780}); look('dark')
    g.select_option('#who','reset'); g.wait_for_timeout(2500); look('after-reset'); assert 'Naya Kisan' not in g.inner_text('body')
    print('ERRORS',errs); b.close(); sys.exit(1 if errs else 0)
