import json
import re
import unittest
from xml.etree import ElementTree as ET
from unittest.mock import Mock, patch
from api import records
import seo


class SearchPages(unittest.TestCase):
    def check_page(self,path,lookup=None):
        status,mime,doc=seo.response(path,lookup)
        self.assertEqual((status,mime),(200,'text/html'),path)
        self.assertEqual(doc.count('rel="canonical"'),1)
        self.assertIn(f'rel="canonical" href="{seo.BASE+path}"',doc)
        self.assertIn('<meta name="description"',doc)
        graph=json.loads(re.search(r'application/ld\+json">(.*?)</script>',doc)[1])
        self.assertEqual(graph['@graph'][1]['url'],seo.BASE+path)
        return doc

    def test_static_and_lessons(self):
        for path in ['/members','/legislation','/learn','/about','/learn/filibuster']:
            self.check_page(path)
        for key,(title,answer) in seo.topics().items():
            self.assertIn(seo.escape(answer),self.check_page('/learn/'+key))
        self.assertEqual(len(seo.topics()),40)
        self.assertIn('href="/members/georgia"',self.check_page('/members'))

    def test_profiles(self):
        m=dict(name='Test, Sample',id='T000001',party='Example',state='GA',district=1,chamber='House')
        doc=self.check_page('/members/georgia',lambda q:[m])
        self.assertIn('href="/members/sample-test"',doc)
        result=dict(m,name='Sample Test',terms=[dict(chamber='House',stateCode='GA',congress=119)])
        doc=self.check_page('/members/sample-test',lambda q:[m] if 'directory' in q else result)
        self.assertIn('Sample Test',doc)
        self.assertIn('"@type":"Person"',doc)

    def test_safe_preloaded_bill(self):
        payload=dict(title='Fish & Water',summary='A </script><img src=x> test',votes=[],url='https://www.congress.gov')
        doc=self.check_page('/bill/118/hr/82',lambda q:payload)
        self.assertIn('Fish &amp; Water',doc)
        self.assertNotIn('<img src=x>',doc)
        self.assertEqual(json.loads(re.search(r'id="preloaded">(.*?)</script>',doc)[1])['data'],payload)

    def test_sitemaps(self):
        def lookup(q):
            if 'directory' in q:
                return [dict(name='Doe, Jane',id='D000001'),dict(name='Doe, Jane',id='D000002')]
            return [dict(c=119,kind='s',number='1')]
        for path in ['/sitemap.xml']+seo.MAPS:
            status,mime,xml=seo.response(path,lookup)
            self.assertEqual((status,mime),(200,'application/xml'))
            urls=[tag.text for tag in ET.fromstring(xml).iterfind('.//{*}loc')]
            self.assertTrue(urls)
            self.assertEqual(len(urls),len(set(urls)))
            self.assertTrue(all(u.startswith(seo.BASE+'/') and '#' not in u for u in urls))
            if path==seo.MAPS[0]:
                self.assertEqual(len(urls),101)
            if path==seo.MAPS[1]:
                self.assertIn(seo.BASE+'/members/d000002',urls)

    def test_directory_deduplicates_and_recovers_boundary_gaps(self):
        def page(path, query):
            offset = int(query.split('offset=')[1])
            ids = {0:[1,2],250:[2,4],500:[],125:[2,3],375:[4]}[offset]
            return dict(pagination=dict(count=4),members=[dict(name='Member',bioguideId=str(i)) for i in ids])
        with patch.object(records,'congress',side_effect=page):
            rows = records.current_directory.__wrapped__(0)
        self.assertEqual({m['id'] for m in rows},{'1','2','3','4'})

    def test_errors(self):
        for path in ['/learn/nonexistent','/members/not-a-member','/bill/999/hr/12','/bill/119/bad/12']:
            self.assertEqual(seo.response(path,lambda q:[])[0],404)
        status,_,doc=seo.response('/members/georgia',Mock(side_effect=RuntimeError('private')))
        self.assertEqual(status,503)
        self.assertNotIn('private',doc)
