# Free Live Cross-Device Chat Setup (Firebase Spark Plan — $0/month)

Your Cabello-Piel Clinic Chat app is wired to use **Google Firebase Cloud Firestore** on the **free Spark plan** (no credit card required) for instant, live chatting across all devices (Doctor, Clinic Staff, Clinic Pharmacy, and Patients).

## 1. Create a Free Firebase Project (2 minutes)
1. Go to [console.firebase.google.com](https://console.firebase.google.com/) and click **Add project** (keep it on the **Spark / Free** plan).
2. In the left menu, click **Build → Firestore Database → Create database**.
   - Choose a region near India (e.g., `asia-south1 (Mumbai)`).
   - Start in **Production mode**, then paste the rules from `firestore.rules` into the **Rules** tab and click **Publish**.
3. Go to **Project Settings (⚙) → General → Your apps → Web (`</>`)**, register the app, and copy the 6 config values:
   - `apiKey` → `VITE_FIREBASE_API_KEY`
   - `authDomain` → `VITE_FIREBASE_AUTH_DOMAIN`
   - `projectId` → `VITE_FIREBASE_PROJECT_ID`
   - `storageBucket` → `VITE_FIREBASE_STORAGE_BUCKET`
   - `messagingSenderId` → `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `appId` → `VITE_FIREBASE_APP_ID`

## 2. Add Keys to GitHub Actions (for `https://adi251990.github.io/cabello-piel-app/`)
1. Open your GitHub repository → **Settings → Secrets and variables → Actions → New repository secret**.
2. Add the 6 `VITE_FIREBASE_*` secrets above.
3. Re-run the **CI/CD — Build & Deploy to GitHub Pages** workflow (or push a commit to `main`).

## 3. Add Keys Locally (optional, for `npm run dev`)
Copy `.env.example` to `.env` and paste your 6 `VITE_FIREBASE_*` values.

## Free Spark Plan Limits
- **Firestore Storage:** 1 GiB free
- **Document Reads:** 50,000 / day free
- **Document Writes:** 20,000 / day free
- Skin/hair photos, voice notes, and PDF lab reports are automatically chunked into Firestore documents so **Firebase Cloud Storage billing is not required**.  
