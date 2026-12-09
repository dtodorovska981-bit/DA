# Broker finder

Builds an Excel list of Quebec mortgage brokers from the public "find a broker"
directories of the brokerage networks, and marks the ones in Greater Montreal.

## Run it

```bash
pip install requests beautifulsoup4 lxml openpyxl
```

```bash
python3 find_brokers.py
```

The result is `brokers_greater_montreal.xlsx` in this folder. The first run
takes about 15 minutes because the bot waits between requests. Pages are saved
in `cache/`, so later runs are fast. To collect fresh data:

```bash
python3 find_brokers.py --refresh
```

## What it does

1. Reads each network's public broker directory (Multi-Prêts, Planiprêt,
   Mortgage Architects, Dominion Lending Centres, Centum).
2. Repeats the search in passes. Place names found in one pass become search
   terms for the next, and failed pages are retried. It stops when a pass finds
   no new broker.
3. Removes duplicates, works out the zone from the postal code, and writes the
   Excel file.

## The Excel file

| Sheet | Contents |
| --- | --- |
| Summary | Counts by network and zone, and the limits of the data |
| Core prospects | Montreal-area brokers who list alternative lending, bad credit or similar specialties |
| Greater Montreal | Every broker located in Montreal, Laval, the South Shore, the North Shore or Vaudreuil |
| Serves Montreal | Brokers located elsewhere who list Montreal-area regions |
| All Quebec | Everyone found |

Every row has the page the contact came from and the date, which is the record
to keep for CASL.

## Limits

- The bot identifies itself honestly, obeys `robots.txt` and does not get
  around sites that refuse it. That leaves out Hypotheca and the AMF site.
- Independent brokerages with their own websites and LinkedIn are not covered.
- Dominion Lending Centres and Centum do not publish emails.
- Emails are not verified. Run the list through a verification tool before
  sending.
