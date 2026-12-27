INSERT INTO macro_sources(id,name,url) VALUES('treasury','U.S. Department of the Treasury','https://home.treasury.gov/resource-center/data-chart-center/interest-rates'),('fed','Federal Reserve','https://www.federalreserve.gov/'),('bea','Bureau of Economic Analysis','https://www.bea.gov/');
ALTER TABLE macro_events ADD COLUMN source_link TEXT;
ALTER TABLE macro_news_items ADD COLUMN source_link TEXT;
