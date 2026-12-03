Drop CSV exports of accelerator portfolio pages here (Techstars, Antler, Entrepreneur First, 500 Global).
These accelerators have no public API, so copy the last two cohorts from their public portfolio pages into a CSV
with this header (one file per accelerator is easiest):

name,website,accelerator,cohort,country,description

Country = ISO-2 code (US, GB, DE ...). Files are read on every run by the `accelerators` source for ICP2.
Y Combinator is fetched automatically from its public directory and does not need a CSV.
