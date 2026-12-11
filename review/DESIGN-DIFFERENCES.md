# Design vs app: every difference, to review before going live

This list covers everything in the app that is not exactly like the
21GRAM Tennis App Design, and everything still to do before going live.
It is updated at the end of every step. Before going live, it is sent to
Farhang to review, and changes are made where he asks.

Status: **open** = waiting for a decision, **agreed** = Farhang said keep it
this way, **to do** = must be done before going live.

Last updated: step 6a (run or log a session)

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
| 2.7 | **Removing a coach** (Remove coach sheet). | Built in step 3. | done |
| 2.8 | **A child's profile rows:** Basics = name and date of birth; Game = height, weight, hand and backhand. The design puts height and weight under Basics. | The rows open the sign-up screens, which ask in this order. | open |
| 2.9 | **Editing a child section:** the button says "Save changes" (the design shows "Continue"). | You save and go back, rather than go on. | open |
| 2.10 | **Invite landing:** "Invite from Aylin", first name only (the design shows "Aylin Kaya"). | Same privacy rule as 1.5. | open |
| 2.11 | **Invite message** shows the real link, which is long (the design shows "[invite link]"). | The link has to work. | open |
| 2.12 | **Notifications:** only family and coach events that the app records are shown. The design's "Your invite for Reza expired · Send a new one" is not sent yet. | The app does not record expiry as an event yet. | open |
| 2.13 | **Push notifications switch** is greyed out, with a short note, where the phone or browser can't show notifications (for example an iPhone before the app is added to the Home Screen). | Not in the design; needed so people know why. | open |
| 2.14 | **Settings shows "Delete my account"** as a red link and confirms by typing a word. The design has no delete confirmation screen. | App Store rule: deletion must be possible in the app, and safe. | open |

## Step 3: coach screens

| # | Difference | Why | Status |
|---|---|---|---|
| 3.1 | Six extra screens, added to the design (row "20 · Step 3 additions"): child's coach with goal, more sessions asked, coach declines a request, coach requests for more sessions, stop coaching, coach invite link no longer works. | Approved by Farhang: they go in the app. | agreed |
| 3.2 | No "Invite by email" for coaches in the MVP. Coaches share the invite by QR code, or copy the link and send it any way they like (text, WhatsApp, email). The email box in the design is left out. | Farhang's decision for the MVP. | agreed |
| 3.3 | **"Report a problem with a session"** (ReportProblem screen) is not built, and the link is hidden. | Farhang's decision: not part of the MVP. | agreed |
| 3.4 | **"Tell Deniz"** on "You and Mert are all set" is left out (the app shows the design's version without it). The child-account screens (child asks for a coach, child's coach notice and intro, parent approves a child's request) are not built. | Children have no login yet (see 2.6). | open |
| 3.5 | **The coach's page for one player** (log a session, goal, history, "Stop coaching") is built from the design pieces, but its layout is ours. The design's "Coach planner" screen comes in a later step. | No step-3 design for this page. | open |
| 3.6 | **Extra links the design doesn't show:** "My players (n)" under Requests; "Make a new link" on Invite players (the old link stops working); "Set a goal for these sessions" on a coach's page when there is no goal yet. | Otherwise these things can't be reached. | open |
| 3.7 | **My players, invite link row:** shows "Your invite link · Expires in 14 days", without "Shared 3 days ago" and the "Not used" tag. | One link works for everyone, so "not used" doesn't apply; the app doesn't record when it was shared. | open |
| 3.8 | **Coach profile:** also shows "Experience" (years coaching) under Languages and Coaching, a green tick for verified coaches, and a line such as "Mert is Deniz's coach" when a child already trains with this coach. | Coaches enter years at sign-up; the line stops a second request. | open |
| 3.9 | **Coach invite, signed in:** an adult player taps "Accept invite" on the dark screen and is done; a parent taps it and then chooses the children. If the person is a coach, the page says the invite is for players and parents. | Matches the design's steps; the coach case isn't in the design. | open |
| 3.10 | **Bottom bar on a child's coach page** highlights "Sessions" (as the design does). Coach screens highlight "Players". | Same as the design. | agreed |
| 3.11 | **New database file `coaching-2.sql`:** the coach card now carries Languages and Coaching (whom they coach), so the profile and invite page can show them. Nothing else changes. | Coaches already choose these at sign-up. | to do (with the others) |
| 3.12 | **Home screens** with the coach card (ParentHomeNext, ParentHomePending, HomeCoach). | Done in step 4. | done |
| 3.13 | **One card per coach.** "Your coaches" shows one card for each coach, with a row for each child (plan or request) and its status. A pending request is also one card: coach, what you asked for, the note, sent and expires dates ("Cancel request" is centred under it). Once a child has an active plan with a coach, that child's old declined or expired requests to the same coach are hidden; cancelled ones are never listed. | Farhang's request: several requests to different coaches stay tidy. | agreed |
| 3.14 | **Coach invite, signed out:** "Accept invite" goes straight to creating an account ("Who is this for?"), then the invite opens. "Not now" is the second button. The line under the buttons is "Already have an account? **Sign in**" (instead of "New here? You'll create an account first."). | Farhang's request: no extra step or popup. | agreed |

---

## Step 4: home screens and the app's bars

| # | Difference | Why | Status |
|---|---|---|---|
| 4.1 | **Start time and court on each session.** Coaches set them in the planner (two new, optional fields); home shows them, as the design does. | Farhang's decision. Saved with the plan, so no database change. | agreed |
| 4.2 | **Parent home is HomeParent with the coach parts of ParentHomeNext and ParentHomePending.** One tab per child (no tabs with one child); "Next session" shows, in order: a planned session, else the agreement with the coach ("Mon 14 Dec · Ela with Mert · 60 min", sessions used), else the request waiting, else "No coach yet · Find a coach". The "Your children" list of ParentHomeNext is not shown: the tabs do the same job. | The two ParentHome screens say they are placeholders; HomeParent is the full home. | open |
| 4.3 | **Things the design shows that the app doesn't have yet:** the child asking for a new coach (child logins come later, see 2.6); the coach's note on a match is the match's notes, without "– Mert"; "Add your note to Deniz's match" on the coach's home. | No child logins; matches have one notes field. | open |
| 4.4 | **Progress tiles** show up to 4 drill areas with a first test (baseline), with stars for how well the drills went (execution) and better / same / below the first test. They appear once there is a first test. | How the app measures progress. | open |
| 4.5 | **A coach with no players** sees "No players yet" and one lime **"+ Add your player"**. It asks "Does your player have an account?": **Yes** opens find by name (send a request); **No, not yet** opens the design's Invite players page (make the link, then QR code, Share link, Copy link). The older cards are gone from home, including "Add a player without an account". Connection requests from coaches (the older way to connect) still show under "Needs your attention" in the older look. | Farhang's decision. The design has no empty coach home. | agreed |
| 4.6 | **Top bar:** the avatar opens Settings; the bell opens notifications (parents) or requests (coaches; the dot shows new requests). A player with their own login has no bell (no notifications for them yet). The old top bar's role picker, language button, "Players" / "My coaches" buttons and the footer (storage, sign out, build number) are gone: Settings has language, sign out and delete account. | As in the design. | agreed |
| 4.7 | **Bottom bar for coaches is Today, Players, Drills, Matches** (as designed). Each player's page (Players → Deniz) has **"Plan sessions"** (shows the next planned session) and **"See progress"**, which open the planner and progress for that player; Players stays lit in the bottom bar there. The planner also opens from "This week" on Today. Coaches find players by name from **Players → Find a player by name**. | Farhang's decision: the coach works on one player at a time. The design has no coach progress page. | agreed |
| 4.8 | **Child or player tabs** under the top bar on Sessions, Progress and Matches when there are two or more. Sessions and Drills keep their current look (Matches, Planner and Progress are done: 4.10, step 5). | Their designs come in a later step. | to do |
| 4.9 | The week strip starts on Monday (also in Persian). | As in the design. | open |
| 4.10 | **Matches & tournaments is one page with underline tabs** (Matches 3 · Tournaments 2), where the design has two pages (MatchHistory, NewTournaments). The one action is a full-width **lime** "+ Start a match" / "+ Add a tournament" (navy in the design), so it doesn't look like the navy child/player pills. Title "Matches & tournaments"; the child's name above it only when there are no child tabs. | Farhang's request: the old pill tabs competed with the button and the player pills. | agreed |
| 4.11 | **Matches tab:** live match in green with the score and "Continue charting" / "Follow live"; the design's All / Tournaments / Practice filter only when a child has both kinds; W / L list as designed; the app keeps "Match statistics" and the record under the list. | Statistics are an existing feature the design doesn't show. | open |
| 4.12 | **Tournaments tab:** "Coming up" and "Past" as designed. The design's Entered / Planning labels aren't in the app (it doesn't record entry); it shows On now / In n days, wins and losses, goals met and the round reached. The design's note "Parents and coaches can add tournaments" isn't shown: in the app only coaches add them today. | The app has no entry status, and parents can't add tournaments yet. | open |
| 4.13 | **Needs your attention (parent home)** now shows: a coach changed a request (new coach or more sessions), a coach said no or didn't answer in the last 7 days (only while the child has no coach and no newer request), all agreed sessions used ("Ask Mert for more"), and connection requests. Family notices (a parent joined, a child added, and so on) stay behind the bell. | Farhang asked that anything needing a parent shows on home. | open |
| 4.14 | **"Set a goal for Deniz"** shows only while no goal is set. Before the first session it says "Helps Mert plan the first session"; once sessions have started, "Helps Mert plan the next sessions". | Farhang's feedback. | agreed |
| 4.15 | **Progress on home** with no first test yet: a dashed card "Your progress shows here after your first test with a coach" (a player, or a child who has a coach). | So the section doesn't silently disappear. | open |

---

## Step 5: the coach's planner, planning a session, progress

| # | What's different | Why | Status |
|---|---|---|---|
| 5.1 | **Planner (CoachPlanner)** is for one player and opens from that player's page (Players → Deniz → Plan sessions). As designed: used / left and the goal, logged sessions folded ("Session 1 logged · Show"), one row per session, and "No date yet" rows up to the number of sessions agreed with the family. The app adds: a **"Tournament"** tag and "Clashes with U14 Ankara Open" when a session falls on a tournament, with a yellow card **"Move around tournaments"** that moves those sessions to the first free day after the tournament (later sessions move too, so the order stays); a **"Not logged"** tag on a past session nobody logged; a **"Skipped"** tag; and **"+ Add a session"** when there's no agreed number or all are planned. | Things the app already knows that help the coach. Farhang asked to keep the tournament rescheduling. | agreed |
| 5.2 | **Older planner features not in the design are gone from the online app:** making 10 sessions in one go (start date and weekdays), plan name and priority, moving whole sessions up and down (the date now decides the order), the session type and status lists, the coach's note field, and the tournaments box on the planner. Tournaments are added on the Matches page; rescheduling around them stays (5.1). | Not in the design. | open |
| 5.3 | **Plan session (PlanSession)** as designed: date, time, court, focus, drills with minutes and "Why (parents see this)", "+ Add a drill", "Save session". Differences: the **⋮⋮ handle opens Up / Down / Remove** (instead of dragging, so it works for everyone); **"+ Add a drill" opens a search sheet** (instead of the drill library page); a **"Test session (baseline)"** tick box (on for a player's very first session); **"Run or log this session"** once the date has come; **"Remove this session"** in red, centred under "Save session" (tap twice). A date is needed to save. | Dragging is hard on small phones and with screen readers; the test box keeps progress measured from the right session. | open |
| 5.4 | **One player at a time:** the planner has no player switch and opens from the player's page. On Today, "This week · n sessions" opens Players; tapping a day with one session opens that session's plan, a day with several opens Players. | Farhang's decision. | agreed |
| 5.5 | **Progress (ProgressFamily)** for parents and players as designed: "Deniz · since 1 Dec", "By area" with stars and ↑ Better / → Same / ↓ Lower / New, and "Practice to match" per drill ("88% in practice, 63% in matches… about 3 times out of 4"). Before a first test, or before a drill is measured in a match, a short line says when it will show. | | open |
| 5.6 | **Coach progress** is the same page with a back button to the player and two extras: **"By drill"** (first test → now, per drill) and **"All the numbers"**, which opens the older detailed page (charts, tables) in the older look. | The design has no coach progress page; coaches need the detail. | open |
| 5.7 | The demo (no accounts) keeps the older planner and progress pages. | Only the online app follows the design. | open |

## Step 6: pages the design has no screen for

These pages are restyled with the design's pieces (type, buttons, cards, bars). There is nothing to
match exactly, so every choice here is open for Farhang's review.

| # | What the app does | Why | Status |
|---|---|---|---|
| 6.1 | **Run or log a session (coach)** is a full screen like Plan session: "Deniz Kaya · Session 2 of 8", "Session 2", the date, time and court, a status tag (Planned / Today / Held / Didn’t happen), "Edit the plan", then one card per drill. A drill opens to: "When to count it" (from the drill) with "See the drill"; **Where**: Test / Practice / Match; the four counts with + and −; "How the misses went" (folded); notes only coaches see; **This round** with the three numbers and stars; "Save this result"; the saved results with Remove (tap twice). Then "Note for the family" and **Finish session**. | Built from the PlanSession and CoachPlanner pieces. | open |
| 6.2 | **The four counts have plain names**, each with a short line under it: **Chances** (the ball allowed the shot), **Tried** (went for it), **Right choice** (tried at the right moment), **Made it** (right choice, and it worked). The three numbers are **Goes for it**, **Right choice** and **Makes it**. The old page said Eligible opportunities, Attempts, Correct decisions, Successful executions, and Attempt / Decision / Execution accuracy. Test is the old "Baseline". | Shorter on a phone, and the same words a parent would use. Easy to change back to the method's terms. | open |
| 6.3 | **"Finish session" asks how it went: Held / Didn’t come / Cancelled.** It marks the planned session done and also counts it against the sessions agreed with the family (Cancelled is recorded but not counted), so the coach no longer logs it twice. When all agreed sessions are used, it is marked done but not counted, with a line saying so. "Reopen the session" puts it back to planned, but it stays counted. The older "Log a session" box on the player's page is still there for sessions that were not in the plan. | Before, the session page and the player page each had their own "log", and neither knew about the other. | open |
| 6.4 | **The note for the family** is saved with "Save note" and also goes with the session when it is finished (what the family sees in the session history). | | open |
| 6.5 | The old page's session switcher (a list of every session at the top) is gone: the coach opens a session from Today or the planner. | One session at a time, like the planner. | open |

## Fixes found while testing

| # | What | Status |
|---|---|---|
| F.1 | The short messages at the bottom of the screen ("Session saved", "Logged", "Copied"…) never showed on the full screens (family, coach, settings, planner). They show everywhere now. | done |
| F.2 | Those messages sat on top of the Save button and the Remove link, and the same message could stack twice. They now sit just above whatever is pinned to the bottom (the Save footer, the bottom bar), and a repeated message replaces the old one. | done |

## Before going live (to do)

1. Run the database files on the real Supabase project, in this order, **only with Farhang's OK**:
   `family.sql`, `coaching.sql`, `onboarding.sql`, `test-results.sql`, `family-2.sql`, `coaching-2.sql`
   (with the earlier files first, as listed in `supabase/tests/run.sh`). If `family.sql` is
   ever run again, `family-2.sql` must be run again after it.
2. Unpause the Supabase project "tennis-progress" (it is paused). Free plan; file storage is free up to 1 GB.
   Any paid plan (Pro is about $25 a month) only with Farhang's OK.
3. Decide every **open** item above.
4. Final side-by-side check of every screen against the design, in English and Persian.
5. Send this list to Farhang for a last review.
6. Rewrite the two oldest browser tests, `e2e/supabase.mjs` (connecting by username) and
   `e2e/live-sync.mjs` (live score on two phones). They still use the sign-up form replaced in
   step 1, so they stopped running then; the newer tests cover sign-up, family, coaches and home.
