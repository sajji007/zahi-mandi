# Play Store par dalna (site live hone ke baad)

1. Signing key secrets mein dalein: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`. Key ki copy laptop par bhi rakhein.
2. Actions > Android app > Run workflow, site ka address likhein. `.aab` file utar lein.
3. Play Console mein nayi app: naam Zahi Mandi, package `pk.zahi.mandi`, `.aab` upload.
4. Play Console > App integrity se "App signing key" ka SHA-256 copy karein. GitHub > Settings > Variables mein `ANDROID_SHA256` ke naam se dalein aur Deploy dobara chalayein. Is ke baghair app ke upar browser ki patti nazar aati hai.
5. Play Console ke sawalon ke jawab:
   - Privacy policy: `https://<site>/privacy`
   - Account delete link: `https://<site>/delete-account`
   - Data: naam, phone number, shehar, tasveerein, paigham. Bechi nahi jatin, account delete karne par hat jati hain.
   - Login wali jaanch ke liye ek test account ka number aur password dein.
6. Naye personal account par pehle 14 din ka closed test hota hai (12 testers), phir production.
