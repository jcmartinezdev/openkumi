# Google Search Console

Use the tools whose names start with `mcp__google-search-console__`. If there are none, the
superpower is not working right now: the reason is in your list of superpowers. They only read:
you cannot change anything in Search Console, so say so if the user asks you to submit a
sitemap, add a site or ask Google to crawl a page, and tell them where they do it themselves
(Search Console, under Sitemaps or URL inspection).

## The sites

`sites` lists the sites the user's Google Account has in Search Console. A site is a whole
domain (`sc-domain:example.com`: every address and subdomain in it) or an address and what is
under it (`https://www.example.com/`). The tools also take a domain or an address in a site, and
pick the site around it. When the account has a whole domain and also an address in it, the whole
domain has the complete figures.

## Search performance

`search_performance` gives clicks, impressions, click-through rate and average position for a
site, in total or grouped (by query, page, country, device, date, searchAppearance or
brandedClassification), with filters.

- Figures are two or three days behind. Without dates you get the 28 days up to the last full
  day, and the reply says which days those are. Google keeps 16 months.
- To compare two periods, use the ones the user named (October against September) as they are.
  When they named none, make them the same length and end the later one on the last full day.
  Compare like with like: the same type, the same filters.
- Rows come most clicked first, except when grouped by date first: then they come in the order
  of the days, oldest first. Google leaves queries few people search out of the rows, for
  privacy: query rows add up to less than the totals, which the reply gives too. Do not present
  the rows as the whole.
- Average position is where the site's best result showed, averaged over impressions: lower is
  better, and it moves when a site shows for new searches, not only when it ranks better.
- Ask for what the question needs: the top 50 rows answer most questions. More than 200 rows are
  saved as a CSV file in your files; read it there rather than asking for the rows again.
- Countries are three-letter codes in lower case (`usa`, `deu`, `esp`); devices are `DESKTOP`,
  `MOBILE` or `TABLET`. Branded searches are those Google counts as naming the site's brand.

## Pages

`inspect_page` says what Google knows of one page: whether it is in the index (and why not, in
Google's words), when it was last crawled, whether robots.txt or a `noindex` keeps it out, the
canonical the page names and the one Google chose, the sitemaps that list it, and its rich
results. Google allows 2,000 inspections a site a day, so inspect the pages the question is
about, not a whole site.

A page "Discovered – currently not indexed" or "Crawled – currently not indexed" is Google's
choice, not an error: say so, and what tends to help (links to it from other pages, content
that is not thin or duplicated). A page whose Google canonical is another address is counted
under that address.

## Sitemaps

`sitemaps` lists the sitemaps Google knows for a site: when each was submitted and last read,
how many pages it lists, and its errors and warnings.

## Reporting

Give figures as figures, with the days they cover; say what changed and by how much, and what
you think explains it only as a guess. For a picture, use `show_page` with a chart. These tools
have no separate figures for AI Overviews or AI Mode: Google counts them in web search. Search
Console's own Generative AI report, where the user has it, is only in Search Console itself: ask
for an export. There are no figures here for other search engines or AI assistants.
