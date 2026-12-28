"""Stateless Congressional Clarity API. Only fixed government endpoints are reachable."""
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
    with urlopen(request, timeout=9) as response:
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
    for offset in range(0, 2500, 250):
        data = congress(path + '/actions', f'&offset={offset}')
        for action in data['actions']:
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
    return sorted(votes.values(), key=lambda v:(v['date'], v['roll']), reverse=True)


def bill(c, kind, number):
    path = f'bill/{c}/{kind}/{number}'
    info = congress(path)['bill']
    with ThreadPoolExecutor(2) as pool:
        pending = pool.submit(actions, path, c)
        try:
            items = congress(path + '/summaries')['summaries']
            summary = max(items, key=lambda x:x.get('updateDate',''), default={})
        except (OSError, KeyError, ValueError, RuntimeError):
            summary = {'text':'Summary temporarily unavailable.'}
        votes = pending.result()
    return dict(title=info['title'], topic=(info.get('policyArea') or {}).get('name'),
                url=f'https://www.congress.gov/bill/{c}th-congress/{TYPES[kind]}/{number}',
                summary=html.unescape(re.sub('<[^>]*>', ' ', summary.get('text') or '')).strip(),
                summaryDate=summary.get('actionDate'), votes=votes)


def lookup(q):
    if re.fullmatch('[A-Z]{2}', q.get('state','')):
        members = congress("member/" + q["state"], "&currentMember=true")["members"]
        return [dict(name=m['name'], party=m['partyName'], district=m.get('district'),
                     chamber=m['terms']['item'][-1]['chamber'], id=m['bioguideId'])
                for m in members]
    c = int(q['c'])
    if not 117 <= c <= 120:
        raise ValueError
    if q.get('chamber') in ('House','Senate'):
        s, r = int(q['session']), int(q['roll'])
        if s in (1,2) and 1 <= r <= 9999:
            return record(q['chamber'], c, s, r)
    elif q.get('kind') in TYPES and 1 <= int(q['number']) <= 99999:
        return bill(c, q['kind'], int(q['number']))
    raise ValueError


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        status = 200
        try:
            result = lookup({k:v[0] for k,v in parse_qs(urlsplit(self.path).query).items()})
        except HTTPError as exc:
            status = 502
            result = {'error':{404:'No matching record. Check the Congress and number.',
                               429:'Request limit reached. Try again later.',
                               403:'The chamber denied access to the roll call. Open the official XML link.'
                               }.get(exc.code,'Government data service unavailable. Try again.')}
        except RuntimeError as exc:
            status, result = 503, {'error':str(exc)}
        except (ValueError, KeyError):
            status, result = 400, {'error':'Check the search details. No usable record was returned.'}
        except Exception:
            status, result = 502, {'error':'Could not load this record. Try again or use the official link.'}
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','public, max-age=60, s-maxage=900' if status==200 else 'no-store')
        self.end_headers()
        self.wfile.write(json.dumps(result).encode())
