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

## Bill reader, lessons and transparency

Open /bill/118/hr/82 for an example, /learn for the searchable lessons and simulations, or /legislation for the explorer. Bill, committee, cosponsor, amendment, version and related-measure records come from Congress.gov. Official text is fetched on demand from GovInfo using a validated BILLS package identifier. No additional API credential is required.

Quick reads select sentences and simplify common phrases. The 118th Congress H.R. 82 guide is written specifically for that bill. The reader flags candidate sections and funding language using keywords. It cannot compute net costs, identify intent or reconcile payments with enacted funding. A linked CBO estimate may cover another version.

The explorer loads 250 bills per batch. Stalled and expired candidates use the latest action. Review checks up to ten candidates for cosponsors and recorded votes and may require several API requests per bill. Non-recorded procedures can still have occurred. For cross-Congress comparisons, title matching ignores years and punctuation and the text tool compares normalized paragraphs. Neither proves legislative ancestry. Versions without a date are omitted from vote timing calculations. Very large text responses use original source links.

Run the tests with Python and Node.js.

```sh
python -m unittest
node test_explain.js
node test_reader.js
```

## Search visibility

Submit https://congressionalclarity.org/sitemap.xml in the verified Google Search Console property. Its child maps cover the public sections, lessons, delegations, current members, two historical examples and the most recently updated measures. The maps use the production .org domain on every deployment. The homepage is static. Vercel rewrites other public routes to the Python handler which renders HTML and shares loaded records with the browser. JSON endpoints carry a noindex header.

The data declarations at the start of public/routes.js and public/learn.js are JSON literals shared with seo.py. Preserve JSON syntax there. Run python -m unittest, node test_routes.js, node test_reader.js and node test_explain.js before deploying.
