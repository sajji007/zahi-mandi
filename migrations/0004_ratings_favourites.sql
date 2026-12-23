-- Star ratings after an agreed deal, and saved listings.
CREATE TABLE reviews (deal_id INTEGER NOT NULL REFERENCES deals(id), by_id INTEGER NOT NULL, about_id INTEGER NOT NULL, stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5), created_at INTEGER NOT NULL, PRIMARY KEY (deal_id, by_id));
CREATE INDEX reviews_about ON reviews(about_id);
CREATE TABLE favs (user_id INTEGER NOT NULL, listing_id INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, listing_id));
