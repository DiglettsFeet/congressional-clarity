# Congressional Clarity

Search by Congress and bill number. Open a recorded vote to see the question, result and member positions, then filter by state or name. The separate Members tab links current delegations to their official biographies.

## Deploy on Vercel

1. At https://vercel.com/new import DiglettsFeet/congressional-clarity. Keep the repository root and choose Other as the framework. Use public as the output directory. No frontend build command is needed.
2. In Environment Variables add **CONGRESS_API_KEY** with your Congress.gov API key as its value for Production. Get a key at https://api.congress.gov/sign-up/ if needed. Keep it out of GitHub, the browser and screenshots.
3. Deploy. For an existing project, use Settings → Environment Variables and redeploy after saving.
4. Search for the Social Security Fairness Act by number (118th Congress, H.R. 82). Check a House vote and a Senate vote against the official links, filter by GA, then check Members → GA.

GitHub Pages alone cannot run the Python function. The public API uses your quota. Configure request limits at the host before promoting the site, and monitor API usage.

## Local setup on Windows

From the project folder in PowerShell with Python 3.12 installed, run the following. The key prompt is hidden.

```powershell
py -m unittest
py -c "import getpass, os, runpy; os.environ['CONGRESS_API_KEY']=getpass.getpass('Congress.gov key: '); runpy.run_path('serve.py', run_name='__main__')"
```

Visit http://127.0.0.1:8000 and press Ctrl+C in the terminal to stop. If the environment variable is already set, simply run `py serve.py`.

## Data coverage

The Python standard library handler in api/records.py requests Congress.gov bill details, summaries and action pages, then pulls the selected roll call from the House Clerk or Senate. Successful responses allow 15 minutes of shared caching. There is no database or scheduled sync. The homepage sorts the latest actions from two pages of 250 updated measures by action date. Major actions are identified from the action wording. This is a sample of recent activity, not a full event log.

Recorded votes include procedural votes and amendments. Read the question and action text before treating a vote as final passage. Member names reflect the source at vote time. Profiles load published UCLA Voteview records on demand for each term, keyed by Bioguide ID and chamber. Votes are grouped by Congress and measure, excluding absences and votes with no associated bill or resolution. Issue filters combine CRS tags with keywords on motion descriptions and may miss or misclassify legislation. The main bill form starts with the 117th Congress. The 120th option is for 2027–28. Senate XML may be inaccessible from some hosts. The official link remains available if retrieval fails.
