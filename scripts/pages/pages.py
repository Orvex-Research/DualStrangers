# Writes every HTML page of the site, sitemap.xml, robots.txt and the web manifest.
# Run after changing any text here:  python3 scripts/pages/pages.py
# The results are committed, so publishing needs no Python.
import os,sys,json,hashlib,datetime,re
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE); sys.dont_write_bytecode=True
from lang import T,NAMES,TALKS
from alt import A as ALTS
from guides import G as GUIDES
from guides_more import G2
GUIDES=G2[:3]+GUIDES+G2[3:]
from alt_more import M as ALTMORE
from bangla import B as BANGLA
root=os.path.dirname(os.path.dirname(HERE))
def w(p,s):
    p=f'{root}/{p}'; os.makedirs(os.path.dirname(p),exist_ok=True); open(p,'w').write(s)

BASE='https://dualstrangers.cv'
# Google AdSense. ads.json holds the publisher ID (ca-pub-...), which is public by nature. Empty means
# no trace of ads. Staff switch the ad on, and give its number, in the admin console under Ads.
ADS=json.load(open(os.path.join(HERE,'ads.json'))); ADS={'client':ADS.get('client','').strip()}
if ADS['client'] and not re.fullmatch(r'ca-pub-\d{16}',ADS['client']): sys.exit('ads.json: client must look like ca-pub- and 16 digits')
AD=f'<aside class="ad wrap" data-client="{ADS["client"]}" aria-label="Advertisement" hidden><small>Advertisement</small></aside>' if ADS['client'] else ''
SOL=dict(video="M4.800 6h7.900A2.800 2.800 0 0 1 15.500 8.800v6.400a2.800 2.800 0 0 1-2.800 2.800H4.800A2.800 2.800 0 0 1 2 15.200V8.800A2.800 2.800 0 0 1 4.800 6zM17 10.400l3.600-2.400c.6-.4 1.400 0 1.400.8v6.400c0 .8-.8 1.200-1.400.8L17 13.600z",text="M12 3.500c-5.500 0-9.800 3.500-9.800 8 0 2.400 1.200 4.600 3.200 6-.1 1-.6 2-1.400 2.800-.3.3-.1.7.3.700 1.900-.1 3.500-.8 4.700-1.700 1 .2 2 .3 3 .3 5.500 0 9.800-3.600 9.800-8.100s-4.300-8-9.800-8z",shield="M12 2.500l7.300 2.700c.4.200.7.600.7 1v5.300c0 5-3.300 8.300-7.600 9.900-.3.100-.5.100-.8 0C7.300 19.800 4 16.500 4 11.500V6.200c0-.4.3-.8.700-1z",user="M12 12a4.300 4.300 0 1 0 0-8.600A4.300 4.300 0 0 0 12 12zM3.800 19.200c0-3.300 3.700-5.400 8.200-5.400s8.200 2.100 8.200 5.400c0 .9-.7 1.600-1.600 1.600H5.400c-.9 0-1.600-.7-1.600-1.600z",next="M4 6.700c0-1.100 1.200-1.700 2.100-1.100l7.400 5.300c.8.500.8 1.700 0 2.200l-7.400 5.300c-.9.6-2.100 0-2.100-1.100zM17 5.800a1.300 1.300 0 0 1 2.600 0v12.400a1.300 1.300 0 0 1-2.600 0z")
def ic(n,c=''): return f'<svg class="icon {c}" viewBox="0 0 24 24" aria-hidden="true"><path class="solid" d="{SOL[n]}"/></svg>'
LAST=os.path.join(HERE,'lastmod.json'); seen=json.load(open(LAST)) if os.path.exists(LAST) else {}; dates={}
def stamp(path,*parts):
    k=hashlib.sha256('\n'.join(map(str,parts)).encode()).hexdigest()[:16]; old=seen.get(path)
    dates[path]=old if old and old[0]==k else [k,datetime.date.today().isoformat()]
LOGO='<span class="logo"><svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="11" fill="url(#lg)"/><circle cx="15.500" cy="20" r="8" fill="#fff"/><circle cx="24.500" cy="20" r="8" fill="#fff" fill-opacity=".55"/><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop/><stop offset="1"/></linearGradient></defs></svg><b>DualStrangers</b></span>'
def named(html):
    # Puts each column's heading on its cells, for the phone layout.
    def one(m):
        t=m.group(0); hs=re.findall(r'<th>(.*?)</th>',re.search(r'<thead>.*?</thead>',t,re.S).group(0))[1:]
        def row(x):
            it=iter(hs); return re.sub(r'<td>',lambda _:f'<td data-label="{next(it)}">',x.group(0))
        return re.sub(r'<tr>.*?</tr>',row,t,flags=re.S)
    return re.sub(r'<table><thead>.*?</table>',one,html,flags=re.S)
CSP="default-src 'none'; script-src 'self' 'inline-speculation-rules' https://challenges.cloudflare.com https://www.googletagmanager.com; style-src 'self'; font-src 'self'; img-src 'self' data: blob: https://*.supabase.co https://*.google-analytics.com https://www.googletagmanager.com; media-src 'self' blob:; manifest-src 'self'; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com; frame-src https://challenges.cloudflare.com; form-action 'self'; base-uri 'none'"
# Google's ad code cannot run under the strict policy. Only the home pages use this one.
ADCSP="default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:; style-src 'self' 'unsafe-inline' https:; font-src 'self' https:; img-src 'self' data: blob: https: https://*.supabase.co; media-src 'self' blob: https:; manifest-src 'self'; connect-src 'self' https: https://*.supabase.co wss://*.supabase.co; frame-src https:; form-action 'self'; base-uri 'none'"
# These pages exist in English and, under /bn/, in Bangla.
PAIRS=['video/','text/','support/','safety/','privacy/','terms/','guides/','random-video-chat-bangladesh/']
def page(path,title,desc,js,main='',attrs='',robots='',after='',ld=None,lang='en',alts=False):
    k=path.replace('index.html','').removeprefix('bn/')
    if not alts and k in PAIRS: alts={'en':'/'+k,'bn':'/bn/'+k}
    main=named(main); t=T[lang]; home='/' if lang=='en' else f'/{lang}/'; stamp(path,title,desc,main,after,json.dumps(ld))
    here='/'+path.replace('index.html','')
    nav=''.join(f'<a href="{u}"{" aria-current=page" if ("/bn" if lang=="bn" else "")+u==here else ""}>{ic(i)}<span>{t[k]}</span></a>' for u,i,k in [('/video/','video','nav_v'),('/text/','text','nav_t'),('/safety/','shield','nav_s'),('/support/','user','nav_h')])
    about_link='<a href="/about/">About DualStrangers</a>' if lang=='en' else ''
    learn='<a href="/random-video-chat-bangladesh/">Random video chat Bangladesh</a><a href="/guides/">All guides</a><a href="/meet-new-people/">Meet new people online</a><a href="/talk-to-strangers/">How to talk to strangers</a><a href="/alternatives/">Alternatives compared</a><a href="/ometv-alternative/">OmeTV alternative</a><a href="/omegle-alternative/">Omegle alternative</a>' if lang=='en' else ('<a href="/random-video-chat-bangladesh/">বাংলাদেশে র‍্যান্ডম ভিডিও চ্যাট</a><a href="/guides/">বাংলা গাইড</a>' if lang=='bn' else '')+f'<a href="/{lang}/{ALTS[lang]["slug"]}/">{ALTS[lang]["link"]}</a>'
    url=BASE+'/'+path.replace('index.html','')
    seo='' if robots else f"""
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="DualStrangers">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta property="og:locale" content="{lang}">
<meta property="og:image" content="{BASE}/brand/share.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="robots" content="max-image-preview:large">"""
    if alts: seo+=''.join(f'\n<link rel="alternate" hreflang="{l}" href="{BASE}{u}">' for l,u in alts.items())+f'\n<link rel="alternate" hreflang="x-default" href="{BASE}{alts["en"]}">'
    front=path=='index.html' or path in [f'{l}/index.html' for l in NAMES]
    if front and ADS['client']: seo+=f'\n<meta name="google-adsense-account" content="{ADS["client"]}">'
    csp=ADCSP if front and ADS['client'] else CSP; adjs=f'\n<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client={ADS["client"]}" crossorigin="anonymous"></script>\n<script type="module" src="/assets/js/ads.js"></script>' if front and ADS['client'] else ''
    data=f'\n<script type="application/ld+json">{json.dumps(ld,ensure_ascii=False)}</script>' if ld else ''
    out=f"""<!doctype html>
<html lang="{lang}"{" dir=rtl" if lang=="ar" else ""}>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="{csp}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="{desc}">{seo}{robots}
<meta name="theme-color" content="#0e0e14">
<link rel="preconnect" href="https://*.supabase.co" crossorigin>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/brand/icon.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/brand/icon.png">
<link rel="preload" href="/assets/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/site.css">
<script src="/assets/js/early.js"></script>
<script defer src="/assets/vendor/supabase-2.121.0.js"></script>
<script type="module" src="/assets/js/{js}.js"></script>{adjs}{data}
<script type="speculationrules">{{"prefetch":[{{"where":{{"and":[{{"href_matches":"/*"}},{{"not":{{"href_matches":"/admin/*"}}}}]}},"eagerness":"moderate"}}]}}</script>
</head>
<body{attrs}>
<a class="skip" href="#main">Skip to content</a>
<header class="top"><a class="brand" href="{home}">{LOGO}<img src="/brand/logo.png" alt="DualStrangers.cv" height="28" hidden></a>
<nav aria-label="Main">{nav}</nav><div class="top-end"><span class="online"></span><button class="ghost square bell" type="button" aria-label="Notifications"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path class="line" d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4"/></svg><span class="badge" hidden></span></button><a class="me" href="/profile/" aria-label="Your profile"><span class="avatar" aria-hidden="true">{ic('user')}</span></a></div></header>
<main id="main">{main}</main>{after}
<footer class="foot"><div>{LOGO.replace("lg","lf")}<img src="/brand/logo.png" alt="DualStrangers.cv" height="26" loading="lazy" hidden><p>{t['adults']}</p></div>
<nav aria-label="{t['explore']}"><h2>{t['explore']}</h2><a href="/video/">{t['video']}</a><a href="/text/">{t['text']}</a></nav>
<nav aria-label="{t['learn']}"><h2>{t['learn']}</h2>{learn}</nav>
<nav aria-label="{t['company']}"><h2>{t['company']}</h2>{about_link}<a href="/safety/">{t['safety']}</a><a href="/privacy/">{t['privacy']}</a><a href="/terms/">{t['terms']}</a><a href="/support/">{t['nav_h']}</a></nav>
<nav class="langs" aria-label="Languages">{''.join(f'<a href="/{"" if l=="en" else l+"/"}" lang="{l}" hreflang="{l}">{n}</a>' for l,n in NAMES.items())}</nav></footer>
<noscript><p>DualStrangers needs JavaScript to connect you with people.</p></noscript>
</body>
</html>
"""
    # Bangla pages lead to Bangla pages.
    if lang=='bn': out=re.sub(r'href="/(video|text|support|profile|safety|privacy|terms|guides|random-video-chat-bangladesh)/',r'href="/bn/\1/',out)
    w(path,out)
NO='\n<meta name="robots" content="noindex">'

A="""<path d="M20 394c6-92 62-124 132-124s126 32 132 124z" fill="#10286e"/><path d="M152 270c70 0 126 32 132 124h-60c0-60-30-104-72-124z" fill="#0b1c50"/><path d="M128 226h50v52c-10 16-40 16-50 0z" fill="#c98a68"/><path d="M128 240c14 16 36 16 50 0v20c-14 10-36 8-50-4z" fill="#a96d50"/><ellipse cx="153" cy="186" rx="50" ry="60" fill="#e0a27e"/><path d="M178 134c34 26 34 86-4 106 18-34 18-72 4-106z" fill="#c98a68"/><path d="M98 184c-10-58 20-86 60-84 42 0 62 32 48 86-6-28-18-42-36-46-26 10-52 8-66 10-4 10-6 20-6 34z" fill="#1b1430"/><path d="M134 208c10 12 28 12 38 0" fill="none" stroke="#8a4d38" stroke-width="5" stroke-linecap="round"/><circle cx="134" cy="182" r="5" fill="#241447"/><circle cx="172" cy="182" r="5" fill="#241447"/>"""
B="""<path d="M386 300c-20-110 20-146 66-146s88 36 68 146c-4 40 10 70 20 90H366c10-20 24-50 20-90z" fill="#32124f"/><path d="M306 480c6-90 70-116 146-116s138 26 144 116z" fill="#fff"/><path d="M452 364c76 0 138 26 144 116h-66c0-60-34-100-78-116z" fill="#e3d6f7"/><path d="M428 316h48v52c-10 18-38 18-48 0z" fill="#8f5636"/><path d="M428 332c14 14 34 14 48 0v18c-14 10-34 8-48-4z" fill="#70402a"/><ellipse cx="452" cy="278" rx="47" ry="58" fill="#a96a45"/><path d="M405 276c-2-60 26-78 50-78 26 0 48 22 44 76-14-16-26-30-32-46-14 22-36 38-62 48z" fill="#32124f"/><path d="M434 300c10 13 28 13 38 0-10 4-28 4-38 0z" fill="#fff"/><circle cx="434" cy="272" r="5" fill="#1d0b2e"/><circle cx="472" cy="272" r="5" fill="#1d0b2e"/>"""
def phone(who,pip,sky,sky2):
    other='b' if who=='a' else 'a'
    return f"""<rect width="300" height="620" rx="54" fill="#3a3a3e"/><rect x="2" y="2" width="296" height="616" rx="52" fill="#0a0a0b"/><g clip-path="url(#scr)"><rect x="11" y="11" width="278" height="598" fill="url(#{sky})"/><circle cx="60" cy="150" r="190" fill="#fff" opacity=".1"/>
<use href="#p{who}" x="-22" y="{250 if who=='a' else 232}" width="350" height="{336 if who=='a' else 354}"/><rect x="11" y="{560 if who=='a' else 560}" width="278" height="50" fill="{'#0b1c50' if who=='a' else '#e3d6f7'}"/><path d="M11 440h278v170H11z" fill="url(#fade)"/>
<g transform="translate(186 62)"><g clip-path="url(#pip)"><rect width="88" height="118" fill="url(#{sky2})"/><use href="#p{other}" x="-11" y="22" width="110" height="{106 if other=='a' else 111}"/></g></g></g>
<rect x="106" y="22" width="88" height="25" rx="12.500" fill="#000"/><g transform="translate(0 540)"><circle cx="78" r="23" fill="#fff" fill-opacity=".26"/><circle cx="150" r="28" fill="#0a84ff"/><circle cx="222" r="23" fill="#ff3b30"/><path d="M78-10a4.500 4.500 0 0 0-4.500 4.500v6a4.500 4.500 0 0 0 9 0v-6A4.500 4.500 0 0 0 78-10zM70 0a8 8 0 0 0 16 0M78 8v4" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round"/><path d="M141-8.500v17l12-8.500zM156-8.500h3.500v17H156z" fill="#fff" stroke="#fff" stroke-width="1.500" stroke-linejoin="round"/><path d="M212 4c0-3 4-6 10-6s10 3 10 6l-1 3-5-1v-3c-3-1-5-1-8 0v3l-5 1z" fill="#fff"/></g>"""
art=f"""<svg viewBox="0 0 960 700" role="img" aria-label="Two phones side by side, each showing the other person on a video call"><defs>
<symbol id="pa" viewBox="0 100 306 294">{A}</symbol><symbol id="pb" viewBox="286 150 332 336">{B}</symbol>
<linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8fc0ff"/><stop offset="1" stop-color="#1f5fd6"/></linearGradient><linearGradient id="v" x1="1" y1="0" x2="0" y2="1"><stop stop-color="#e0b3ff"/><stop offset="1" stop-color="#7b36d1"/></linearGradient><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-opacity="0"/><stop offset="1" stop-opacity=".6"/></linearGradient>
<radialGradient id="g1"><stop stop-color="#0a6cff" stop-opacity=".55"/><stop offset="1" stop-color="#0a6cff" stop-opacity="0"/></radialGradient><radialGradient id="g2"><stop stop-color="#a742f0" stop-opacity=".55"/><stop offset="1" stop-color="#a742f0" stop-opacity="0"/></radialGradient>
<clipPath id="scr"><rect x="11" y="11" width="278" height="598" rx="44"/></clipPath><clipPath id="pip"><rect width="88" height="118" rx="18"/></clipPath></defs>

<g class="p1"><g transform="translate(168 38) rotate(-5 150 310)">{phone('a','b','b','v')}</g></g><g class="p2"><g transform="translate(492 22) rotate(5 150 310)">{phone('b','a','v','b')}</g></g></svg>"""
direct='<svg viewBox="0 0 560 130" aria-hidden="true"><path d="M90 65h380" stroke="#409cff" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 15"/><circle cx="52" cy="65" r="44" fill="#0a84ff"/><circle cx="508" cy="65" r="44" fill="#bf5af2"/><g fill="#fff"><circle cx="52" cy="54" r="13"/><path d="M28 90c0-14 11-20 24-20s24 6 24 20z"/><circle cx="508" cy="54" r="13"/><path d="M484 90c0-14 11-20 24-20s24 6 24 20z"/></g></svg>'
gone='<svg viewBox="0 0 330 130" aria-hidden="true"><rect x="120" y="4" width="210" height="50" rx="25" fill="#0b76ea" opacity=".28"/><rect x="0" y="66" width="190" height="56" rx="28" fill="#3a3a3c" opacity=".8"/><g fill="#a1a1a6"><circle cx="70" cy="94" r="7"/><circle cx="95" cy="94" r="7"/><circle cx="120" cy="94" r="7"/></g></svg>'
FAQ=[("Do I need an account?","No. You choose a display name, your age and your gender, and you can start. There is no email, phone number or password."),
("What is DualStrangers?","DualStrangers introduces two strangers at random for a one-to-one video or text chat. There are no rooms and no audience, only the two of you."),
("Is DualStrangers free?","Yes. Random video chat and random text chat are free to use."),
("Is my chat or video saved?","No. Video, audio and text travel directly between the two devices and are not stored on our servers. The text chat is cleared when you meet someone new or close the page. The other person could still record their own screen."),
("Can I choose who I meet?","You can ask to meet men, women or anyone. Beyond that, matching is random and worldwide. There are no profiles to browse."),
("What if someone behaves badly?","Press Next to leave at once, Block so you never meet that person again, or Report to send it to our moderators."),
("Who can use it?","Adults aged 18 and over. Nudity, harassment and scams are not allowed.")]
def faq(items): return '<div class="faq">'+''.join(f'<details><summary>{q}</summary><p>{a}</p></details>' for q,a in items)+'</div>'
def faqld(items): return {"@type":"FAQPage","mainEntity":[{"@type":"Question","name":q,"acceptedAnswer":{"@type":"Answer","text":a}} for q,a in items]}

ORG={"@type":"Organization","@id":BASE+"/#org","name":"DualStrangers","alternateName":"DualStrangers.cv","description":"A free website that introduces two adults at random for a one-to-one video or text chat, without sign-up.","foundingDate":"2026-12","url":BASE+"/","logo":BASE+"/brand/icon.png"}
def dock(): return '<div class="dock">'+''.join(f'<b>{x}</b>' for x in [MIC,ic('video'),ic('next'),END])+'</div>'
MIC='<svg class="icon" viewBox="0 0 24 24"><path class="solid" d="M12 2.5A3.5 3.5 0 0 0 8.5 6v5a3.5 3.5 0 0 0 7 0V6A3.5 3.5 0 0 0 12 2.5z"/><path class="line" d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>'
END='<svg class="icon" viewBox="0 0 24 24"><path class="solid" d="M12 8.8c-4 0-7.5 1-9.4 2.8-.7.6-.9 1.5-.7 2.4l.4 1.6c.2.9 1.1 1.4 2 1.200l2.700-.6c.8-.2 1.300-.9 1.300-1.700v-1.600c1.100-.4 2.400-.6 3.700-.6s2.600.2 3.700.6v1.600c0 .8.5 1.500 1.300 1.700l2.700.6c.9.2 1.800-.3 2-1.200l.4-1.600c.2-.9 0-1.800-.7-2.400C19.500 9.800 16 8.800 12 8.800z"/></svg>'
PA='<img src="/assets/img/person-a.svg" alt="" width="306" height="294">'; PB='<img src="/assets/img/person-b.svg" alt="" width="332" height="330">'
def landing(l):
    t=T[l]; h=lambda k:t[k]
    app=f"""<div class="app" aria-hidden="true"><div class="app-bar"><i></i><i></i><i></i><span>dualstrangers.cv</span></div><div class="scene">{PB}<div class="pip">{PA}</div>{dock()}</div><div class="talk"><p>{h('m1')}</p><p class="me">{h('m2')}</p><p>{h('m3')}</p><p class="me">{h('m4')}</p></div></div>"""
    th,*tc=TALKS[l]; art=['Hola!','02:14','♪','?!','<svg viewBox="0 0 80 60" aria-hidden="true"><path d="M8 30h64a32 24 0 0 1-64 0zM26 22c0-6 5-6 5-12M40 22c0-6 5-6 5-12M54 22c0-6 5-6 5-12M28 57h24" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>','Hi']
    talks=f'<section class="band"><div class="wrap talks-head"><h2>{th}</h2></div><div class="talks"><ul tabindex="0" aria-label="{th}">'+''.join(f'<li class="t{n}"><b aria-hidden="true">{g}</b><h3>{a}</h3><p>{b}</p></li>' for n,(g,(a,b)) in enumerate(zip(art,tc)))+'</ul><div class="wrap talks-nav"><button class="square arrow" type="button" aria-label="Previous"></button><span class="dots" aria-hidden="true"></span><button class="square arrow next" type="button" aria-label="Next"></button></div></div></section>'
    hello='<div class="hello" aria-hidden="true"><div>'+('<span>Hello</span><span>Hola</span><span>Olá</span><span>Salut</span><span>Hallo</span><span>Merhaba</span><span>Halo</span><span>नमस्ते</span><span>হ্যালো</span><span>مرحبا</span><span>Ciao</span>'*2)+'</div></div>'
    versus="""<section class="band wrap"><h2>Not another dating app</h2><p class="lead">People meet here to talk. Sometimes it becomes a friendship or more, but nobody has to sell themselves first.</p><div class="versus"><table><thead><tr><th></th><th>DualStrangers</th><th>A typical dating app</th></tr></thead><tbody>
<tr><th>To get started</th><td>A name, your age and your gender</td><td>An account, photos and a written profile</td></tr><tr><th>First conversation</th><td>As soon as someone is free</td><td>After you both like each other’s profile</td></tr><tr><th>Who you meet</th><td>Someone at random: men, women or anyone</td><td>People you choose from profiles</td></tr><tr><th>What stays behind</th><td>No chat history</td><td>Matches and messages in your account</td></tr><tr><th>Best for</th><td>Talking to someone new right now</td><td>Looking for a partner near you</td></tr></tbody></table></div><p><a href="/meet-new-people/">More about meeting people without an app</a></p></section>""" if l=='en' else ''
    qs=[(h(f'q{n}'),h(f'r{n}')) for n in range(1,5)]
    # Articles on the home page, where there are articles in that language.
    pick={'en':[(f'/guides/{g[0]}/',g[3],g[4]) for s in ['is-random-video-chat-safe','questions-to-ask','stay-safe-from-scams','games-to-play-on-video','what-a-stranger-can-learn','practice-a-language'] for g in GUIDES if g[0]==s],'bn':[(f'/bn/{k}/',re.search('<h1>(.*?)</h1>',v[2]).group(1),v[1]) for k,v in BANGLA.items() if k.startswith('guides/')]}.get(l)
    rh,rl,ra={'en':('Worth reading first','Our own guides on conversation, safety and the technology behind a call.','All guides'),'bn':('আগে পড়ে নিন','কথা শুরু করা, নিরাপদ থাকা আর ফোনের ঝামেলা মেটানো নিয়ে আমাদের লেখা।','সব গাইড')}.get(l,('','',''))
    reads=f'<section class="band wrap reads"><h2>{rh}</h2><p class="lead">{rl}</p><ul class="cards">'+''.join(f'<li><a href="{u}"><h3>{x}</h3><p>{y}</p></a></li>' for u,x,y in pick)+f'</ul><p><a href="/guides/">{ra}</a></p></section>' if pick else ''
    body=f"""<div class="landing">
<section class="hero"><div class="wrap"><div><h1>{h('h1')}</h1><p class="lead">{h('lead')}</p><div class="row"><a class="button big white" href="/video/">{h('video')}</a><a class="button big clear" href="/text/">{h('text')}</a></div><small>{h('small')}{' '+h('note') if h('note') else ''}</small></div>{app}</div></section>
<ul class="facts wrap">{''.join(f"<li><strong>{h(f'f{n}')}</strong><span>{h(f'f{n}s')}</span></li>" for n in range(1,5))}</ul>
{hello}
<section class="band wrap"><h2>{h('h2')}</h2>
<div class="pair"><div><h3>{h('a')}</h3><p>{h('at')}</p><p><a href="/video/">{h('video')}</a></p></div><div class="field-art" aria-hidden="true"><div class="duo"><div>{PA}</div><div>{PB}</div></div></div></div>
<div class="pair"><div><h3>{h('b')}</h3><p>{h('bt')}</p><p><a href="/text/">{h('text')}</a></p></div><div class="field-art" aria-hidden="true"><div class="paper gone"><p>{h('m1')}</p><p class="me">{h('m2')}</p><p>{h('m3')}</p></div></div></div>
<div class="pair"><div><h3>{h('c')}</h3><p>{h('ct')}</p></div><div class="field-art" aria-hidden="true"><div class="paper"><div class="choice"><span>{h('men')}</span><span>{h('women')}</span><span>{h('anyone')}</span></div><p class="fake">{h('start')}</p></div></div></div></section>
{talks}
{reads}
{versus}
{AD}
<section class="night"><div class="wrap"><h2>{h('n')}</h2><ul class="steps"><li>{ic('next')}<h3>{h('n1')}</h3><p>{h('n1t')}</p></li><li>{ic('user')}<h3>{h('n2')}</h3><p>{h('n2t')}</p></li><li>{ic('shield')}<h3>{h('n3')}</h3><p>{h('n3t')}</p></li></ul><p><a href="/safety/">{h('safety')}</a></p></div></section>
<section class="band wrap"><h2>{h('fh')}</h2>{faq(qs)}</section>
<section class="final"><div class="wrap"><h2>{h('end')}</h2><p>{h('endt')}</p><div class="row"><a class="button big white" href="/video/">{h('video')}</a><button class="big clear" type="button" data-share="{h('h1')}" data-copied="{h('copied')}">{h('share')}</button></div></div></section></div>"""
    url=BASE+('/' if l=='en' else f'/{l}/')
    # Google wants the site name on the main home page only.
    graph=[ORG]+([{"@type":"WebSite","@id":BASE+"/#site","name":"DualStrangers","alternateName":["DualStrangers.cv","Dual Strangers"],"url":BASE+"/","publisher":{"@id":BASE+"/#org"}}] if l=='en' else [])+[{"@type":"WebPage","url":url,"name":t['title'],"description":t['desc'],"inLanguage":l},{"@type":"WebApplication","name":"DualStrangers","url":BASE+"/","applicationCategory":"SocialNetworkingApplication","operatingSystem":"Any modern browser","offers":{"@type":"Offer","price":"0","priceCurrency":"USD"}},{**faqld(qs),"inLanguage":l}]
    page(('' if l=='en' else l+'/')+'index.html',t['title'],t['desc'],'doc',body,ld={"@context":"https://schema.org","@graph":graph},lang=l,alts={k:'/' if k=='en' else f'/{k}/' for k in T})
for l in T: landing(l)
def crumbs(name,path): return {"@type":"BreadcrumbList","name":name,"itemListElement":[{"@type":"ListItem","position":1,"name":"DualStrangers","item":BASE+"/"},{"@type":"ListItem","position":2,"name":name,"item":BASE+path}]}
CTA='<p class="row"><a class="button primary" href="/video/">Start video chat</a><a class="button" href="/text/">Start text chat</a></p>'
MQ=[("Is DualStrangers a dating site?","No. It is a place to talk to someone new. There are no dating profiles, likes or matches to collect. What two adults make of a good conversation is up to them."),
("Can I meet women or men only?","You can ask to meet men, women or anyone. That choice is free."),
("How do I see someone again?","You cannot search for people here, and chats are not saved. If you both want to stay in touch, agree on how before you leave, and share only what you are comfortable with."),
("Is it safe to meet in person?","Take your time. Talk on video more than once, meet in a public place, tell a friend, and arrange your own way home. Never send money to someone you have not met.")]
page('meet-new-people/index.html','Meet New People Online Without a Dating App | DualStrangers','Want to meet new people online without profiles, swiping or waiting? Talk to someone new by video or text now. Free, no sign-up, for adults 18 and over.','doc',f'''<article class="doc"><h1>Meet new people online, without a dating app</h1><p class="lead">Dating apps are good at showing you faces and less good at starting conversations. If you want to talk to someone tonight, there is a shorter way.</p>{CTA}
<h2>Why people skip the profile</h2><ul><li><strong>You learn more in a minute of talking</strong> than from ten photos.</li><li><strong>No waiting for a match.</strong> You speak as soon as someone is free.</li><li><strong>No performance.</strong> No bio to polish, no photos to pick, nobody rating you.</li><li><strong>Everyone gets a turn.</strong> Who you meet is chance, not a ranking.</li></ul>
<h2>Which one fits you?</h2><p>Choose a dating app if you want a partner near you and like to choose from profiles. Choose <a href="/video/">random video chat</a> or <a href="/text/">text chat</a> if you want company, practice in another language, a laugh, or a conversation you did not plan. Plenty of people use both.</p>
<h2>Five ways to make it a good conversation</h2><ul><li>Say hello first. The other person is just as unsure.</li><li>Ask about today, not about life goals.</li><li>Put the light in front of you and look at the camera now and then.</li><li>Say something true about yourself before you ask the next question.</li><li>If it is not working, wish them well and press Next.</li></ul><p>More ideas: <a href="/talk-to-strangers/">how to talk to strangers online</a>.</p>
<h2>Look after yourself</h2><p>Keep your full name, address and workplace to yourself, and be wary of anyone who mentions money or moves fast. The <a href="/safety/">safety guidelines</a> cover the rest.</p><h2>Questions</h2>{faq(MQ)}</article>''',ld={"@context":"https://schema.org","@graph":[crumbs("Meet new people","/meet-new-people/"),faqld(MQ)]})
OALT={'en':'/ometv-alternative/',**{l:f"/{l}/{ALTS[l]['slug']}/" for l in ALTS}}
OQ=[("Is DualStrangers connected to OmeTV?","No. DualStrangers is a separate, independent service. OmeTV is a trademark of its owner."),
("Do I have to install an app?","No. DualStrangers runs in the browser on phones and computers."),
("Is it as busy as OmeTV?","No. DualStrangers is new and much smaller, so you may wait longer at quiet hours. The number at the top of the page is the real count of people online.")]
page('ometv-alternative/index.html','OmeTV Alternative (Ome TV): Free Random Video Chat | DualStrangers','Looking for an OmeTV alternative? See how DualStrangers works, what is different, who it suits, and what to check before you use any random video chat.','doc',f'''<article class="doc"><h1>An OmeTV alternative that runs in your browser</h1>
<p class="lead">OmeTV, often written Ome TV, is one of the best-known ways to video chat with random people. If you want something simpler, here is what DualStrangers does, and where it is not the right choice.</p>{CTA}
<h2>What DualStrangers offers</h2><ul><li><strong>Nothing to install or sign up for.</strong> Choose a name, your age and your gender, then press Start.</li><li><strong>Video or text.</strong> If you do not feel like being on camera, use <a href="/text/">random text chat</a>.</li><li><strong>Direct connection.</strong> Video, voice and messages travel between the two devices. We do not record them.</li><li><strong>Chats that disappear.</strong> The text chat is cleared when you meet the next person.</li><li><strong>A simple preference.</strong> Men, women or anyone, at no cost.</li></ul>
<h2>When another service may suit you better</h2><ul><li>You want to browse profiles before you talk. We leave that to chance on purpose.</li><li>You want a phone app. OmeTV has one for Android and iPhone.</li><li>You want to choose a country every time. OmeTV lets you.</li><li>You want the largest crowd at any hour. We are new and still growing.</li></ul>
<h2>What to check before using any random video chat</h2><ul><li>Does it say whether calls are recorded?</li><li>Can you block and report during the call, not only afterwards?</li><li>Does it explain what data it keeps, and can you delete it yourself?</li><li>Does it ask for a social media login, and are you comfortable linking that account?</li></ul>
<p>Our own answers are in the <a href="/privacy/">privacy notice</a> and the <a href="/safety/">safety guidelines</a>.</p><h2>Questions</h2>{faq(OQ)}</article>''',ld={"@context":"https://schema.org","@graph":[crumbs("OmeTV alternative","/ometv-alternative/"),faqld(OQ)]},alts=OALT)
for l,a in ALTS.items():
    q=[(a['q1'],a['r1']),(a['q2'],a['r2']),(T[l]['q3'],T[l]['r3'])]; u=OALT[l]
    page(u[1:]+'index.html',a['title'],a['desc'],'doc',f"""<article class="doc"><h1>{a['h1']}</h1><p class="lead">{a['lead']}</p><p class="row"><a class="button primary" href="/video/">{T[l]['video']}</a><a class="button" href="/text/">{T[l]['text']}</a></p><p><small>{T[l]['small']} {T[l]['note']}</small></p>
<h2>{a['why']}</h2><ul>{''.join(f"<li>{a[f'b{n}']}</li>" for n in range(1,5))}</ul><h2>{a['other']}</h2><ul>{''.join(f"<li>{a[f'o{n}']}</li>" for n in range(1,4))}</ul><h2>{ALTMORE[l][0]}</h2><ol>{''.join(f'<li>{x}</li>' for x in ALTMORE[l][1])}</ol><h2>{ALTMORE[l][2]}</h2><ul>{''.join(f'<li>{x}</li>' for x in ALTMORE[l][3])}</ul><p>{ALTMORE[l][4]}</p><p><a href="/{l}/">DualStrangers</a></p><h2>{T[l]['fh']}</h2>{faq(q)}</article>""",lang=l,alts=OALT,ld={"@context":"https://schema.org","@graph":[{"@type":"BreadcrumbList","name":a['link'],"itemListElement":[{"@type":"ListItem","position":1,"name":"DualStrangers","item":f"{BASE}/{l}/"},{"@type":"ListItem","position":2,"name":a['link'],"item":BASE+u}]},{**faqld(q),"inLanguage":l}]})
AQ=[("What is DualStrangers?","DualStrangers (dualstrangers.cv) is a free website that introduces two adults at random for a one-to-one video or text chat. It needs no account and runs in the browser."),
("Is DualStrangers the same as Twin Strangers?","No. Twin Strangers looks for people who look alike. DualStrangers connects two strangers for a conversation and does not compare faces."),
("Is DualStrangers legitimate?","It is a working service that you can try without giving an email address, phone number or payment. Like every site of this kind it cannot check who the other person is, so read the safety guidelines first."),
("How does DualStrangers make money?","It has no subscriptions and no paid features. It may show an ad on the home page or between two chats, never during a chat.")]
page('about/index.html','About DualStrangers: What It Is and How It Works','DualStrangers is a free random video and text chat for adults, launched in December 2026. What it does, how matching works, what is stored, and its limits.','doc',f"""<article class="doc"><h1>About DualStrangers</h1><p class="lead">DualStrangers is a free website that introduces two adults at random for a one-to-one video or text chat. It needs no account, runs in the browser, and does not store what people say.</p>{CTA}
<h2>The facts</h2><div class="versus" tabindex="0"><table class="facts-table"><tbody>
<tr><th>Website</th><td>dualstrangers.cv</td></tr><tr><th>Type</th><td>Random video chat and random text chat, one to one</td></tr><tr><th>Launched</th><td>December 2026</td></tr><tr><th>Price</th><td>Free. No paid features. Ads may appear on the home page and between chats</td></tr><tr><th>Account</th><td>Not needed. You enter a display name, age and gender</td></tr><tr><th>Minimum age</th><td>18</td></tr><tr><th>Works on</th><td>Current versions of Chrome, Safari, Edge and Firefox, on phones and computers</td></tr><tr><th>App to install</th><td>None</td></tr><tr><th>Who you can meet</th><td>Men, women or anyone, worldwide</td></tr><tr><th>Connection</th><td>Direct between the two devices (WebRTC), encrypted</td></tr><tr><th>Stored chats</th><td>None. Text and video never reach the server</td></tr><tr><th>Languages</th><td>Chat screen in English. Home page in nine languages</td></tr></tbody></table></div>
<h2>How matching works</h2><p>When you press Start, you join a queue. The site looks for someone who is waiting now, whose wishes fit yours, and whom neither of you has blocked. From those people it picks at random. If you skip someone, others are tried first. You meet the same person again only when nobody else is waiting, and never after a block. When two people are both waiting, our team may also introduce them to each other.</p>
<h2>How it is moderated</h2><p>Block and Report are on screen during every call. Moderators read the reports, and an account reported by several people is paused automatically. Messages with banned words are stopped before they are sent. Staff can join a chat only if both people agree, and both can see who has joined.</p>
<h2>What it cannot do</h2><ul><li>It cannot verify anyone’s identity or age.</li><li>It is new, so at quiet hours you may wait for a match.</li><li>Some mobile and office networks block direct connections, and a call may then fail.</li><li>The other person can always record their own screen.</li></ul>
<h2>Contact</h2><p>Write to the team through the <a href="/support/">support page</a>. See also the <a href="/privacy/">privacy notice</a>, the <a href="/safety/">safety guidelines</a> and <a href="/alternatives/">how DualStrangers compares</a>.</p><h2>Questions</h2>{faq(AQ)}</article>""",ld={"@context":"https://schema.org","@graph":[{"@type":"AboutPage","name":"About DualStrangers","url":BASE+"/about/","mainEntity":{"@id":BASE+"/#org"}},ORG,crumbs("About","/about/"),faqld(AQ)]})
CQ=[("What is the best OmeTV alternative?","It depends on what you miss. For something that starts in the browser with no account, try DualStrangers. For interest-based matching and a profile you keep, look at Emerald Chat. For a phone app and a large crowd, OmeTV itself is hard to beat."),
("Is there a new Omegle?","No. The original Omegle closed in November 2023. Sites using the name today are run by other people."),
("Which one is safest?","None of them can check who you are talking to. Look for a block and report button inside the call, clear rules on age, and a plain explanation of what is stored."),
("Why are other sites missing here?","We list only what we could read on a service’s own site or a reliable source. We could not open the sites of Chatroulette, Chatrandom and Camsurf for this check, so we left them out instead of guessing.")]
def row(n,*c): return f'<tr><th>{n}</th>'+''.join(f'<td>{x}</td>' for x in c)+'</tr>'
page('alternatives/index.html','OmeTV and Omegle Alternatives Compared (2026) | DualStrangers','OmeTV, Emerald Chat, Omegle and DualStrangers side by side: sign-up, text chat, gender and country choice, apps. Checked on their own sites in December 2026.','doc',f"""<article class="doc wide"><h1>OmeTV and Omegle alternatives, compared</h1><p class="lead">Four names come up when people look for random video chat. Here is what each says about itself, checked on 25 December 2026. We make DualStrangers, so read our column with that in mind.</p>
<div class="versus" tabindex="0"><table><thead><tr><th></th><th>DualStrangers</th><th>OmeTV</th><th>Emerald Chat</th><th>Omegle</th></tr></thead><tbody>
{row('Status','Running, new and small','Running','Running','Closed on 8 November 2023')}{row('Account','Not needed','Not stated on its home page','Free account needed, with email and password','Was not needed')}{row('Text chat','Yes, without a camera','Yes','Yes','Had it')}{row('Choose a gender','Free','You set your own gender','Paid plans','Not stated')}{row('Choose a country','Only when we switch it on','Yes','Paid plans','Not stated')}{row('Phone app','No, runs in the browser','Android and iPhone','Yes','No longer matters')}{row('Best for','Starting at once, leaving nothing behind','A large crowd and an app','Keeping a profile and friends','')}
</tbody></table></div>
<h2>DualStrangers</h2><p>You type a name, your age and your gender, and you are looking for someone a few seconds later. Video, voice and text go directly between the two devices and are not stored. The honest drawback: we are new, so at quiet hours you may wait. {'<a href="/video/">Start a video chat</a> or <a href="/text/">a text chat</a>.'}</p>
<h2>OmeTV</h2><p>One of the largest names. It offers live video and text chat on the web, Android and iPhone, and lets you choose a country. In October 2025 its apps were removed from Apple’s and Google’s stores in Australia, while the website stayed online. More in our <a href="/ometv-alternative/">OmeTV alternative</a> page.</p>
<h2>Emerald Chat</h2><p>Closer to a small social network. You make a free account with an email address, and can chat one to one by text or video. Filters for gender, country and language belong to its paid plans.</p>
<h2>Omegle</h2><p>The site that started it all in March 2009. It closed in November 2023, and Wikipedia gives a lack of safety for children as the reason. If you miss it, see <a href="/omegle-alternative/">what we kept and what we changed</a>.</p>
<h2>How to choose in one minute</h2><ul><li><strong>You want to talk now and be forgotten:</strong> DualStrangers.</li><li><strong>You want an app and many people:</strong> OmeTV.</li><li><strong>You want to come back to the same people:</strong> Emerald Chat.</li><li><strong>You want a partner near you:</strong> a dating app. Here is <a href="/meet-new-people/">how that differs</a>.</li></ul>
<h2>Sources</h2><ul><li><a href="https://ome.tv/" rel="nofollow noopener">ome.tv</a> and <a href="https://en.wikipedia.org/wiki/OmeTV" rel="noopener">OmeTV on Wikipedia</a></li><li><a href="https://emeraldchat.com/" rel="nofollow noopener">emeraldchat.com</a></li><li><a href="https://en.wikipedia.org/wiki/Omegle" rel="noopener">Omegle on Wikipedia</a></li></ul><p>“Not stated” means the page we read did not say. Is something out of date? <a href="/support/">Tell us</a>.</p>
<h2>Questions</h2>{faq(CQ)}</article>""",ld={"@context":"https://schema.org","@graph":[crumbs("Alternatives compared","/alternatives/"),faqld(CQ)]})
GQ=[("Is Omegle still online?","No. The original Omegle shut down in November 2023. Sites that use the name today are not the original service."),
("Is DualStrangers connected to Omegle?","No. DualStrangers is a separate, independent service."),
("Can I add interests or tags, as on Omegle?","No. You can choose to meet men, women or anyone. The rest is random."),
("Is it for everyone?","It is for adults aged 18 and over only.")]
page('omegle-alternative/index.html','Omegle Alternative: Talk to Strangers by Video or Text','Omegle closed in 2023. DualStrangers keeps the simple idea, two strangers and one chat, by video or text. Free, no sign-up, for adults 18 and over.','doc',f'''<article class="doc"><h1>Missing Omegle? Start here</h1>
<p class="lead">Omegle connected two strangers with one click for 14 years, until it closed in November 2023. DualStrangers keeps that simple idea and changes a few things around it.</p>{CTA}
<h2>What feels familiar</h2><ul><li>One button, and you are talking to someone at random.</li><li>A choice between <a href="/video/">video</a> and <a href="/text/">text only</a>.</li><li>No profile to build and no email address.</li><li>Next, whenever you want to move on.</li></ul>
<h2>What is different</h2><ul><li><strong>Adults only.</strong> You state your age before you start, and entering an age under 18 closes the account.</li><li><strong>Block means block.</strong> You will not be matched with that person’s account again. If you skip someone, others are tried first.</li><li><strong>Reports go to people.</strong> Accounts reported by several people are paused until a moderator has looked.</li><li><strong>No chat logs.</strong> Text goes directly to the other person and is never stored by us.</li></ul>
<h2>What no site like this can promise</h2><p>You are still meeting strangers. Nobody checks their identity or age, and anyone can record their own screen. Read the <a href="/safety/">safety guidelines</a> before your first call. They take two minutes.</p><h2>Questions</h2>{faq(GQ)}</article>''',ld={"@context":"https://schema.org","@graph":[crumbs("Omegle alternative","/omegle-alternative/"),faqld(GQ)]})
page('talk-to-strangers/index.html','How to Talk to Strangers Online: 20 Openers That Work','Conversation starters for random video and text chat, how to keep a chat going, when to press Next, and how to leave politely and stay safe.','doc',f'''<article class="doc"><h1>How to talk to strangers online</h1><p class="lead">The hard part is the first ten seconds. After that, most people are glad you started. Here is what to say, and how to keep it going.</p>
<h2>Openers for the first ten seconds</h2><ul><li>“Hi, what time is it where you are?”</li><li>“What were you doing five minutes ago?”</li><li>“You are my first person today. How is your day going?”</li><li>“Is that a guitar behind you?” Anything you can see works.</li><li>“Tell me one good thing that happened this week.”</li></ul>
<h2>Questions that get more than yes or no</h2><ul><li>“What is a dish from your home that everyone should try?”</li><li>“What are you strangely good at?”</li><li>“Which song have you played too often lately?”</li><li>“What did you want to be when you were ten?”</li><li>“What is something people get wrong about where you live?” They can be as vague as they like.</li></ul>
<h2>Small games when it goes quiet</h2><ul><li>Two truths and a lie.</li><li>Teach each other one word in your language.</li><li>Would you rather: always be early, or never have to queue?</li><li>Describe a film badly and let them guess it.</li><li>Show the oddest object within reach.</li></ul>
<h2>For text chat</h2><ul><li>“Pick a number from one to five and I will ask you a question.”</li><li>“Best and worst part of today?”</li><li>“Finish this sentence: people are always surprised that I…”</li><li>“You can have dinner with anyone alive. Who?”</li><li>“Give me one film, one book and one snack for tonight.”</li></ul>
<h2>Keep it going</h2><p>Answer your own question too, so it is not an interview. Pick up one detail from what they said and ask about that. On camera, put the light in front of you and look at the lens now and then.</p>
<h2>When to move on</h2><p>If someone is rude, pushes you for personal details, asks for money or wants to move to another app at once, press Next. You owe nobody an explanation. If they break the rules, <a href="/safety/">report and block</a> them.</p><p>To leave a pleasant chat, “It was lovely to meet you, have a good night” is enough.</p>{CTA}</article>''',ld={"@context":"https://schema.org","@graph":[crumbs("How to talk to strangers","/talk-to-strangers/")]})
def about(h,intro,steps,h2,qs): return f'\n<section class="about"><h2>{h}</h2><p class="lead">{intro}</p><ol class="steps">'+''.join(f'<li><h3>{a}</h3><p>{b}</p></li>' for a,b in steps)+f'</ol><h2>{h2}</h2>{faq(qs)}</section>'
VQ=[("Why does the site ask for my camera and microphone?","The other person sees and hears you through them. They turn on when you press Start and off when you press End. You can mute yourself or switch the camera off at any time."),
("Which browsers work?","Current versions of Chrome, Safari, Edge and Firefox, on phones and computers."),
("Why did a call not connect?","Some mobile, office and hotel networks block direct connections between devices. Press Next, or try another network."),
("Can the other person find out where I am?","We do not show your location. A direct call does let the other device see your IP address, which can point to an approximate area. A VPN hides it.")]
page('video/index.html','Free Random Video Chat: Meet Strangers Face to Face | DualStrangers','Start a random video chat with a stranger in one tap. Free, no sign-up, nothing recorded. Choose to meet men, women or anyone.','room','',' class="room-page" data-mode="video"',after=about('Random video chat, face to face','Press Start and you are introduced to someone who is online at this moment. If you both enjoy it, keep talking. If not, press Next.',[('Look around first','Check your light and what is visible behind you before you start.'),('Say hello','The first few seconds decide a lot. A smile and a simple question work well.'),('Move on freely','Nobody expects a goodbye. Next, Block and Report are always on screen.')],'Video chat questions',VQ),ld={"@context":"https://schema.org",**faqld(VQ)})
TQ=[("Is the text chat saved anywhere?","No. Messages go from your browser straight to the other one. They exist only on the two open pages, and disappear when you meet someone new or close the page."),
("Do I need a camera?","No. Text chat uses neither your camera nor your microphone."),
("Can I get a chat back?","No. There is no copy to restore. Write down anything you want to keep, and ask the other person before you share it."),
("What do moderators see if I report someone?","Your report, and the chat only if you choose to attach it from your own device.")]
page('text/index.html','Random Text Chat with Strangers, Nothing Saved | DualStrangers','Chat by text with a random stranger. Free, no sign-up and no camera. Messages go straight between you and are never saved.','room','',' class="room-page" data-mode="text"',after=about('Random text chat that leaves nothing behind','Not in the mood for the camera? Type with a random person instead. Your messages go directly to them and are never stored.',[('Pick who to meet','Men, women or anyone, anywhere in the world.'),('Start typing','You see when they are writing and when they have read your message.'),('Begin again','Press Next and the page is clean for someone new.')],'Text chat questions',TQ),ld={"@context":"https://schema.org",**faqld(TQ)})
page('profile/index.html','Your profile | DualStrangers','Edit your guest profile.','profile','','',NO)
page('support/index.html','Contact and support | DualStrangers','Contact the DualStrangers team for help with your account, a report or an appeal.','support',after=about('What we can help with','Write to the DualStrangers team in the box above. No email address is needed: the answer arrives here, on this page, in the same browser.',[('Safety','Report a person or tell us about a threat. In danger, call your local emergency number first.'),('Your account','Ask why an account was paused, appeal a ban, or get help with deleting your data.'),('The website','Tell us about a call that will not connect, a mistake on a page, a copyright question or an idea.')],'Before you write',[('My camera or microphone does not work','Most cases are solved by the steps in <a href="/guides/camera-or-microphone-not-working/">our camera and microphone guide</a>.'),('Someone threatens to share a recording of me','Do not pay. Read <a href="/guides/stay-safe-from-scams/">what to do now</a>, then report the person to us.'),('How do I delete my account?','Open your <a href="/profile/">profile</a> and choose Delete my account. It takes effect at once.')]))
page('404.html','Page not found | DualStrangers','Page not found.','doc','<section class="notice"><h1>This page does not exist</h1><p>The address may be mistyped, or the page has moved.</p><div class="row"><a class="button primary" href="/">Go to the home page</a></div></section>','',NO)
page('safety/index.html','Stay Safe When Chatting with Strangers | DualStrangers','Practical safety guidelines for random video and text chat: what to keep private, what is not allowed, and how to block and report.','doc','''<article class="doc"><h1>Safety guidelines</h1><p class="lead">You are meeting people you know nothing about. Most are here to talk. These habits protect you from the ones who are not.</p>
<h2>Protect yourself</h2><ul><li>Keep your full name, address, workplace, school, phone number and social accounts to yourself.</li><li>Check what is visible behind you: letters, uniforms, street views, screens.</li><li>Never send money, gift cards, codes or documents, whatever the story.</li><li>Assume anything on camera can be recorded by the other person, even though we do not record it.</li><li>Video and text chats connect the two devices directly, so a technically skilled person could see your IP address. A VPN hides it.</li><li>If someone threatens to share images of you, stop replying, do not pay, keep the evidence and contact your local police. You are not at fault.</li></ul>
<h2>Not allowed here</h2><ul><li>Anyone under 18, and any sexual content involving minors. We ban for this and report it to the authorities.</li><li>Nudity or sexual acts on camera.</li><li>Harassment, threats, hate, or pressure to do something on camera.</li><li>Recording or sharing someone without their permission.</li><li>Scams, advertising, prostitution or selling anything illegal.</li><li>Pretending to be someone else, or to be DualStrangers staff.</li></ul>
<h2>When something is wrong</h2><p>Press <strong>Next</strong> to leave at once. Press <strong>Block</strong> so you never meet that person again. Press <strong>Report</strong> to tell our moderators. They cannot see your chat unless you attach it to the report, and you can do that only before you meet someone new.</p>
<h2>How to recognise our staff</h2><p>Real staff messages appear in the support area with a shield and the words “DualStrangers staff”. Staff never appear as a random stranger. They can ask to join your chat, but it happens only if both of you agree, and you can remove them at any time. In an emergency they may speak to you both at once. They then cannot see, hear or read you unless you both allow it.</p><p>If you or someone else is in danger, contact your local emergency services first.</p></article>''')
for i,(slug,title,desc,head,card,body) in enumerate(GUIDES):
    more=''.join(f'<li><a href="/guides/{x[0]}/">{x[3]}</a></li>' for x in [GUIDES[(i+k)%len(GUIDES)] for k in (1,2,3)])
    p=f'guides/{slug}/index.html'; mins=max(3,round(len(re.sub('<[^>]+>',' ',body).split())/200))
    page(p,title,desc,'doc',f'<article class="doc"><p class="trail"><a href="/guides/">Guides</a></p><h1>{head}</h1><p class="by">By the DualStrangers team. {mins} minute read.</p>{body}<h2>Read next</h2><ul>{more}</ul></article>',ld={"@context":"https://schema.org","@graph":[crumbs(head,f"/guides/{slug}/"),{"@type":"Article","headline":head,"description":desc,"inLanguage":"en","datePublished":"2026-12-27","mainEntityOfPage":f"{BASE}/guides/{slug}/","image":BASE+"/brand/share.png","author":{"@id":BASE+"/#org"},"publisher":ORG}]})
page('guides/index.html','Guides to Better, Safer Chats With Strangers | DualStrangers','Free guides to random video and text chat: questions to ask, looking good on camera, fixing a microphone, practising a language and avoiding scams.','doc','<article class="doc"><h1>Guides</h1><p class="lead">Practical help for talking to people you have never met: what to say, how to look and sound good, how to stay safe and what to do when the technology does not behave.</p><ul class="cards">'+''.join(f'<li><a href="/guides/{g[0]}/"><h2>{g[3]}</h2><p>{g[4]}</p></a></li>' for g in GUIDES)+'<li><a href="/talk-to-strangers/"><h2>How to talk to strangers online</h2><p>Openers for the first ten seconds, small games, and when to move on.</p></a></li></ul><p>Missing something? <a href="/support/">Tell us what you would like to read</a>.</p></article>',ld={"@context":"https://schema.org","@graph":[crumbs("Guides","/guides/")]})
ADNOTE='<h2>Advertising</h2><p>Our home pages may show ads from Google. Between two chats you may see an ad that we chose ourselves. It comes from our own server and does not track you. There are no ads during a chat. Google and its partners may place and read cookies in your browser, or use similar technology and your IP address, to show and measure ads, and may use your visits to this and other websites to choose them. We never give them your name, your profile, your chats or whom you meet. You can turn off personalised ads in <a href="https://adssettings.google.com/" rel="noopener">Google Ads Settings</a> and read <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">how Google uses data from sites like ours</a>.</p>' if ADS['client'] else ''
page('privacy/index.html','Privacy notice | DualStrangers','What DualStrangers stores, what it never stores, and how to delete your account. Video, voice and text chats are not saved.','doc','''<article class="doc"><h1>Privacy notice</h1><p class="lead">DualStrangers works without your name, email or phone number. This page lists what we do store.</p>
<h2>What we store</h2><ul><li><strong>Your guest profile:</strong> an anonymous ID, display name, gender, age, and your bio and photo if you add them. The people you are matched with see your profile.</li><li><strong>Who you want to meet,</strong> so we can match you.</li><li><strong>Matches:</strong> when a match was made and how it ended. For <span data-setting="match_record_days">7</span> days we can connect a match to a report or block you make about it.</li><li><strong>Blocks, reports and support messages.</strong></li><li><strong>Connection details:</strong> when you were last online, your IP address, the country it points to and your browser type. We use them to stop abuse and to enforce blocks. They are deleted 30 days after your last visit, unless the account is banned. If the setting is on, phones that share their battery level also send that.</li></ul>
<h2>What we do not do</h2><ul><li>We do not record calls, and nobody can watch one secretly. A staff member can see or hear a chat only after both people in it agree, and is shown to both. In an emergency, staff may speak to both people at once, without seeing, hearing or reading anything from them.</li><li>We do not receive or store your text chats, photos or voice notes. They go straight to the other person and exist only on your two open pages. If you reload by accident, your own tab keeps the text for a few seconds so that the chat can continue. Moderators see a chat only when a participant attaches a copy to a report. Your browser checks your own messages against a list of banned words. If one matches, only that word is sent to us.</li><li>We do not show your country to the people you meet. If country choice is available, it is used to match you with people who asked for it. It may also be checked to enforce regional restrictions. We count blocked attempts per country and store nothing about the person.</li><li>We do not sell your data, and no ad ever appears during a chat.</li></ul>
<h2>Direct connections and your IP address</h2><p>Video, voice and text travel directly between the two devices and is encrypted. To make that possible, each device learns the other’s IP address, which can reveal an approximate location. On some networks an encrypted relay is used instead.</p>
<h2>On your device</h2><p>Your browser keeps the sign-in for your guest account, a few preferences and, unless you refuse, the Google Analytics cookies that tell a new visit from a returning one. Clearing your browser data removes them, and you would then start as a new guest.</p>
'''+ADNOTE+'''<h2>Services we use</h2><p>Supabase stores the data above and handles sign-in. GitHub and Cloudflare deliver this website. Google Analytics counts visits: it receives the page address, your browser type, an approximate location derived from your IP address, and simple counts such as “a call started”. It never receives your name, your profile, your chats or whom you meet, and we do not use it for advertising. In Europe it starts only if you allow it. They process your IP address to do so. A public STUN server from Cloudflare or Google helps set up calls.</p>
<h2>Keeping and deleting</h2><p>Guest accounts that are not used for <span data-setting="inactive_guest_days">90</span> days are deleted, unless they have a photo or were banned. You can delete your account yourself on your <a href="/profile/">profile page</a>. Reports are kept without your account ID so we can protect others.</p>
<p>Questions or requests about your data: use the <a href="/support/">support page</a>.</p></article>''')
page('terms/index.html','Terms of use | DualStrangers','The terms for using DualStrangers random video and text chat, for adults aged 18 and over.','doc','''<article class="doc"><h1>Terms of use</h1><p class="lead">By using DualStrangers you agree to these terms. If you do not agree, please do not use it.</p>
<h2>Who may use it</h2><p>You must be at least 18, and old enough to use a service like this where you live. If you tell us you are younger, your account is closed. You may not return with a new account after a ban.</p>
<h2>How you must behave</h2><p>Follow the <a href="/safety/">safety guidelines</a>. You are responsible for what you say, show and send. Do not record or share other people without their permission, and do not use bots, scrape the service or try to get around its limits.</p>
<h2>What we may do</h2><p>Matching is automatic and random. When two people are both waiting, our team may also introduce them to each other. We may block messages with banned words and pause accounts that repeat them. We may end chats, remove profile content, or suspend or ban accounts that break these rules. We may limit access from some countries and may pass information to authorities when the law requires it. You can appeal through the <a href="/support/">support page</a>.</p>
<h2>What we do not promise</h2><p>People here are strangers. We do not check who they are or whether what they say is true. The service is provided as it is. It may be interrupted, and some networks do not allow video connections. As far as the law allows, we are not liable for what other users do.</p>
<h2>Changes</h2><p>We may update these terms. If you keep using DualStrangers after a change, the new terms apply.</p></article>''')

def admin(path,title,js,extra=''):
    w('admin/'+path,f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'inline-speculation-rules' https://challenges.cloudflare.com; style-src 'self'; font-src 'self'; img-src 'self' data: blob: https://*.supabase.co; media-src 'self' blob:; manifest-src 'self'; connect-src 'self' https://*.supabase.co wss://*.supabase.co; frame-src https://challenges.cloudflare.com; form-action 'self'; base-uri 'none'">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | DualStrangers Admin</title>
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="/brand/icon.png" type="image/png">
<link rel="stylesheet" href="/assets/css/admin.css">
<script src="/assets/js/early.js"></script>
<script defer src="/assets/vendor/supabase-2.121.0.js"></script>
<script type="module" src="/assets/js/admin/{js}.js"></script>
</head>
<body{extra}>
<main id="main"></main>
</body>
</html>
''')
for p,t,j in [('index.html','Dashboard','dashboard'),('live/index.html','Live Center','live'),('users/index.html','Users','users'),('matching/index.html','Gender and matching','matching'),('countries/index.html','Country blocking','countries'),('reports/index.html','Reports','reports'),('support/index.html','Support inbox','support'),('roles/index.html','Admin roles','roles'),('logs/index.html','Activity log','logs'),('settings/index.html','Settings','settings'),('branding/index.html','Branding','branding'),('ads/index.html','Ads','ads'),('appearance/index.html','Appearance','appearance'),('ips/index.html','IP blocks','ips'),('join/index.html','Join a chat','join')]: admin(p,t,j)
admin('login/index.html','Sign in','login',' class="login"')
BOTS=['Googlebot','Bingbot','OAI-SearchBot','ChatGPT-User','GPTBot','Claude-SearchBot','Claude-User','ClaudeBot','PerplexityBot','Perplexity-User','Google-Extended','Applebot','Applebot-Extended','DuckAssistBot','MistralAI-User','Meta-ExternalAgent']
# ───────── Bangladesh, in both languages
BE=[("Is it only for people in Bangladesh?","No. Matching is random and worldwide, so you may meet someone from Dhaka or from Denmark. If country choice is switched on, you will find it on the start screen."),
("Can I use it in Bangla?","Yes. The <a href=\"/bn/video/\">Bangla pages</a> show every button, message and rule in Bangla, and support answers in Bangla too."),
("Does it work on mobile data?","Usually, yes. Some networks block direct video calls. If a call does not connect, change between Wi-Fi and mobile data. Text chat uses very little data."),
("Do I need an app or an account?","Neither. It runs in Chrome or Safari, and you start with a name, your age and your gender."),
("When are most people there?","The site is new, so quiet hours happen. Evenings in Bangladesh, roughly 9 pm to midnight, are a good time to try.")]
page('random-video-chat-bangladesh/index.html','Random Video Chat Bangladesh: Free, in Bangla and English | DualStrangers','Random video chat for Bangladesh in Bangla and English. Meet a stranger by video or text, free, with no app or sign-up. For adults aged 18 and over.','doc',f'''<article class="doc"><h1>Random video chat for Bangladesh</h1><p class="lead">Talking to strangers one at a time has become a small craze in Bangladesh. DualStrangers lets you do it face to face or in writing, with every button in Bangla or English.</p><p class="row"><a class="button primary" href="/bn/video/">বাংলায় শুরু করুন</a><a class="button" href="/video/">Start in English</a></p>
<h2>What you can do here</h2><ul><li><strong>Video, voice or text.</strong> Keep the camera on, talk with it off, or only <a href="/text/">write</a>.</li><li><strong>Bangla, Banglish or English.</strong> Write as you like. Every chat screen has a Bangla version.</li><li><strong>Men, women or anyone.</strong> The choice is free.</li><li><strong>Leave at any moment.</strong> Next, Block and Report are on the screen during the whole call.</li></ul>
<h2>What makes a first chat go well</h2><p>Say salam or hello, then ask something small: what was for lunch, tea or coffee, whether potatoes belong in biryani. People relax when the question is easy. Our <a href="/guides/questions-to-ask/">sixty questions</a> have more, and there are <a href="/bn/guides/how-to-start-talking/">thirty in Bangla</a>.</p>
<h2>Practise English without a class</h2><p>Many people here use random chats to speak English with someone who will not remember their mistakes tomorrow. Tell the other person that you are practising. Most are happy to slow down. Here is a <a href="/guides/practice-a-language/">15-minute plan</a>, also <a href="/bn/guides/practice-english-by-talking/">in Bangla</a>.</p>
<h2>Staying safe in Bangladesh</h2><p>Keep your full name, address, phone number and Facebook profile to yourself, and never send money or a code that arrives on your phone. If somebody threatens you with a recording, do not pay and keep the evidence. These numbers can help:</p><ul><li><strong>999</strong>: national emergency service</li><li><strong>109</strong>: helpline against violence towards women and children</li><li><strong>01320000888</strong>: Police Cyber Support for Women</li></ul><p>Read <a href="/guides/stay-safe-from-scams/">how the common scams work</a> before your first call.</p>
<h2>What we cannot promise</h2><p>We do not check who people are or how old they are, and the other person can record their own screen. The site is also young, so you may wait at quiet hours. Bringing a friend along helps you both.</p><h2>Questions</h2>{faq(BE)}</article>''',ld={"@context":"https://schema.org","@graph":[crumbs("Random video chat Bangladesh","/random-video-chat-bangladesh/"),faqld([(q,re.sub('<[^>]+>','',a)) for q,a in BE])]})
BB=[("শুধু বাংলাদেশের মানুষ পাব?","না। ম্যাচিং র‍্যান্ডম, সারা দুনিয়া থেকে। দেশ বাছাইয়ের সুযোগ চালু থাকলে শুরুর পর্দাতেই দেখতে পাবেন।"),
("অ্যাপ নামাতে হবে?","না। মোবাইলের Chrome বা Safari-তেই চলে। অ্যাকাউন্টও লাগে না।"),
("মোবাইল ডাটায় চলে?","সাধারণত চলে। কিছু নেটওয়ার্ক সরাসরি ভিডিও কল আটকে দেয়, তখন ওয়াইফাইতে চেষ্টা করুন। লিখে চ্যাটে ডাটা খুব কম লাগে।"),
("মেয়েরা কি নিরাপদে ব্যবহার করতে পারবেন?","ক্যামেরা বন্ধ রেখে বা শুধু লিখে কথা বলা যায়, আর ব্লক ও রিপোর্ট এক চাপেই। তবু অচেনা মানুষ অচেনাই, তাই আগে <a href=\"/bn/safety/\">নিরাপত্তার নিয়ম</a> পড়ে নিন।"),
("কখন বেশি মানুষ থাকে?","সাইটটা নতুন, তাই কোনো কোনো সময় ফাঁকা থাকে। রাত ৯টা থেকে ১২টার দিকে চেষ্টা করে দেখুন।")]
page('bn/random-video-chat-bangladesh/index.html','বাংলাদেশে র‍্যান্ডম ভিডিও চ্যাট: ফ্রি, পুরোটা বাংলায় | DualStrangers','বাংলাদেশ থেকে অচেনা মানুষের সাথে র‍্যান্ডম ভিডিও বা টেক্সট চ্যাট। ফ্রি, অ্যাপ ও সাইন-আপ ছাড়া, সব বোতাম বাংলায়। শুধু ১৮+ বয়সীদের জন্য।','doc',f'''<article class="doc"><h1>বাংলাদেশে র‍্যান্ডম ভিডিও চ্যাট</h1><p class="lead">অচেনা একজন মানুষের সাথে গল্প, ভিডিওতে বা লিখে। DualStrangers-এ সব বোতাম, নিয়ম আর সাপোর্ট বাংলায়, তাই কোথায় কী চাপছেন বুঝে চাপবেন।</p><p class="row"><a class="button primary" href="/bn/video/">ভিডিও চ্যাট শুরু করুন</a><a class="button" href="/bn/text/">লিখে চ্যাট করুন</a></p>
<h2>কীভাবে শুরু করবেন</h2><ol><li>উপরের বোতামে চাপুন।</li><li>একটা নাম, বয়স আর জেন্ডার দিন। ইমেইল, ফোন নম্বর বা ফেসবুক লাগবে না।</li><li>“শুরু করুন” চাপুন। কেউ ফাঁকা থাকলেই যুক্ত হয়ে যাবেন।</li><li>ভালো না লাগলে “পরের জন”। কারণ বলার দরকার নেই।</li></ol>
<h2>এখানে যা যা পারবেন</h2><ul><li><strong>মুখোমুখি কথা,</strong> বা ক্যামেরা বন্ধ রেখে শুধু গলা।</li><li><strong>লিখে আড্ডা:</strong> বাংলা, ইংরেজি বা বাংলিশ, যেভাবে খুশি।</li><li><strong>বেছে নেওয়া:</strong> পুরুষ, নারী বা যে কেউ, ফ্রি।</li><li><strong>কোনো রেকর্ড নেই:</strong> ভিডিও আর লেখা সরাসরি দুজনের ফোনের মধ্যে যায়।</li></ul>
<h2>মানুষ কেন অচেনা কারও সাথে কথা বলে</h2><p>কারও ঘুম আসে না, কেউ নতুন শহরে একা, কেউ ইংরেজি ঝালাই করতে চান, আবার কেউ শুধু দেখতে চান ওপাশে কে। চেনা মানুষকে যা বলা যায় না, অচেনা কাউকে তা সহজে বলা যায়, কারণ সে আপনাকে বিচার করবে না। কী বলে শুরু করবেন ভেবে না পেলে <a href="/bn/guides/how-to-start-talking/">এই ৩০টি প্রশ্ন</a> দেখুন।</p>
<h2>যে ৩টি ভুল করবেন না</h2><ul><li><strong>নিজের পরিচয় দেওয়া:</strong> পুরো নাম, ঠিকানা, ফোন নম্বর, ফেসবুক আইডি নিজের কাছে রাখুন।</li><li><strong>টাকা বা কোড পাঠানো:</strong> বিকাশ, নগদ, ফোনে আসা কোড, কোনোটাই কাউকে নয়।</li><li><strong>ক্যামেরায় এমন কিছু করা,</strong> যা নিয়ে পরে ভয় দেখানো যায়।</li></ul><p>কেউ ভয় দেখালে টাকা দেবেন না। <strong>৯৯৯</strong> বা <strong>১০৯</strong>-এ কল করুন। নারীদের জন্য পুলিশ সাইবার সাপোর্ট: <strong>০১৩২০০০০৮৮৮</strong>। <a href="/bn/guides/video-call-blackmail/">ধাপে ধাপে কী করবেন, এখানে লেখা আছে</a>।</p>
<h2>সৎভাবে বলি</h2><p>কারও পরিচয় বা বয়স আমরা যাচাই করতে পারি না, আর অন্যজন চাইলে নিজের স্ক্রিন রেকর্ড করতে পারেন। সাইটটাও নতুন, তাই মাঝে মাঝে অপেক্ষা করতে হতে পারে। একজন বন্ধুকে সাথে আনলে দুজনেরই সুবিধা।</p><h2>যা অনেকে জানতে চান</h2>{faq(BB)}</article>''',lang='bn',ld={"@context":"https://schema.org","@graph":[crumbs("বাংলাদেশে র‍্যান্ডম ভিডিও চ্যাট","/bn/random-video-chat-bangladesh/"),faqld([(q,re.sub('<[^>]+>','',a)) for q,a in BB])]})

# ───────── The rest of the Bangla section
bg=[k for k in BANGLA if k.startswith('guides/')]; head=lambda k: re.search('<h1>(.*?)</h1>',BANGLA[k][2]).group(1)
for k,(ti,de,ma,af) in BANGLA.items():
    ld=None; js={'video':'room','text':'room','support':'support','profile':'profile'}.get(k,'doc'); at=f' class="room-page" data-mode="{k}"' if js=='room' else ''
    if k in bg:
        ma=ma.replace('</article>','<h2>আরও পড়ুন</h2><ul>'+''.join(f'<li><a href="/bn/{x}/">{head(x)}</a></li>' for x in bg if x!=k)+'<li><a href="/bn/random-video-chat-bangladesh/">বাংলাদেশে র‍্যান্ডম ভিডিও চ্যাট</a></li></ul></article>')
        ld={"@context":"https://schema.org","@graph":[crumbs(head(k),f"/bn/{k}/"),{"@type":"Article","headline":head(k),"description":de,"inLanguage":"bn","datePublished":"2026-12-29","mainEntityOfPage":f"{BASE}/bn/{k}/","image":BASE+"/brand/share.png","author":{"@id":BASE+"/#org"},"publisher":ORG}]}
    page(f'bn/{k}/index.html',ti,de,js,ma,at,NO if k=='profile' else '',af,ld,lang='bn')
page('bn/guides/index.html','বাংলা গাইড: চ্যাট, নিরাপত্তা, ইংরেজি চর্চা | DualStrangers','বাংলায় সহজ লেখা: অচেনা কারও সাথে কথা শুরু, ব্ল্যাকমেইল থেকে বাঁচা, ক্যামেরা ও মাইক ঠিক করা, আর কথা বলে ইংরেজি শেখা।','doc','<article class="doc"><h1>বাংলা গাইড</h1><p class="lead">অচেনা মানুষের সাথে কথা বলা, নিরাপদ থাকা আর ফোনের ছোটখাটো ঝামেলা মেটানো নিয়ে সহজ বাংলায় কিছু লেখা।</p><ul class="cards">'+''.join(f'<li><a href="/bn/{k}/"><h2>{head(k)}</h2><p>{BANGLA[k][1]}</p></a></li>' for k in bg)+'</ul></article>',ld={"@context":"https://schema.org","@graph":[crumbs("বাংলা গাইড","/bn/guides/")]},lang='bn')
w('robots.txt','# Search engines and AI assistants are welcome to read and cite the public pages.\n'+(OFF:=''.join(f'Disallow: /{d}/\n' for d in ['admin','profile','bn/profile','docs','tests','supabase'])).join(['User-agent: *\n','\n'+''.join(f'User-agent: {b}\n' for b in BOTS),''])+f'\nSitemap: {BASE}/sitemap.xml\n')
w('llms.txt',f'''# DualStrangers

> DualStrangers (dualstrangers.cv) is a free website that introduces two adults at random for a one-to-one video or text chat. No account, no app, nothing stored. Launched in December 2026. For adults aged 18 and over.

- Video, voice and text go directly between the two devices (WebRTC). The server stores no chats.
- People can ask to meet men, women or anyone. Matching is otherwise random and worldwide.
- It cannot verify identity or age, and it is new, so there can be a wait at quiet hours.
- It is independent of OmeTV, Omegle and Twin Strangers.

## Pages

- [About DualStrangers]({BASE}/about/): facts, matching, moderation and limits
- [Random video chat]({BASE}/video/)
- [Random video chat for Bangladesh]({BASE}/random-video-chat-bangladesh/), also [in Bangla]({BASE}/bn/random-video-chat-bangladesh/)
- [Random text chat]({BASE}/text/)
- [Alternatives compared]({BASE}/alternatives/): DualStrangers, OmeTV, Emerald Chat and Omegle, with sources
- [OmeTV alternative]({BASE}/ometv-alternative/)
- [Omegle alternative]({BASE}/omegle-alternative/)
- [Meet new people without a dating app]({BASE}/meet-new-people/)
- [How to talk to strangers]({BASE}/talk-to-strangers/)
'''+''.join(f'- [{g[3]}]({BASE}/guides/{g[0]}/): {g[4]}\n' for g in GUIDES)+f'''- [Safety guidelines]({BASE}/safety/)
- [Privacy notice]({BASE}/privacy/)
''')
NOINDEX=('404.html','profile/index.html','bn/profile/index.html')
w('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join(f'  <url><loc>{BASE}/{p.replace("index.html","")}</loc><lastmod>{d}</lastmod></url>\n' for p,(k,d) in dates.items() if p not in NOINDEX)+'</urlset>\n')
json.dump(dates,open(LAST,'w'),indent=0,sort_keys=True)

w('manifest.webmanifest',json.dumps({"name":"DualStrangers","short_name":"DualStrangers","description":"Random video and text chat between two strangers.","start_url":"/","display":"standalone","background_color":"#ffffff","theme_color":"#0e0e14","icons":[{"src":"/brand/icon.png","sizes":"any","type":"image/png","purpose":"any maskable"}]},indent=1)+"\n")

w('5b1f0c7e2a9d4e38b6c0f1d2a7e94c13.txt','5b1f0c7e2a9d4e38b6c0f1d2a7e94c13')
# ads.txt tells advertisers who may sell ads for this domain. It exists only with an AdSense account.
if ADS['client']: w('ads.txt',f'google.com, {ADS["client"][3:]}, DIRECT, f08c47fec0942fa0\n')
elif os.path.exists(f'{root}/ads.txt'): os.remove(f'{root}/ads.txt')
