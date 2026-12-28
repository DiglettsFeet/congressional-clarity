import unittest
from unittest.mock import patch
from api import records

class Tests(unittest.TestCase):
    def test_urls(self):
        self.assertEqual(records.source('House',119,1,9),'https://clerk.house.gov/evs/2025/roll009.xml')
        self.assertTrue(records.source('Senate',117,2,70).endswith('vote1172/vote_117_2_00070.xml'))

    def test_validation(self):
        with self.assertRaises(ValueError):
            records.lookup(dict(c='119',kind='../',number='2'))

    @patch.object(records,'fetch')
    def test_members(self, fetch):
        fetch.return_value=b'<rollcall><recorded-vote><legislator state="GA" party="D">Example</legislator><vote>Yea</vote></recorded-vote></rollcall>'
        self.assertEqual(records.record('House',119,1,1)['rows'],[['Example','GA','D','Yea']])
        fetch.return_value=b'<roll_call_vote><members><member><last_name>Test</last_name><state>GA</state><party>R</party><vote_cast>Nay</vote_cast></member></members></roll_call_vote>'
        self.assertEqual(records.record('Senate',118,2,1)['rows'],[['Test','GA','R','Nay']])

    @patch.object(records,'congress')
    def test_bill(self, api):
        def respond(path,query=''):
            if path.endswith('/actions'):
                action=dict(text='On passage',actionDate='2025-01-21',recordedVotes=[
                    dict(chamber='House',sessionNumber=1,rollNumber=9)])
                return dict(actions=[action],pagination=dict(next='next') if query=='&offset=0' else {})
            if path.endswith('/summaries'):
                return dict(summaries=[dict(text='<p>A &amp; B</p>')])
            return dict(bill=dict(title='Test bill'))
        api.side_effect=respond
        result=records.bill(119,'s',5)
        self.assertEqual(result['summary'],'A & B')
        self.assertEqual(len(result['votes']),1)
        self.assertEqual(api.call_count,4)

    @patch.dict('os.environ', {'CONGRESS_API_KEY': '  "sample-key"  '})
    @patch.object(records, 'fetch')
    def test_georgia(self, fetch):
        fetch.return_value = b'{"members":[{"name":"Sample","bioguideId":"A000000","partyName":"Independent","terms":{"item":[{"chamber":"Senate"}]}}]}'
        self.assertEqual(records.lookup({'state':'GA'})[0]['chamber'], 'Senate')
        fetch.assert_called_once_with('https://api.congress.gov/v3/member/GA?format=json&limit=250&currentMember=true',
                                      {'X-Api-Key':'sample-key','Accept':'application/json'})

    @patch.dict('os.environ', {'CONGRESS_API_KEY':'sample-key'})
    @patch.object(records, 'fetch')
    def test_missing_header(self, fetch):
        fetch.side_effect = [self.denial(b'{"error":{"code":"API_KEY_MISSING"}}'), b'{"members":[]}']
        self.assertEqual(records.lookup({'state':'GA'}), [])
        self.assertTrue(fetch.call_args.args[0].endswith('&api_key=sample-key'))

    @staticmethod
    def denial(body):
        from io import BytesIO
        from urllib.error import HTTPError
        return HTTPError('https://example.org',403,'Forbidden',{},BytesIO(body))

    @patch.dict('os.environ', {'CONGRESS_API_KEY':'sample-key'})
    @patch.object(records, 'fetch')
    def test_denials(self, fetch):
        for body, expected in [(b'{"error":{"code":"API_KEY_INVALID","message":"sample-key"}}','invalid'),
                               (b'{"error":{"code":"API_KEY_UNVERIFIED"}}','registration email'),
                               (b'<html>sample-key</html>', 'No specific key error')]:
            fetch.side_effect = self.denial(body)
            with self.assertRaisesRegex(RuntimeError,expected) as error:
                records.lookup({'state':'GA'})
            self.assertNotIn('sample-key',str(error.exception))
        self.assertEqual(fetch.call_count,3)

    @patch.object(records,'dataset')
    def test_member_history(self, data):
        calls = [dict(rollnumber=n, bill_number='H.R. 82', session=2, clerk_rollnumber=450+n,
                      vote_question=q, vote_desc='Social Security',crs_policy_area='Social Welfare')
                 for n,q in enumerate(['Motion','On Passage','Amendment'],1)]
        fixtures = dict(members=[('A000001','9'), ('A000002','8')], rollcalls=calls,
                        votes={'9':{1:'Nay',2:'Yea'}, '8':{3:'Yea'}})
        data.side_effect=lambda prefix,category,window:fixtures[category]
        results = records.lookup(dict(member='A000001',history='118',chamber='House'))
        self.assertEqual(len(results),1)
        self.assertEqual(results[0]['number'],'HR82')
        self.assertEqual([v['position'] for v in results[0]['votes']],['Nay','Yea'])
        self.assertTrue(results[0]['votes'][1]['url'].endswith('/2024/roll452.xml'))
        with self.assertRaises(RuntimeError):
            records.history('A000003',118,'House')

    @patch.object(records,'congress')
    def test_profile(self,api):
        api.return_value={'member':dict(directOrderName='Test Member',lastName='Member',
            terms=[dict(congress=119,stateCode='GA',chamber='Senate',startYear=2025)],
            officialWebsiteUrl='javascript:alert(1)')}
        result=records.lookup({'member':'M000001'})
        self.assertEqual(result['state'],'GA')
        self.assertEqual(result['website'],'')

    @patch.object(records,'congress')
    def test_recent(self, api):
        def row(number,date,text):
            return dict(congress=119,type='HR',number=str(number),title='Example',
                        latestAction=dict(actionDate=date,text=text))
        first=row(2,'2026-12-10','Passed Senate without amendment.')
        api.side_effect=lambda path,q: dict(bills=([first,row(1,'2026-12-08','Referred to committee.')]
            if q=='&offset=0' else [first,row(3,'2026-12-12','Became Public Law No: 119-1.'),{}]))
        results=records.lookup({'recent':'1'})
        self.assertEqual([r['number'] for r in results],['3','2','1'])
        self.assertEqual([r['stage'] for r in results],['Became law','Passed Senate',''])

if __name__=='__main__':
    unittest.main()
