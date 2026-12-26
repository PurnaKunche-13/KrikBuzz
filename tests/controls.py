import os,sys,uuid
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
 p=b.new_page(viewport={'width':390,'height':844})
 p.set_default_timeout(40000)
 p.on('pageerror',lambda e: print('page error',e))
 p.goto(sys.argv[1])
 def button(label):return p.get_by_role('button',name=label,exact=True).first
 button('Sign in to predict').click()
 button('New fan? Create account').click()
 p.locator('.contract-form input').nth(0).fill('Staging supporter')
 p.locator('.contract-form input[type=email]').fill(str(uuid.uuid4())+'@example.test')
 p.locator('.contract-form input[type=password]').fill(str(uuid.uuid4()))
 button('Create account').click()
 p.locator('.account').wait_for()
 print('registered')
 p.reload()
 pick=p.locator('.demo-picks button:enabled').first
 pick.click()
 p.get_by_text('Prediction locked',exact=False).first.wait_for()
 assert p.locator('.demo-picks button:disabled').count()==3
 print('immutable pick')
 p.locator('#demo-predictions').get_by_text('pts',exact=False).last.wait_for()
 p.locator('.demo-centre input').first.fill('kill yourself')
 button('Send').click()
 p.get_by_text('Message blocked by moderation',exact=False).first.wait_for()
 print('422 moderation visible')
 p.locator('#demo-predictions p').filter(has_text='→').filter(has_text='pts').first.wait_for()
 print(p.locator('#demo-predictions').inner_text()[-180:])
 print(p.locator('#demo-leaderboard').inner_text()[:200])
 b.close()
