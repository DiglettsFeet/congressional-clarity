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

if __name__=='__main__':
    unittest.main()
