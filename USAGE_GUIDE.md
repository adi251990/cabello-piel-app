# Cabello-Piel Hair, Skin & Laser Clinic — Chat App Usage Guide

**Clinic Website:** [www.drprashantinnarkar.com](https://www.drprashantinnarkar.com)  
**Theme:** Clinic Green (`#0e6232`) & Purple (`#6b214f`)

This guide explains how each role—**Patients**, **Doctor**, **Clinic Staff**, and **Clinic Pharmacy**—uses the Cabello-Piel Clinic Chat web application.

---

## 1. Login & Authentication (Mobile Number + PIN)

The app uses a WhatsApp/JioChat-style 10-digit mobile number and 4–6 digit PIN login:

| Role | Default Mobile (Local Mode) | Default PIN | Registration |
| :--- | :--- | :--- | :--- |
| **Doctor** | `9999999999` | `1234` | Pre-configured admin |
| **Clinic Staff** | `8888888888` | `1234` | Added by Doctor in Admin → Team |
| **Clinic Pharmacy** | `7777777777` | `1234` | Added by Doctor in Admin → Team |
| **Patient** | Any new 10-digit number | Any 4–6 digit PIN | Self-registers with full name on first login |

- **Per-Tab Sessions:** Sessions are stored in `sessionStorage`, allowing you to open two browser tabs side-by-side (e.g., Doctor in Tab 1, Patient in Tab 2) for live testing.

---

## 2. Communication Matrix

| Conversation Pair | Participants | Access Level |
| :--- | :--- | :--- |
| **Patient ↔ Doctor** | Patient & Doctor | Read & Reply |
| **Patient ↔ Clinic Staff** | Patient & Staff | Read & Reply (Doctor: View-only) |
| **Patient ↔ Clinic Pharmacy** | Patient & Pharmacy | Read & Reply (Doctor: View-only) |
| **Doctor ↔ Clinic Staff** | Doctor & Staff | Read & Reply |
| **Doctor ↔ Clinic Pharmacy** | Doctor & Pharmacy | Read & Reply |
| **Clinic Staff ↔ Clinic Pharmacy** | Staff & Pharmacy | Read & Reply (Doctor: View-only) |

> **Doctor Supervisory Rule:** Only the Doctor login can view **all** clinic conversations. On conversations between other parties (Patient–Staff, Patient–Pharmacy, Staff–Pharmacy), the Doctor sees a **View-only** banner and cannot reply directly into those threads.

---

## 3. How Each Entity Uses the App

### A. Patients
1. **Register / Log In:** Enter your 10-digit mobile number and choose a 4–6 digit PIN. On first login, enter your full name to register.
2. **Choose Who to Message:** Use the sidebar or filter pills (**All**, **Doctor**, **Clinic Staff**, **Pharmacy**) to open a chat.
3. **Send Skin & Hair Photos:**
   - Tap **Skin / Hair Photo** (or the paperclip icon / drag-and-drop an image into the chat).
   - Images are automatically resized (up to 1400px JPEG) and previewed in a staging bar so you can add a note before sending.
   - Tap any sent photo in the chat to open a full-screen lightbox view.
4. **Send & Download Lab Test Reports (PDF):**
   - Tap **Lab Report (PDF)** (or the paperclip icon) to attach a PDF up to **8 MB**.
   - Any recipient (Doctor, Patient, Clinic Staff, or Clinic Pharmacy) can click the PDF filename to view it in a new tab or tap the green **Download** button to save the `.pdf` file directly to their device.
5. **Schedule an Appointment by Message:**
   - Tap **Schedule Appointment** above the message box.
   - Select **Consultation Type** (Hair Consultation, Skin Consultation, Laser Treatment, Follow-up Visit, or Lab Report Review), **Preferred Date**, **Preferred Time Slot**, and optional notes.
   - Tap **Send Appointment Request** to post a structured booking message into the chat.
6. **Check Clinic Updates & Account:**
   - View **Status** banners at the top of the sidebar and expand **Clinic information** for timings/notices.
   - Tap **Account** in the top bar to update your display name or change your PIN.

---

### B. Doctor (`Dr. Prashant Innarkar`)
1. **Monitor & Reply Across the Clinic:**
   - Use sidebar filters (**All Chats**, **Patients**, **Clinic Team**) and the search bar to locate any patient or staff thread.
   - Reply directly to Patients, Clinic Staff, and Clinic Pharmacy.
   - Inspect third-party threads (Patient–Staff, Patient–Pharmacy, Staff–Pharmacy) in **View-only supervisory mode**.
2. **Admin Panel (`⚙ Admin`):**
   - **Share:** Generate and download a QR code image (`clinic-chat-qr.png`) or copy the clinic chat link for patients and staff.
   - **Status:** Broadcast a banner announcement to **Everyone**, **Patients**, **Clinic staff**, or **Pharmacy** (or clear it anytime).
   - **Info:** Edit the **Clinic information** section (timings, branch details, contact numbers, notices).
   - **Theme:** Switch between preset Green/Purple palettes or pick custom colors and save for all users.
   - **Team:** Add or edit Clinic Staff and Pharmacists by 10-digit mobile number, remove team access, or reset a forgotten PIN for any user.
   - **Backup:** Export all messages and offline media metadata as JSON backup or download a **CSV** transcript of all clinic messages.
   - **Account:** Update display name or Doctor PIN.

---

### C. Clinic Staff
1. **Manage Patient & Team Requests:**
   - View and reply to **Patient ↔ Clinic Staff**, **Doctor ↔ Clinic Staff**, and **Clinic Staff ↔ Clinic Pharmacy** conversations.
   - Review incoming patient appointment requests and confirm slots via reply.
   - Receive patient PDF lab reports or photos and coordinate follow-ups with the Doctor and Pharmacy.
2. **Account:** Tap **Account** to update your display name or PIN.

---

### D. Clinic Pharmacy
1. **Handle Prescriptions & Stock Inquiries:**
   - View and reply to **Patient ↔ Clinic Pharmacy**, **Doctor ↔ Clinic Pharmacy**, and **Clinic Staff ↔ Clinic Pharmacy** conversations.
   - Confirm medicine availability, share dosage/pickup instructions, and coordinate counter handoffs with Clinic Staff.
2. **Account:** Tap **Account** to update your display name or PIN.

---

## 4. Built-in Efficiency & Offline Features
- **Unread Badges & Notifications:** Unread message counts appear on each chat row; click the **Bell** icon in the sidebar header to mute/unmute chimes and browser notifications.
- **Message Pagination:** Chats load the latest **30 messages** first; tap **Load older messages** at the top of the chat to fetch earlier history.
- **Doctor Chat Archive:** Doctors can archive direct patient chats from the sidebar and restore them from **Archived**. Archiving only hides the thread from the Doctor’s normal list; it does not delete messages or affect the patient’s view. A new patient message restores the thread to the normal list.
- **IndexedDB Media Cache:** Skin/hair photos and PDF lab reports are cached as binary `Blob`s in IndexedDB (`cpchat_media_idb`) rather than `localStorage` for reliable offline/local performance.
- **Emoji, Reactions, Replies & Delete:** Insert emojis in the composer, react to messages, reply with quoted context, and soft-delete messages. Users can delete their own messages; Doctor can delete any message. When using the optional Apps Script backend, its handler must also implement `reactMessage` and `deleteMessage`, and persist message IDs, replies, reactions, and deletion markers.

---

## 5. Running & Deploying the App
- **Local Development (Vite):**
  ```bash
  npm install
  npm run dev
  ```
- **Docker Desktop:**
  ```bash
  docker compose up -d --build
  ```
  Access at `http://localhost:3000`.
- **GitHub Pages CI/CD:** Pushes to `main` automatically build and deploy `dist/` via `.github/workflows/ci-cd.yml`.
- **Google Apps Script / Drive Backend (Optional):** Set `VITE_API_URL` in `.env` (or GitHub Actions Secrets) to your Apps Script Web App `/exec` URL to switch from browser-local storage to centralized Google Drive & Google Sheets storage.
