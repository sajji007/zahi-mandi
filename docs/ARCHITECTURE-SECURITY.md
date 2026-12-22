# Architecture

Phone/PC browser -> Cloudflare Worker (`src/worker.js`) -> `/api/*` = `src/api.js` -> D1 database. Baqi sab raaste `public/` ki files.
Koi bahar ki library server mein nahi. Wohi `api.js` Cloudflare, Node tests aur browser wale test version mein chalti hai.

# Security

- Ijazat har raaste par server check karta hai (`public`, `user`, `admin`, `super`). Regional Admin sirf apne zile tak.
- Admin ke liye 2-step code; ek code ek hi bar chalta hai. 5 ghalat password par 15 minute lock.
- Session ka token database mein sirf hash ki shakal mein. Account band karte hi sare sessions khatam.
- Mobile number sirf login shuda logon ko. Paigham sirf do logon ke darmiyan.
- Tasveer JPG/PNG/WebP, andar ka data dekh kar; 1 MB se kam. SQL mein user ka likha kabhi seedha nahi jata; screen par har cheez escape hoti hai; CSP header.
- Har admin kaam `audit` mein. Backup file mein password aur 2-step ka raaz nahi hota.
- Rozana safai: purane sessions, bekaar tasveerein. D1 free plan 7 din pehle tak ki halat wapas la sakta hai.
