"""Public HTML and XML for Congressional Clarity. No user-specific data."""
import json
import re
import unicodedata
from collections import Counter
from functools import lru_cache
from html import escape
from pathlib import Path
from urllib.error import HTTPError

BASE = 'https://congressionalclarity.org'
PUBLIC = Path(__file__).resolve().parent / 'public'
PREFIX = dict(hr='H.R.', s='S.', hres='H.Res.', sres='S.Res.', hjres='H.J.Res.',
              sjres='S.J.Res.', hconres='H.Con.Res.', sconres='S.Con.Res.')
PAGES = {
    '/': ('Congressional Clarity · Bills and floor votes', 'Look up congressional votes, read bill summaries, and see how your representatives and senators voted on legislation.'),
    '/members': ('Members of Congress', 'Find your senators and representatives by state or territory. Explore their terms in office and recorded votes by issue.'),
    '/legislation': ('Search bills and resolutions', 'Find a bill by title or number, compare proposals across Congresses, and check actions, sponsors and floor votes.'),
    '/learn': ('Learn how Congress works', 'Explore the legislative process, voting rules and federal spending with plain-language explanations and interactive examples.'),
    '/about': ('About Congressional Clarity', 'Learn how Congressional Clarity uses Congress.gov, Voteview and official roll calls to explain legislation and congressional votes.')
}
EXAMPLES = {'/bill/118/hr/82':'Social Security Fairness Act', '/bill/117/hr/3684':'Infrastructure Investment and Jobs Act'}
MAPS = ['/sitemap-pages.xml', '/sitemap-members.xml', '/sitemap-bills.xml']


def slug(value):
    text = unicodedata.normalize('NFKD', value).lower()
    text = re.sub(r"[\u0300-\u036f'’]", '', text)
    return re.sub('[^a-z0-9]+', '-', text).strip('-')


def member_key(m):
    last, *rest = m['name'].split(',')
    return slug(' '.join(rest + [last])) or m['id'].lower()


def members(rows):
    counts = Counter(map(member_key, rows))
    for row in rows:
        key = member_key(row)
        yield '/members/' + (row['id'].lower() if counts[key] > 1 else key), row


@lru_cache(maxsize=3)
def source(name):
    return (PUBLIC / name).read_text(encoding='utf-8')


@lru_cache(maxsize=2)
def shared(name):
    # Read the JSON literal shared with the browser, never execute JavaScript.
    return json.JSONDecoder().raw_decode(source(name+'.js').split('=', 1)[1].lstrip())[0]


def topics():
    return {slug(title): (title, answer) for group in shared('learn').values() for title, answer in group}


def state_name(path):
    return path.title().replace(' Of ', ' of ').replace('Us-', 'U.S.-').replace('-', ' ').replace(' Of ', ' of ')


def sitemap(path, lookup):
    if path == '/sitemap.xml':
        paths = MAPS
    elif path == MAPS[0]:
        paths = list(PAGES) + ['/members/'+s for s in shared('routes').values()]
        paths += ['/learn/'+s for s in topics()]
    elif path == MAPS[1]:
        paths = [url for url, _ in members(lookup({'directory':'1'}))]
    elif path == MAPS[2]:
        paths = list(EXAMPLES) + ['/bill/{c}/{kind}/{number}'.format(**b) for b in lookup({'recent':'current'})]
    else:
        raise LookupError
    root, item = ('sitemapindex','sitemap') if path == '/sitemap.xml' else ('urlset','url')
    links = ''.join(f'<{item}><loc>{escape(BASE+p)}</loc></{item}>\n' for p in dict.fromkeys(paths))
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<{root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{links}</{root}>'


def safe_json(value):
    return json.dumps(value, ensure_ascii=True, separators=(',', ':')).replace('<', r'\u003c')


def link(path, title):
    return f'<a href="{escape(path)}">{escape(title)}</a>'


def paragraph(text):
    return '<p>'+escape(str(text))+'</p>' if text else ''


def details(path, lookup):
    """Return title, description, HTML, optional preloaded record and schema entity."""
    if path in PAGES:
        title, desc = PAGES[path]
        body = paragraph(desc)
        if path == '/legislation':
            body += '<div class="links">'+''.join(link(k,v) for k,v in EXAMPLES.items())+'</div>'
        if path == '/members':
            body += '<div class="links">'+''.join(link('/members/'+s, state_name(s)) for s in shared('routes').values())+'</div>'
        if path == '/learn':
            body += ''.join('<h2>'+link('/learn/'+s,t)+'</h2>'+paragraph(a) for s,(t,a) in topics().items())
        return title, desc, body, None, None
    if path.startswith('/learn/'):
        term = path[7:]
        entries = topics()
        if term not in entries:
            entries = {k:v for k,v in entries.items() if term and term in slug(' '.join(v))}
            if not entries or term not in {'cloture','filibuster','recommit','unanimous-consent','voice-vote','previous-question','conference','amendment','reconciliation','veto','appropriation','discharge-petition'}:
                raise LookupError
        title, answer = entries.get(term, (term.replace('-',' ').capitalize(), next(iter(entries.values()))[1]))
        body = ''.join(('<h2>'+escape(t)+'</h2>' if title!=t else '')+paragraph(a) for t,a in entries.values() if term not in entries or t==title)
        return title, answer, body+link('/learn','All lessons'), None, {'@type':'DefinedTerm','name':title,'description':answer}
    if path.startswith('/members/'):
        key = path[9:]
        states = shared('routes')
        state = next((k for k,v in states.items() if v==key),None)
        if state:
            rows = lookup({'state':state})
            rows.sort(key=lambda r:(r['chamber']!='Senate',int(r['district'] or 0),r['name']))
            title = state_name(key)+' congressional delegation'
            desc = 'Meet the current members of Congress representing '+state_name(key)+'. Browse their seats, parties and voting records.'
            body = paragraph(desc)
            for url,m in members(rows):
                seat = 'Senate' if m['chamber']=='Senate' else state+'-'+str(m['district'] or 'AL')
                body += '<p>'+link(url,m['name'])+' · '+escape(seat+' · '+str(m['party'] or ''))+'</p>'
            return title,desc,body,rows,None
        if not re.fullmatch('[a-z0-9-]{1,120}', key):
            raise LookupError
        if re.fullmatch('[a-z][0-9]{6}',key):
            member_id = key.upper()
        else:
            matches = [m for m in lookup({'directory':'1'}) if member_key(m)==key]
            if not matches:
                raise LookupError
            if len(matches)>1:
                return ('Choose a member','Multiple members share this name.',
                        ''.join('<p>'+link(url,m['name']+' · '+m['state'])+'</p>' for url,m in members(matches)),None,None)
            member_id = matches[0]['id']
        m = lookup({'member':member_id})
        place = states.get(m['state'],'')
        chamber = 'Senate' if m['chamber']=='Senate' else 'House of Representatives'
        desc = f"Explore {m['name']}’s recorded votes by issue and congressional service in the {chamber} for {state_name(place)}."
        body = paragraph(desc)+paragraph(m['party'])
        body += ''.join(paragraph(f"{t['chamber']} · {t['stateCode']} · Congress {t['congress']}") for t in reversed(m['terms']))
        body += link('/members/'+place,'View delegation')
        person = {'@type':'Person','name':m['name'],'sameAs':'https://bioguide.congress.gov/search/bio/'+m['id']}
        return m['name']+' · Voting record',desc,body,m,person
    bill = re.fullmatch(r'/bill/([1-9]\d{1,2})/([a-z]+)/([1-9]\d{0,4})',path)
    if not bill or bill[2] not in PREFIX or not 93<=int(bill[1])<=120:
        raise LookupError
    c,kind,n = bill.groups()
    d = lookup(dict(c=c,kind=kind,number=n))
    label = f'{PREFIX[kind]} {n} · Congress {c}'
    title = label+' · '+d['title']
    action = (d.get('latest') or {}).get('text','')
    desc = label+' — '+(d['summary'] or d['title'])+' '+action
    body = paragraph(d.get('sponsor'))+paragraph(d['summary'])+paragraph(action)
    body += '<h2>Recorded votes</h2>'+''.join(paragraph(v['date']+' · '+v['chamber']+' · '+v['text']) for v in d['votes'])
    body += link(d['url'],'View on Congress.gov')
    return title,desc,body,d,{'@type':'Legislation','name':d['title'],'legislationIdentifier':label,'sameAs':d['url']}


def render(path,lookup):
    title,description,body,data,entity = details(path,lookup)
    url = BASE+path
    desc = ' '.join(description.split())
    if len(desc)>168:
        desc = desc[:165].rsplit(' ',1)[0]+'…'
    page_type = 'AboutPage' if path=='/about' else 'CollectionPage' if path in PAGES else 'WebPage'
    page = {'@type':page_type,'name':title,'url':url,'description':desc,'isPartOf':{'@id':BASE+'/#site'}}
    if entity:
        page['mainEntity']=entity
    crumbs = [('/', 'Home')]
    parent = '/legislation' if path.startswith('/bill/') else '/'+path.split('/')[1]
    if parent!=path:
        crumbs.append((parent,PAGES[parent][0]))
    crumbs.append((path,title))
    page['breadcrumb']={'@type':'BreadcrumbList','itemListElement':[
        {'@type':'ListItem','position':i,'name':name,'item':BASE+p} for i,(p,name) in enumerate(crumbs,1)]}
    graph={'@context':'https://schema.org','@graph':[
        {'@type':'WebSite','@id':BASE+'/#site','name':'Congressional Clarity','url':BASE+'/'},page]}
    head = f'''<title>{escape(title)} · Congressional Clarity</title>
<meta name="description" content="{escape(desc)}">
<link rel="canonical" href="{escape(url)}">
<script type="application/ld+json">{safe_json(graph)}</script>'''
    template = source('index.html')
    start,end = template.index('<title>'),template.index('<link rel="stylesheet"')
    template = template[:start]+head+'\n'+template[end:]
    initial = ''
    if path=='/about':
        template=template.replace('id="about" hidden','id="about"')
    else:
        initial = '<article id="initial"><h1>'+escape(title)+'</h1>'+body+'</article>'
    if data is not None:
        initial += '<script type="application/json" id="preloaded">'+safe_json(dict(path=path,data=data))+'</script>'
    return template.replace('<section id="bills">',initial+'<section id="bills" hidden>',1)


def response(path,lookup):
    try:
        if path in MAPS or path=='/sitemap.xml':
            return 200,'application/xml',sitemap(path,lookup)
        return 200,'text/html',render(path,lookup)
    except (LookupError,HTTPError) as error:
        status = 404 if type(error) is LookupError or getattr(error,'code',0)==404 else 503
    except Exception as error:
        print('Rendering unavailable:',type(error).__name__)
        status = 503
    message = 'Page not found' if status==404 else 'Records temporarily unavailable. Please try again shortly.'
    return status,'text/html',f'<!doctype html><html lang="en"><title>{message}</title><link rel="stylesheet" href="/style.css"><main class="wrap"><h1>{message}</h1><a href="/">Congressional Clarity home</a></main></html>'
