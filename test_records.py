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

if __name__=='__main__':
    unittest.main()
