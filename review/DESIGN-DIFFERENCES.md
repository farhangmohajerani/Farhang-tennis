# Design vs app: every difference, to review before going live

This list covers everything in the app that is not exactly like the
21GRAM Tennis App Design, and everything still to do before going live.
It is updated at the end of every step. Before going live, it is sent to
Farhang to review, and changes are made where he asks.

Status: **open** = waiting for a decision, **agreed** = Farhang said keep it
this way, **to do** = must be done before going live.

Last updated: step 2 (family screens, settings, your profile).

---

## Across the whole app

| # | Difference | Why | Status |
|---|---|---|---|
| A1 | Big screens (tablet, computer) show the phone layout, centred. | Agreed for the MVP. | agreed |
| A2 | **Help** opens a placeholder. | Waiting to hear what it should open (email, WhatsApp or a help page). | agreed for now |
| A3 | **Turkish** is shown greyed out as "Coming soon". | No Turkish text yet. | agreed for now |
| A4 | Pages not rebuilt yet (home, drills, plan, matches, progress, coach pages) still have the old dark top bar and old menu. | They are rebuilt in steps 3 and 4. | to do |
| A5 | In the screenshots used for checking, notifications show as blocked. That is the test browser, not the app. | – | info |

## Step 1: sign-up and sign-in

| # | Difference | Why | Status |
|---|---|---|---|
| 1.1 | The "Confirm your email" and 6-digit code screens are not used. | Email sign-up works without confirmation, as asked. | agreed |
| 1.2 | No "Terms of service" link on sign-up. | There is no Terms document yet. | open |
| 1.3 | No "Open email app" button on "Check your email". | A web page can't open the inbox, only a new email. | open |
| 1.4 | "Forgot password" emails come from Supabase's default sender. | Agreed for now; a 21gramparis sender can be set up later. | agreed for now |
| 1.5 | Family code check shows first names only ("Code found: Deniz", "Invite from Reza"). | Privacy, as asked. | agreed |

## Step 2: family, invite, settings, your profile

| # | Difference | Why | Status |
|---|---|---|---|
| 2.1 | **Removing a child:** the design says only you stop seeing the child and other parents keep them. The app removes the child for the whole family (nothing is deleted; the coach keeps the records). | Changing it means a database change. | open |
| 2.2 | **Making another parent admin** only happens on "Choose a new admin first", before deleting your account. The old "Make admin" button on a parent's page is gone. | That is how the design does it. | open |
| 2.3 | **Settings has a Privacy group** with "Coaches can find us by name" and "Allow AI match analysis". These are not in the design. | Kept so those features don't disappear. | open |
| 2.4 | **Your profile:** the email can't be edited ("To change your email, contact us"). | Changing an email needs a confirmation email. | open |
| 2.5 | **"Coming soon"** for Your plan, Payment method, Billing history, Terms of service, Contact us and Two-step sign-in. | Not built yet; payments would need a payment provider. | open |
| 2.6 | **A child's own login** (Child access screen) is not built. | Needs a new kind of account in the database. | open |
| 2.7 | **Removing a coach** (Remove coach sheet) is not built. | Comes with step 3, the coach screens. | to do |
| 2.8 | **A child's profile rows:** Basics = name and date of birth; Game = height, weight, hand and backhand. The design puts height and weight under Basics. | The rows open the sign-up screens, which ask in this order. | open |
| 2.9 | **Editing a child section:** the button says "Save changes" (the design shows "Continue"). | You save and go back, rather than go on. | open |
| 2.10 | **Invite landing:** "Invite from Aylin", first name only (the design shows "Aylin Kaya"). | Same privacy rule as 1.5. | open |
| 2.11 | **Invite message** shows the real link, which is long (the design shows "[invite link]"). | The link has to work. | open |
| 2.12 | **Notifications:** only family and coach events that the app records are shown. The design's "Your invite for Reza expired · Send a new one" is not sent yet. | The app does not record expiry as an event yet. | open |
| 2.13 | **Push notifications switch** is greyed out, with a short note, where the phone or browser can't show notifications (for example an iPhone before the app is added to the Home Screen). | Not in the design; needed so people know why. | open |
| 2.14 | **Settings shows "Delete my account"** as a red link and confirms by typing a word. The design has no delete confirmation screen. | App Store rule: deletion must be possible in the app, and safe. | open |

## Step 3: coach screens (next)

| # | Difference | Why | Status |
|---|---|---|---|
| 3.1 | Six extra screens were added to the design for review (row "20 · Step 3 additions"): child's coach with goal, more sessions asked, coach declines a request, coach requests for more sessions, stop coaching, coach invite link no longer works. | They go in the app only after approval. | open |
| 3.2 | "Invite by email" for coaches: shown as designed but marked "Coming soon". | The app can't send email yet without a new service, which may cost money. | open |

---

## Before going live (to do)

1. Run the database files on the real Supabase project, in this order, **only with Farhang's OK**:
   `family.sql`, `coaching.sql`, `onboarding.sql`, `test-results.sql`, `family-2.sql`
   (with the earlier files first, as listed in `supabase/tests/run.sh`). If `family.sql` is
   ever run again, `family-2.sql` must be run again after it.
2. Unpause the Supabase project "tennis-progress" (it is paused). Free plan; file storage is free up to 1 GB.
   Any paid plan (Pro is about $25 a month) only with Farhang's OK.
3. Decide every **open** item above.
4. Final side-by-side check of every screen against the design, in English and Persian.
5. Send this list to Farhang for a last review.
