-- An index or commodity instrument has no currency base: the market data feed
-- reports US500 and UKOIL as their own base, which CHAR(3) refused, so the seed
-- failed on any fresh database. quoteCurrency stays CHAR(3) - money is
-- denominated in it.
ALTER TABLE "Instrument" ALTER COLUMN "baseCurrency" SET DATA TYPE VARCHAR(12);
