"""Stateless Congressional Clarity API. Only fixed congressional data endpoints are reachable."""
from datetime import datetime, timezone
import csv
import gzip
import io
import time
from functools import lru_cache
import html
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit, urlencode
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

TYPES = dict(hr='house-bill', s='senate-bill', hjres='house-joint-resolution',
             sjres='senate-joint-resolution', hres='house-resolution', sres='senate-resolution',
             hconres='house-concurrent-resolution', sconres='senate-concurrent-resolution')


def fetch(url, headers=None):
    request = Request(url, headers={'User-Agent': 'CongressionalClarity/1.0 (+https://congressional-clarity.vercel.app)'})
    for name, value in (headers or {}).items():
        request.add_unredirected_header(name, value)
    with urlopen(request, timeout=22) as response:
        return response.read()


KEY_ERRORS = {
    'API_KEY_INVALID': 'Congress.gov rejected the key as invalid. Check the production key and redeploy.',
    'API_KEY_DISABLED': 'Congress.gov says the API key is disabled.',
    'API_KEY_UNAUTHORIZED': 'The API key is not authorized for Congress.gov.',
    'API_KEY_UNVERIFIED': 'Verify the API key using the registration email.',
    'API_KEY_MISSING': 'Congress.gov did not receive the API key.',
}


def denial_code(exc):
    # Do not echo the upstream body or request URL. Both can contain credentials.
    with exc:
        body = exc.read(8192)
    try:
        code = json.loads(body)['error']['code']
        return code if isinstance(code, str) else None
    except (ValueError, KeyError, TypeError):
        return None


def congress(path, query=''):
    key = os.environ.get('CONGRESS_API_KEY', '').strip()
    if len(key) >= 2 and key[0] == key[-1] and key[0] in ("'", '"'):
        key = key[1:-1].strip()
    if not key:
        raise RuntimeError('Set CONGRESS_API_KEY on the server to enable live searches.')
    if not key.isascii() or not key.isprintable() or ' ' in key:
        raise RuntimeError('Check CONGRESS_API_KEY for extra characters, then redeploy.')
    url = f'https://api.congress.gov/v3/{path}?format=json&limit=250{query}'
    for use_header in (True, False):
        try:
            if use_header:
                raw = fetch(url, {'X-Api-Key': key, 'Accept': 'application/json'})
            else:
                raw = fetch(url + '&' + urlencode({'api_key': key}))
            return json.loads(raw)
        except HTTPError as exc:
            if exc.code not in (401, 403):
                raise
            code = denial_code(exc)
            if use_header and code == 'API_KEY_MISSING':
                continue
            message = KEY_ERRORS.get(code, f'Congress.gov denied the server request (HTTP {exc.code}). No specific key error was returned.')
            raise RuntimeError(message) from None


def source(chamber, c, session, roll):
    if chamber == 'House':
        return f'https://clerk.house.gov/evs/{1786+2*c+session}/roll{roll:03}.xml'
    return ('https://www.senate.gov/legislative/LIS/roll_call_votes/'
            f'vote{c}{session}/vote_{c}_{session}_{roll:05}.xml')


def record(chamber, c, session, roll):
    root = ET.fromstring(fetch(source(chamber, c, session, roll)))
    rows = []
    if chamber == 'House':
        for vote in root.findall('.//recorded-vote'):
            m = vote.find('legislator')
            rows.append([m.get('unaccented-name') or m.text, m.get('state'),
                         m.get('party'), vote.findtext('vote')])
        question, result = root.findtext('.//vote-question'), root.findtext('.//vote-result')
    else:
        for m in root.findall('.//members/member'):
            rows.append([m.findtext('member_full') or m.findtext('last_name'),
                         m.findtext('state'), m.findtext('party'), m.findtext('vote_cast')])
        question, result = root.findtext('vote_question_text'), root.findtext('vote_result')
    if not rows:
        raise OSError('Missing roll call')
    return dict(rows=rows, question=question, result=result)


def actions(path, c):
    votes = {}
    events = {}
    for offset in range(0, 2500, 250):
        data = congress(path + '/actions', f'&offset={offset}')
        for action in data['actions']:
            date, note = action['actionDate'], action['text']
            events[date,note] = dict(date=date, text=note, tag=action.get('type',''),
                                      recorded=bool(action.get('recordedVotes')))
            for v in action.get('recordedVotes', []):
                ch = v['chamber']
                if ch not in ('House', 'Senate'):
                    continue
                s, r = int(v['sessionNumber']), int(v['rollNumber'])
                votes[ch,s,r] = dict(chamber=ch, session=s, roll=r, date=action['actionDate'],
                                     text=action['text'], url=source(ch,c,s,r))
        if not data.get('pagination', {}).get('next'):
            break
    else:
        raise RuntimeError('Too many actions to display. See Congress.gov for the full record.')
    timeline = sorted(events.values(), key=lambda e:e['date'], reverse=True)
    return timeline, sorted(votes.values(), key=lambda v:(v['date'], v['roll']), reverse=True)


def bill(c, kind, number):
    path = f'bill/{c}/{kind}/{number}'
    info = congress(path)['bill']
    with ThreadPoolExecutor(2) as pool:
        pending = pool.submit(actions, path, c)
        try:
            items = congress(path + '/summaries')['summaries']
            summary = max(items, key=lambda x:(x.get('actionDate') or '',x.get('updateDate') or ''), default={})
        except (OSError, KeyError, ValueError, RuntimeError):
            summary = {'text':'Summary temporarily unavailable.'}
        timeline, votes = pending.result()
    return dict(**overview(info), timeline=timeline, title=info['title'], latest=info.get('latestAction'), topic=(info.get('policyArea') or {}).get('name'),
                url=f'https://www.congress.gov/bill/{ordinal(c)}-congress/{TYPES[kind]}/{number}',
                summary=html.unescape(re.sub('<[^>]*>', ' ', summary.get('text') or '')).strip(),
                summaryDate=summary.get('actionDate'), votes=votes)


# Voteview assigns a rollnumber across an entire Congress. The official
# clerk_rollnumber restarts each session and is only used for source links.
CAST = {'1':'Yea', '2':'Paired Yea', '3':'Announced Yea', '4':'Announced Nay',
        '5':'Paired Nay', '6':'Nay', '7':'Present', '8':'Present'}


@lru_cache(maxsize=12)
def dataset(prefix, category, window):
    ext = 'json' if category == 'rollcalls' else 'csv'
    url = f'https://voteview.com/static/data/out/{category}/{prefix}_{category}.{ext}'
    try:
        raw = fetch(url)
        if raw.startswith(b'\x1f\x8b'):
            raw = gzip.decompress(raw)
        if ext == 'json':
            rows = json.loads(raw)
            if isinstance(rows,dict):
                rows = rows.get('rollcalls') or rows.get('data') or list(rows.values())
            if not rows or not isinstance(rows[0],dict) or 'rollnumber' not in rows[0]:
                raise ValueError
            return rows
        reader = csv.DictReader(io.StringIO(raw.decode('utf-8-sig')))
        if not reader.fieldnames or 'icpsr' not in reader.fieldnames:
            raise ValueError
        if category == 'members':
            return [(r['bioguide_id'], r['icpsr']) for r in reader]
        # Compact the large House matrix before caching it.
        positions = {}
        for r in reader:
            if r['cast_code'] in CAST:
                positions.setdefault(r['icpsr'], {})[int(r['rollnumber'])] = CAST[r['cast_code']]
        return positions
    except (OSError, KeyError, ValueError, TypeError) as exc:
        raise RuntimeError(f'Voteview {category} unavailable for {prefix}.') from exc


def ordinal(c):
    suffix = 'th' if 11 <= c % 100 <= 13 else {1:'st',2:'nd',3:'rd'}.get(c % 10,'th')
    return f'{c}{suffix}'


def history(member, c, chamber):
    prefix = chamber[0] + str(c)
    window = int(time.time() // 1800)
    with ThreadPoolExecutor(3) as pool:
        members, calls, casts = pool.map(lambda name: dataset(prefix, name, window),
                                         ['members','rollcalls','votes'])
    ids = [i for bio,i in members if bio == member]
    if not ids:
        raise RuntimeError(f'No Voteview member match for {prefix}.')
    positions = {n:v for i in ids for n,v in casts.get(i, {}).items()}
    bills = {}
    for row in calls:
        position = positions.get(int(row['rollnumber']))
        number = re.sub(r'[^A-Z0-9]', '', str(row.get('bill_number') or '').upper())
        match = re.fullmatch(r'(HR|S|[HS](?:J|CON)?RES)([0-9]+)', number)
        if not match or not position:
            continue
        kind, num = match.groups()
        item = bills.setdefault(number, dict(c=c, number=number, chamber=chamber, votes=[],
            url=f'https://www.congress.gov/bill/{ordinal(c)}-congress/{TYPES[kind.lower()]}/{int(num)}',
            topic='', title=''))
        topic = row.get('crs_policy_area')
        if topic:
            item['topic'] = str(topic[0] if isinstance(topic,list) else topic)
        question = row.get('vote_question') or row.get('question') or ''
        title = row.get('vote_desc') or row.get('dtl_desc') or ''
        if not item['title'] or re.search(r'passage|and pass', question, re.I):
            item['title'] = title
        link = ''
        if c >= (101 if chamber == 'Senate' else 102) and row.get('session') and row.get('clerk_rollnumber'):
            link = source(chamber,c,int(row['session']),int(row['clerk_rollnumber']))
        item['votes'].append(dict(date=row.get('date'), question=question, text=title,
                                  position=position, url=link))
    if positions and not bills:
        raise RuntimeError(f'No linked legislation found for {prefix}.')
    return list(bills.values())


def profile(member_id):
    data = congress('member/' + member_id)['member']
    terms = data['terms']
    if isinstance(terms, dict):
        terms = terms['item']
    terms = sorted(terms, key=lambda t: int(t['congress']))
    parties = data.get('partyHistory') or []
    current = terms[-1]
    website = data.get('officialWebsiteUrl') or ''
    image = (data.get('depiction') or {}).get('imageUrl') or ''
    return dict(id=member_id, name=data['directOrderName'], last=data['lastName'],
                party=parties[-1].get('partyName') if parties else None,
                state=current['stateCode'], chamber=current['chamber'],
                district=current.get('district', data.get('district')),
                birth=data.get('birthYear'), office=(data.get('addressInformation') or {}).get('phoneNumber'),
                website=website if website.startswith('https://') else '',
                image=image if image.startswith('https://www.congress.gov/') else '',
                terms=[{k:t.get(k) for k in ('congress','chamber','stateCode','district','startYear','endYear')}
                       for t in terms])


# Match the outcome, not a reference to an earlier step inside the action.
MILESTONES = [
    (r'became (?:public|private) law|signed by (?:the )?president', 'Became law'),
    (r'vetoed by (?:the )?president|pocket vetoed', 'Vetoed'),
    (r'presented to (?:the )?president', 'Sent to president'),
    (r'failed (?:of )?passage|failed to pass|on passage .*? failed|on motion to suspend the rules and pass .*? failed', 'Passage failed'),
    (r'passed (?:the )?house\b|on passage passed|on motion to suspend the rules and pass .*? agreed to', 'Passed House'),
    (r'passed (?:the )?senate\b', 'Passed Senate'),
    (r'(?:resolution )?agreed to in (?:the )?(?:house|senate)|on agreeing to the resolution .*?agreed to', 'Resolution agreed to'),
    (r'passed/agreed to in (?:house|senate)', 'Chamber approval'),
    (r'house agreed to .{0,60}amendment|senate agreed to .{0,60}amendment|(?:house|senate) concurred in', 'Chamber agreement'),
    (r'ordered to be reported|committee on .+?\. reported|reported (?:to |by |from )', 'Committee action'),
]


def recent():
    # API lists are ordered by record update. Re-sort by actual action date.
    current = current_congress()
    with ThreadPoolExecutor(2) as pool:
        pages = list(pool.map(lambda offset: congress(f'bill/{current}', f'&offset={offset}'), [0, 250]))
    items = {}
    for page in pages:
        for b in page.get('bills', []):
            action = b.get('latestAction') or {}
            date, text = action.get('actionDate'), action.get('text')
            c, kind, number = b.get('congress',current), str(b.get('type') or b.get('billType','')).lower(), str(b.get('number') or b.get('billNumber',''))
            if kind not in TYPES or not number.isdigit():
                path = urlsplit(b.get('url','')).path.rstrip('/').split('/')
                if len(path) >= 2:
                    kind, number = path[-2].lower(), path[-1]
            if not (date and text and kind in TYPES and number.isdigit() and str(c).isdigit() and 117 <= int(c) <= 120):
                continue
            stage = next((label for pattern,label in MILESTONES if re.match(pattern,text.strip(),re.I)), '')
            key = (int(c),kind,number)
            if key not in items or date > items[key]['date']:
                items[key] = dict(c=int(c),kind=kind,number=number,title=b.get('title') or 'Untitled measure',
                                  date=date,text=text,stage=stage)
    return sorted(items.values(), key=lambda item:(item['date'], bool(item['stage'])), reverse=True)



def current_congress():
    now = datetime.now(timezone.utc)
    year = now.year - int(now < datetime(now.year,1,3,17,tzinfo=timezone.utc))
    return (year - 1789) // 2 + 1


def browse(c, kind, page):
    if not 117 <= c <= current_congress() or kind not in ('hr', 's') or not 0 <= page <= 100:
        raise ValueError
    result = congress(f'bill/{c}/{kind}', f'&offset={page*250}')
    items = []
    for b in result['bills']:
        latest = b.get('latestAction') or {}
        if not latest.get('actionDate') or not str(b.get('number','')).isdigit():
            continue
        items.append(dict(number=str(b['number']), title=b.get('title') or '',
                          date=latest['actionDate'], action=latest.get('text') or ''))
    return dict(items=items, more=bool(result.get('pagination',{}).get('next')),
                current=current_congress(), today=datetime.now(timezone.utc).date().isoformat())


def overview(info):
    sponsors = info.get('sponsors') or []
    return dict(introduced=info.get('introducedDate'), sponsorParty=sponsors[0].get('party') if sponsors else None,
                sponsor=sponsors[0].get('fullName') if sponsors else '',
                cosponsors=(info.get('cosponsors') or {}).get('count'),
                laws=[str(x.get('number','')) for x in info.get('laws') or []],
                estimates=[{'title':e.get('title') or 'Cost estimate','date':e.get('pubDate'),'url':e['url']}
                    for e in info.get('cboCostEstimates') or [] if re.match(r'https://(?:www\.)?cbo\.gov/',e.get('url') or '')],
                current=current_congress())


def collection(path, key, max_pages=6):
    rows = []
    for page in range(max_pages):
        data = congress(path, f'&offset={page*250}')
        rows.extend(data[key])
        if not data.get('pagination',{}).get('next'):
            return rows
    raise RuntimeError('This collection is too large for this view. See the complete record on Congress.gov.')


def support(path):
    rows = collection(path+'/cosponsors','cosponsors')
    parties = {}
    for r in rows:
        if r.get('sponsorshipWithdrawnDate'):
            continue
        p = r.get('party') or 'Unknown'
        parties[p] = parties.get(p,0)+1
    return parties


def references(path):
    def part(pair):
        endpoint, key = pair
        try:
            rows = collection(path+'/'+endpoint,key)
            if key=='committees':
                return [r['name'] for r in rows]
            if key=='relatedBills':
                return [dict(c=b['congress'],kind=b['type'].lower(),number=b['number'],title=b.get('title'),
                             links=[rel.get('type','') for rel in b.get('relationshipDetails') or []])
                        for b in rows if b.get('type','').lower() in TYPES]
            return [dict(number=a['number'],kind=a['type'],note=a.get('purpose') or a.get('description'),
                         action=(a.get('latestAction') or {}).get('text'))
                    for a in rows]
        except (OSError, KeyError, TypeError, ValueError, RuntimeError):
            return None
    keys = [('committees','committees'),('relatedbills','relatedBills'),('amendments','amendments')]
    with ThreadPoolExecutor(3) as pool:
        return dict(zip(['committees','related','amendments'],pool.map(part,keys)))


def versions(path):
    result = []
    for v in collection(path+'/text', 'textVersions'):
        formats = v.get('formats') or []
        links = [f['url'] for f in formats if re.match(r'https://(www\.)?(congress|govinfo)\.gov/',f.get('url',''))]
        match = re.search(r'BILLS-\d+[a-z]+\d+([a-z]{1,10})\.', ' '.join(links), re.I)
        result.append(dict(label=v.get('type') or 'Text', date=(v.get('date') or '')[:10],
                           code=match.group(1).lower() if match else '', url=links[0] if links else ''))
    return result


def document(c, kind, number, code):
    if not re.fullmatch('[a-z]{1,10}',code):
        raise ValueError
    package = f'BILLS-{c}{kind}{number}{code}'
    url = f'https://www.govinfo.gov/content/pkg/{package}/html/{package}.htm'
    raw = fetch(url).decode('utf-8','replace')
    pre = re.search(r'<pre\b[^>]*>(.*?)</pre>',raw,re.I|re.S)
    if not pre:
        raise RuntimeError('Text unavailable here. Open the original document instead.')
    body = html.unescape(re.sub(r'<[^>]*>', '', pre.group(1))).strip()
    if not body or len(json.dumps(body)) > 3800000:
        raise RuntimeError('Open the original document to read this version in full.')
    return dict(body=body,url=url)



@lru_cache(maxsize=2)
def current_directory(window):
    def names(offset):
        return congress(f'member/congress/{current_congress()}', f'&currentMember=true&offset={offset}')

    rows = {}
    def merge(page):
        for m in page['members']:
            rows[m['bioguideId']] = dict(id=m['bioguideId'], name=m['name'], state=m.get('state',''))

    # Updates with identical timestamps can move across page boundaries.
    # Only fetch overlapping pages when the first pass missed distinct IDs.
    with ThreadPoolExecutor(max_workers=3) as pool:
        pages = list(pool.map(names, (0, 250, 500)))
        for page in pages:
            merge(page)
        expected = max(int(page.get('pagination',{}).get('count') or 0) for page in pages)
        if len(rows) < expected or len(rows) < sum(len(page['members']) for page in pages):
            for page in pool.map(names, (125, 375)):
                merge(page)
    return list(rows.values())


def lookup(q):
    if q.get('directory') == '1':
        return current_directory(int(time.time()//900))
    if 'browse' in q:
        return browse(int(q['c']), q['kind'], int(q['browse']))
    if q.get('recent') in ('1','current'):
        return recent()
    if re.fullmatch('[A-Z][0-9]{6}', q.get('member','')):
        if 'history' in q:
            c = int(q['history'])
            if 93 <= c <= 120 and q.get('chamber') in ('Senate','House'):
                return history(q['member'], c, q['chamber'])
            raise ValueError
        return profile(q['member'])
    if re.fullmatch('[A-Z]{2}', q.get('state','')):
        members = congress("member/" + q["state"], "&currentMember=true")["members"]
        return [dict(name=m['name'], party=m['partyName'], district=m.get('district'),
                     chamber=m['terms']['item'][-1]['chamber'], id=m['bioguideId'])
                for m in members]
    c = int(q['c'])
    if not 93 <= c <= 120:
        raise ValueError
    if q.get('chamber') in ('House','Senate'):
        s, r = int(q['session']), int(q['roll'])
        if s in (1,2) and 1 <= r <= 9999:
            return record(q['chamber'], c, s, r)
    elif q.get('kind') in TYPES and 1 <= int(q['number']) <= 99999:
        kind, number = q['kind'], int(q['number'])
        path = f'bill/{c}/{kind}/{number}'
        view = q.get('view')
        if view == 'versions':
            return versions(path)
        if view == 'text':
            return document(c,kind,number,q['code'])
        if view == 'review':
            info = congress(path)['bill']
            timeline,votes = actions(path,c)
            return dict(**overview(info),timeline=timeline,votes=votes)
        if view == 'support':
            return support(path)
        if view == 'references':
            return references(path)
        return bill(c,kind,number)
    raise ValueError


class handler(BaseHTTPRequestHandler):
    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        params = {k:v[0] for k,v in parse_qs(urlsplit(self.path).query).items()}
        if 'page' in params:
            from seo import response
            status, mime, content = response(params['page'], lookup)
            data = content.encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type',mime+'; charset=utf-8')
            self.send_header('Content-Length',str(len(data)))
            self.send_header('Cache-Control','public, max-age=0, s-maxage=900, stale-while-revalidate=3600' if status==200 else 'no-store')
            if status==503:
                self.send_header('Retry-After','120')
            self.end_headers()
            if self.command!='HEAD':
                self.wfile.write(data)
            return
        status = 200
        try:
            result = lookup(params)
        except HTTPError as exc:
            status = 502
            result = {'error':{404:'No matching record. Check the Congress and number.',
                               429:'Request limit reached. Try again later.',
                               403:'The source denied access. Use the official record link.'
                               }.get(exc.code,'Government data service unavailable. Try again.')}
        except RuntimeError as exc:
            status, result = 503, {'error':str(exc)}
        except (ValueError, KeyError):
            status, result = 400, {'error':'Check the search details. No usable record was returned.'}
        except Exception:
            status, result = 502, {'error':'Could not load this record. Try again or use the official link.'}
        self.send_response(status)
        self.send_header('X-Robots-Tag','noindex')
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','public, max-age=60, s-maxage=900' if status==200 else 'no-store')
        self.end_headers()
        if self.command!='HEAD':
            self.wfile.write(json.dumps(result).encode())
