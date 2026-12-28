import unittest
from unittest.mock import patch
from api import records as r


class ReaderTests(unittest.TestCase):
    @patch.object(r,'congress')
    def test_versions(self,api):
        api.return_value={'textVersions':[dict(type='Enrolled',date='2024-12-21T00:00:00',
            formats=[{'url':'https://www.congress.gov/118/bills/hr82/BILLS-118hr82enr.htm'}])]}
        self.assertEqual(r.versions('bill/118/hr/82')[0]['code'],'enr')

    @patch.object(r,'fetch')
    def test_read(self,fetch):
        fetch.return_value=b'<html><pre>Title &amp; subtitle\nSEC. 2. Text.</pre></html>'
        q=dict(c='118',kind='hr',number='82',view='text',code='enr')
        self.assertEqual(r.lookup(q)['body'],'Title & subtitle\nSEC. 2. Text.')
        with self.assertRaises(ValueError):
            r.lookup({**q,'code':'../sample'})
        fetch.assert_called_once()

    @patch.object(r,'congress')
    def test_parties(self,api):
        api.return_value={'cosponsors':[{'party':'D'},{'party':'R'},{'party':'D','sponsorshipWithdrawnDate':'2024-01-01'}]}
        self.assertEqual(r.support('bill/118/hr/82'),{'D':1,'R':1})

    @patch.object(r,'congress')
    def test_action_without_roll(self,api):
        row={'actionDate':'2024-10-01','text':'Passed by voice vote.'}
        api.return_value={'actions':[row,row]}
        timeline,votes=r.actions('bill/118/hr/1',118)
        self.assertEqual(votes,[])
        self.assertEqual(len(timeline),1)
        self.assertFalse(timeline[0]['recorded'])

    @patch.object(r,'congress')
    def test_browse(self,api):
        api.return_value={'bills':[dict(number=82,title='Example',latestAction={'actionDate':'2025-01-05','text':'Became Public Law.'})]}
        self.assertEqual(r.browse(118,'hr',1)['items'][0]['number'],'82')
        api.assert_called_once_with('bill/118/hr','&offset=250')
        with self.assertRaises(ValueError):
            r.browse(118,'other',0)

