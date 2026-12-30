# RFP Manager

All-in-one live production tool: assets, fixtures and results, rundowns, productions, crew and costing,
live scoring to each sport's federation rules, CasparCG graphics, advertising, and commentary and rundown monitors. One program, two ways to run it:

```
 Website (free host)                         Production PC (console app)
 MODE=cloud  ── MongoDB Atlas                node server.js ── SQLite file + image folder
 Google sign-in                              CasparCG (AMCP 5250), browser outputs
        ▲                                             │
        └───────── sync + live link (machine key) ────┘
 Scorers, producers, crew on any device      Graphics operator, scorer at the venue
```

- **Production PC**: a console app with its own local database (SQLite, one file) so it keeps working with
  no internet. It drives CasparCG and keeps every image as a real file in a folder you choose per machine.
- **Website**: the same app in cloud mode, storing data in MongoDB. People sign in with Google.
- The two stay in step. Changes go across within a moment while online and catch up after an outage.
  The newest change to a record wins, so score a match from one place (normally the production PC).

## Screenshots

<table>
<tr><td width="50%"><img src="screenshots/01-dashboard.png" alt="Dashboard: today, what is coming up, upcoming productions"><br><sub>Dashboard: today, what is coming up, upcoming productions</sub></td><td width="50%"><img src="screenshots/02-search-everything.png" alt="Search everything (Ctrl+K): every record, grouped by kind"><br><sub>Search everything (Ctrl+K): every record, grouped by kind</sub></td></tr>
<tr><td width="50%"><img src="screenshots/03-productions.png" alt="Productions: filters, sorting, select many to change at once"><br><sub>Productions: filters, sorting, select many to change at once</sub></td><td width="50%"><img src="screenshots/04-production.png" alt="A production: details, crew, kit, music, report and live stream"><br><sub>A production: details, crew, kit, music, report and live stream</sub></td></tr>
<tr><td width="50%"><img src="screenshots/05-calendar.png" alt="Calendar of productions and matches"><br><sub>Calendar of productions and matches</sub></td><td width="50%"><img src="screenshots/06-fixtures.png" alt="Fixtures & results, with rundowns"><br><sub>Fixtures & results, with rundowns</sub></td></tr>
<tr><td width="50%"><img src="screenshots/07-equipment.png" alt="Equipment and the rest of the kit lists"><br><sub>Equipment and the rest of the kit lists</sub></td><td width="50%"><img src="screenshots/08-help.png" alt="Help on every page (the green ?)"><br><sub>Help on every page (the green ?)</sub></td></tr>
<tr><td width="50%"><img src="screenshots/09-graphics-control.png" alt="Graphics control: preview, take, update, out (CasparCG and browser outputs)"><br><sub>Graphics control: preview, take, update, out (CasparCG and browser outputs)</sub></td><td width="50%"><img src="screenshots/10-file-sharing.png" alt="File Sharing (sharing.your-site): send files, folders, tag people"><br><sub>File Sharing (sharing.your-site): send files, folders, tag people</sub></td></tr>
<tr><td width="50%"><img src="screenshots/11-website.png" alt="The public website"><br><sub>The public website</sub></td><td width="50%"><img src="screenshots/12-software.png" alt="Software pages: downloads, screenshots, what is new"><br><sub>Software pages: downloads, screenshots, what is new</sub></td></tr>
<tr><td width="50%"><img src="screenshots/13-software-admin.png" alt="Managing the software: GitHub sync, upload a version, screenshots"><br><sub>Managing the software: GitHub sync, upload a version, screenshots</sub></td></tr>
<tr><td width="50%"><img src="screenshots/14-phone-studio.png" width="48%" alt="The Studio on a phone"> <img src="screenshots/15-phone-sharing.png" width="48%" alt="File Sharing on a phone"><br><sub>On a phone: the Studio and File Sharing</sub></td><td></td></tr>
</table>

## What's new

### 1.65.0

- **One Booking requests page.** The board from 1.63.0 is now simply "Booking requests" in the menu (with the count of waiting requests), with a search box and "+ New booking request"; the separate list is gone (old links open the board).
- **Productions in three tabs: Upcoming, Completed and Cancelled**, each with its count. Upcoming shows the soonest first; Completed and Cancelled the newest first.
- Tests: the advert playout test no longer fails now and then when the computer is busy (it checked the clip's volume a moment too early).

### 1.64.0

The same workflow for live broadcasts:
- **Broadcast board** (Productions): every production as a card in Planning → Crew & kit → Tech check → On air → Delivered. It moves by itself: Planning until the client confirms (or signs the quote), Crew & kit until the crew is confirmed and the kit list is in, Tech check until the day, On air on its day(s), Delivered once completed. Each card lists what is still missing: crew not confirmed, no kit, tech rider not answered by the venue, call sheet not sent, **stream not tested** (it counts as tested once a signal reaches the website), client sign-offs waiting.
- **Client sign-off before the broadcast** (Pre-production → Client sign-off): the graphics look, the running order, sponsor adverts, the stream title and picture … Move one to Review and the client gets an email ("Please approve before the broadcast"); on their client page, under **Before the broadcast: your approval**, they open it and approve or ask for changes – with the same rounds of changes as the videos. A change request sends it back to Preparing.
- **After the broadcast:** the deliverables (Full recording, Highlights, Social clips …) as in 1.63.0. When a production with a live stream is completed, a "Full recording" without a link gets its watch page by itself.
- **Client approvals** on the production: whether it is ready for the day, the sign-offs before and the deliverables after, with the client's answers. **Add the usual** fills either list with the common rows (then Save).
- **Needs you** lists broadcasts in the next 3 days with something missing ("Demo Final in 2 days: 3 things missing …"), and changes a client asked on a sign-off.
- **Teams list:** the team's logo in the first column (the club's when the team has none) – for Tiaan.

### 1.63.0

From a booking request to an approved video, in the Studio and on the client's page (after an agency workflow Ruan sent):
- **Needs you** at the top of the Dashboard: new booking requests, requests waiting for you to accept, quotes not signed after 3 days, late invoices (each with **Send reminder**), changes a client asked for, and deliverables due in the next 2 days or late.
- **Requests board** (Clients & sales): the booking requests as cards in columns – New, With a producer, Accepted, Quote sent, Booked – with the client's steps on each card (form, quote, deposit). Admins drag a card to move it (on a phone: the list on the card).
- **Deliverables** on a production (Post-production → Deliverables): one row per video with its step (Script, Film, Edit, Review, Approved), due date, who and the link to watch it, and how many **rounds of changes** are included (2 when empty). The **Deliverables** board (Productions) shows every production's deliverables in those columns.
- **The client reviews on their client page.** When a deliverable moves to Review the client gets an email ("Your video is ready to review"). On their page they see every video's step, watch it, and press **Approve** or **Ask for changes** (with what to change). A change request sends it back to Edit and uses a round; after the included rounds it is marked as an **extra round, to charge**. The team gets an email either way. The client portal shows "2 to review" next to the production.
- **Reminders:** "Send reminder" on a quote (not signed yet) and an invoice (still owed). In Billing details you can switch on **automatic reminders**: invoices 1, 7 and 14 days after the due date, quotes 3 and 7 days after they were sent. Off until you switch them on.

### 1.62.0

For Tiaan's cricket teams:
- **A cricket player no longer overwrites a rugby player with the same name.** Importing players now only updates an existing player when it is surely them: the Player ID column, already in this team, or the same date of birth. Otherwise the import asks per row – "A new player" or "The same person: Tom Demo · Rugby · born … · Demo Rugby XV" – and a player of another sport is new unless you choose them.
- **The template is an Excel file** (Download the template (Excel)), so every column has its own cell in any Excel (a CSV opened in one column when Windows uses ";"). Uploads may be Excel (.xlsx) or CSV; dates typed in Excel are read too.
- **This team in Excel:** download a team's players with everything filled in (and their Player ID), change what you need, and upload it again: the same players are updated.

### 1.61.1

- **The graphics demo works when you are signed in.** Its preview asked your production PC for the graphics (and showed "The production PC is offline" when the PC was off); it now always takes them from the website.
- CG Motion has its own icon in the website menu.

### 1.61.0

- **CG Motion has its own page on the website: regemarkfp.com/cg-motion** ("CG Motion" in the menu; the CG Motion card under Software opens it too). In the front page's look – a full-width hero with the app's icon, name and tagline – with two buttons:
  - **Download** – the newest release, for the visitor's computer first (Windows, macOS, Linux). It comes from the CG-Motion repository on GitHub, copied to the website every 6 hours as before; all the files and earlier versions are further down.
  - **Open the online app** – CG Motion's web version (cg-motion.vercel.app), shown inside the website at /cg-motion/app, with a link to open it in its own window.
- Under it: the app's video, what it does, screenshots, what's new in the newest version, and **the plans and prices – shown only once the plans are switched on** (Studio → Server → Licences, "Plans switched on"). Until then the page shows no prices.
- The website allows cg-motion.vercel.app to be shown inside its pages (Content-Security-Policy frame-src). /cg-motion is in the sitemap, with its own title and description for search engines.

### 1.60.0

- **Cricket on the graphics demo** (regemarkfp.com/demo). A made-up T20 innings, scored ball by ball through the real cricket engine (Lions 69/2 after 8 overs), goes on as the visitor scores: **Dot, 1, 2, FOUR, SIX and WICKET**. The score bar, the current batters and the bowler follow every ball; the strike changes on odd runs and at the end of the over, a wicket brings in the next batter and puts the dismissal on the score bar's strip, and FOUR, SIX and WICKET play their wipes. The panel shows this over, both batters (on strike marked) and the bowler. Graphics: score bar, current batters, bowler, partnership, this over, batting and bowling card, match intro, squad with pictures and the three wipes.
- **The OGraf logo on the demo page** ("Graphics built on OGraf"), as on the home page.
- Lower thirds: the current batters and two-name lower thirds (umpires …) show their own rows again under the RFP Cricket design.

### 1.59.0

- **The slanted look is now RFP Manager's own look, for every production team and every sport.** The built-in graphics that were still square are now in Ruan's slanted style: every slant at 20°, dark slabs, a white sub-bar, the accent on names, numbers and lines, team colours on slanted slabs, Barlow italic. That covers the lower thirds, the score bug for all the other sports, every full frame (cricket cards and intro, line-ups, match stats, score summary, timeline, leaders), the tables (fixtures, team fixtures, head to head, standings classic), the stat cards, the wipes, the countdown, the advert tag and the field map. With the score bar, status strip, weather, standings and squads that were already slanted, every graphic on the Shortcuts is slanted.
- **Lower thirds in the RFP Cricket package's design, for every sport:** bottom centre, a slanted block in the team's colour, the dark band with the name (first name light italic, SURNAME bold, in the accent) and the white bar under it.
- **The score bug sits bottom centre for every sport except football** (football keeps the top-left corner, cricket's score bar was already at the bottom). It comes up from below and sits just under the lower thirds.
- **In the competition's colours:** the slabs take the competition's first colour and the accent its second (Settings of the competition), like the status strip and the standings already did; RFP's own dark and green when a competition has none.
- Nothing to load: it is built in, on the website and on every production PC. A theme a team loads (RFP Cricket, RFP Athletics, SA20 …) still replaces the graphics it has. The classic score bug stays as it was, as the classic choice.
- How it works: `templates/rfp/lib/rfp-slant.css` (the slanted styles, from the Basic theme of 10 Dec in RFP and competition colours) and `lib/rfp-slant.js` (passes the competition's colours on), loaded after each template's own styles. Every graphic still clears completely on OUT.

### 1.58.0

- **Shortcuts: one layout for every sport, a row per layer.** The strip under Graphics control is now called **Shortcuts** and has three rows: **F1–F10 = lower thirds**, **Shift+F1–F10 = full screens**, **Ctrl+F1–F10 = the scorebar and its bar** (a new lower third replaces the last, the same for full screens, as on CasparCG's layers). Home is on the left and Away on the right of each row, and every sport uses the same keys:
  - F: Home player · Home player stats · Home substitution · Home coach · Away player · Away player stats · Away substitution · Away coach · Match officials · Weather.
  - Shift+F: Home team sheet · Home fixtures & results · Away team sheet · Away fixtures & results · Match ident · Standings · Head to head · Match statistics · and two for the sport (cricket: batting and bowling card; other sports: score summary and timeline; athletics: field standings).
  - Ctrl+F: Scorebar · Scorebar mini · Score confirmation · Match status · Last event · Clock only (cricket: this over) · Your own strip text · the wipes (TRY, GOAL; cricket FOUR, SIX, WICKET).
  - A key whose graphic the sport does not have stays in its place, greyed out.
- **Player keys** (Home / Away player, and their stats): the key shows the team's last scorer (cricket: the batter on strike for the batting side, the bowler for the fielding side), greyed while there is none. Pressing it opens the team list on that player: arrow keys to choose another, **Enter takes it to air**. Cricket player stats are batting stats for the batting side and bowling stats for the fielding side.
- **Changing a key** (right-click, or Change keys) asks whether the change is for **every sport** or only the sport on air.
- **Esc now takes every graphic off air** (it was OUT for the chosen graphic). OUT is now **O**; Enter = TAKE, P = PREVIEW, U = UPDATE as before.
- New graphics for the layout: **Team fixtures & results** (one team's last five and next five matches), **Head to head** (earlier meetings of today's two clubs with the wins and draws) and a **Match intro** for every sport (the cricket intro's full frame).
- Ctrl+F4 closes the tab in Chrome and Edge, so that one key only works in the RFP Manager app.

### 1.57.0

- **Production chat.** A chat for the whole production team, and one for each production: its crew on the call sheet (matched by email) plus the team's Admins and Producers. A match that is not in a production gets its own chat for Admins, Producers and Scorers.
  - **In the Studio**: Chat in the menu (and a chat icon in the Android app) with the number of unread messages. New messages and read receipts show at once, and phones get a notification (Settings → Notifications → "New messages in your production chats"; at most one every 20 seconds per chat, and only if you have not read it yet).
  - **In Graphics control and the scorers**: a CHAT button in the header with the unread count opens the chat on the side, already on the chat of the production on air. Enter sends, Shift+Enter starts a new line.
  - **Read receipts** on your own messages: ✓ sent, grey ✓✓ when it is on everyone's screen, green ✓✓ when everyone has read it. Tap a message (hover the ticks on the live screens) to see who read it and when, and who has not yet.
  - The messages are kept on the website only (never copied to production PCs). A production PC passes its screens' messages on with its website link, as the person signed in on the PC, so the PC must be linked to the website.

### 1.56.1

- **A legend under the weather map** (Graphics control → Weather): the green dot is the venue, the red ring the danger distance and the amber ring the warning distance for lightning (with the distances you set), yellow dots are strikes to the ground, small purple dots strikes inside a cloud, and faded dots older strikes. The last line says what the colours of the chosen weather layer mean (rain, clouds, wind or temperature).

### 1.56.0

- **Live graphics demo on the website** (regemarkfp.com/demo, "Graphics demo" in the menu and "Try the graphics" on the home page). Visitors pick rugby, football, netball or basketball, score with that sport's own buttons (Try +5, Goal, 3 PT …), start the clock and put graphics on air from F-key style buttons: score bug, score and last-event lower thirds, line-up, player name, referee, stats, score summary and the try / goal wipe. They play in a 16:9 preview over a pitch, using our real templates (the same files CasparCG plays), and scoring plays the wipe by itself. Everything runs in the visitor's browser with a made-up match (Lions v Eagles, Alex Demo and friends): nothing is sent to us. On a phone the preview stays at the top while you press the buttons.
- The demo's match comes from `tools/demo/build.js`, which boots a test RFP Manager and keeps what the real graphics engine sends each graphic (`public/demo/data.json`). Run it again with Node 22 after changing a template's data.

### 1.55.0

- **F-keys in Graphics control.** A strip under every page holds 20 graphics: F1–F10 on top, Shift+F1–F10 below. Press a key to take its graphic to air, press it again to take it off. Keys light red while on air and green in preview, and they work even while you are typing in a field.
- **Ready for each sport.** Cricket, each team sport (rugby, football …), athletics and events get their own layout, already filled in: score bug on F1, the line-ups and coaches for both teams on the Shift row, and so on. Right-click a key (or press **Change keys**) to put another graphic on it, or **Back to default**. Saved for your team on every PC.
- **PREVIEW is now P and UPDATE is now U** (they were F2 and F4, which belong to the grid now). Enter = TAKE, Esc = OUT and Shift+Esc = HIDE ALL stay the same. A shortcut you made yourself on an F-key gives way to the grid.
- **The OGraf logo.** The home page now says "Graphics built on OGraf" with the EBU's logo, linking to ograf.ebu.io, and the logo sits next to the OGraf outputs and the renderer page link in Graphics control → Settings. The logo files come from the EBU's OGraf project (MIT licence) and live in `public/brand/ograf/`.

### 1.54.3

- **Keys out of the public code.** The Android signing key, its passwords and `config.json` (machine key and output key) were in the GitHub repo for anyone to see. They are now removed from the code and from its whole history. The Android app is still signed with the same key: GitHub keeps it as a secret and the build writes it out only while it runs. A new `.gitignore` stops these files from being added again. Each machine keeps its own `config.json` as before.
- **An old database out of the public code too.** `data/rfpmanager.db` (a production PC's accounts, sign-ins and crew from October) was in the repo; it is removed from the code and its history. Every PC and the server make their own database, so nothing changes for them.
- Still to do by hand: change the passwords of the accounts that were in that database, revoke that machine key in the Studio, change the output key, and plan a new signing key (phones will need one reinstall).

### 1.54.1

- **A smoother stinger** between website pages: one band (accent edge, dark body, accent edge) now moves as a whole on a single curve – it sweeps in until it covers the screen, the new page is put in behind it, the logo shows for a moment, and it sweeps on out the same way. Before, two parts started at different times and the way out jumped from wherever the way in had got to. Sized to the screen, so the slant covers phones too.

### 1.54.0

- **Trust centre** (regemarkfp.com/trust, linked at the bottom of every page): a master-control status board – a lamp per check for encryption, passwords, sign-in protection (with how many attempts were stopped this week), the weekly security check, card payments, privacy (POPIA), children, filming releases, emails, the registered company, the weekly legal & accessibility check and copyright. Most lamps light up by themselves; the dates of the weekly checks are set in Settings → Website → Trust centre (older than 14 days shows CHECK).
- **Release forms on a tablet**: "📱 Open on a tablet" on a release form opens it for the venue – no website around it, big touch targets, Full screen, a "Thank you … Next person" screen after each signature, and the form clears itself (after 10 seconds, or 2 minutes without a touch) so nobody sees the last person's details. Signatures made there are marked "tablet".
- **Security log** (Universe → Security): sign-ins, wrong passwords, blocked attempts, accounts locked, new devices and password changes, with a ticker like a score bug's strip (ALL CLEAR / ALERT), lamps per kind, the busiest addresses and every event. **An account now gets 8 wrong passwords, then waits 15 minutes** (on top of 10 tries a minute per address), and a sign-in from a new device emails the person "Was this you?".
- **The website's feel**: page changes are a 20° stinger wipe (dark, the accent, the logo); cards and section titles "cut to camera" the first time they scroll into view; the phone menu wipes in on the slant; a live stream comes up with a "warp to live" – speed lines and a LIVE tag. All of it stays still for people who turned motion down on their device.

### 1.53.0

- **Phones: pages only scroll up and down.** Lists and tables (productions, players, invoices, crew rows, expenses, invoice lines …) turn into one card per row on a phone, each value under the name of its column; rows of tabs and filter chips wrap onto more lines instead of sliding sideways; nothing sticks out past the screen any more (Studio, website, File Sharing, the scorers' tabs). A table can keep its columns with the class `keep`.
- **"A newer version is ready – Reload"**: a page left open while the server updated kept running the old code (a coach's player import only read the old columns: height, weight and nationality were left out). The page now checks the version when the connection comes back, when you come back to the tab and every 10 minutes, and the players import refuses to read a file with old code.

### 1.52.0

- **Chess in-game bar** (Ruan's design; Graphics control → Tournament → **Chess bar (in game)**): black on the left, white on the right, both clocks in the middle, the round and match number above (GRAND FINAL BEST OF 11 · MATCH 5), and in a longer match a box per point needed, filled from the middle as each player scores (a draw fills half a box). Clocks read 05:00.
- **Knockout matches over several games**: Games per match (knockout) and Games in the final on the competition's Tournament tab (e.g. a grand final best of 11 = first to 6 points). Colours swap every game; a finished game shows the match score and **Start game N** on the live board (clocks back to the start); the match is decided once someone has enough points. The live board and graphics follow who has white in each game.

### 1.51.0

**Tournaments, and chess as a new sport.**
- **Tournament formats on a competition** (Tournament tab): **Swiss**, **round robin** (single or double) and **knockout**. Swiss pairs players on the same score, never the same opponent twice, keeps colours balanced (never three whites in a row, never more than two ahead) and gives the bye to the lowest player without one; rounds default to what the field needs (change it under Rounds (Swiss)). Round robin pairs every round at the start (Berger tables). Knockout seeds by seed, then rating, top seeds get the byes.
- **Open tournament** on the competition: start it, pair the next round, take a round back, type results, withdraw a player. Tabs for **Rounds**, **Standings** (points, Buchholz cut 1, Buchholz, Sonneborn-Berger, wins, and the crosstable: 5w1 = beat number 5 with white), **Score pools** (Swiss) and **Bracket** (knockout).
- **Team sports too**: a pairing becomes a match with one click (Make match); its final score counts in the tournament.
- **Chess**: a new sport. Players get a rating, a title (GM, IM, FM …) and a FIDE ID; a chess competition has Players (with rating and seed) and a bye score.
- **Live chess boards** (Board on a pairing): click a piece and where it goes (every move is checked; promotion asks which piece), flip the board, take back a move. **Clocks** with minutes and increment: start, pause, press (space bar), ±10 s. Checkmate, stalemate and too little material end the game by themselves; resignation, draws and flags are a click.
- **Tournament graphics** (Graphics control → Tournament, once **Put on air** on the tournament): **Pairings**, **Standings / crosstable**, **Score pools** (the flow from round to round), **Knockout bracket**, and for chess the **Chess board** (live, the last move marked), **Chess clocks** (bug) and **Chess players** (lower third). Round and board are picked on the tournament, the live board or Graphics control. In the competition's colours, else RFP's.
- Players' **batting and bowling style** fields show again on cricket players (they had stopped showing).

### 1.50.0

- **Stream recordings start at once and jump quickly.** They were asked from the media server as one plain MP4, which the server can only start sending after reading the whole recording (a 5-hour cricket stream: more than 30 seconds of nothing). They are now asked as fragmented MP4, which starts streaming straight away (measured on the live site: picture in under 0.2 s instead of over 30 s).
- **Jumps in a recording**: quick taps (10 s, 10 s, 10 s …) and drags make one request, a quarter second after the last one, instead of one each; a spinner shows while the picture waits.
- **Recordings are saved in 10-minute files instead of 1-hour ones** (set on the media server by RFP Manager while nothing is live; new installs too), so the server finds a jump in a small file: a jump deep into a long stream goes from a few seconds to under a second. Recordings made before keep their 1-hour files.

### 1.49.0

More from the coach's notes:
- **Duplicate** button on a player (also crew members, venues, equipment, services, clients, songs, adverts, channels): makes a copy and opens it, to change what is different.
- **Players list**: an **Any team** filter (only the players in that team) and an order – **A to Z**, **Recently added**, **Recently changed**. Players, teams, clubs and crew now remember when they were first added.
- **A team's player rows show the player's own position and type** (greyed, "(player)") when the row has none – set it once on the player. Graphics already used the player's.
- **The players template has more columns**: Nationality, Height (cm), Weight (kg), Name on graphics, Surname on graphics, Batting style, Bowling style. Only Name is needed; empty cells leave what is there.
- **"Graphic name" is now "Name on graphics"** (players, teams, clubs, competitions, venues) with a note under it: it only changes what the TV graphics show (e.g. SIYA for Siyamthanda), it is not a second name and does not make another player.

### 1.48.0

From a coach's notes while adding teams:
- **A photo per team**: each player row in a team has a **Team photo** (a small thumbnail; press it to upload, pick from the library or paste a link). A player in more than one team (an SA20 side and the Proteas) can wear a different photo in each; empty = the player's own photo. Graphics, the team page on the website, the match centre and the player page use it.
- **Coach photo** on a team, sent to the Head Coach lower thirds (`coach_photo` / `player_photo`, `team…_coach_photo`).
- **Bigger search box** at the top of the club / team picker (16 px text, taller, green line while typing).
- (Already in 1.46.1 and 1.47.0: the team list no longer gets cut off – Team 2 near the bottom opens upwards; players have an Age field for when only the age is known.)

### 1.47.0

- **Import players from a spreadsheet** (a team's page, replaces the "Add players quickly" text box): **⬇ Download the template** gives a CSV with the columns Name, Surname, Position, Number, Age/date of birth, Team, Headshot URL (this team's name filled in, two example rows that are skipped). Fill it in with Excel or Google Sheets, save as CSV and press **⬆ Upload players (CSV)**.
  - A check of every row comes first: new player, update (same name and surname already in the players list – nothing is doubled), or skipped with the reason (no name, an age or date that can't be read, a team that doesn't exist, a headshot that isn't a web link, a row in the file twice).
  - Age/date of birth takes a date (2008-03-14, 14/03/2008, 14 Mar 2008) or an age in years (players get an "Age" field for when the birthday isn't known).
  - Team: empty = this team; another team's name puts the player in that team (saved straight away). Headshots are fetched by the server and kept as the player's photo.
  - Commas or semicolons between columns both work (Excel in South Africa often saves semicolons).
- Coaches can add pictures from a web address too (they could already upload them).

### 1.46.1

- **Team and club picker** (New match → Team 1 / Team 2, and every club or team field): the list was cut off by the edge of the form card, so only two or three teams showed, and opening it made the page jump. The list now floats over the page, is as tall as the room allows (opening upwards near the bottom of the screen), is wider so names fit, follows the field when the page scrolls, and opening it never scrolls the page.

### 1.46.0

- **DESIGN.md**: the RFP design system in one file at the top of the repository – brand, colours (website, Studio, Graphics control, on air), Saira and Barlow, the 20° slant and how to draw it, components, layout, on-air graphics and motion (clean out frames), accessibility and how to word things. Give it to anyone (or any AI tool) building for RFP. Ruan's mock-ups still win.
- **Accessibility audit** of 134 screens (website, Studio, live screens, Sharing, Universe; desktop and phone) with axe-core, and fixes that don't change the look:
  - `shared/a11y.js` (loaded on the website, Studio, watch page, Sharing, Universe and the live screens): names every field, drop-down and tick box that had none (from its placeholder, title, column or "All …" choice), marks tab rows as tabs, lets sideways-scrolling tables be reached with the keyboard, gives frames and empty table headers names, and gives pages without a main heading one for screen readers.
  - Website: typed text in the search and filter boxes (Matches, Teams, Channels …) was black on dark – now light. The side menu and footer links are named for screen readers; headings on the legal pages are in order.
  - Studio: red Delete buttons slightly lighter (#ff6b6b) to be readable; counts on form tabs and other-month days in the calendar a little brighter. Shirt numbers on team sheets, the bowler list in the cricket scorer and the logo pickers in Rocket League control have names.
  - Critical problems (unnamed fields and drop-downs, broken tab rows) went from 135 to 0 across all pages; what is left is listed in the status notes (a few changes to the look that need a yes).

### 1.45.0

The legal clean-up list (from a reel about apps getting sued): what applied to this website is fixed.
- **Age on every account.** Making an account on the website now asks: 18 or older, 13 to 17 with a parent or guardian who agrees (their email is asked and they get a notice), or under 13 (no account). Accounts made before this are asked once after signing in (website, Studio and the Android app). Comments need an answer; only people 18 or older can buy (tickets, passes, videos, licences); buying a ticket without an account asks "I'm 18 or older".
- **Self-hosted fonts everywhere.** Emails no longer load fonts from Google; they use the site's own fonts. (The website and Studio already did.)
- **No session replay.** Nothing on the site records screens, clicks or typing; the privacy policy now says so.
- **Unsubscribe and address in every email.** Each email has an Unsubscribe link and the List-Unsubscribe headers (the one-tap button in Gmail and Apple Mail), plus the registered name and address from Settings → Website → Legal & company. The link asks for a press first (mail scanners open links). A channel's "is live" email unsubscribes from that channel only. Emails someone can't do without (a parent or guardian notice) have no link.
- **Renewal terms by the button.** Every subscription plan says under its button that it renews automatically, at what price, and how to stop it; pressing Subscribe shows it again before PayFast opens. My licences has a **Stop renewing** button: PayFast stops the subscription (through PayFast's API) and the licence keeps working to the end of the paid period.
- **Copyright & take-down page** at /copyright (linked in the footer): how to send a take-down notice (ECTA section 77, the same details a US DMCA notice needs), what happens, counter-notices, repeat infringers. Settings → Website → Legal & company: your own text and an "Agent for copyright notices" line (for a DMCA registration number).
- Privacy policy (standard text): age groups, no session replay, unsubscribe in every email, which outside services the browser contacts (Google only when signing in with Google, YouTube on pages with a YouTube video).

### 1.44.0

- **Downloads per day.** Settings → Website → Software on the website now has a **📈 Downloads** button (all apps) and a **Downloads** button on each app. It shows a bar per day for the last 14, 30, 90 or 365 days, split by Windows, Mac and Linux (point at a bar for the numbers). Above it: today, the period's total, the average per day, the best day and the all-time total. Below it: downloads per version, and how many came from the apps' own update check rather than a web browser.
- Each download is now counted on its day (South African time) as well as in the running total, kept for 400 days. Daily counts start from this update; earlier downloads are only in the all-time total.
- New: `GET /api/software/downloads?slug=&days=` (site admins).

### 1.43.2

- **Clean out frames.** Every built-in graphic was played, taken out (after its in, and part-way through its in) and checked that nothing is left on screen. Fixed:
  - **Standings, both squads and squad with pictures (slant):** the slanted panels stayed on screen after OUT. Their own slanted shape overrode the wipe, so they never went out. The whole layout now wipes in and out as well.
  - **Event full screen:** a thin accent bar stayed on screen (it moved by a share of its own width, not off the screen).
  - **Athletics event strip, attempts:** the attempt boxes stayed on screen.
  - **Safety net** in the template libraries (`lib/rfx.js`, `lib/cgx.js`): 4 seconds after STOP nothing of the graphic is shown, whatever its out does. PLAY brings it back as usual.

### 1.43.1

- **Call sheet: the crew stands out.** The Crew section is bigger (heading and table) on the page and in the PDF. Everything else is a little smaller: the details at the top, weather, additional information, hospitals, near the venue, equipment and rundown. The page's section headings now use the same font as the PDF's, and there is more space between the sections.

### 1.43.0

- **Club and team pickers show which is which:** the Club field of a team and the Team fields of a match open a list where every row shows the logo, the name, and a tag per team. The tag is the short name in the team's own colours with an icon of its sport, so SOUTH AFRICA with a cricket tag (the Proteas) and SOUTH AFRICA with a rugby tag (the Bokke) are easy to tell apart. The chosen one shows the same way in the field. There's a search box when the list is long, and **+ New club…** / **+ New team…** at the end. Arrow keys, Enter and Esc work. (A coach's request.)
- Other pickers that hold two records of the same name add the city or abbreviation to tell them apart; a competition picker shows its logo.

### 1.42.0

- **The call sheet page now looks like the PDF:** the same title and details with the logo, the same coloured section headings (green, red for emergencies, blue for the weather), and tables with the same header bars. The page now gets its sheet from the server, built by the same code as the PDF, so the two show the same thing. Links still work on the page (places open in Google Maps, phone numbers are tap-to-call).
- **Near the venue was empty on the live site:** OpenStreetMap's main Overpass server kept answering 502 or timing out. RFP Manager now tries several Overpass servers in turn (private.coffee first, then overpass-api.de and kumi.systems), asks a lighter question, and when every server is busy it uses the last list it found for that place.

### 1.41.0

- **Near the venue on the call sheet**, found by itself from OpenStreetMap (free, no key):
  - **Emergency near the venue:** the emergency numbers (Police 10111 · Ambulance & fire 10177 · 112 from a cell phone), the nearest hospitals (ones with a 24-hour emergency unit first), and police, fire and ambulance stations.
  - **Near the venue (within 5 km):** petrol stations, ATMs, accommodation and restaurants, each with the distance, phone number and address.
  - The radius is on the production (Crew & kit → **Near the venue**): 5 km (the default), 10 km, 20 km or Off. Hospitals and emergency services that are further away are looked for up to 25 km out, so a sheet for a country venue still has them.
  - Kept for 14 days, so each sheet doesn't ask OpenStreetMap again. A Producer can press **Look again** on the call sheet page.
  - The venue needs its latitude and longitude (Venue → Location), or an address that OpenStreetMap can find.
- **A small map at the bottom of the call sheet** (page and PDF): OpenStreetMap around the venue, with the venue marked and every place numbered as in the lists, plus a scale bar and a legend. On the page, tap a name to open it in Google Maps.
- Your own "Emergency: nearest hospitals" list on the production still prints as before.
- **The weather on the call sheet has icons** (page and PDF): sun, clouds, rain, thunder and so on for each day, a drop beside the chance of rain (with the millimetres), an arrow showing where the wind blows (with gusts) and a sunrise icon. Under it, the date and time the forecast was taken ("Forecast as at Fri 18 Dec 2026, 14:05") instead of the OpenWeatherMap line.

### 1.40.1

- **Edit a player from the team:** each player row in a team has a **✎** button, with the player's photo next to it once there is one. It opens the whole player form in a window: date of birth (the age is worked out from it), photo (upload, library or address), names, position, tags and career numbers. Save, and the row shows the new name and photo straight away, without leaving the team. A new player still comes from "+ New player…" in the row's list. (Ask from a coach: add ages and photos at the team instead of going to Players.)

### 1.40.0

- **Event graphics** for productions that are not a match or a church service (type Corporate, Conference, Awards, Concert, Wedding, Other …). The production page has a **Set on air** button, like a match. Graphics control then has an **Event** page:
  - **Lower thirds:** a button for each speaker (name and title), or type a name and title. Double-click takes it.
  - **Status strip:** STARTING SOON, WELCOME, BREAK – BACK SHORTLY, Q&A … plus your own texts, and the countdown.
  - **Full screen:** a title, a line under it and text, one point per line. A line starting with a time ("09:30 Welcome") shows the time in the accent colour, so an agenda looks right.
- **The event's look:** main and accent colours, a logo (beside the lower third and on the full screen), a second logo (sponsor, bottom right of the full screen) and a background picture. Set them on the production (Production → **Graphics**) or in Graphics control → **Look & speakers**, with the speakers and your own strip texts. The graphics follow straight away, also while on air.
- New template `templates/rfp/event.html` (lower third and full screen, every slant at 20°). The strip is Ruan's status strip in the event's colours.
- Setting a match on air takes the event off air and the other way round.

### 1.39.1

- **Productions calendar, List view:** finished productions are left out – ones marked Completed or Cancelled, and ones whose last day has passed. Tick **Finished too** to see them again. In the Month view they stay on their days, greyed out. (Matches too follow the same rule.)

### 1.39.0

- **Share button** on live streams, videos (VOD) and matches, beside Subscribe on the watch page, under the title of a video and at the top of a match page. On a phone or tablet it opens the phone's own share sheet (WhatsApp, Messages, Instagram …); on a computer a small panel with **WhatsApp, Facebook, X, Telegram, Email** and the link to **Copy**. The message names the match with its score while it is live or finished ("DEMO HIGH v TEST COLLEGE (12 – 7) is live – watch it on RegemarkFP"), and a video can be shared **from the moment it is at** (Start at 12:34 → `?at=754`; videos now start there). The link is clean (no sign-in or embed leftovers) and shows its preview picture and title in WhatsApp and on social media.
- The watch page's scripts now carry the version too, so viewers get the new page straight after an update.

### 1.38.0

- **Laps on the race clock.** The scorer's Track page has a **LAP** button (key L) next to START / STOP: press it as the leader passes the line. The laps are listed under the clock (✕ removes the last one) and Reset clears them. Race Clock buttons in Graphics control: **Lap** shows the last lap above the clock the way World Athletics do – a dark box *LAP 59.73* and a white box with the race time at that lap – and the next one slides in as it comes; **Laps to go** shows *3 LAPS TO GO* … *LAST LAP* above it, worked out from the event's distance on a 400 m track (1500m: 4, 5000m: 13, 4x400m: 4) and one fewer with every LAP. New fields: `lap_count`, `lapN_time`, `lapN_split`, `lap_last_*`, `lap_total`, `laps_to_go`, `laps_to_go_text`.
- **Event strip** (Athletics → Event strip): the status strip bottom left with the item's name and its round. Its buttons open a list under it and the strip rises above it, like World Athletics' boards: **Start list** (lane, athlete, team, PB), **Results** (position in medal colours in a final, athlete, team, result, PB / SB …) and **Attempts** – the athlete in focus with a box per round (the best one in the accent colour) or, in high jump and pole vault, every height with its tries; **Close list** goes back to the strip. The list follows the scorer while it is open and always shows the event chosen for the graphics.
- The athlete in focus for the graphics is the one a field unit made **Live** for that event, else the one up. New fields: `ath_up_att1` … `ath_up_att12`, `ath_up_att_count`, `ath_up_vertical`, `ath_up_hN` / `ath_up_hN_m`, `ath_up_h_count`, `ath_up_note`.
- **RFP colours by default.** Graphics of a match whose competition has no colours now use RFP's dark (#232323) and green (#00ff82) instead of SA20's navy and green; a competition's own colours still win.
- The race clock is run by the scorer: up at the marks it stands at 0.00, START and STOP on the scorer start and stop it on air (new test).

### 1.37.0

- **Athletics events: times and delete in the list.** The Events card on an athletics fixture has a **Time** column you type straight into (saved as you change it) and a **✕** on every event to delete it with its start list (Setup item → Delete event still works).
- **Events now reach the production PC's scorer, also while it scores.** The PC writes the match record with every score, and that newer record used to win over events edited on the website, so new, changed or deleted events never arrived (and could vanish from the website too). The events now carry the time they were last edited and sync keeps the newest events whichever side wrote the record last; the scorer, Graphics control and the match centre follow straight away.
- **Race clock in the status strip look** (Athletics → Race Clock, new template `athclock`): bottom right, the event and round in the dark box, the time in the accent box. It runs by itself between updates with the race decimals (9.87, 1:45.32) and flashes when it stops on the time. The RFP Athletics CG Motion package has the same look.

### 1.36.0

- **Athletics graphics package (RFP Athletics, CG Motion).** Two new graphics in the Athletics group: **Field Standings (FS)** (`ath_field_fs`: position, athlete, team, the series with X and –, best mark, PB / SB) and **Medallists (FS)** (`ath_medals_fs`: gold in the middle, silver left, bronze right). Put the package's theme folder (one CasparCG template per graphic id) in a theme and all nine athletics graphics play in the RFP look.
- New fields `rs1_medal` … `rs16_medal`: gold, silver or bronze for the first three of a final (none in heats, semis or qualifying, none for a DNF / DQ) – the medal-coloured position boxes WA use.

### 1.35.0

- **Athletics: a scorer per field of play.** The scorer's Score page for an athletics meeting has a **tab for the Track and every field** (the fields of play the events are at: Long Jump, High Jump, Shot Put …). Each unit – a laptop, tablet or phone with RFP Production controller in scoring mode, signed in with the same account or a scorer's own, over the internet – remembers its tab, so it opens on its own field (the Track the first time). At the top of each field a **dropdown of that field's events only**, starting on the live one (or the next one not finished); *Use for graphics* makes it the event the graphics show.
  - **Track:** the start list with the **final time** per athlete (Enter goes to the next athlete), note (PB, SB, Q, DNF …), position; the race clock.
  - **Jumps and throws:** **six attempt boxes** per athlete – a mark, X for a foul, – for a pass, typed in any order and corrected in place (new scoring event `attempt_set`); best and position worked out; Enter goes to the next athlete in the same round.
  - **High jump and pole vault:** the bar (and +3 / +5 / +10 cm), and O / X / – per athlete at that height, with undo.
  - **Live** (field pages): loads that athlete's data – name, team, event, attempts, best, position, bar – into the graphics PC for that field (one per field; press again or ✕ to stop). The graphics PC plays the graphics; there are no on-air buttons on the scoring page. The data is in the athletics view as `extra.fields` [{ area, live }] for Graphics control (next).
- Fixed: the race clock on the scorer failed to draw (CG.raceClock was missing).

### 1.34.0

- **Athletics meeting page on the website:** opening an event (its card) shows the **event schedule** under the banner: every event of the programme with its number, time, name, field of play, heats, athletes and status (● Live, Upcoming, Results). **Click an event to open its heats**: each heat with its start list (lane or order, athlete, team, PB / SB) or, once the scorer or the timing system has them, the **results** (position, result with PB / SB / Q notes, field events' attempts), the live heat marked; the page follows every 5 seconds while anything is live and keeps open what you opened. Events the scorer or a timing system has that are not on the programme are listed after it. Public match data gains `meet` { events: [{ num, name, age, area, time, kind, status, athletes, heats: [{ label, live, wind, complete, hasResults, rows }] }], live }.
- **No fan votes at athletics meetings:** no "who wins" or player of the match on an athletics match page or its stream (GET /api/public/match/:id/fans answers 404 for them).

### 1.33.1

- **Event match cards open like the other match cards:** the panel with the name now opens from a slanted line in the middle out to its edges (as the two-team cards do), instead of sliding in from the left.
- **Event colours default to RFP's:** with no Event colour / Event second colour on the match, the card uses RFP's own dark grey (#232323) and green (#00ff82) – no longer the competition's colours. The logo and background picture still come from the competition when the match has none.

### 1.33.0

- **Website: events that are not two teams get their own match card** (athletics meetings, and any match with no teams but its own logo), in Ruan's design. Closed: the event's logo on a light card, the same picture big and faded behind it, and a band in the event's second colour leaning 20° on the right. Opened (hover, or the first tap on a phone): a panel in the event's colour comes in from the left with the **event name** big in the middle (two lines at most), the **date – time** and the **venue** under it in light italics, and the logo moves to the top left. While live: ● LIVE with the event on now. Under the card: Watch, Live results or Programme.
- **Event look on the match** (new *Event look* tab on athletics matches and matches without teams): Event logo, Event background picture, Event colour (the panel) and Event second colour (the band). Empty: the competition's logo, watermark and primary / secondary colours, else the production team's logo, dark grey and blue. Text on the panel is black or white, whichever reads.
- The website's matches carry `event` { logo, watermark, color, color2, events } for these (the programme's events: number, name, time, field of play, status).

### 1.32.0

- **Athletics meetings: Events on the fixture.** On an Athletics fixture, *Result from the officials* is replaced by **Events**: the programme of the meeting, one row per item with its **Item no.**, **Item** (the event, e.g. 100m Boys U14, with its time), **Age group**, **Field of play** (the venue's athletics areas), **Heats** and **Athletes** (both worked out from the start list), **Status** (Upcoming, Currently live, Finished – changed right in the row) and **Setup item**.
- **Setup item:** the event (all disciplines, grouped), gender, age group, round, field of play (the venue's areas that suit the event first; the matching one is picked by itself, e.g. Long Jump → the Long Jump pit), time, status, lanes per heat (8 for races; field events in one group unless you set a number) and how heats are made: **best PB / SB in the fastest heat** (last), **spread the best over the heats**, **in the order listed**, or **as I set them**. The **start list**: athletes picked from the players (their club comes with them) or typed, team, bib, PB, SB, and their heat and lane (races: the best in the middle lanes; field events: the best compete last). *Paste a list…* adds many at once (Name | Club | PB | SB | Bib); *Make heats again* redoes the heats from the PBs.
- **The scorer and Graphics control follow:** every heat of every item becomes an event in the scorer on the production PC (Heat 1, Heat 2 … or Final), with its start list and field of play; events typed in the scorer or brought by a timing system stay. Setting an item to *Currently live* makes its first heat the current event. The field of play is a new variable **{ath_area}**, shows on the Athletics tab of Graphics control and in the Event title lower third.
- PUT /api/fixtures/:id/programme (Producers; on the website), saved as the fixture's programme (kept when the match form is saved); shared/meet.js does the heats, lanes and the scorer's events.

### 1.31.0

- **Athletics field of play areas on a venue:** tick *Athletics* under *Used for* and the venue gets an **Athletics** tab with its field of play areas, filled with the usual ones the first time: **Track, Long Jump, Triple Jump, High Jump, Pole Vault, Shot Put, Discus, Hammer, Javelin**, each with its kind (Track, Horizontal jump, Vertical jump, Throw, Other). Rename them as the venue calls them, add rows (a second high jump fan, a warm-up track …) or remove the ones the venue does not have. Saved on the venue as athleticsAreas [{ name, kind }].
- Forms: a field that only shows sometimes can start filled the first time it shows (`defShown` in the schema), and a venue's form updates as soon as *Used for* changes.

### 1.30.2

- **Home page slideshow:** a picture no longer jumps back to its starting size as the next one fades in. The new picture now fades in on top while the old one keeps zooming underneath, and the old one only resets once it is covered (no dark dip between pictures either).

### 1.30.1

- **Website updates show straight away:** the public pages (home, browse, book, matches …) now load their scripts and styles with the version in the address (`/js/public.js?v=1.30.1`), like the app already did. Before, Cloudflare told browsers to keep them for 4 hours, so after an update visitors kept seeing the old home page until they pressed Ctrl+F5.

### 1.30.0

- **Home page – slideshow or video behind the opening text:** Settings → Website → Home page has *More pictures* (a slideshow after the background picture: they cross-fade with a slow zoom, *Seconds per picture* 3–20) and a *Background video* (a muted loop behind the text: upload an MP4 / WebM of up to 95 MB – Cloudflare takes 100 MB per request – or give an https:// address). The video is kept on the website's server (data/site-media, a new upload replaces the old one) and served with byte ranges at /site-media/…; the first picture shows while it loads and on phones that ask to save data. POST /api/site/hero-video (site admins).
- **Photos on the services ("What we do"):** each service takes a photo and an optional second one. One fills the top of the card; two share it, split by a green line leaning 20°. Cards lift and the photo zooms a little on hover; on wide screens every second card sits a little lower.
- **Scattered slants:** slanted bars (all 20°: green, outlined and faint) scattered through the opening band – moving against the picture as you scroll, for depth – and behind What we do; headings get a short green slanted bar. Text on the opening picture now sits on a softer shade (dark at the text, lighter on the right).

### 1.29.0

- **Visual editor – every state of a graphic:** a **State** dropdown in the editor's header shows the graphic as it looks after TAKE, after 1× NEXT, 2× NEXT … so the texts of every state (step) can be clicked and typed in. Going further on plays only the extra NEXTs; going back starts the preview again. CG Motion templates (1.11.0) say how many states they have (their stop markers, `window.stateCount()`); other templates offer four. Only the preview changes, not what is on air.
- **Visual editor:** the bar over the text no longer shows while nothing is being typed in.
- **Landing page:** the opening picture spans the whole width, cropped to fill the band, and moves slower than the page as you scroll (parallax; off for people who ask their device for less motion). The picture now sits in its own layer (.land-bg) under the text.

### 1.28.0

- **Weather map** (Graphics control → Weather → Map): the venue on an OpenStreetMap map (darkened to suit the control room), the lightning watch's warning and danger rings (20 / 10 km by default), the strikes of the past minutes (yellow = to the ground, purple = in the cloud, fading with age, hover for the distance) and a weather layer from OpenWeatherMap: **Rain**, **Clouds**, **Wind**, **Temperature** or none, **25 / 50 / 100 / 200 km around**. The weather layer comes through the website (GET /api/weather/tile/:layer/:z/:x/:y, the team's key stays there, tiles kept 10 minutes, new ones every 10 minutes); on the production PC it is asked from the website with the machine key. Strikes now carry their position (lightning state points[], up to 50).
- **Type on the graphic in the Visual editor:** click a text on the stage and type – the graphic changes with every key. A small bar over it has **bold, italic, underline, colour, size** and a **variable dropdown** that puts a variable in at the caret (shown as {name} while typing, its value after). A field without variables is edited right in the graphic (Ctrl+B / I / U too); a field with variables opens a box over the text. Enter, Esc or Done finishes; dragging still moves the graphic.
- **Colour and size in text:** `<color=#ff8800>…</color>`, `<size=150>…</size>` (per cent of the line) and `<case=…>` next to `<b> <i> <u>`, in the RFP templates (RFPRich) and CG Motion 1.10.1. In the Visual editor every field has B / I / U, a colour and a size for the selected text, and **every variable has its own style buttons** (B / I / U / colour / size / case) to style just that variable.
- **Moving a graphic moves it everywhere:** the Visual editor's position and scale now also go to the browser outputs (output.html) and the built-in OGraf renderer (output action `fill`, kept in the outputs snapshot), not only to CasparCG (MIXER FILL); and while the graphic is on air (or in preview) dragging it moves it live (Cancel puts it back).
- **Pictures in text:** `<img=…>` puts a picture in the line, as high as the text – a logo or photo of the match or the image library (`<img=img_…>`, sent to CasparCG as the file on this PC, to browsers as /media/…), a web address, or a picture variable (`<img={teamA_logo}>`, follows the match). Visual editor: *+ Picture* on a field and *Picture…* in the bar over the text you are typing (or *Address of a picture…*).
- **New app icon notice:** when RFP Manager.exe was rebuilt after an update (new icon), the app says so once: quit from the tray icon and start again (a taskbar pin may need re-pinning).
- **Emails say RegemarkFP and look new:** every email (call sheets, invites, guests, riders, payments, tests …) carries the name **RegemarkFP** – as the sender name, in the header next to the logo and in the footer (config.mail.brand changes it) – with a dark header and green line, a white card with rounded corners, green buttons, section labels with a green bar and a quiet footer.
- **Landing page:** the opening picture spans the whole width of the window; the text stays in line with the page.
- **SEO** (lib/seo.js): the home page's title and description say what people search for (live streaming and broadcast production in Bloemfontein, South Africa); the company's structured data is a LocalBusiness with its other name (Regemark Films + Photography), Bloemfontein / Free State / South Africa, its YouTube and Instagram pages and a description (config.seo: homeTitle, homeDescription, alternateName, sameAs, city, region); test matches ("for testing purposes only") are noindex and left out of the sitemap.
- **ALL CAPS, lowercase, Title Case:** `<case=upper|lower|title|none>…</case>`. In the Visual editor: *Case* on a field changes the whole field (As typed takes it off), *Aa* in the bar over the text you are typing changes the selected text, and every variable has its own.

### 1.27.0

- **Match lower thirds are Ruan's status strip:** Live From Venue, Toss Result, Match Situation / Target, Comparison at this stage, DLS Par Score, DLS Revised Target, Result (LT), Lightning (LT) and the Countdown clock play templates/rfp/strip.html – the title (LIVE FROM, TOSS, RESULT, the score …) in the dark box, the detail in the accent box, in capitals, in the competition's colours (else the dark grey). The Countdown clock counts down in the accent box (strip.html takes countdown_ms). These keep Ruan's design even while a theme has a file of the same name; a template chosen for the graphic in Settings still wins.
- **Weather (LT) is Ruan's weather bar** (templates/rfp/weather.html, with the version dropdown on the Weather tab); the separate Weather bar button is gone.
- **Variables in fields:** a typed value can hold {variables} – `{teamA_short} v {teamB_short} - {competition}` – filled from the match on air every time the graphic plays or updates (built-in graphics too, not only templates). The preview shows them filled; the field keeps the variables.
- **Visual editor** (Graphics control → Data → *Visual editor*, or **{x}** beside a field): the graphic on a 16:9 stage – drag it, nudge with the arrow keys, type X / Y and set the scale; each text field as a row of text parts and variable dropdowns (the value of each variable now shown beside it), **B / I / U** on the selected text or a whole variable (Ctrl+B / I / U in the text parts), and what goes out shown formatted. Apply puts the fields in the Data panel and, when the graphic is on air, updates it. **Position and scale go to CasparCG** as `MIXER <ch>-<layer> FILL` (scaled around the middle of the frame) every time the graphic is played, straight away when it is on air, and back to `FILL 0 0 1 1` when reset; kept per graphic in config.json (graphicPos). Live actions gfx vars / position; state gfx.pos.
- **Bold, italic and underline in text** (with CG Motion 1.10.0): select text in a Graphics control Data field (or the caption preset lines) and press **Ctrl+B** (bold), **Ctrl+I** (italic) or **Ctrl+U** (underline); again takes it off. The field gets the tags (`<i>Ruan</i> <b>Osborne</b>`), a line under it shows how it looks, the preview follows straight away, and when that graphic is on air it is updated on air too. The saved caption presets show their formatting.
- The RFP templates show `<b>` `<i>` `<u>` `<s>` `<sup>` `<sub>` `<br>` as formatting (lib/rfx.js and lib/cgx.js: RFPRich – every data-f text, the full-frame and sport full-frame titles and footer, tables and the status strip; the typewriter animation never cuts a tag). Only these exact tags become formatting – anything else in the data is shown as text, so nothing typed or synced runs as HTML. CG Motion templates read the same tags. Sent to CasparCG as JSON as typed, or escaped inside XML templateData.

### 1.26.1

- **New app icon:** the RFP logo (tools/launcher/rfp.ico, 16–256 px) instead of the green R, for RFP Manager.exe, its windows, the tray and the installer. **Existing PCs get it with this update:** RFP Manager.exe is built on the PC and an update never replaces the running exe, so at start RFP Manager now checks what the exe was built from (RFP Manager.exe.stamp: the launcher code and icon) and, when they changed, builds it again beside the running one (tools/build-exe.ps1 -Update renames the running exe to RFP Manager.old.exe, puts the new one in its place and refreshes Windows' icon cache). The new icon shows from the next start (tray icon → Quit, then start RFP Manager); the old exe is removed then. New installs from RFPManager-Setup.exe have it straight away.
- **Weather forecast on the call sheet:** the call sheet (page, PDF and the email) has a *Weather forecast at the venue* table for each day of the production: sky, low – high, rain chance (and mm), wind and gusts, sunrise – sunset. From OpenWeatherMap with the team's key, about a week ahead; before that the page says from when it is added. The venue is the production's, else the venue (or home ground) of its first match. GET /api/productions/:id/forecast. The weather data now keeps the days ahead (days[]) from both OpenWeatherMap answers.

### 1.26.0

- **Weather bar** (Ruan's WEATHER_LT design, templates/rfp/weather.html): the accent block with **MAX / MIN** for the day (TEMPERATURE) or the **FEELS LIKE** temperature now, and the dark panel with WEATHER, the venue and city, wind speed and direction, precipitation (rain chance) and conditions. Spelling fixed from the mock-ups (TEMPERATURE, PRECIPITATION). Competition colours when the match has them, else the dark grey and the team's accent. A long venue name is squeezed to fit. Updates while on air.
- **Graphics control → Weather** (new tab): the weather at the venue live (temperature, sky, feels like, today's low and high, wind and gusts, rain chance, humidity, clouds, UV, sunset, warnings, the next hours) with **Refresh**; the **lightning watch** moved here (Start / Stop, level, nearest strike, strikes within 100 km, all-clear countdown, last and next check, the closest strikes); and the weather graphics with the **Weather bar version** dropdown: Automatic (MAX / MIN before the match, FEELS LIKE once it is Live), MAX / MIN, or FEELS LIKE. Changing it while the bar is on air switches it straight away. Weather (LT), Weather (FS) and Lightning (LT) moved from Production to this tab; the status strips for weather, rain and lightning are here too.
- The header's weather tag and ⚡ button now open the Weather tab; the lightning banner and beep still come up on every tab. New values {weather_city} and {weather_conditions} (CLEAR, CLOUDS, RAIN …). Live actions gfx weatherVersion / weatherRefresh; state gfx.weatherVersion, weather.values.

### 1.25.4

- **Lightning watch / weather showed "502 Bad Gateway"** instead of the reason. When Xweather or OpenWeatherMap refuses a request, the website now answers 424 with the reason (Cloudflare replaced its 502 answers with its own "Bad Gateway" page, so the message was lost). The watch now says what Xweather said (wrong client ID or secret, no lightning access, namespace not set to the website's address, allowance used up). When the website itself does not answer, the PC says so in words instead of "502 Bad Gateway". A failed check is tried again after **1 minute** (not the usual 5), the last reading stays, and the Lightning button's tooltip says "Last check failed at 14:32: … Trying again in a minute."

### 1.25.3

- **Check for updates** button under the version in the menu (sidebar foot on a PC, the More page on a phone). On the production PC it asks the website now and answers every time: **Update available** with Later / Install now (downloads from the website, RFP Manager restarts by itself), **RFP Manager is up to date**, or why it could not check (not linked, no internet). In the Android app it uses the app's own check (Checking… / up to date / the update offer; a failed check now says so). The automatic check at start stays as it was.
- **RFP Scopes 1.0.5**: an **Updates** button in the top bar, and a quiet check once a day at start. It reads the RFP Scopes releases on GitHub (the releases feed, so no API limit) and offers **Update now** / Later; Update now downloads RFPScopes-Setup.exe from this repository's scopes-v release, starts it and closes RFP Scopes (settings stay). Later skips that version until the next one.

### 1.25.2

- **Status strip** (Ruan's STATUS_LT design, templates/rfp/strip.html): two slanted boxes bottom left – the match ("SA v BAN - 3RD T20": team short names, the match's name, else the competition; a small light v) in the dark box and what is going on in the accent box. Colours from the competition (comp_color1 / comp_color2), else the team's dark grey and accent. Small enough to stay up during a weather delay, a drinks break or a highlights package; a new text slides in while it is on air. Graphics control → Production → Status strip: Status strip (your text), Play suspended: weather, Rain delay, Play suspended: lightning, Drinks break, Highlights (all on layer 33, line1 / line2 can be changed in the Data panel). Works for every sport.

### 1.25.1

- Graphics control → Production → Match on air: a **Venue** list to change the venue of the match on air (the team's venues, or the home team's ground). It is saved on the match, so the scorer, the venue lines on graphics (Live From Venue …), the weather and a running lightning watch follow it. Scorer role and up. Live actions rfp/venues and rfp/setVenue; state rfp.venue {id, name, home}.

### 1.25.0

- **Weather at the venue** for graphics, from OpenWeatherMap (lib/weather.js). An Admin pastes the team's OpenWeatherMap API key on the website: Settings → Production team → Weather (kept on the server only, checked with OpenWeatherMap before it is saved; "Weather now" shows a venue's weather). A production PC asks the website with its machine key (GET /api/weather?team=&venue= or &fixture=), so the key never sits on a PC. Answers are kept 10 minutes per venue; when a new answer comes in, graphics on air update.
- A venue's place: new Latitude / Longitude fields (Venue → Location), else its city and country looked up once with OpenWeatherMap's geocoding. A match without a venue uses the home team's ground.
- With the free "One Call API 3.0" subscription on the key: hourly forecast, UV index and weather warnings. Any other key works with the basic current weather + 3-hourly forecast.
- Graphics: every template, the vMix / data API and Variables get {weather_…} values for the match on air: weather_temp (23°), weather_feels, weather_desc, weather_icon (picture address), weather_wind (18 km/h NW), weather_wind_kmh, weather_wind_dir, weather_gust_kmh, weather_rain_chance, weather_rain_mm, weather_humidity, weather_clouds, weather_uv, weather_sunrise, weather_sunset, weather_min, weather_max, weather_today, weather_alert, weather_line, weather_venue, weather_updated, weather_on, and weather_h1…h6_time/temp/rain/desc/icon/wind. New built-in graphics on the Production tab: Weather (LT) and Weather (FS) (now + the next hours).
- Graphics control: the weather at the venue in the header (temperature, wind, rain chance, a warning tag), details on hover.
- **Lightning near the venue** from Xweather (lib/lightning.js). An Admin pastes the team's Xweather client ID + secret on the website (Settings → Production team → Weather → Lightning; checked with Xweather, kept on the server only) and sets the distances: warning (20 km), danger (10 km), all clear after (30 min), check every (5 min). Graphics control gets a ⚡ button in its header: it starts / stops the **lightning watch** for the venue of the match on air (the PC asks the website, GET /api/lightning, which asks Xweather for the strikes of the past 5 minutes within 100 km; answers shared between PCs for 4 minutes; requests counted per month). Levels: clear, lightning in the area, warning, danger; a banner and a beep when it gets within the warning or danger distance, the all-clear countdown from the last close strike. The watch stops by itself after 8 hours.
- Graphics: Lightning (LT) on the Production tab (PLAY SUSPENDED: LIGHTNING / LIGHTNING WARNING, nearest strike, all clear in …) and {lightning_…} values: lightning_on, lightning_level, lightning_status, lightning_km, lightning_dir, lightning_ago, lightning_line, lightning_count, lightning_allclear, lightning_allclear_min.
- OpenWeatherMap / Xweather errors reach the app as 400 / 502 (never their 401, which would look like the app's own sign-in ending).

### 1.24.1

- App pages on the website (/software/<app>) play the app's first video at the top: muted and looping, with a "Watch with sound" button (sound, controls, from the start). People who ask for reduced motion get it paused with controls. The video is the first one in the app's Screenshots & videos (Studio > Settings > Website > the app > Screenshots).

### 1.24.0

Search engines and link previews (SEO). Before this every website address answered the same empty page titled with the site's name, so WhatsApp, Facebook, LinkedIn and X showed a bare link and Google had to run the scripts to learn anything.

- **Each public page has its own title, description and preview picture**, written by the server before the page is sent (`lib/seo.js`): Open Graph and Twitter card tags, canonical address, `en_ZA`. A match: "Alpha vs Beta – Test Cup", date or live score or result, venue, the competition's (or a team's) logo as the picture. Teams, clubs, competitions, channels, live streams (`/watch/…`), videos, series and apps likewise; fixed pages (Matches, Teams & clubs, Software, Book services …) get their own titles. The page keeps that title in the browser too.
- **Structured data (schema.org JSON-LD)**: the company (name, registered name, logo, email, phone, address, VAT number from Settings → Website → Legal & company) and a site search box on the home page; matches as `SportsEvent` (teams, start time, venue, competition, status); teams and clubs as `SportsTeam` / `SportsOrganization`; apps as `SoftwareApplication` with their plans as offers in rand; videos as `VideoObject`; breadcrumbs.
- **`/robots.txt`**: the website open to search engines except the API, Studio, live pages, client portals, riders, release forms, account pages and search results; every other address (admin., sharing., universe.) closed. Points to the sitemap.
- **`/sitemap.xml`**: the main pages, every public match, team, club, competition, channel, video and app (made at most every 10 minutes).
- Private pages (client portal, rider, release form, booking tracking, account, following, subscriptions, notifications) and unknown matches/teams say `noindex`.
- Config `seo: { description, image }` changes the site's default description and preview picture (default: the RFP logo). `tests/seo.test.js`.

### 1.23.2

- **Approximate prices in other currencies** on app plans (`/software/<slug>`): under each rand price a line like "≈ $10.85" in the visitor's currency (picked from the browser's region: USD, EUR, GBP, AUD, NZD, CAD, INR; South African visitors see rand only), with a "Show prices also in" menu that is remembered, and a note that people are charged in rand (PayFast) and their bank converts. Rates: the European Central Bank's daily reference rates (Frankfurter API, no key), fetched at most twice a day and kept (`lib/fx.js`, config `fxUrl`); a site admin can type a rate by hand ("1 USD = 18.40 ZAR") in Settings → Server → Licences, or fetch today's rates. `PUT /api/fx`. `tests/fx.test.js`.

### 1.23.1

- **404 page**: a website address that doesn't exist now shows an "off air" page in the site's look instead of plain text on black: the RFP logo, a slanted panel of SMPTE colour bars (75% bars, castellations, PLUGE) with a black station-ident box "404 · NO SIGNAL", "This page is off air" with the address that was asked for, and buttons to Home, Browse, Matches and Software. It animates in (the bars wipe in, the ident box rises, the buttons follow; the bars roll now and then like a losing signal, the OFF AIR light pulses, a slow scan line passes) and keeps still for people who turn animations off. The answer is still a real 404; files, pictures and the API keep their plain 404 answers (`public/404.html`, `tests/notfound.test.js`).

### 1.23.0

Licences for the apps sold on the website, starting with CG Motion (plans can stay switched off while in beta).

- **Plans on the app's page** (`/software/cg-motion`): Free, Pro monthly R199, Pro yearly R1 990, Pro once-off R2 999 (a year of updates; another year R990), Studio yearly R4 990 (three computers). Monthly and yearly plans are PayFast subscriptions (`subscription_type=1`, frequency 3 or 6): each renewal extends the licence, a cancelled subscription runs to the end of its period. While plans are off, the page says CG Motion is free while in beta.
- **My licences** (`/account/licences`, in the account menu): the keys, copy, what each is valid for, the computers using it (remove one to free the seat) and *Add a year of updates* for a once-off licence. The key is also emailed after payment.
- **Settings → Server → Licences** (site admins): the switch (beta or plans on), plan prices and seats, *Give a licence* (email it with the key), revoke / restore, clear computers.
- **For the apps**: `GET /api/licenses/status/<slug>`, `GET /api/licenses/public-key`, `POST /api/licenses/activate` and `/deactivate` (open to any origin, no cookies, rate-limited). An activation returns a licence signed with the website's own ECDSA P-256 key (made once, kept in the database); the app checks it with WebCrypto and needs to check in at least every 30 days.
- PayFast: `checkout()` takes extra subscription fields, and the ITN handler passes renewals (`<kind>:renew`) and cancellations (`<kind>:cancel`) to the payment's owner.

### 1.22.0
- **OGraf** (the EBU's open standard for HTML broadcast graphics, ograf.ebu.io) next to CasparCG. Graphics control → Settings → **OGraf outputs**: every TAKE / UPDATE / OUT / NEXT / invoke also goes to RFP Manager's own OGraf renderer or to any OGraf server on the network (SuperFly ograf-server, SPX, LiveOS …), by renderer and render target (`{"layer":{layer}}`), program or preview.
- **Renderer page** `http://<this PC>/ograf/renderer?r=pgm`: load it as a 1920×1080 browser input in vMix, OBS or CasparCG (`&hud=1` shows what is loaded, `&mode=key` the key signal). Every page with the same `r` shows the same graphics; a page opened later shows what is on air.
- **OGraf Server API** at `/ograf/v1` (production network only): other OGraf controllers (SuperConductor, Companion, SPX …) can play RFP Manager's graphics too.
- Every template in the template folders is an OGraf graphic: CasparCG templates play through RFP Manager's adapter (update / play / next / stop / invokes), and real OGraf graphics – CG Motion's *Export as OGraf graphic* next to the template – are used as they are.
- **OGraf package**: `/ograf/package.zip` (all graphics, each in its own folder) to add to another OGraf server; *Upload graphics* sends it straight to SuperFly's ograf-server.

### 1.21.16
- Worm and Manhattan in CasparCG themes showed no data: CasparCG hands the data to the template as a JavaScript string without escaping backslashes, so a line break in a value broke the whole update. The chart field now separates the innings with `;`, and line breaks in any value sent to a theme template go as `\n`.
- Partnerships: `_b1_pct` / `_b2_pct` (each batter's percentage of the partnership).
- RFP Cricket CG Motion package: partnerships full screen like SuperSport's (the partnership in a team-colour box, each batter's share as a slanted bar growing out of it, overs / extras / total below); current partnership bar in the team's colour with the percentages; richer moves (an accent wipe in the competition's second colour before bars open, a light glint, letters and words coming in one by one, overshoot on the slabs).

### 1.21.15
- Partnership data for Ruan's new partnership graphics: `p_b1_fl` / `p_b2_fl` (FIRST|SURNAME), `p_b1_part` / `p_b2_part` (each batter's share of the runs, 0–1); Partnerships (FS) rows also get `p1_share` (the partnership against the biggest one) and `p1_b1_share` for slanted bar graphs.
- Player lower third data: `player_color1`, `player_text`.
- Graphics control → score bar LABEL: a proper drop-down (every option always listed, AUTOMATIC = last wicket / partnership), and a TEXT box whose typing only goes on air with UPDATE (or Enter). Current rate, required rate, both, and run rate + projected are separate options.
- Score bar moments: a wicket, a fifty / hundred, three / five wickets, a 50 / 100 / 150 partnership, the team's 50s, the end of an innings (and goals, tries, cards in other sports) go on the score bar's strip by themselves for 45 seconds (Caspar setting momentMs), then the operator's own text comes back. Switch it off with AUTO in the score bar panel (gfx action autoStrip).
- Main / Bug: "Batting card mini" and "Bowling card mini" now take the new mini cards (This over and Current batters stay on the Batting / Bowling tabs).
- RFP Cricket CG Motion package: score bar logos, score and overs move with the bar between large and mini (no fading out and back in); every graphic goes out all together instead of playing its in backwards; all animations 30% slower; standings up to 10 teams; stats lower thirds with the name on top and the numbers below; current partnership with both batters and a split bar; partnerships and fall of wickets in the batting team's and the competition's colours; logos clipped to their slabs; update transitions on every field (numbers count, text slides, logos fade, colours and bars glide).

### 1.21.14
- Graphics control → **Competition** tab (cricket): Tournament 4's, Tournament 6's, 6's This match, 4's This match, Mini Standings, Fullscreen Standings and the DRS Timer. Tournament numbers add up every scored match of the competition, the one on air live.
- Lower thirds are made for the mini score bar: taking one turns a large score bar mini first, then the lower third comes in; when the last one goes off the bar grows back. An operator's own mini bar stays mini.
- The score bar switches size in one movement (no more out-then-in), can go straight in as the mini bar (Mini scorebar → TAKE), and NEXT on it switches size. The size on air is kept on the server, so every Graphics control shows it.
- Every graphic sends the competition's colours and logo (`comp_color1`, `comp_color2`, `comp_text1/2`, `comp_logo`, `comp_name`, `comp_season`, `comp_title`): the navy and green of Ruan's designs follow the competition.
- New graphics: Mini Batting Card, Mini Bowling Card, Mini Standings (short names), DRS Timer (15 s, counts down and goes off by itself), the four tournament / match numbers. The fixture (Match Intro FS) has an Open invoke.
- Standings: BP became PTS. Squad with pictures: 11 players (6 + 5). Names come as first name and surname (`_first`, `_last`, `_fl`); the batting card marks not-out rows (`_bg`, `_runs_s`).
- RFP Cricket CG Motion package rebuilt to the 14 designs (50 templates).

### 1.21.13

- **A theme can replace single graphics**: a template named after a graphic (batter_lt.html, bowling_card.html, wipe_four.html …) plays for that graphic only, with the same data, buttons and invokes – so a whole TV package made in CG Motion (one template per graphic) loads as a theme. Other graphics keep their template.
- More fields for such templates: rows that are there (b1_on, w1_on, p1_on, f1_on, r1_on, a1_on, ball1_on … '1' / '0'), black or white text on a team colour (bat_text, bowl_text, teamA_text, r1_text, a_text …), and worm / manhattan as one chart field (chart, chart_c1, chart_c2).
- The RFP Cricket package for CG Motion (RFP Cricket.cgm + the exported theme) uses all of these.

### 1.21.12

- Graphics control **keyboard shortcuts you choose**: OPEN → *Keyboard shortcuts* (or Settings → *Assign shortcuts*), click any button – a graphic, STATS / LT of a player, a tab, PREVIEW / TAKE / UPDATE / OUT, INVOKE, ANIMATE TO / OUT, previous / next match – then press a key (Backspace: no key). The key shows on the button. A graphic's key takes it to air, and off again while it is on air; quick buttons follow the match (ON STRIKE BATSMAN LT is always the striker). Kept for the team on every PC; Settings lists and removes them.
- Timeline: a mark at the end of every over, numbered every 5 overs.

### 1.21.11

- Graphics control on **phones and upright tablets**: one column that scrolls, the tabs stay at the top and swipe sideways (◀ MATCH / MATCH ▶ at the ends), the graphic buttons two to a row, and **PREVIEW / TAKE / UPDATE / OUT always at the bottom** with the name of the selected graphic. Preview, invokes, on air and data follow under the page. Computers keep the 16:9 screen.

### 1.21.10

- Graphics control is laid out for a **16:9 screen** (1920 × 1080) and scaled to fill the window – no scroll bar, no black bars (a wider or taller window just gets more room), and Main / Bug always fits. *All match graphics* and *Match in the stream* moved to the **Production** tab; *Auto FOUR / SIX / WICKET wipes* is on the **Wipes** tab.

### 1.21.9

- **Graphics control in a new layout** (Ruan's design): the stream title and the innings in the header, tabs along the top with **PREVIOUS MATCH / NEXT MATCH** (press twice to change the match on air), the preview, TAKE / UPDATE / OUT, INVOKE 1–4 and the data on the right.
- Cricket **Main / Bug**: the score at the top, then segments – Batting, Scorebar, Bowling and Match quick graphics, the batting card of the innings (STATS / LT per batter, fall of wickets, totals), the bowling card (STATS / LT per bowler) and a timeline of wickets, fours and sixes. A segment is outlined **red while one of its graphics is on air** (green in preview) and says which. Scorebar: ANIMATE TO / ANIMATE OUT, variant large / mini and the label under the score (pick one or type).
- New graphic **Comparison at this stage** (e.g. "AFTER 4 OVERS · SA WERE 32-3").

### 1.21.8

- Match page stats for cricket: a **Worm & Manhattan** tab – the worm (runs after each over, a dot for every wicket) and the Manhattan (runs in each over, both innings side by side, wickets in red), then per innings the run rate, fours, sixes, dots, extras and best over, and the partnerships as bars.
- Phone scorecards: the batting and bowling bars are shorter – no empty band under a single row of stats, and no room kept for a photo when the player has none.
- Stream monitor: **Scopes & loudness** under the picture (waveform, vectorscope, phase, meters and LUFS) – press *Start scopes & loudness* once. *Scopes in a window* still opens them on their own.

### 1.21.7

- **Stream monitor** (Streaming → Live streams → **Monitor**): the stream's picture (sound off until you unmute it; it does not count in the analytics), the on-air clock, and the signal – bitrate now and over the last 3 minutes, input (SRT / RTMP), how many are watching, how often the signal dropped and when, restreams – with NO SIGNAL / SIGNAL WEAK / NO DATA warnings. Beside it the matches on the stream with **▶ Match starts / ■ Match ends**, and a line that says whether it is safe to end: a match still on, matches still to come, or all finished. **End stream**, Master control, Scopes & loudness and the watch page are one press away.

### 1.21.6

- Score bar: a red **FREE HIT** tag (pulsing) on top of the score box, beside the POWERPLAY tag, while the next ball is a free hit – on the large and the mini bar.

### 1.21.5

- The built-in graphics are hidden only while a theme with loaded files is in use (Templates → themes); with no theme (or an old theme folder) every built-in graphic is in Graphics control as before. Settings → Team → *Show the graphics that come with RFP Manager* still shows them all.
- Score bar: the white box under the score shows the **Bug strip / Ticker line** from Graphics control (else the last wicket, else the partnership).

### 1.21.4

- **Graphics output never shows a message on air.** When the link to the production PC drops for a moment, the output window (/live/output.html, also through the website) keeps showing what was on air instead of "Waiting for the production PC…", and carries on by itself when the link is back. Errors are no longer shown as pop-ups on the output either.

### 1.21.3

- Themes on a PC that uses RFP Manager's own template folder (no template path set): only the templates the theme holds come from the theme's folder; every other graphic keeps its own. Before, choosing a theme there sent every graphic to the theme's folder, also for templates it does not have.

### 1.21.2

- **Score bar** (Ruan's CRICKET_SCOREBAR): the white strip under the score can be typed in Graphics control (*lw_text*; empty = the last wicket, else the partnership); nothing in the dark strip along the bottom; this over's balls under the bowler's name (fours and sixes in the accent colour, wickets red, extras light); a marker beside the batter on strike; a **POWERPLAY** tag on top of the score box while a powerplay is on (P → POWERPLAY, P1 → POWERPLAY 1 …); a batter who is out stays greyed in his place until the next one walks in; the bowler is greyed once his over is done until the next bowler is chosen. New data on the score bug: `lw_text`, `bowler_done`.
- **Themes replace graphics by name**: a template in a theme with the name of one of RFP Manager's own (scorebar, slant, lowerthird …) is played by that graphic – its live data, buttons and invokes – instead of becoming a graphic of its own, and that graphic shows in Graphics control while the theme is in use. So a changed template only needs **Load folder again** on the website: the production PC copies it within a minute, no app update or restart (take the graphic again to load the new file).

### 1.21.1

- **The NAS stays mounted.** On 9 Dec the RAID 1 mirror was not mounted after a restart: /srv/nas was a bare folder on the system disk, File Sharing could not make folders and the \\NAS share looked empty. Now the website checks every minute that the NAS folder is the mirror (when /etc/fstab has a line for it, or a mirror runs):
  - not mounted → it mounts it (through a small root helper, `rfp-nas-mount`), and makes it mount on every start (the mirror in mdadm.conf and the boot image; the fstab line waits up to 60 s for it). It tries again every 5 minutes and emails the superusers (once an hour) until it is back, then emails that it is back.
  - **Universe**: a red "The NAS is not mounted" card on every tab with **Mount the NAS now** and **Make it mount on every start**; the NAS tab says where it is mounted from. When files were written into the bare folder meanwhile, the helper does not hide them by mounting over them unless you press **Mount anyway**.
  - Nothing is written to the bare folder meanwhile: new shared folders and uploads are refused with a clear message.
- The helper is installed by `sudo rfp-autoupdate` (and the nightly update) with its own sudo rule (`/etc/sudoers.d/rfp-nas-mount`).

### 1.21.0

- **Themes as folders.** Live & graphics → Templates (in the Studio on the website): drop a folder of HTML templates (with its lib, fonts and images) to load a theme, or **Load folder again** to replace its files. The files are kept on the website.
- A production PC copies the files of the theme it uses – chosen in Graphics control, the competition's theme, or the team's **Default theme** (Settings → Team) – into its CasparCG template folder (`<template folder>/<theme folder>`), within a minute or straight away when the match or theme changes, and makes a graphic for each template (fields that match a live value are linked by name). Templates → This PC shows what is in use, with **Copy now**.
- **Archive** a whole theme, or one template of a theme: it leaves the list and Graphics control and goes to the **Archived** tab, where **Bring back** returns it. **Delete** removes a theme (its files, its graphics, and the PCs' copies) or one template (its file and its graphics) for good, after asking.
- **The graphics that come with RFP Manager are hidden**: Graphics control, the vMix data sources and the button pickers list only your themes' graphics. Settings → Team → *Show the graphics that come with RFP Manager* brings them back.
- File Sharing: when the server cannot make a shared folder on the NAS (not mounted, no permission, full) it now says so instead of "Something went wrong on the server".
- Fixed: the production PC tried to copy RFP Manager's own templates every few minutes with a function that no longer existed.

### 1.20.19

- Squads tab on a computer: the two squads side by side, each player's career stats in two rows of five. On phones they stay one under the other.

### 1.20.18

- When a match goes **live**, its live numbers come up first, right under the picture and the channel, in a new **Live** tab:
  - **Cricket:** the innings score, run rate, target / need / required rate, the partnership and this over; **At the crease** (both batters, the one on strike first), the **Bowler**, then the innings' **Batting card** and **Bowling card**. The Scorecard tab still has every innings.
  - **Other sports:** both teams with the score and the game clock, then the match stats the scorer keeps (possession, territory, carries, kicks, passes …) as bars, and the latest moments.
- Team stats bars were showing without their bars on the watch page (a class name clash) – fixed.
- The lineup beside the chat no longer squeezes the score into the CURRENT MATCH line.

### 1.20.17

- Watch page: a stream with a match list no longer shows the **Full stream** section – **Finished matches** replaces it.

### 1.20.16

- Watch page in Ruan's new layout: **Matches on this stream** sits in the right-hand column under the live chat, as compact banners – both team panels with big logos, the short names stacked (*CHE / VS / GRIQ*) on the dark band and the status under them; MORE under the list. On phones and narrow screens the list stays under the channel. Matches on another day say **TOMORROW - 13:00** (or the day).

### 1.20.15

- A match with a stream now has the watch page as its own page: **/match/&lt;id&gt;** shows the stream (or, once played, the match's own video) with the matches on the stream, their stats, the fans' vote and the chat. Match cards, Watch buttons and the lineup all open /match/ addresses; picking another upcoming match on the page changes the address to that match's.
- Matches on the stream: the match on now plus the **next three**, with **MORE** to show the rest (finished matches too: the last three, then MORE).
- The score box above the stats is gone on the watch page and the match page (the match card and lineup already show the match).

### 1.20.14

- Watch page for a production that streams several matches on **one stream**: **Matches on this stream** shows each match as a banner in the match-card look (team A's panel, *TEAM A VS TEAM B* on the dark band, team B's panel, 20° slants) with **CURRENT MATCH**, **NEXT MATCH - 17:00** or **LATER - 19:00** under the names. Click one to see that match's stats (and fans' vote) under the stream without leaving the page.
- **Finished matches** below the stats, the last one to finish on top, each with its video's length. Click one to play that match in the same player behind a **stinger**: the two teams' colours and logos wipe in on the slant, and open again once the match video plays. While watching a finished match, the match on now takes you back to the live stream the same way.
- On phones the banners keep both team names (on two lines when long) and the length sits under them.

### 1.20.13

- An **Unlisted** stream still plays on the pages of its matches (match cards, match pages), so matches on an unlisted production stream no longer say *This match won't be streamed*. Unlisted streams stay off Browse, the home page and channel lists; Private streams stay for the team only.
- One stream key per production: Graphics control's score bug panel has **▶ MATCH STARTS** and **■ MATCH ENDS** for the match on air – they start / end that match's part of the production's stream (from the production PC through its link to the website). It still happens by itself when the scorer starts or finishes the match, and by hand in the production's *Matches in this stream*.

### 1.20.12

- Watch page: the picture is a little smaller, and the **fans' vote** (who wins until kick-off, player of the match) sits right under the stream and its channel, above the stats. The green button opens the match page.
- Match page in the watch page's look: one column with the picture, the stream and its channel, the fans' vote and the stats; the comments in a panel beside it (where the watch page has its chat). On phones everything stacks.

### 1.20.11

- Browse with a filter (Live / Coming up) and search results also show a stream and its match's own stream as one card.

### 1.20.10

- Live and coming streams with a match on them show as that **match's card** (the animated one that opens on hover) on Browse, the home page, search and channel pages, with the stream's title and channel under it. A stream and its match's own stream show once.
- Match live streams are named **SPORT: TEAM A (AGE) VS TEAM B (AGE) - COMPETITION**, always in capitals, with no age group for Adults, 1st class or Pro sides (e.g. *CRICKET: PROTEAS VS BANGLADESH - BETWAY SA20*, *RUGBY: GREY (U16) VS SHIMLA (U16) - …*): every per-match stream, and a production's stream of one match when it has no title of its own.

### 1.20.9

- Player stats bars use tag icons like the player cards: the role as an icon (bat, ball, gloves, all-rounder), **C** for the captain and the player's own tags (Overseas as a plane) next to the name.
- Phones: every stat now sits inside the slanted bar (narrower stats area and slightly smaller numbers).

### 1.20.8

- Player stats bars: the dark bar is slanted at both ends like the design, with nothing behind it (no grey block around the slants).
- The club's logo stands clearly behind each player in the stats bars (no longer faded and blurred).
- Phones: the stats bars are taller and their stats sit in two rows of five inside the bar, so nothing runs off the screen; the shirt number moves in front of the name.

### 1.20.7

- Match pages: the squads are now a **Squads** tab of the stats (the first tab before play) in Ruan's single-line player stats bars instead of player cards: each player's career numbers in one line – batters MAT, RUNS, HS, AVG, SR, 100s, 50s, 4s, 6s, NO; bowlers MAT, WKTS, BEST, ECON, AVG, SR, 5W and their batting; all-rounders a mix – with captain, role and the competition the numbers are from, and the shirt number in the flag. After the start the scorecard (or the match tabs) comes first and Squads stays a tab.

### 1.20.6

- Match stats under streams and on match pages use Ruan's **player stats bars** (PLAYER_STATS): the headshot on a 20° panel in the team colour (stepping out over the top; the team logo when there is no headshot), FIRST SURNAME in the accent, up to ten stats as label over value, and the shirt number in a flag on the right (a thin slant when there is none). Cricket: the scorecard's batters (R, B, 4s, 6s, SR, with how out / on strike / not out) and bowlers (O, M, R, W, Econ) are bars; other sports: the Players tab shows each player's stats for that sport the same way. A bar opens the player's page when player profiles are on. On phones the bars grow and the stats scroll sideways.

- Match pages show only the stream's picture (no second page header, no second chat – the match page has its comments), with the stream's title, LIVE / OFFLINE and its channel (logo, subscribers, Subscribe) under it, like the watch page.
- Before a match has been played its page plays the stream itself, with the countdown card; the match's part of the recording (?m=) only once the match is over (it showed *This match video is not ready yet*).
- Player pages: the team logo sits in the middle of the right-hand panel.

### 1.20.5

- **Ruan's graphics are the defaults** – on CasparCG and in the browser overlay (output link) alike:
  - *Score Bug* is now the large ⇄ mini score bar (template rfp/scorebar). Graphics control's score bug panel has **MINI** and **LARGE** next to TAKE / UPDATE / OUT; the old bug stays as *Score Bug – classic*.
  - *Squad* (per team) is the squad-with-pictures design; the old team sheet is *Squad / Team Sheet – classic*.
  - *Standings / log (FS)* is the standings design; the old table is *Log table – classic (FS)*. *Both squads (FS)* is the two-team squads design.
- Match pages:
  - the match's stream (with its countdown before kick-off) is at the top when the match is on a public stream – a match whose own match stream is not public now falls back to the production's stream, so these matches no longer show only the banner;
  - a match without a stream says so under the banner (*This match won't be streamed …*);
  - the stats (by sport) and the **squads** as player cards sit straight under the picture, Fans and Comments beside it; the picture is smaller on desktop.

### 1.20.4

- Competition pages get a **Teams** tab: every team that has a match in the competition, as team cards (A–Z), next to Fixtures, Results and Log.

### 1.20.3

- Player pages have a new heading (Ruan's PLAYER_PROFILE design): a slim band with the headshot on a 20° panel in the team colour (stepping out over the top), the first name in light italic and the SURNAME in bold in the accent colour with the player's tags (shirt number, role, captain, own tags), and the team logo on a panel on the right. Under it: team, role, nationality and batting / bowling style.
- Career numbers: players get *Career numbers* (one row per season of a competition: matches, runs, HS, average, balls faced, 100s, 50s, 4s, 6s, balls, runs conceded, wickets, best, 5w) plus batting and bowling style and where the numbers came from (Players → Career stats).
  - The player page shows the career in tiles (matches, runs, highest, average, strike rate, 100s/50s, wickets, best, economy) and as Batting & fielding and Bowling tables per season with a Career row. Averages come from dismissals, strike rates and economy from balls, best bowling by wickets then runs.
  - Player cards show two headline numbers: runs and strike rate for batters, wickets and economy for bowlers, runs and wickets for all-rounders.
  - Graphics: batter, bowler and player lower thirds get `player_career_line` (e.g. *SA20 CAREER 22 M 649 RUNS SR 140.17 · 6 WKTS ECON 8.36*) and `player_career_runs`, `_hs`, `_avg`, `_sr`, `_100s`, `_50s`, `_wkts`, `_bb`, `_econ`, `_bowl_avg`, `_matches`, `_comp`.

### 1.20.2

- Update animations: when a value changes while a graphic is on air, the template can animate it by itself.
  - The cricket score bug: the score rolls, a wicket flips the number and lights up the score, and batter runs, bowler figures and overs animate. The newest ball pops in and the ticker line wipes in.
  - The sport bug: scores roll and light up when they go up, tennis points flip, games roll, and the break/set point flag zooms in.
  - The lower third: both lines wipe when the text changes.
- Your own templates: add `data-anim="roll-up"` (or flip, fade, pop, count…) to any element with `data-f`. See *Update animations* under Templates; `templates/rfp/anim-gallery.html` shows them all.
- Lottie templates: `update` and `update:<keys>` markers play when those values change.
- Switch them off in Graphics control → Settings, or in Connections → CasparCG (*Update animations*). For one graphic, set `_anim` to `0` in the Data panel.

### 1.20.1

- New cricket **Score bar (large ⇄ mini)** built to Ruan's two designs (template rfp/scorebar.html, 1920×1080, every slant at 20°), updating every ball:
  - It comes in **large**, along the bottom of the screen. The batting team's side has its logo and both batters (SURNAME, runs, balls); the navy box has the team v the opponent, the score, the overs and, on a white strip, the last wicket (name, runs, balls; the partnership before the first wicket); the bowling team's side has the bowler (figures and overs) and its logo. A dark strip under it carries the ticker text.
  - The **Mini**, **Large** and **Toggle size** buttons (or NEXT) animate it to the **mini** bar (both team logos, the score and the overs) and back: the sides close into the middle and the other size opens out of it. A new ball only changes the numbers, never the size.
  - It uses layer 20 like the score bug, so taking one replaces the other. Team sides are in the team colours, with the text in black or white to suit.

### 1.20.0

- Three new full-frame TV graphics built to Ruan's designs (template rfp/slant.html, 1920×1080, transparent outside the shapes, every slant at 20°), filled in live from RFP Manager:
  - **Standings – slanted (FS)**: competition logo and name, SEASON n STANDINGS, then POS, logo, TEAM, P, W, L, DIF and BP. In cricket DIF is the net run rate, worked out from the scored matches (an innings bowled out counts its full overs); otherwise it is the points difference. Today's two teams are shown in their colours. Bonus points show 0 until the competition's bonus rule is set.
  - **Both squads – slanted (FS)**: the two teams side by side in their colours, 11 names each, first name light and SURNAME bold. The scorer's team sheet when there is one, else the squad.
  - **Squad with pictures – slanted (FS)**: one team, SQUAD vs the opponent, 10 players (5 + 5) with headshots and surnames; the team logo when a player has no headshot.
- Cricket standings sort by points, then net run rate.
- Templates carry their own Barlow fonts (templates/rfp/lib/fonts), so CasparCG shows the right type.
- Website player cards: the secondary colour is checked with proper (gamma-corrected) brightness, so a dark green no longer gets used for names on the dark bar.

### 1.19.4

- Team, club and competition pages have tabs: Fixtures, Results, Players (Teams for a club, Log for a competition). The tab is kept in the address (?tab=players).
- Player cards: the role icon sits in a tag again; players get their own tags (player field "Tags", e.g. Overseas, U23, Wildcard; Overseas shows a plane).
- Hover: the panel turns to the team's secondary colour, and the player grows from the bottom so there is never a gap above the name bar.

### 1.19.3

- Player cards: a gradient in the team's colour behind the player, a soft glow around the player, and the logo behind blurred like depth of field.
- Role icons (bat, ball, wicketkeeping gloves, bat and ball for all-rounders) big in the panel's corner; other positions stay as words.
- On hover the player lifts, the glow grows and the background dims; the bar, tag and icon shift. Tapping opens the player's page.
- Team pages: search the players, filter by role and sort (squad order, surname, first name, shirt number, role).
- Phones: a taller name bar and bigger names.

### 1.19.2

- Player cards on the website: the headshot on a 20° panel in the team's colour (no headshot: the team's logo), the first name over the surname in the team's secondary colour on a dark bar, and the team's logo in a slanted tag.
- Tags for the shirt number, position and captain. These are per team: a player in two teams gets a card for each on their profile page.
- Team pages list their players as cards, when the production team shows player profiles.

### 1.19.1

- Opening a match always goes to its live page (/match/…): the stream at the top, then the fan vote, stats and comments. The Watch button under match cards goes there too, instead of the bare stream page.
- The stream page links to the match on it: "<match>: stats, fan vote & comments ›".

### 1.19.0

- Watch page: the match card is the holding slide. Before the stream it shows open, with a countdown to the start (and the stream's slate music).
- When the picture arrives, the card closes (the two teams' colours meeting at the 20° slant), then the two halves slide away to show the video.
- The same in reverse when something comes in: slates, advert breaks, technical difficulties and the end of the stream close the card over the picture, then open on what comes next.
- The card shows the match running in the stream, else the next one not finished. Streams without matches keep the usual slates.

### 1.18.1

- Live streams: add matches to a stream by hand (Production → "Matches in this stream" → + Add matches, or "Add to live stream" on a match), including matches at another venue; take one out with ✕.
- Cutting a stream into one video per match: "Next match" ends the match that is running and starts the next one at the same moment; Starts now also ends the one still running.
- Website match cards (open): the match's name on top with its date below.

### 1.18.0

- Match lists: choose to show 20, 50 or 100 matches (remembered per browser); competitions are no longer cut off at 20.
- Fixtures without teams yet show as TBC.
- Teams without a logo show their sport icon.
- Match centre redesign: video player (or match banner) stays at the top while scrolling; on desktop Fans and Comments sit beside it with full-width Stats below; phone order is player, fans, stats, comments.
- Match comments (sign in to comment) and an embed mode for the watch page.

### 1.17.8

- Logs (competition page in the Studio and on the website, the Log graphic, the vMix / data standings): every team with a match in the competition, and every team on the competition's Teams list, is in the log from the start on nothing; points and results only count when a match is completed.

### 1.17.7

- vMix / data API read through the website: the list of addresses (and a tournament's match / standings / live links) now point back through the website with the PC's id, instead of the PC's own 127.0.0.1 address.
- Website match lists are sorted by date: fixtures soonest first, results latest first.
- Match cards show the competition at the top (like the date) with a sport icon: a simple built-in one, or your own per sport under Settings → Production team → Sport icons on the website.
- Soft shadows behind logos on match cards, team / club / competition cards and banners, and the Studio's match banners.

### 1.17.6

- Search and filters on the website's list pages: Matches (live / fixtures / results, sport, competition, age group), a team's, club's or competition's matches, Teams & clubs (kind, sport, age group), Channels (category) and Videos (channel). Filters only show when there is something to choose; the page stops refreshing itself while you type.

### 1.17.5

- Studio: match banners on Fixtures & Results and a production's page fill the panel's width (a day with one match uses the whole width; several share it).

### 1.17.4

- Teams & clubs: at most three cards across (two on a tablet, one on a phone), and the cards are bigger (84px, names on up to two lines).

### 1.17.3

- Browse → Matches shows what is next: live matches first, then the coming ones soonest first, then the latest results ("Next first").
- Descriptions for matches and competitions (public). A match without its own uses its competition's; it shows on the open match card and in the match centre, and the competition's under its banner. A match with neither still shows its streaming production's description.

### 1.17.2

- After an update, an open Studio or website page that still runs the old code (Cloudflare tells browsers to keep files for 4 hours) loads itself again once, at a fresh address, so new looks show straight away. Pages are no longer kept by the browser at all.

### 1.17.1

- vMix / data API: pictures (logos, photos) now point to the website server (the address the production PC is linked to) instead of the PC, so they load wherever the data is read. `?images=local` gives the PC's address as before; `?images=file` still gives the file on the PC.

### 1.17.0

- Studio: Fixtures & Results, a production's matches and the crew's match lists show each match as a banner, like the dashboard (side by side where there is room; Score, Results, Put on air and Rundown under each).
- A tidier website: a shorter menu (Home, Browse, Matches, Teams, Channels, Following, Book services; Videos are under Browse, Software in the footer, Subscriptions in the account menu and the list of your channels), a short search box, Browse's drop-downs behind a Filters button, only Watch or Match stats under a match card, team cards without the company name, and fewer help sentences.

### 1.16.1

- Team, club and competition cards are lower again (56px).

### 1.16.0

- Every slant on the website is at 20°: buttons, fields, tabs, tags, cards, panels and the match cards (public/js/slant.js gives each slanted thing its own slant from its height; tall panels only have their corners cut, at the same angle, so nothing inside is hidden).
- Team, club and competition cards open like the match cards: closed they are the team's colour with its logo and tags; on hover (or the first tap on a phone) the colour slides back behind the slant and the name, club and Follow come in.
- Sports show as tags (with the age group) on teams and competitions, on the cards and at the top of their pages.

### 1.15.2

- Team, club and competition cards are a fixed, low height (one line for the name, the full name on hover) with more room between the slant and the text.

### 1.15.1

- Slimmer team, club and competition cards (Follow on the right) and a shorter banner at the top of their pages. Matches stay 16:9.

### 1.15.0

- Team, club and competition pages on the website in the match cards' look: the top of the page is a banner on the team's colour with a big faded logo and the logo itself, slanted against a dark panel with the name, an age group tag, followers and Follow, and a stripe of the secondary colour; it opens like a match card the first time the page shows.
- Teams & clubs (and a club's teams) are shown as cards the same way; on hover the colour side widens.
- The log shows each team's logo and a stripe of its colour; the headings and points are in the accent colour.

### 1.14.2

- Match cards: each team has its own age group tag above its name (a team without one uses the competition's), so a U19 side against a senior side shows both.

### 1.14.1

- Match cards: when a card opens, the competition's logo grows into a faded watermark across the middle (instead of moving to one team's corner), and the age group shows as a tag (per team since 1.14.2).

### 1.14.0

- Match cards: clicking a match that has a stream opens its watch page – the live picture and chat with the match's stats under it, or, once it is over, the match's own part of the recording (it starts where the match was marked as starting, also when one stream carries several matches). A match without a stream opens the match centre as before.
- The open card shows the production's description when the match's stream is on the website.
- Long sport names (Rocket League) shrink to fit; the names and text on the open card are centred.
- A team with its own name (several teams in one club, as in e-sports) is no longer called by its club's long name on the website and in full-frame graphics.

### 1.13.0

- Matches on the website (Matches, the home page, channels, teams and search) are 16:9 cards. Closed, each team's half is on its colour with its logo, the competition's logo sits on the split, and a tag shows the date and time (the score and LIVE while a match is on, FULL TIME after).
- Hover over a card (or tap it once on a phone) and it opens: the competition's panel slides in on its colour with the competition's name, the date, time and venue, both teams' names (or the score), the sport, and the logos in the corners. Click (or tap again) for the match centre.
- The colours come from the teams' and the competition's primary colours (text colours too, when set).

### 1.12.0

- New dashboard design. Coming up and Live & today show each match as a banner: both teams on their colours with their logos, the competition's logo (or the score once it starts) and the status between them, and the date and time, competition, venue and sport underneath. Live & today keeps Score, Put on air, Graphics and Rundown under each match.
- Coming up shows the next three matches and Upcoming productions the next three productions, each with MORE ▶ for the rest.
- The menu says Production Portal next to the logo, and its section names are in the accent colour with more room between them.
- On a phone the banners use each team's abbreviation.

### 1.11.10

- **Rocket League: a player who leaves keeps their stats until the next game starts.** Before, their score, goals, saves … vanished from the stats board, the post-game scoreboard and the game kept in Rocket League stats as soon as they left. Now they stay (marked *LEFT*, greyed in the boost bars, no boost, not in the team's boost average) and only go when the next game starts (a new game id, the score or the clock going back to the start). A player who comes back under a new id keeps one line.

### 1.11.9

- **Crew to pay: one heading per person.** A crew member's gigs and expenses are always together under their name – also when an expense comes from their own login while their crew record has no (or another) email, or the *Paid by* name is typed a little differently. Lines under a person are in date order.

### 1.11.8

- **Expenses now count in what you still owe crew:** Quotes & invoices → **Crew to pay** lists, per person, the fees for finished productions **and the expenses they paid themselves** – approved expenses are added to what you owe them (and to the *Crew still to pay* total, with the expenses shown underneath) until you press **Paid back**; expenses still waiting are listed greyed out with an **Approve** button and are not counted yet. An expense added by an Admin for someone else (*Paid by: Sam Camera*) goes to that crew member. A crew member's own *What I'm owed* now finds their expenses however the email was typed.

### 1.11.7

- **Cricket: field placings and where the ball went – graphics like the cricket games, without tracking kit.** The scorer (Live → Cricket scorer → Score) has a new **Field & where the ball went** panel with a drawing of the ground:
  - **Where the ball went:** tap the ground, then press the runs – the shot goes with the ball (or *On the last ball* to add it afterwards; ✕ takes it off). The striker's earlier shots show faintly.
  - **Set the field:** pick a standard field (T20 powerplay, middle and death overs, new ball, one-day, spin attacking / defensive), drag fielders, tap the grass to add one, double-tap one to take it off, ⇆ turns it round. Every change goes to the graphics at once and can be undone. **Each bowler's field comes back when he bowls again** (switch in the panel).
  - A field is kept for a right-hander and is drawn the other way round while a left-hander is on strike (the player's batting style, e.g. "Left-hand bat"). Positions get their names (cover, deep midwicket …) and the fielders outside the 30-yard circle are counted.
- **New cricket graphics (group Field):** **Field Map (corner)** – a small ground next to the score bug with every fielder, the striker and the last ball, updating by itself (new template `fieldmap.html`); **Field Placings (FS)** with every position named; **Field Change (LT)**; **Last Ball (LT)** – "RABADA TO DU PLESSIS, FOUR THROUGH COVER"; **Wagon Wheel (FS)** for any batter (fours, sixes, 1s 2s 3s, off / leg side %); **Batter Milestone + Wagon Wheel** – FIFTY / HUNDRED with the batter's wagon wheel, ready to put on a *fifty* / *hundred* game trigger.
- The score bug data (and vMix / CSV) also carries `last_ball_text`, `last_ball_region`, `field_name` and `field_outside`, so any template or vMix title can show the last ball. Drawing code for your own templates: `templates/rfp/lib/cgx-field.js`; the ground and the positions: `shared/cricketfield.js`.

### 1.11.6

- **Every tournament has its own data address – every match a row:** `/live/api/vmix/tournament/<id>/all` gives one row per match of the tournament with every value of that match (the same keys as `/match/<id>`, plus `match_id`, `match_name`, `match_date`, `match_status`, `match_score` …; every row has the same columns). In vMix's Data Source Manager add it as JSON and pick the row – the match – and the title shows that match. `?keys=` / `?only=` for fewer columns; `.csv` / `.tsv` for spreadsheets.
  - Each tournament's page (Sport → Competitions) has a **Data for vMix & spreadsheets** card with copy buttons: the address on the production PC, the same address **through the website** (works from anywhere while the PC is linked: `?pc=…&key=…`) and the Google Sheets `=IMPORTDATA(…)` formula – for every match, the summary, the log table and its match being played.
  - Settings → Connections → vMix Data Sources lists **every tournament's own address** (PC and website), and the tournament picker shows the new address.
- **Fixtures & results on the public website per tournament and per match:** new **On the public website** choice (Show / Hide) on competitions and on matches. A match's own choice wins, then its competition's, then the team setting *Show our matches on the public website*. So a tournament can be shown on regemarkfp.com without showing every match of the team, and one match can be hidden. Shown competitions can be followed. The bulk bar on the lists changes it for many at once.
- **Rocket League – team names, logos and colours stay together:** when the game's team names show our teams on the other sides (e.g. Mammoths blue, Test orange), the controller swaps the teams – name, short name, colour, logo and series wins – so the scorebug never shows one team's name with the other team's logo. New switch *Put the teams on the sides the game shows* (on by default).
- **Rocket League – team logos from Fixtures & Results everywhere:** the logos the controller takes from the match's teams (`/media/…`) now load in CasparCG templates (file pages) and pages opened from another machine too, from RFP Manager's own address.

### 1.11.5

- **Rocket League results by hand, no hand scorer:** a Rocket League match never opens the hand scorer any more. On the production PC *Score* opens the Rocket League controller; through the website it opens the new **Results** page (`#/rlmatch/<match>`, also *Results & player stats* on the match, *Results* in Fixtures, *RESULTS ›* on the controller and the Series tab of Rocket League stats). There every game of the match is typed in or corrected: which team was blue, the goals of each side, overtime, finished or still being played, and optionally each player's score, goals, assists, saves, shots, demos and MVP (*Add the team sheets* fills the players). The match format (single game, best of 3 / 5 / 7 / 9) is chosen there too.
- **The match's final score follows the format:** best of 3, 5, 7 or 9 – the series score (games won); a single game – the goals of each team. It is worked out from the kept games on the PC and the website whenever a game changes, by the controller or by hand.
- **How often a game goes to the stats and the website:** new **Update stats** choice on the controller and the remote – on goals only, or goals plus every 5 s, 10 s, 15 s, 30 s (default), minute or 2 minutes. A goal is now also seen from the score changing (not only from the game's goal event), and a new game is seen from its game id even when the feed sends no *match created*, so every game of a series keeps updating. The controller shows when the stats were last updated (*Updated 20:14:05: game 2 · … \**).
- **Remove last game** on the controller and the remote (click twice; also a keyboard shortcut): deletes the last game kept for the match on air and takes back its series win. A game being played that is removed is not kept again until the next game starts (*Keep this game now* keeps it).
- **Fix: one game is one record.** A game being kept could start a new record (so another game played in the stats) on the timer updates when the game feed sent *match created* / *initialized* again during the game. The game being played now always carries on in its record while it is the same game (the same game id; without ids: the scores and the time played never go back), also after a restart of RFP Manager. Extra games kept before this can be deleted with *Remove last game* or on the match's Results page.
- Best of 9 on the controller.

### 1.11.4

- **Scoring a Rocket League match opens the Rocket League controller:** the *Score* buttons of a Rocket League match (Fixtures, the match page) and the PC's `/scorer` short link open `/rl/control?fixture=<match>`, which takes that match on air and fills the teams, title, best-of and series. Graphics control stays the graphics page for every sport. The controller links to *Hand scorer ›* (the Rocket League hand scorer, for when there is no game feed) and *Graphics control ›*. Through the website the Score button still opens the hand scorer (the controller runs on the production PC).
- **Rocket League minimap only with the SOS plugin:** Psyonix's official Stats API sends no car or ball positions (only where a ball touch or a boost pickup happened), so the minimap is now hidden with that feed – on air (CasparCG / OBS overlay) and on the stats page – instead of showing cars where they last touched the ball. The Minimap switch on the controller and the remote says *needs SOS* while the official API is the source. With the SOS plugin (BakkesMod, or a relay of it) the minimap shows the live positions as before.

### 1.11.3

- **Rocket League matches in the Rocket League controller:** a **Match** bar on the control page (and on the remote) lists every Rocket League match in Fixtures in time order (on air, live ● and finished ✓ marked). Choosing one **puts it on air** in Graphics control and fills the controller: both teams (name, short name, colour, logo), the title from the competition, the series length (new *Best of* field on Rocket League matches) and the series score from the games already kept for it. **Next match ›** goes to the next match that is not finished (shortcut and macro too: `{ do: 'rocket', method: 'nextmatch' }`, or `method: 'match', target: <match id>`).

### 1.11.2

- **Rocket League stats while the game is played:** a game is now kept on **every goal and every 30 seconds, whichever comes first** (from kick-off), as one record marked *Still being played*; when the game ends the same record gets the final numbers and the winner. Nothing is kept before kick-off, a player linked by hand stays linked, and after a restart of RFP Manager the same game (by its game id) carries on in its record.
  - **Sport → Rocket League stats** shows a green **\*** next to every value that includes a game still being played (players, teams, series, the game's score, "playing"), with a note above the table; the \* goes when the game is finished. A game still being played counts no win and does not change the series result. Export CSV has a *Not final* column.
  - vMix / CSV: `not_final` (`*` or empty) on `/rl/players`, `/rl/teams`, `/rl/games`, and `series_not_final` on `/rl/series`.
  - A game left before it ended (a new match started) keeps its \*: finish or delete it under All games.

### 1.11.1

- **CSV and TSV for spreadsheets:** every data address (`/live/api/vmix/…`, now also `/live/api/data/…`) comes as a table file too – add `.csv` or `.tsv` (`/live/api/data/matches.csv`, `/live/api/data/tournament/<id>/standings.tsv`, `/live/api/data/rl/players.csv` …) or `?format=csv`; `?download=1` saves it as a file. One header row with every column, then a row per record; text with commas or quotes is quoted, and nothing that starts with `=` or `@` can act as a formula.
  - **Google Sheets:** `=IMPORTDATA("https://<website>/live/api/data/matches.csv?pc=<production PC>&key=<screen key>")` – Google fetches it through the website, which passes it on to the production PC. Settings → Connections → vMix Data Sources → *Spreadsheets* on the website (with the PC chosen) gives the formulas ready to copy. Excel / LibreOffice on the PC's network can use the PC's own address.

### 1.11.0

- **Score reader (OCR)** – Live & graphics → **Score reader** (`/ocr`, on the production PC): reads numbers and short words off a picture and turns them into live values, with nothing to install.
  - **Pictures:** a capture card or webcam (the game PC's output, or a camera pointed at the venue's scoreboard), a **screen or window** on the PC (the game itself, a scoreboard program), or **NDI** through NDI Tools' *NDI Webcam Input* (the NDI source then shows up as a camera).
  - **Boxes:** draw a box over each number (drag to move, corner to resize). Each box reads as **LED digits** (seven-segment scoreboards, with a slant setting for italic displays and mm:ss for clocks), **taught characters** (a game HUD or any fixed font: type what the box shows and press Teach, once per character – digits, team codes, "HT") or **picture match** (take a picture of the half-time / full-time screen; the box then gives its text, e.g. HALF TIME, whenever it looks the same). A value only changes after it reads the same several times in a row (Steady), and the black-and-white picture of the selected box shows what the reader sees.
  - **Every box is a live value** `{ocr_<key>}` (templates, triggers, dashboards, vMix Data Sources), and a box can **replace a value of the sport** on air (`scoreA`, `scoreB`, `clock_text`, `shot_text`, `teamA_short`, `period` …): while the reader sends fresh values, every graphic, template and vMix address uses the scoreboard's number instead. "Replace sport values" switches that off; when the reader stops (15 s) nothing is replaced any more.
  - **Profiles** start from **EA FC HUD** (home / away code, both scores, the match clock, added time, half-time and full-time screens), **LED scoreboard** (home, away, clock, period), **Basketball board** (+ shot clock, quarter, fouls) or nothing; one is active.
- **Rocket League stats keeping:** every game of a series is kept when it ends (Rocket League control → *Keep every game's stats*, on by default; **Keep this game now** / the remote's *Keep game stats* or a shortcut by hand). A game is a **Rocket League game** record (Sport → Rocket League stats → All games): the series (the Rocket League match on air in Fixtures), the competition, game number, both teams, the score, overtime, arena and every player's line (score, goals, assists, saves, shots, demos, touches, MVP). Corrections are made on the record.
  - Players count for the right person through their **gamertag** (new field on Players), else their name; the side is matched to the right team by its players.
  - The match in Fixtures gets the **series score as its result** (Live, then Completed when a team has won the best-of), so fixtures, results, log tables and the vMix match addresses show it.
  - **Sport → Rocket League stats:** Players (games, wins, MVPs, score, goals, assists, saves, shots, shooting %, demos, per game; sort by any column), Teams (series won, games, W / L, goals for and against), Series and Games, filtered by competition, series, team, player and dates; Export CSV.
  - **vMix:** `/live/api/vmix/rl/series` (the series on air: a row per player with their totals and the series score), `/rl/players` (leaderboard, `?competition=` `?limit=`), `/rl/teams`, `/rl/games`.

### 1.10.1

- **vMix Data Sources for any match and tournament**, not only the match on air (same key rule; every value text):
  - `/live/api/vmix/matches` – **every match**, a row each with the same columns: date, time, status, live / on air / finished, competition (+ logo), venue, both teams (name, short, logo, colour), score (cricket: each side's innings), period, status text, winner, and the address of that match's values. Filters: `?status=Live`, `?date=today` (or a date), `?from=` / `?to=`, `?sport=rugby`, `?competition=<id>`, `?team=<team or club id>`, `?q=` (name), `?limit=`.
  - `/live/api/vmix/match/<match id>` – **every value of that match**, one row, exactly as a graphic would get it if it were on air (score, teams, clocks, line-ups, stats …). Also `/match/<id>/teams`, `/match/<id>/graphic/<graphic id>` and `/match/<id>/rows/<graphic id>` (batting card, line-up … of that match), or `?match=<id>` on any address.
  - `/live/api/vmix/tournaments` – every tournament (competition) with its matches played / live and its addresses; `/tournament/<id>` its matches, `/tournament/<id>/standings` its **log table** (pos, team, short, logo, colour, P W D L PF PA +/- Pts, with the competition's points for a win / draw / loss) and `/tournament/<id>/live` the values of its match on air (else the one being played, else the next).
  - Settings → Connections → vMix Data Sources lists them, with a match and a tournament picker that give their addresses.

### 1.10.0

- **Vercel in front of the website** (`deploy/vercel/`, see its README): the website's address (regemarkfp.com) can point at Vercel, which passes every request on to the home server through a second tunnel address (e.g. `origin.regemarkfp.com`). The server, database, NAS, streaming and Cloudflare tunnel stay as they are – Vercel cannot run RFP Manager itself (no long-running server, WebSockets, disk or streaming).
  - Vercel adds a secret header (`RFP_EDGE_SECRET` on Vercel and in `/etc/rfp-manager/env`); only requests with it are treated as the visitor's: the website's host name (sign-in cookies, links), the visitor's address, https. Without it nothing changes.
  - Vercel's CDN keeps fonts, logos and pictures the server marks public; pages, the API and anything that sets a cookie are never kept.
  - Live connections: Vercel does not pass WebSockets on, so pages get `rfp_ws=<RFP_EDGE_WS_HOST>` and the Studio, live screens and Rocket League pages connect straight to the server there.
  - `https://<site>/healthz` shows `"edge":"vercel"` when the secret matches. Big uploads stay on `admin.` and `sharing.` (straight to the tunnel).

### 1.9.9

- **Rocket League remote** (`http://<production PC>:<port>/rl/remote`): run the Rocket League graphics from any browser on the network – a phone, a tablet or another PC – while the game stays connected to the production PC. It has the operator essentials: game connection (source and address), score, clock and **series wins** (− / +, swap sides, reset), the **graphics switches**, the **moments** (goal stinger per team, transition, kick-off GO, overtime, winner, event icons, capture the post-game scoreboard), match and team names / tags / colours, and the live players. Big buttons for touch screens.
  - **PIN**: set it on the control page (**Remote & shortcuts** → PIN, 4 to 12 letters or numbers; **Turn off** switches remote control off). The remote page asks for it once and remembers it on that device (**Lock** forgets it). Only a salted hash is kept on the PC, five wrong PINs from one address wait a minute, and a new PIN locks every remote out. With the PIN the remote changes the match and the graphics; the theme, CasparCG, outputs and shortcuts need a sign-in. Signed in to RFP Manager, the remote needs no PIN. **Just watch** shows it without control.
  - The Remote & shortcuts tab lists the remote page's addresses on this PC's network, and warns when this PC only answers itself and Tailscale devices (Settings → This machine → Who can reach this app → the local network).
- **Keyboard shortcuts** on the control and remote pages, the same for every operator: 1–9 the graphics on / off, Q / W goal stinger blue / orange, T transition, G kick-off GO, O overtime, Z / X winner, I event icons, P capture the scoreboard, A / S series win + blue / orange (series −, swap sides and reset series can have keys too). Change them in **Remote & shortcuts → Keyboard shortcuts** (click, press the key; Backspace = none; **Default keys**). Each button shows its key and flashes when the key is pressed; they do nothing while you type in a field.
- **The Rocket League control page in tabs**: **Control** (match, teams, graphics and moments, program preview, live players), **Customise** (theme & branding, logo, graphic colours, with a preview beside), **Outputs** (CasparCG layers, OBS browser sources) and **Remote & shortcuts**. The address keeps the tab (`/rl/control#custom`).
- Fix: the minimap no longer throws an error drawing in a hidden preview.

### 1.9.8

- **vMix Data Sources**: vMix can be a graphics machine with everything RFP Manager knows. In vMix's Data Source Manager add a **JSON** source with one of these addresses (interval 1 second), then bind the fields of a GT title to its columns. Every address returns a table (an array of rows, every value text), free from the production PC and with `?key=<screen key>` from another machine:
  - `/live/api/vmix/values` – every live value in one row (score, teams, clocks, devices, timeline, custom variables, Rocket League …); `?keys=score,overs` for just those columns in that order, `?only=teamA_,bat_` by prefix
  - `/live/api/vmix/teams` – team A and team B, a row each (name, short, logo, colours …)
  - `/live/api/vmix/graphic/<graphic id>` – what a graphic sends, one row, with `onair`. It shows the same batter / player / innings / team as the one on air, or the one asked for (`?playerId=`, `?innings=`, `?team=`, `?stat=`)
  - `/live/api/vmix/rows/<graphic id>` – its numbered lines as rows (batting and bowling cards, line-ups, partnerships, fall of wickets, standings, fixtures, start lists, results …), the graphic's own list first, `?rows=<prefix>` for another (e.g. `stat`)
  - `/live/api/vmix/onair/lt` (`/fs`, `/bug`, `/wipe`) – the graphic of that kind on air now with its data (one title in vMix for every lower third); `/live/api/vmix/onair` lists everything on air
  - `/live/api/vmix/list` (a row per value: key, value, group), `/live/api/vmix/graphics` (every graphic with its addresses) and `/live/api/vmix` (these addresses)
  - Pictures (logos, photos) come as full web addresses on the website server (the PC's linked website); `?images=local` gives this PC's address, `?images=file` the file on this PC when vMix runs on it. Settings → Connections → **vMix Data Sources** lists the addresses for this PC and for each graphic.

### 1.9.7

- **Scopes meters to broadcast standards** (RFP Manager's /scopes and RFP Scopes 1.0.4): the colours sit on the scale, so a level lights only the zones it reaches – green below the alignment level, yellow up to the highest permitted peak, red above it, with a line at −1 dBFS (the true-peak limit for delivery, EBU R128 / streaming). Choose the standard under the meters: **EBU R68** (−18 dBFS reference, −9 max), **SMPTE RP155** (−20 reference, −10 max) or **Streaming** (−18 reference, −6 max). The peak numbers take the colour of their zone, the short-term and integrated loudness turn green within ±1 LU of the target, yellow a little off and red far off, and the Peaks check warns above the permitted peak and fails over −1 dBFS.

### 1.9.6

- **RFP Scopes 1.0.3**: NDI pictures show (1.0.2 read the picture buffer on the wrong thread: "CoreWebView2SharedBuffer members can only be accessed from the UI thread").
- **RFP Scopes 1.0.2**: starting up it waits for the NDI sources and opens the first one (it no longer tries a camera on its own – that gave "Timeout starting video source"); a camera you chose and then left no longer shows an error later. While an NDI source has not shown a picture, the screen says what is happening (connecting, nothing arriving after n seconds, sound only …). RFP Scopes has its own icon (a scope screen with a trace, in the RFP Manager / Regemark Replay style: `tools/scopes/scopes-icon.svg`). RFP Scopes now keeps a log (`%LOCALAPPDATA%\RFP Scopes\scopes.log`: the NDI runtime, each source opened, pictures and sound received, any error) for finding problems.

### 1.9.5

- **Universe → NAS** shows the storage map too (RFP slants: a shade per NAS folder, free space dark, files lighting up while written and read), with the used / total space above the Space, Mirror and folder cards.
- **No "RFP" next to the logo** – the logo says it already: the Studio's menu reads "Manager", and the Universe, File Sharing and Scopes headers just "Universe", "File Sharing" and "Scopes" (RFP Scopes 1.0.1).

### 1.9.4 (includes 1.9.3)

- **RFP Scopes – its own Windows app and its own release** (tag `scopes-v1.0.0` on this repo: `RFPScopes-Setup.exe` or the portable `RFPScopes-Windows.zip`; its version is in `tools/scopes/VERSION`, built by `.github/workflows/scopes.yml`). A broadcast monitor: pick an **NDI source** on the network (needs the free NDI Tools from ndi.video/tools) or a capture card / camera, choose full quality or low bandwidth and which audio channel pair to meter. `+ Window` (Ctrl+N) opens more monitors; F11 / double-click for the picture alone. The tally goes back to the NDI source too.
- **Scopes: a big monitor with the scopes below** – the same screen in RFP Scopes and in RFP Manager (**Scopes ↗** on a production's Live stream card or on Live streams, or `/scopes`; on the production PC `http://localhost/scopes` for a capture input).
  - **Picture** as big as it fits, at its own shape, with switchable overlays: **safe areas** (action 93 %, graphics 90 %), **centre cross**, **4:3 lines**, the **source name and format**, and **tally** – a red ON AIR / green PREVIEW border, by hand or from RFP Manager (the ATEM's program / preview input). Double-click: the picture alone, full screen.
  - **Audio meters beside it**: peaks with hold, and loudness (ITU BS.1770 K-weighting) short-term, integrated (gated), momentary and loudness range against a target (−14 web, −16, −23 EBU R128, −24 ATSC).
  - **Waveform** (luma 0–100 % or RGB parade), **vectorscope** (BT.709, 75 % targets, skin-tone line, ×2) and **phase** (goniometer, correlation −1 … +1, balance) below.
  - A **verdict** at the top – READY TO GO LIVE, ALMOST or NOT READY – from the checks: signal, picture (black, frozen), video levels, sound, peaks, loudness and phase. Listen is off by default (scopes only). Everything runs on the computer itself.

### 1.9.2 (includes 1.9.0 and 1.9.1)

- **New fonts everywhere:** headings in **Saira**, everything else in **Barlow** – squarer, broadcast-style (both from Google Fonts, kept on the server in `public/fonts` so production PCs and the apps work offline too) – the website, the Studio, File Sharing, the Universe, the watch page, the live operator pages and screens, and the Android app (which shows the website). On-air outputs and graphics templates keep their own fonts.
- **A live look for the Universe and File Sharing**, after Blackmagic's Cloud Store screen, in RFP colours.
  - **Universe → Live** (the new first tab, updates every 2 seconds): the NAS as a map of **RFP slants** – used space in shades of green per NAS folder, free space dark on the right, and files lighting up cyan while they are written and yellow while they are read. The used / total space as a big number. **Connected**: everyone sending or downloading right now (name or address, Sharing / Studio / Website / Universe, MB/s in and out, a one-minute graph each, and the total). A graph for **every network port** (Mb/s in and out, Tailscale too). **Hardware**: processor, memory, temperature, load, RAID and uptime. Live streams, viewers, version and database time.
  - **File Sharing**: on the main page, **for Admins only**, the storage of all their team's shared folders on one map (hover names a folder, click opens it; new files arrive in the free cells), the space they take next to the free space, and who is uploading or downloading right now and how fast. Not shown inside the folders. Thin title bar, panels with title strips, the rest restyled to match.
  - The speeds are measured by RFP Manager itself (every request and upload, per person) and from the server's network ports; nothing is stored, only the last minute.

### 1.8.3

- **File Sharing: anyone with the link.** Share a folder, a sub-folder or a single file (that final video for the client's people) with a link that opens without an account or signing in. People with the link can look, play and download – never upload, change, delete, comment or see who has access.
  - Make one with **🔗 Share a link** in a folder, or **Get a link to this file / folder…** in a file's ⋯ menu (editors and managers).
  - Each link can have a **password** and an **end date** (1, 7 or 30 days, or a date), and can be **switched off**, given a **new address** (the old one stops) or deleted.
  - **Views and downloads** are counted on each link, and opening or downloading through a link shows in the folder's History.
  - The link page works on phones, plays video in the browser (with a preview copy for camera formats when the server has ffmpeg), and downloads files or everything as a ZIP.

### 1.8.2

- **Scrubbing recordings works.** Recorded streams come from the media server as one continuous MP4 with no byte ranges, so browsers could not jump around in them (on desktop or phones). The player now jumps by asking the server for the recording from that moment: clicking or dragging the bar, ← / →, double-tapping on a phone and `?at=` links all work across the whole recording, and the bar always shows the full length.

### 1.8.1

- **Audio tracks moved to the stream settings:** Content → Live streams → **Settings** now has three tabs: **Stream**, **Audio tracks** and **Restream**. On a production, the **Live stream** card has an **Audio tracks** box with **+ Set up audio tracks / Change**, which opens the stream settings on that tab. The production's own Live stream tab no longer lists them, and saving the production never overwrites tracks changed in the stream settings.
- **Recording fix:** a production whose "Record the stream" was switched off and then on again stayed unrecorded on the streaming server until it restarted; it now records again by itself (when recording is on for the server).

### 1.8.0

**Universe → Channels:** every channel on the website, whichever production company it belongs to.

- Totals: channels, subscriptions, people subscribed, what is live now (and how many are watching), viewers and hours watched in the period (7 days, 30 days, 90 days or a year).
- Per channel: company, category, whose channel, public / password / switched off, its page link; **subscribers** (and how many are new in the period), live now, streams (last / next), viewers, hours watched, peak, and videos with their plays. Most subscribers first; filter by name, company or category.
- Click a channel: viewers per day, its **subscribers** (name, email, when they subscribed – from now on; earlier ones show "before 1.8.0") with a CSV download, and its streams with their viewers.

### 1.7.2

- **Channel of: Church.** A channel can now be a church's channel (Channel of → Church), next to Production company, Club, Team and Production. The website shows "Church" under the channel's name.

### 1.7.1

- **Channel categories:** a channel has a Category (Church, Sport, Schools, Events, Music, Corporate, News, Entertainment, or type your own). The website's Channels page has a chip per category (All · Church · Sport …, also as /channels?category=Church), and Browse / search find channels by their category.

### 1.7.0

**External producers** – give someone outside your team one production for a one-time event:

- On a production, **External producers → + Add an external producer**: their email, name, and until when (a week after the event unless you choose another day). They get an email with a link to the production.
- They sign in with Google (or a password) with that email and see **My productions**: only the productions they were given, nothing else of your team.
- They manage the **live stream** (channel, title, web address, who can watch, picture, recording, audio tracks, restreams, the stream key, ending / reopening it, master control) and **book crew & kit** from your lists – crew, roles and equipment by name, **without rates, costs, quotes or invoices**. Contacts, notes and hospitals too. The rest of the production (name, date, status, costs, rider) stays as you set it; rates and "paid" ticks are kept.
- **Change** their end date or **✕** take access away any time; access also ends by itself on the day (an hourly check tidies up).
- Saving a production in the Studio no longer overwrites what the server keeps on it (external producers, the venue's rider answers, when the rider / call sheet was sent), even if the page was open for a while.

### 1.6.1

- **Clearer pages:** larger headings in the accent colour everywhere (the Studio, the website, File Sharing, Universe, the watch page and the live screens), and more room between cards, fields and tabs. Printed pages keep black headings.

### 1.6.0

Productions in three phases, and tech riders:

- **Pre-production → Production → Post-production:** a production opens on three big phase buttons. Each phase shows its steps with a tick when done (half-done in yellow): Details, Quote, Crew (confirmed), Equipment, Tech rider (sent and answered), Call sheet (sent), Live stream · Confirmed, Rundown, Matches, Issues on the day · Report, Music cue sheet, Invoice (paid), Crew paid. Click a step to go where it is done. The tabs under a phase are only that phase's fields (Details, Crew & kit, Tech rider, Music, Live stream · On the day, Sermon · Report); "All" still shows everything.
- **Tech riders** (Pre-production → Tech rider): what we bring (our setup, plus the crew and kit booked, added by themselves), what we deliver, and what we need from the venue or client – power, internet, positions, space, cabling, access & parking, sound, lighting, comms, catering, safety – each a must or nice to have.
  - **Start from a template:** ready-made riders for a sport OB, a church livestream, a conference and a concert, or your own (**Save as a template**; Productions → Tech riders).
  - **Fill from the venue:** venues now have a **Technical** tab (technical contact, what the venue has, notes); the rider shows "Venue has" next to each need.
  - **Preview PDF**, **Copy the link**, **Send to venue / client** (the venue's technical contact and the client are ticked; type more): an email with the PDF and a link.
  - **The venue answers on the link** (/rider/…, no sign-in, works on a phone): each item Sorted, Problem or Not needed with a note, their name and a note for you. You get an email and a push notification (with the problems), the answers show on the Tech rider tab, and what they mark Sorted is saved on the venue for next time.
  - **The client page** (and so the client portal) shows the rider with how many items are sorted.
- The call sheet step ticks itself when the call sheet is emailed.

### 1.5.0

Software on the website (Settings → Website → Software on the website, and /software):

- **Icons from GitHub:** an app with no icon of its own shows its repository's icon: `icon.png` / `logo.png` (or `assets/`, `build/`, `resources/`, `.github/` …, or the path you give in Edit), else the owner's GitHub picture. An icon uploaded here still wins.
- **Screenshots and videos** on every app page: a strip to flick through, tap one to see it full screen (arrows, swipe, Esc). They come from the repository's `screenshots/` (or `docs/screenshots`, `media/` …) folder and the pictures in its README (badges left out), copied with each Sync; and you can add your own with **Screenshots** (pictures and MP4/WebM videos, with captions). GitHub ones can be hidden. The first screenshot is the app's card on /software.
- **Load apps straight to the website:** **Versions → ⬆ Upload a version** – pick the version (a drop-down of the next numbers, or type one), add the installers, what's new, beta or not. Sent in 32 MB pieces (carries on where it stopped), served like the GitHub ones and in the apps' update check. A GitHub repository is now optional; versions uploaded here stay when GitHub syncs and can be removed again.

### 1.4.0

Easy to use for anyone, everywhere (the File Sharing approach across the Studio, the website and the live screens):

- **Help on every page:** a green **?** (bottom right, or press ?) opens what this page is for and how to do the usual things on it, with a search over all the help and short answers (getting started, who can do what, selecting many). The live screens (Graphics control, Scoring, Worship, Dashboards, Timelines, Master control, Rocket League) have it too, with their keyboard keys. The menu shows the same one-line explanation when you point at an item.
- **Search everything** in the Studio: the box at the top of the menu (or Ctrl+K, or /; the ⌕ on the Android app) finds any record – productions, clients, crew, matches, teams, players, venues, invoices, videos, songs … – grouped by kind; ↑ ↓ and Enter to open.
- **Search this page** on every page with a long list that had no search of its own (VOD, playlists, streams, sales, ratings, notifications, analytics …).
- **Choose instead of type:** fields like category, position, town, sponsor, preacher, series, unit, condition are a drop-down of what was used before, with "✎ Something else…" to type a new one. In File Sharing, "Inside it" is a drop-down of the folders that are there, or "+ A new folder…".
- **Empty pages say what they are for** and have a big "+ Add the first …" button; "Nothing matches" has "Clear them".
- **No more browser pop-ups:** the last confirm / prompt / alert boxes (payments, WhatsApp, booking form, client portal) are our own dialogs.
- **Website:** search on phones (⌕ in the top bar), **Help** in the footer (watching, tickets, subscribing, booking, paying), "Search this channel" on channel pages, and a clearer booking form ("Send my request", "Nothing to pay now").

### 1.3.0

- **File Sharing made simple for anyone** (not only production people):
  - **Sending** goes in plain numbered steps: ① add files (the big + opens your files straight away; "or choose a whole folder" below), ② where should they go (with "+ Put them in a new folder"), ③ who should know – tap people to tick them, ④ add a message – then **Send 4 files**. "Done! Your files are in" when it is finished.
  - **A first-visit guide** (three steps along the top, closed with ✕) and a **? Help** button in the header with "How File Sharing works".
  - **In a folder:** the folder name as a big title, "← Your folders" to go back, click any row to open it, **⬇** on every file and a **⋯** menu (Open, Download, Rename…, Move to…, Delete). Tick files and the bar turns into **Download · Move to… · Delete · Cancel**. Move to… lets you open the folder to move into (no typing paths). **List / Grid**, **History** (uploads, and everything that happened, in sentences) and **Who has access**.
  - **Clear words everywhere:** "You can look and download" / "You can add and change files", "Can look" / "Can add files" when inviting, "Has opened the folder" / "Has not opened the invitation yet", "Delete it automatically on", friendly empty folders.
  - **Our own dialogs** instead of the browser's pop-ups for new folders, renaming, moving and deleting, saying exactly what happens (and that the production team can get deleted files back for 30 days).
  - **Phones:** a tidy header, the file type and size under each name, and a one-time tip in the viewer ("Swipe left or right for the next file").

### 1.2.9

- **Going through files in File Sharing**: in an opened file, ‹ › (or ← →), a swipe left or right on phones and tablets, or the scroll wheel / a trackpad swipe go to the next or previous file in the same window (with "3 / 12" at the bottom and the next photo loaded in advance). In **full screen it stays full screen** while you go through the files. Comments follow the file shown.

### 1.2.8

- **Opening a file in File Sharing**: the photo, video, PDF or text always fits the screen whole (tall and wide pictures included, on phones too), on a black background. **⛶ Full screen** (or F, or double-click a photo) shows it alone on the whole screen; Esc comes back.

### 1.2.7

- **File previews in File Sharing**: photos and video stills show in the list and the tiles (with ffmpeg on the server for every format; without it photos still show, and mp4 / webm / mov stills come from the browser), text files show their first lines in the tiles, with the file type in a small corner label. (Before, the previews never loaded.)

### 1.2.6

- **File Sharing in the RegemarkFP slant**: the upload panel, the + button, fields, tags, the progress (a slanted bar with the percentage instead of a ring), Previous transfers and the removal notice all have the slanted edges of the rest of the site.

### 1.2.5

- **File Sharing looks like WeTransfer**: on the left the upload panel – a big **+** for files or a whole folder (or drop them anywhere on the page), the folder they go to (and a new sub-folder if you like), **tag people**, a message, **Upload**, with a progress ring and "Upload complete". On the right your folders and **Previous transfers** (what you sent and what was sent to you, with the message and who was tagged; Everything / Sent by me / Sent to me). Inside a folder the panel uploads to that folder and the file explorer is on the right (Transfers lists that folder's).
- **Tagging:** the folder's invited people and the team's Producers and Admins can be tagged. When the upload is complete each tagged person gets an email (files, message, a link straight to them) and a notification in the app and their browser (setting "Files are sent to you in a shared folder"), and the uploader gets a receipt by email. Files sent this way are not in the 10-minute summary email as well.

### 1.2.4

- **Manage shared folders from the Studio** (Media & music → File sharing, e.g. admin.regemarkfp.com/app#/sharing): **+ New folder** (name, production, removal date), **Edit** (rename, link to another production or none, change the removal date) and **Delete** on every folder.
- **Removal dates:** a folder can be removed from the server on a set day (1 week, 1 month, 3 months, 1 year, or any date; empty = never). Three days before, the invited people get one email to download what they need; the folder shows the date at the top for everyone. On the day it is removed for everyone. Deleted and expired folders, and each folder's bin, are kept aside on the NAS for 30 days and then deleted for good (`sharingKeepDays` in config to change it). The managers set the date in the Studio or in the folder's People panel on the Sharing site.

### 1.2.3

- **Media & music → File sharing** (Studio, Producers and Admins): everyone invited to the team's shared folders on one page – each person with their folders and their role in each (change it right there), joined or not, last seen. Send an invitation again (↻), take someone out of one folder or out of everything, add them to more folders, or **+ Invite people** to several folders at once. Search, filter by folder or by joined / not opened yet, and tick people to change their role, add them to folders or remove them in one go. Below: the folders with their production, how many people, last activity, Invite and Open.
- **The Sharing site's header** now says **File Sharing**, with the folder's production next to it (smaller, not bold) when the folder belongs to one.

### 1.2.2

- **sharing.<website> opens Sharing by itself**: any address starting with `sharing.` is the Sharing site, even before `SHARING_URL` / `sharingUrl` is set (set it anyway: invite emails and the Studio's Shared folder button use it).

### 1.2.1

- **Video player on phones and in the Android app**: double-tap the left or right half of the picture to go 10 seconds back or forward (each tap more straight after adds 10 seconds; live streams only go forward up to live); a single tap plays / pauses. Full screen turns the phone sideways by itself for a wide (16:9) video and back when you leave it; upright videos stay upright (the Android app does this from app build 2.0.x with this version; browsers where they allow it). YouTube videos: YouTube's own title bar, logo and "More videos" are trimmed off on phones, tablets and in the app, and a pause or the end shows our own cover instead of YouTube's suggestions.

### 1.2.0

- **Browse with search and filters** (website, `/browse` and `/videos`): the search box searches everything public – live and upcoming streams, videos, series, playlists, matches and channels (titles, series, categories, tags, teams, competitions, venues, sports) – not only what the home page shows. Filter by kind (with counts), channel, category, sport, time (today, this week, month, year), free or paid; sort by best match, newest, oldest or A–Z; "Show more" pages through long lists. The address keeps the filters, so a filtered page can be shared. A channel's Videos tab has its own search, category, series and order.
- **Filters and bulk editing in the Studio** for every list (clubs, teams, players, venues, competitions, productions, crew, equipment, clients, products, adverts, music, songs, VOD …): filters for the choice fields that tell records apart (sport, status, type, category, club …), a date range, archived; click a column heading to sort. Tick records (or Select all) to **change a field** on all of them (lists can be added to or removed from), **archive**, **export as CSV** or **delete**. Fixtures & Results has search, sport / competition / venue filters and **Select** (tick single matches or a whole day). Images can be searched and deleted in bulk. (Quotes & invoices and Content already had theirs.)
- **Universe → Updates** (the superuser page, now at **universe.regemarkfp.com**; analytics.regemarkfp.com still works): the running version and GitHub's, what is new (from this README), **Check for updates**, **Install now** (or Reinstall), **install once** at a date and time, and **automatic updates** every day / weekdays / one day a week at a time you choose (or off). The website itself checks GitHub every hour, 6 hours, day or never, and emails the superusers once when a new version is out. The update log is on the page. Installing goes through the server's updater (rfp-autoupdate), so it finishes while the website restarts and puts the old version back if the new one does not start. The first time: run `sudo rfp-autoupdate` once on the server after this version is installed (it adds the small helper the page uses).

### 1.1.0

- **Sharing: shared folders on the NAS** at **sharing.regemarkfp.com** (or `/sharing` on the website). A folder per production or event that you invite people into: crew, clients, editors, agencies.
  - **Who manages:** Producers and Admins of the team. They make folders (Sharing → + New folder) and invite people. A production's folder is made the first time someone presses **Shared folder** on the production (next to Call sheet); on a production PC that button opens the website's folder. The Studio menu has **Productions → Shared folders**.
  - **Invites by email** as **Viewer** (see, preview, download, comment) or **Editor** (also upload, make folders, rename, move, delete). The email has an *Open the folder* link: they sign in with Google, or make a password the first time. If email is not set up, the People panel shows each person's link to send yourself. Removing someone stops their access and their link at once.
  - **Big uploads that carry on:** files and whole folders (button or drag and drop), two at a time, in 32 MB pieces (under Cloudflare's 100 MB limit). After a dropped connection it carries on by itself; after closing the tab, drop the same file again and it continues where it was. The same name twice keeps both (`A001 (2).mov`).
  - **Previews in the browser:** photos, PDFs, text, audio and video. Camera files the browser cannot play (ProRes, MXF, HEVC, AVCHD …) get a 720p preview made by ffmpeg the first time they are opened; thumbnails for video and photos. Without ffmpeg those files are download-only.
  - **Download as ZIP:** the whole folder, a sub-folder or a selection as one ZIP, written as it downloads (no waiting, no size limit; ZIP64 past 4 GB). Single files download with resume (byte ranges).
  - **Comments and activity:** comments on any file, with the video's timecode (click it to jump there); an activity list (uploads, moves, deletes, comments, invites); a summary email to the invited people at most every 10 minutes when new files or comments arrive (each person can turn it off).
  - Deleted files go to the folder's bin on the NAS (`<folder>/.rfp/bin/<date>`); a deleted shared folder is moved to `<sharing folder>/.deleted/`. Clear those by hand when you are sure.
  - **Set-up** (the website on the home server):
    1. Cloudflare → Zero Trust → Networks → Tunnels → your tunnel → **Public hostname**: `sharing.regemarkfp.com` → `http://localhost:8080` (the same service as the website).
    2. In `config.json` (or the environment): `"sharingUrl": "https://sharing.regemarkfp.com"` (`SHARING_URL`). The files go to `"sharingDir"` (`SHARING_DIR`, e.g. `/srv/nas/sharing`); without it, `<NAS folder>/sharing`, next to the media folder, or `data/sharing`.
    3. Google sign-in on the subdomain: add `https://sharing.regemarkfp.com` to the client's **Authorised JavaScript origins** (Google Cloud → Clients).
    4. Optional, for previews and thumbnails: `sudo apt install ffmpeg` (or `"ffmpeg": "/path/to/ffmpeg"` in config).

### 1.0.21

- **E-Sports: Rocket League.** A sport of its own (category E-Sports; production type E-Sports): fixtures, competitions, teams and players, and a hand scorer (goals, shots, assists, saves, epic saves, demolitions; 5 minutes, then golden-goal overtime; 3v3, 2v2, 1v1) for when the game feed is not there.
- **Rocket League graphics on CasparCG** (production PC, Live & graphics → Rocket League, or `/rl/control`). The RL Broadcast controller, now inside RFP Manager:
  - Game data from the **SOS plugin** (BakkesMod, `ws://localhost:49122`), Psyonix's **official Stats API** (`TAStatsAPI.ini` / `DefaultStatsAPI.ini`: `PacketSendRate=30`, `WebPort=49125` – 49124 is taken by the RocketLink voice-chat plugin; or its TCP port `tcp://localhost:49123`), or a **relay** on another PC (any `ws://` address; SOS and official messages are both understood).
  - The graphics are CasparCG templates (`templates/rfp/rocket/overlay.html`), **one layer per graphic** from layer 40: scorebug, boost bars and event icons, player card and boost meter, minimap, goal stinger / GO / overtime / winner, replay transitions, post-game scoreboard. The switches take them in and out (CG PLAY / STOP); each layer reads the fast data (boost, clock, car positions) from `/rl/ws` itself. Copy `templates/rfp` (with `rocket`) into CasparCG's template folder.
  - The same pages still work in OBS: `/rl/overlay`, `/rl/postgame`, `/rl/stats` (add `?part=scorebug,boost` for some of them only).
  - **Remote control from any browser** (`/rl/remote`, with a PIN) and **keyboard shortcuts**; the control page has tabs (Control, Customise, Outputs, Remote & shortcuts). See What's new 1.9.9.
  - **From the match on air** fills the teams (names, tags, colours, logos) from the Rocket League fixture in Graphics control. Series wins count by themselves when a game ends.
  - Live values `{rl_…}` (score, clock, seconds, overtime, replay, spectated player and their boost, last goal …) for graphics triggers, dashboards and templates.
- **Game triggers for Rocket League and at set times**: goal, assist, shot, save, epic save, demolition, aerial goal, hat trick, kick-off, goal replay start / end, overtime, game start / end, series point; **Game clock reaches** (At `1:00`, `+1:00` in overtime) and **Time of day** (At `19:30`, any sport). New action **Rocket League graphic**: take one in or out, transition, GO, overtime, winner, post-game, series ±1.
- **Variables by sport** (Live & graphics → Variables by sport): every value for every sport, grouped, with search and Copy as `{key}`, `key` or `data-f="key"`. New: every statistic **by name** (`stat_shots_on_target_a`, `stat_saves_b` …), leaders by name (`leader_top_scorer_name`), and **every player's statistics by shirt number** (`playerA9_goals`, `playerB4_save`, `playerA9_line`), next to the numbered ones (`stat1_label` …). A section for the Rocket League game's live values.

### 1.0.20

- **YouTube Live** (Streaming → YouTube Live): connect the team's YouTube channel once (an Admin, with Google), then schedule broadcasts: title, start, description, who can watch. For a production that streams through this website a YouTube restream destination is added to it, so the stream goes to YouTube while it is live and YouTube starts and ends the broadcast by itself; without a production the server and stream key are shown for vMix / OBS. Change, see the key or cancel each one. Set up once by a site admin: Settings → Server → YouTube Live (the Google client secret).
- Public site menus: headings (Subscriptions, Client portals) in the accent colour.
- **Watch pages**: the player is as large as fits the screen and never taller, with the chat (live streams) or comments (videos) on the right and the title and description underneath. On a phone everything stacks.
- **Comments on videos** (/v): anyone who may watch reads them, signed in to write; the writer and the team can remove them.
- **YouTube videos show their length** instead of 0:00: read from YouTube when added (with or without the YouTube API key), and filled in for videos added before.
- **Signing in keeps you where you were**: on the public website, signing in (also as a production team member) leaves you on the same page; only "Sign in as production team" / "Production teams: sign in" goes on to the Studio.
- **Account menu on phones**: client portal links are listed one under the other, so the menu fits the screen (it ran off the left edge).
- **YouTube captions stay off** when Subtitles is Off (YouTube switched them on by itself from the viewer's YouTube settings or the video's owner).
- **Test PayFast** (Settings → Server → PayFast): the server sends PayFast a signed R5.00 test form (nobody pays, nothing is saved) and shows what PayFast answers: its payment page, or its error page with the reason (signature, merchant…) and what to change. **Remove passphrase** button for when the PayFast (or sandbox) account has none.
- **Quote and invoice PDFs**: the terms and conditions always start at the top of a new page, after the page with the totals. A long line (a description with many rows) starts on the first page and carries on on the next, instead of leaving the first page empty. Terms and notes from Invoice Ninja print as plain text (no HTML), without their copy of the bank details and old terms and conditions (the billing details print those once). Wider Unit Cost column, so R110,500.00 stays on one line. Invisible characters and emoji pasted from websites are left out of PDFs instead of printing as "?", and a copy of the terms and conditions pasted into Small print is not printed a second time. The banking details print once, next to the totals (no longer again after the terms).

### 1.0.19

- **Manage many quotes and invoices at once**: tick them in **Quotes & invoices** (or tick the top box for everything shown) and a bar offers: **Email** (each to its client, with their CC accounts), **Mark as…** a status, **Mark paid** (adds a payment of what is still owed, with the date and how), **To invoices** (quotes), **Copy** (new drafts with new numbers), **PDFs (ZIP)** (all their PDFs in one file), **Spreadsheet** (CSV for Excel or your bookkeeper) and **Delete**. What cannot be done to one (an invoice with payments cannot be deleted, a draft cannot be marked paid) is listed; the rest goes ahead.

### 1.0.18

- **CC accounts for clients**: on a client, **CC accounts** (one address per line) and a **CC** tick on contact people. Every quote and invoice emailed to the client also goes to them: the same email with the PDF, marked as a copy, and a client-portal link of their own (to see, sign or pay). The Email box shows the CC list and you can change it for that one email; the document keeps who got copies.

### 1.0.17

- **RFP Manager for Linux**: x64 PCs and 64-bit ARM (Raspberry Pi 4 / 5), with Node.js included, an installer for your user, an applications-menu entry with the screens, a background service that restarts after updates, and its own window. Built by GitHub ("Linux app" workflow) as the release **linux-latest**. See "The app on Linux" below.
- The Windows download no longer includes stray Android signing files that had landed in the repository's top folder.

### 1.0.16

- **Content holds it all**: Live streams, VOD and Playlists are tabs of Content (Library · Live streams · VOD · Playlists · Website); the Streaming menu has just Content.
- **Smaller files on the server**: when uploading VOD, choose the size – Standard (up to 1080p), Small (720p, about a third) or Smallest (480p).
- **Your own YouTube videos as files**: on a YouTube item, "Use own file" uploads the video (downloaded from YouTube Studio) into the same item. Title, playlists, series and subtitles stay; YouTube plays until the file is ready, then the website plays it from your server in your player – no YouTube player, adverts or logo.

### 1.0.15

- **VOD kept stopping on the website**: the video, series and playlist pages were redrawn every 30 seconds (the front page's "what is live" refresh), which stopped the player. They are left alone now.
- **Subtitles**: upload .srt or .vtt files per language for any VOD, uploaded or YouTube (VOD → CC, or CC in Content), and mark one as the default. In the player, **CC** turns them on and picks the language; the viewer also sets the text size, colour, background and position, kept in their browser with their language for next time. YouTube videos can also show YouTube's own captions.

### 1.0.14

- **Content tab** at the bottom of the Android app (Producers and Admins).
- **Icons everywhere**: every link in the side menu (website and production PC), the Android app's More list, and the public website's menu use the app's icons. The narrow side menu («) now shows the icons instead of hiding the menu.
- YouTube in our player: plays through youtube.com (youtube-nocookie.com is blocked by many ad blockers and filtering DNS); when YouTube cannot load at all it says so, with a "Watch it on YouTube" link. The channel logo under a video is the right size again.

### 1.0.13

- **Content** (Streaming → Content), the CMS: one library of everything your channels show – VOD, YouTube videos, series, playlists and live streams – with search, filters (type, channel, category, tag, who sees it), categories and tags, and changing many at once (who sees it, category, tags, publish date, add to a playlist, delete).
  - **Website** tab: what the front page (site admins) and each channel's Home tab show – a featured item at the top (or the live stream automatically) and the rows in your order: automatic rows (live, coming up, latest videos, series, playlists, matches …), a playlist, a series or a category, each with its own heading. "Back to the automatic page" undoes it.
- **Playlists** (Streaming → Playlists): VOD, YouTube videos and live streams in your order (drag them). On the website `/p/<playlist>` plays them one after the other in our player with the list beside it; a live stream plays live while on air, shows when it starts before that, and plays its recording afterwards. Paid items show how to get a ticket and move on.
- **YouTube**: paste links (videos, Shorts, live videos, playlists) under Content, VOD or Playlists. They play in **our player** (the live streams' bar, in the channel's colour; YouTube's controls hidden – YouTube may still play its own adverts). Single videos need no key; for whole playlists (and video lengths) an Admin adds a free YouTube Data API key (Content → YouTube key; kept on the server only). A playlist from YouTube can be synced again.
- Uploads are called **VOD** in the app (Streaming → VOD), and the video page on the website uses the same player as live streams.

### 1.0.12

- **Videos on demand and series** (Streaming → Videos & series, on the website):
  - **Upload** films, highlights, interviews or whole shows: press Upload or drop files on the page, several at once. Big files are fine – they go up in 8 MB pieces (past Cloudflare's 100 MB limit) and carry on after a dropped connection. Keep the tab open; other screens are fine.
  - The server keeps them on the NAS (`<NAS>/vod`, or `VOD_DIR`) and, with ffmpeg (installed by the server setup), makes a web copy that starts at once and seeks (H.264 / AAC MP4), a poster frame and the length. Without ffmpeg MP4 / WebM play as uploaded.
  - **Series** with seasons and episodes: name the seasons, upload episodes straight into a season (numbered for you), mark a trailer or first episode free.
  - **Who sees it**: Public, Unlisted (link only) or Hidden (only your team), a "publish on" date, and the channel's own rules (team members / password).
  - **Selling** as with live streams (PayFast): a price on a video, a price for the whole series, or the channel pass covers it. Tickets are emailed and kept in the browser; sales show in Ticket sales. Your production team always watches free.
  - **Viewers** get `/v/<video>` and `/s/<series>` pages: the player carries on where they stopped, "Next episode in 5…" at the end, season tabs with what they have watched, and Series and Videos on the channel and home pages. Plays are counted (once per viewer and hour).

### 1.0.11

- Tests tidied: the paid-streams test uses dates relative to today (fixed dates went stale once the day passed), and the old browser output (`/output.html`, `lib/graphics.js`) and its test are removed. The browser output is `/output` (fill, `/key`, `/fill-key`), tested in `tests/live.test.js`.

### 1.0.10

- **Long screens are split into sub-tabs**: a form with several groups (Match, When & where, People, Match settings …) shows them as a row of chips at the top, one group at a time, with **All** for everything; a red dot marks a group with a required field still empty. A page that stacks three or more titled sections (Settings → Website, and the like) gets the same row, sticky while you scroll. Live tools (scorer, graphics control, rundown, call sheet, dashboard) are left as they are.
- **Match setup only shows what the sport uses**: periods, lengths and extra time for the timed sports; golden point and the 20-minute red for rugby; sin bin for rugby, hockey and netball; shoot-out / kicking competition for rugby, hockey and football; line-up and bench for team sports. The Format list only offers the chosen sport's formats.
- **Scoring follows the federations**:
  - Team sports no longer show "X LEAD BY Y" while live (that is a cricket line); graphics show the period instead, and "X WIN" / "DRAW" at the end. Tennis and padel show who serves (or set / match / break point) instead of "LEAD 1-0 IN SETS".
  - Padel: the FIP / Premier Padel **star point** (2026) is the default: two advantage rounds, then one deciding point. Golden point and advantage are still there.
  - Badminton: **BWF 3 × 15** (from 4 January 2027): win by two from 14-14, 21 caps it, interval at 8.
  - Basketball: the bonus now starts after 4 team fouls in a quarter (FIBA, NBA) and after 6 in 3x3, as the rules say.
  - Rugby league: "Field goal" and the NRL **2-point field goal** from 40 m+.
  - Netball Fast5: 1, 2 and 3-point shots.
- The old scoring test (written for an engine that no longer exists) is replaced by federation checks for every sport above.

### 1.0.9

- **Settings save by themselves**: Production team, My account (name, phone, email choices; a new password still has its own button), Website home page, Legal & company, the booking form and Billing details save a moment after you change something, with a small "✓ Saved" (or "Not saved … Try again") where the Save button was.
- The Android build on GitHub no longer fails when two builds finish close together (one build at a time; it commits on top of the newest main).

### 1.0.8

- **Android app: Google sign-in in the app** with the phone's own Google account sheet (Credential Manager), no browser round trip. Needs, once, an **Android OAuth client** in the Google Cloud project of the website's GOOGLE_CLIENT_ID: package `com.regemarkfp.rfpmanager`, SHA-1 of the release key (`keytool -list -v -keystore android/rfp-release.keystore -alias rfp`). Without it (or on an older app) the browser sign-in is used as before.
- **PDFs on a phone's browser** (quotes, invoices, contracts, releases, reports) are fetched signed in and saved as a file, instead of opening a tab that says "Sign in first".
- On a phone the side menu never opens in its narrow (collapsed) form.

### 1.0.7

- **NAS access per user** (Universe → NAS → NAS users → Access): the whole NAS read and write, the whole NAS read only, only chosen folders (each read only or read and write; every chosen folder becomes its own share, \\server\FolderName, and people only see the shares they may open), or no access. New users start with "Only folders I choose". Until access is first changed, everyone keeps the whole NAS. The rules are written by the helper to /etc/samba/rfp-nas.conf (the old [NAS] block in smb.conf is replaced by an include the first time), checked with testparm and Samba reloaded; it only accepts NAS users and folders inside the NAS.

### 1.0.6

- **Universe → NAS → NAS users**: add people to the NAS share (a user name and password that work at home and over Tailscale), change passwords, switch them off or on, remove them. The website runs a small root helper for this (tools/server/nas-users.sh, installed as /usr/local/sbin/rfp-nas-users with a sudoers rule for that one command). Once, on the server: `curl -fsSL https://raw.githubusercontent.com/regemarkfp/rfp-manager/main/tools/server/github-update.sh | sudo bash -s -- --install --force`. From then on rfp-autoupdate also updates itself.
- **Universe → Files**: browse the NAS folder, open or download files (video and audio can be scrubbed), upload (button or drag and drop; up to 100 MB per file through Cloudflare), new folder, rename, delete. Never outside the NAS folder.
- Auto refresh waits while you are typing.

### 1.0.5

- **Universe page**: a **NAS** tab (free and used space, the RAID 1 mirror from /proc/mdstat: healthy or degraded, which disks, a rebuild in progress; and which folders take the room, measured at most every 15 minutes). The folder is NAS_DIR, else two levels up from MEDIA_DIR (…/assets/images), else /srv/nas. Production companies show their logos. The page refreshes itself every 30 seconds (untick "Auto refresh" to stop it).

### 1.0.4

- **WhatsApp stays WhatsApp**: a WhatsApp message only goes into a booking when the client replies to (quotes) a message sent from the app. Everything else people send on WhatsApp is not copied. WhatsApp replies give a notification, not an email (answers on the tracking page still email the Admins).

### 1.0.3

- **Select several** clubs, teams or players (tick boxes, Select all): delete, archive or unarchive, change a field for all of them (sport, age group, club, position …), and add players to a team.
- **Deleting a club deletes its teams** too (the players stay in the players database); the confirmation says how many.

### 1.0.2

- **Legal pages** on the website, linked at the bottom of every page with the copyright line (© year, registered name, all rights reserved): **Company information** (/legal: registered name, registration and VAT numbers, directors, address for legal notices, contact, information officer, prices and payment, complaints: what ECTA section 43 asks of a business selling online), **Terms and conditions** (/terms: the booking team's Billing details unless typed separately) and **Privacy policy** (/privacy: a standard POPIA policy with your details, or your own). Settings → Website → Legal & company. The copyright line also shows in the Studio and on the Universe page.

### 1.0.1

- **Release forms** (Productions → Release forms): one link per form (copy, WhatsApp, email). People sign on their phone with a finger or a picture of their signature; a parent or legal guardian signs for a child under 18. They give permission for the final production and choose whether raw footage in which they can be identified, and promotion, are allowed. Each signed release keeps its wording, choices, signature, time and a fingerprint; the signer gets a PDF copy; Producers and Admins see who signed, the PDF, and can mark one withdrawn (POPIA). Signed releases stay on the website and are not synced to production PCs.
- **Point out when signing** (Billing details): a second tick box in the quote signing popup for the clauses that must be drawn to the client's attention (cancellation fees, liability); the contract PDF records it.

### 1.0.0

- **Menu** grouped by what you do: Clients & sales, Productions, Sport, Live & graphics, Streaming, Adverts & sponsors, Media & music, Worship.
- **Dashboard analytics** for Admins only. **Producers** get the crew notifications (crew booked on a production, crew answers) but do not write to clients: client messages go to the Admins, who reply.
- **Client portal accounts**: a new client with an email gets a welcome email with their portal link. On the portal they sign in with Google or create a password, then keep their details (name, accounts email, phone, VAT and registration numbers, address) up to date; quotes and invoices show them. Signed in on the website, the account menu lists their portals.
- **Superuser page (Universe)** at universe.<your website> (or analytics.<your website>, or /super): the website's health (version, uptime, database, memory, load, disk, email, payments, WhatsApp, push, live streams, PCs online) and every production company with its users per role and its numbers. Sign in with a superuser email (`superUsers` in config.json or `SUPER_USERS`; info@regemarkfp.com by default) and a password set from the emailed **Set or reset password** link. Only Admins who accepted the **Admin terms** (asked once in the Studio) are named, with a CSV of those who did not opt out of marketing email (Settings → My account). Add the public hostname universe.<your website> → http://localhost:8080 to the Cloudflare tunnel.

## 1. Run it on the production PC

1. Install **Node.js 22.13 or newer** (the current LTS from https://nodejs.org is fine). Nothing else to install.
2. Double-click `run.bat` (Windows) or run `./run.sh`.
3. Open the address the console prints, e.g. `http://localhost:8090`.
4. First run: either **create the first account** on this machine, or **link it to your website** (section 3).
5. Copy `templates/rfp` into CasparCG's template folder (`template-path` in `casparcg.config`).

### The app: RFP Manager.exe (Windows)

Double-click **`Build RFP Manager app.cmd`** once (with internet the first time). It builds `RFP Manager.exe` in this
folder with the C# compiler that comes with Windows and puts shortcuts on the desktop and in the Start menu. The first
build fetches Microsoft's WebView2 SDK (about 10 MB from nuget.org) into `tools\launcher\webview2`; later builds and
new zips reuse it (copy that folder across when you update). Start RFP Manager from the shortcut from then on:

- **its own windows, no browser**: RFP Manager, Graphics control, the scorer, dashboards, the Timeline and Worship open
  as windows of RFP Manager.exe (WebView2, the engine of Microsoft Edge that Windows 10 and 11 already have). Each window
  has a menu: **RFP Manager** (Home, New window Ctrl+N, Console, Open this screen in my web browser, Close Ctrl+W, Quit
  Ctrl+Q), **Screens** (Graphics control Ctrl+1, Scorer Ctrl+2, Dashboards Ctrl+3, Timeline Ctrl+4, Worship Ctrl+5,
  Rundown, Browser output, Monitors), **View** (Reload F5, Back, Zoom Ctrl +/−/0, Full screen F11 (Esc leaves it),
  Always on top, Print Ctrl+P, Developer tools). Links and pop-ups of RFP Manager (reports, print views) open as new
  windows; other websites open in your web browser. Each screen remembers its size, position and monitor. You sign in
  once for all windows.
- no console window: RFP Manager runs in the background with an icon in the tray (bottom right). Closing the windows
  keeps it running (graphics, scorers on tablets and outputs carry on); double-click the tray icon to open it again,
  Quit to stop it. Starting the shortcut again opens a window in the running copy.
- right-click the tray icon: those screens, **Console** (everything the console prints, with Status, Sync now,
  Reconnect CasparCG, Reset a password and Restart as buttons), open in your web browser, open the folder,
  **Start with Windows**, Restart, Quit;
- if RFP Manager stops by itself it is started again.

If the WebView2 SDK could not be fetched, or the WebView2 Runtime is missing (rare; installer at
https://go.microsoft.com/fwlink/p/?LinkId=2124703), the windows open in Edge / Chrome app mode instead and the console
says why. It still needs Node.js installed (or a `node\node.exe` in this folder). `run.bat` keeps working as before,
and phones, tablets and other PCs still use the web addresses.

### The app on Linux (Ubuntu, Debian, Mint, Fedora, Raspberry Pi OS 64-bit …)

Download **RFPManager-Linux-x64.tar.gz** (PCs) or **RFPManager-Linux-arm64.tar.gz** (Raspberry Pi 4 / 5 and other 64-bit
ARM) from the release **linux-latest** on GitHub (built by the "Linux app" workflow whenever main changes). Node.js is
included. Then:

```
tar -xzf RFPManager-Linux-x64.tar.gz
cd rfp-manager
./install.sh              # or ./install.sh --autostart to start it when you log in
```

It installs for your user only (no sudo): the program in `~/.local/share/rfp-manager`, **RFP Manager** in the
applications menu (right-click it for Graphics control, Scorer, Timeline, Console and Stop), the `rfp-manager` command,
and a systemd user service that keeps it running and starts it again after an update. RFP Manager opens in its own
window (Chrome, Chromium, Edge or Brave in app mode, with its own profile; otherwise your web browser). Commands:
`rfp-manager` (open), `rfp-manager --screen /live/control.html`, `rfp-manager --console` (in a terminal, with the
console keys), `rfp-manager --status`, `rfp-manager --stop`. To try it without installing, run `./rfp-manager` in the
unpacked folder. Updating: unpack the new download and run `./install.sh` again (config.json and data are kept); it also
updates itself from the website it is linked to. Remove it with `~/.local/share/rfp-manager/uninstall.sh`
(`--everything` also removes its settings and data). MIDI and X-keys need access to `/dev/snd` and `/dev/hidraw*`
(the `audio` group and a udev rule).

### Where things are kept, and a forgotten password

Everything on the production PC is in the `data` folder inside the RFP Manager folder: `data/rfpmanager.db` holds the
accounts (passwords are stored scrambled, not readable), teams, matches and settings; pictures are in the image folder
shown when it starts. A copy of RFP Manager in another folder has its own `data` folder, so its own accounts.
Forgot a password: click in the black RFP Manager window and press **P**. It lists the accounts on this PC and sets a new
password for the one you choose.

### Updating to a new zip

Close the RFP Manager window, unzip over the same folder (replace all files; `config.json` and `data/` are kept), and
start `run.bat` (or RFP Manager.exe: tray icon → Quit first, and run `Build RFP Manager app.cmd` again when the
new version's notes say the app changed; `tools\launcher\webview2` is kept) again. The version shows at the bottom of the side menu and on the SERVER pill in Graphics control
(`SERVER 0.10.0`). If it still shows the old number, the old copy is the one that is running.


Console keys: `S` status · `Y` sync now · `R` reconnect CasparCG · `Q` quit.

Settings that belong to the machine live in `config.json` (created on first run, see `config.example.json`) and
are edited in the app under **Settings → This machine**.

### The image folder (per machine)

**Settings → This machine → Image folder.** Every image (logos, player photos, sponsor boards) is saved there
as a normal file, named after the image, e.g. `toyota-cheetahs_k3f9x2ab.png`.

- Upload on this machine: saved to the folder, then uploaded to the website.
- Upload on the website or another machine: downloaded into this machine's folder automatically.
- Change the folder: existing files are copied across and anything missing is downloaded again.
- CasparCG templates receive the file path (`file:///C:/…/logo.png`). If CasparCG runs on a different PC,
  switch *Images in templates* to *Web address*.

## 2. Put the website online (free)

You need three free accounts: MongoDB Atlas (database), Render (hosting) and Google Cloud (sign-in).

### 2a. MongoDB Atlas

1. Create an account at https://www.mongodb.com/atlas and create a **Free** cluster.
2. *Database Access*: add a database user with a password.
3. *Network Access*: allow access from anywhere (`0.0.0.0/0`). A free host has no fixed address.
4. *Connect → Drivers*: copy the connection string, `mongodb+srv://USER:PASSWORD@cluster….mongodb.net/`.

The free cluster holds 0.5 GB. Images are stored in the database too (free hosts have no permanent disk), at up
to 8 MB each, so keep logos reasonably sized. Atlas pauses a free cluster after 30 days with no connections.

### 2b. Render

1. Put this folder in a GitHub repository (private is fine). `config.json` and `data/` are already ignored.
2. In Render: **New → Blueprint**, choose the repository. `render.yaml` sets everything up.
   (Or **New → Web Service**: build `npm install`, start `node server.js`.)
3. Set the environment variables:

   | Variable | Value |
   |---|---|
   | `MODE` | `cloud` |
   | `MONGODB_URI` | the Atlas connection string |
   | `GOOGLE_CLIENT_ID` | from 2c |
   | `NODE_VERSION` | `22` |

4. Deploy. Your site is at `https://<name>.onrender.com`.

A free Render service sleeps after 15 minutes without traffic and takes about a minute to wake. A linked
production PC syncs every few seconds, which keeps it awake during a production. Any Node host works the same
way; the app only needs the variables above.

### 2c. Google sign-in

1. Open https://console.cloud.google.com/auth/clients and create or select a project.
   If asked, configure the consent screen first (*External*, app name, your email).
2. **Create client** → *Application type*: **Web application**.
3. **Authorised JavaScript origins**, add:
   - `https://<name>.onrender.com`
   - `http://localhost` and `http://localhost:8090` (so Google sign-in also works on the production PC itself)
4. Create, then copy the **Client ID** (`…apps.googleusercontent.com`) into `GOOGLE_CLIENT_ID` on Render.
   No client secret is needed.
5. While the consent screen is in *Testing*, only the test users you list can sign in. Publish it when ready.

How it works: the page shows Google's button, Google returns a signed ID token, and the server checks the
signature against Google's public keys, the audience (your client ID), expiry and verified email. The first
time you sign in you create your production team; add colleagues under **Settings → Members** by their Google
email and give each a role.

| Role | Can |
|---|---|
| Admin | everything, including members, settings, machine keys |
| Producer | edit all records |
| Scorer | score matches and control graphics |
| Crew | view only (ID numbers hidden) |

## 3. Link a production PC to the website

**With Google on the PC (quickest).** On the PC's first-run screen (in RFP Manager.exe or at
`http://localhost:8090`), press **Sign in with Google** and pick your account. If you are an Admin of a production
team on the website, the PC links itself to the website (it gets its own machine key), your teams and data come down,
and you are signed in. The PC takes the Google sign-in settings from the website by itself, so nothing needs setting
up on it. After that, every member of those teams signs in on the PC with Google; someone added on the website a
moment ago is let in too (the PC checks with the website first). Changes made on the PC go up to the website as
before.

**By signing in on the website.** On the PC, at first run (or **Settings → This machine → Website link**), keep the
website address (`https://rfp-manager-f3r7.onrender.com` is filled in) and press **Sign in on the website to link this
PC**. The website opens in your browser with a code: sign in with Google as an Admin of your production team, check
the code matches the one on the PC, and press **Link this PC**. The PC gets its own machine key by itself (it shows on
the website under Settings → Machine keys, where it can be revoked) and starts syncing. Nothing to copy.

**With a key (still works).** Website: **Settings → Machine keys → Create machine key**, then on the PC open
"Link with a machine key instead" and paste the address and key.

The PC then holds every production team the key's owner is an Admin of. Accounts come down with the data, so
members sign in on the PC with the same Google account they use on the website (at `http://localhost:8090` and in
RFP Manager.exe). For venues with no internet, an Admin can set a password for a member on the PC
(**Settings → Members**). Those passwords stay on that PC.

Google sign-in on the PC works at `http://localhost:8090`. Google does not allow plain `http://` addresses
other than localhost, so other devices reach the PC's screens through the website (below), or sign in with a
password on the local network, or over HTTPS with Tailscale.

### Using the PC's screens from anywhere (remote access through the website)

A linked PC keeps one outgoing connection open to the website. Team members signed in on the website can then use
**every live screen of that PC from anywhere**: Graphics control, the scorers, dashboards, the Timeline and crew view,
Worship, the confidence, rundown and output monitors, Settings → Connections, Templates (with previews from the
PC's template folder), Variables & triggers and Advert playout. Graphics still play out from the PC (CasparCG,
vMix, ATEM, HyperDeck, OBS, Companion …). Nothing has to be opened on the router.

- On the website, the menu shows **PC: <name>** under the team. With one PC online it is used straight away; with
  several, pick one (remembered per browser). "No PC (website only)" uses the website itself (scoring and records,
  no graphics). **Live & graphics → Production PCs** (or "+ Link a production PC…" in that list) shows which PCs are online.
- Settings on the website gets **Connections** and **Production PC** tabs for the PC in use (Admins).
- **Monitors** on the website gives links that work anywhere. View-only screens (confidence monitor, rundown,
  output, preview, fill/key, stage, crew view) carry the PC and its screen key, e.g.
  `https://…onrender.com/output?pc=<PC>&key=<screen key>` for an OBS or vMix browser source in another city.
- Who may: the website checks the Google sign-in and that the person is in a production team the PC serves; the PC
  then applies the person's role as usual. The play log shows such actions with the person and their address.
- If the PC goes offline, its screens show "Waiting for the production PC…" and carry on by themselves when it is back.
- Switch it off per PC: Settings → This machine → Remote access through the website.
- Every request travels website → PC, so expect a little delay (about the round trip from the viewer to the
  website and on to the PC). For the lowest latency at the venue, keep using the PC's own address there.
- The free Render plan sleeps when nobody uses the site; a linked PC keeps it awake while it runs.

### Backup: Tailscale Funnel (no website involved)

Tailscale can give the PC its own fixed `https://` address on the internet, separate from the website:

1. Install Tailscale on the PC (https://tailscale.com/download) and sign in.
2. In the Tailscale admin console, allow Funnel for the PC (Access controls → "funnel" node attribute; the console
   offers it the first time).
3. On the PC, in a command prompt: `tailscale funnel --bg 8090`. It prints the address, e.g.
   `https://ob-truck.tail1234.ts.net`.
4. In RFP Manager on the PC: Settings → This machine → "Who can reach this app" → **Any address**, and add the
   `https://…ts.net` address as an authorised JavaScript origin of the Google client (Google Cloud console →
   Clients → RFP Manager website) so Google sign-in works there too.

Anyone with that address reaches the PC's sign-in page, so keep members' roles tight. `tailscale funnel --bg off`
(or `tailscale funnel reset`) turns it off. Only for devices on your own tailnet, `tailscale serve --bg 8090` is
the private version.

### The public website (front page)

On the website, `/` is the public front page, laid out like a video site. It shows what is **live now** at the
top, then streams **coming up**, **videos** (recordings, newest first), **fixtures** and **results**, and the
**channels**. Viewers can search, open a channel at `/c/<channel>`, watch at `/watch/<stream>`, and sign in with
Google to **subscribe**. Subscribers get an email when a channel goes live (needs email set up), and their
channels are under **Subscriptions**.

Everything else (the app for production teams) is at **`/app`**; the front page has a *Studio* button for
members. Old links to `/#/…` still work and lead to `/app`. Matches are on the front page only for teams that tick
*Show our matches on the public website* (Settings → Production team). Only **Public** channels are shown.

### Live streaming: channels and streams (SRT / RTMP in, watch pages and videos out)

Streaming → Live streams is where streams are run and set up: **+ New stream** makes one on a new production (pick a match and it fills in the name, date and time) or on an existing one, then shows the stream key for OBS / vMix. The tabs show what is live, coming up, ended and everything; each stream has Settings, Stream key, Master control and End stream. The stream settings live on the production, so a change in either place shows in both.

The website can run its own streaming server, so you do not need YouTube or Facebook.

* A **channel** (Streaming → Channels) is a branded page: the production company's, or a club's, a team's or a
  production's own (*Channel of*). It has its own logo, banner, colour and description; a club or team channel
  takes the club's logo and colour unless you set them. Who can watch is set per channel: **Public**, **Team
  members** (signed in) or **Password**.
* **Stream keys belong to productions.** On a production, pick the channel under *Live stream on channel* and
  save: the production gets its own stream key and watch page `https://<site>/watch/<stream>` (WebRTC, under a
  second of delay; HLS on iPhones). The production page shows what to type into OBS / vMix, whether it is live,
  how many watch and the bitrate coming in. **New stream key** stops the old key straight away.
* **Videos:** streams are recorded (unless *Record the stream* is off) and appear as videos on the channel, the
  front page and the watch page (*Show the recording on the website afterwards*). Recordings are kept 90 days
  (change with `--keep-days` on the server setup command; 0 keeps them).

Send from OBS, vMix, Wirecast, an encoder or Larix on a phone. The production page shows exactly what to type and
has Copy buttons:

* **RTMP**: server `rtmp://<site>/live`, stream key `<stream>?user=publish&pass=<key>`.
* **SRT** (better on poor internet): host `<site>`, port 8890, stream ID `publish:live/<stream>:publish:<key>`
  (or the full `srt://…` URL in OBS).

**Switched off** on a channel hides it and blocks streaming and watching.

**Who can watch one stream, and for how long.** On the production, under Live stream: *Who can watch this stream* is
empty (as the channel), **Public** (anyone, listed on the website and the channel), **Unlisted** (anyone with the
watch link, not listed anywhere) or **Private** (only your production team, signed in). *Public for (days after the
stream)* closes the recording to viewers that many days after the stream ended (End stream, or its last recording);
after that only the production team can watch it and it leaves the website's lists. A channel's *Streams public for*
is the default for its streams; a stream's own number wins; empty means always.

**Setting up the server** (once; Oracle Cloud, Hetzner or any Ubuntu 22.04 / 24.04 VM, arm64 or x64):

1. Where the website runs now (Render → Environment), add `SITE_ADMINS` = your email, so you get
   **Settings → Server**.
2. Settings → Server → **Make the setup command**. Run that one line on the new server over SSH, or paste it in
   as the VM's *cloud-init script* when you create it. It installs Node.js, this website, MediaMTX (the streaming
   server) and Caddy (https), using the same database and Google sign-in as the current website. The link in it
   works for 24 hours and hands out the database settings, so do not share it.
3. Open the ports in the cloud firewall (Oracle: the subnet's security list): TCP 80, 443, 1935, 8189 and UDP
   443, 8189, 8890.
4. The server's address is `https://<its-ip-with-dashes>.sslip.io` unless you add `--domain tv.example.com` (point
   the domain's A record at the server first). Add that address to the Google client's *Authorised JavaScript
   origins*, then use it from then on and link the production PCs to it. Render can stay as a spare.

To update the server later, make a new setup command and run it again. The settings, stream keys and recordings stay. Logs:
`journalctl -u rfp-manager -f` and `journalctl -u mediamtx -f`. Bandwidth: one 4 Mb/s stream uses about 1.8 GB
an hour for each viewer (Oracle includes 10 TB a month).

### A home server instead of a VM (Cloudflare Tunnel + Tailscale, no monthly cost)

The same server can run at home on a Raspberry Pi 3, 4 or 5 (64-bit Raspberry Pi OS Lite) or any Debian /
Ubuntu box. Nothing is opened on the router, so it also works behind CGNAT:

* **Cloudflare Tunnel** (free) carries the website and the Studio on your own names (regemarkfp.com,
  admin.regemarkfp.com), with https. The domain's DNS has to be on Cloudflare (free plan).
* **Tailscale** (free) carries SRT / RTMP from your own encoders, OBS and production PCs to the Pi. Cloudflare
  does not carry SRT, RTMP or WebRTC, so viewers watch HLS through the tunnel. For big audiences restream to
  YouTube / Facebook.
* A Pi 3 relays and records streams fine but cannot re-encode live (master control burn-in, restreams with
  graphics): do that on the production PC, or use a Pi 4 / 5. Keep the recordings on a USB drive.

Steps:

1. **The Pi.** Raspberry Pi Imager → *Raspberry Pi OS Lite (64-bit)*. In its settings set a host name
   (`rfp-server`), a user and password, and switch SSH on. Use a network cable if you can. Then `ssh <user>@rfp-server.local`.
2. **The USB drive** (optional, for recordings), mounted at `/mnt/usb`:
   `lsblk` (find it, e.g. `sda1`) → `sudo mkdir -p /mnt/usb` → add
   `UUID=<uuid from "sudo blkid"> /mnt/usb ext4 defaults,nofail 0 2` to `/etc/fstab` → `sudo mount -a`.
   An empty drive is formatted first with `sudo mkfs.ext4 /dev/sda1`, which wipes it.
3. **Tailscale.** `curl -fsSL https://tailscale.com/install.sh | sh` then `sudo tailscale up`, and open the link
   it prints to sign in.
4. **Cloudflare.**
   1. Add the site (free plan). Check that every DNS record it imports is there, mail (MX, TXT) included.
   2. At the registrar (Squarespace → Domains → DNS → nameservers), switch to Cloudflare's two nameservers.
      Wait until Cloudflare shows the site as *Active*.
   3. Zero Trust → Networks → Tunnels → **Create a tunnel** (Cloudflared), named e.g. `rfp-pi`. Copy the
      token: the long text after `--token` in the command it shows.
   4. Under the tunnel's *Public hostnames*, add `regemarkfp.com`, `www.regemarkfp.com` and `admin.regemarkfp.com`,
      each as **HTTP** → `localhost:8080`. First delete any old A records for those names that point at the old server.
5. **RFP Manager.** On a website that is still running (e.g. the Render one): Settings → Server → **Make the
   setup command**. On the Pi, run that command with these added at the end:
   `--domain regemarkfp.com --admin-domain admin.regemarkfp.com --tunnel <the Cloudflare token> --recordings /mnt/usb/recordings`.
   Paste the token yourself; it stays on the Pi.
6. **Old recordings** (optional), from the Pi:
   `sudo rsync -av root@<old-server-ip>:/var/lib/mediamtx/recordings/ /mnt/usb/recordings/`.
   The database, stream keys and Google sign-in are in MongoDB Atlas, so nothing else moves. Then switch the old
   VM off.

Encoders on the tailnet send to the address the installer prints: `rtmp://<pi>.<tailnet>.ts.net/live` and
`srt://<pi>.<tailnet>.ts.net:8890`. Updates install by themselves: every night at 04:30 the server asks the website it came from (Render) for a newer version and installs it, using its own update key (`--no-auto-update` turns this off; `sudo rfp-autoupdate` updates now). By hand: make a new setup command and run it again.

**Updating from GitHub (free, no Render needed).** Run once on the server:
`curl -fsSL https://raw.githubusercontent.com/regemarkfp/rfp-manager/main/tools/server/github-update.sh | sudo bash -s -- --install`.
It installs the newest version from github.com/regemarkfp/rfp-manager now, and from then on `sudo rfp-autoupdate` and the
04:30 nightly check take the code straight from GitHub (a newer version in package.json on main). The old copy is kept as
`/opt/rfp-manager.old` and put back if the new one does not start; settings, the database, recordings and the NAS are not
touched, and `/etc/rfp-manager/stream-host` is applied. A later setup command keeps the GitHub updater. It stays a
home server, and the flags are not needed again. Logs: `journalctl -u rfp-manager -f`, `journalctl -u cloudflared -f`.

#### An old PC as server, database and NAS

A spare PC (e.g. an Intel Core i5 2nd generation or newer, 8–16 GB, an SSD) with **Ubuntu Server 24.04 LTS**
can be the website, its database and the house NAS in one:

```
<setup command> --domain regemarkfp.com --admin-domain admin.regemarkfp.com --tunnel <Cloudflare token> \
  --local-db --nas /srv/nas --no-recordings
```

* `--local-db` installs MongoDB on the PC and, the first time, copies everything from the database the website
  used (Atlas). From then on the database lives on the PC and is backed up every night at 03:15 to
  `NAS/backups` (14 days kept). Render and Atlas are not updated any more; copy a backup somewhere off the PC now
  and then (OneDrive, Google Drive, a USB drive).
* `--nas /srv/nas` makes the Samba share `\\<pc-name>\NAS` for the house network and Tailscale, with
  `assets/images` (every image in RFP Manager as a file, kept up to date), `templates` (point the production PC's
  template folder or CasparCG at it), `shared` and `backups`. Set your Samba password once with
  `sudo smbpasswd -a <your user>`, then map it in Windows: *This PC → Map network drive → \\<pc-name>\NAS*.
  Away from home it works the same over Tailscale.
* `--no-recordings`: streams are relayed but not recorded.
* In the BIOS, set *Restore on AC power loss → Power on*, so the PC starts again after load shedding. A small UPS
  keeps it up through short cuts.
* A 2.5 Gb network card (Realtek RTL8125 or Intel i225/i226) works with Ubuntu 24.04 out of the box.

### Who does what: the website manages, the PC is the CasparCG bridge

* **The website** is where records are managed: clubs, teams, players, venues, competitions, fixtures, productions
  and rundowns, crew, crew roles, equipment, adverts and ad playlists, songs and services, images, channels, team
  settings and members. The website does **no scoring**.
* **The production PC** is the bridge to CasparCG. It must be linked to the website once (sign in with Google, or
  link by signing in on the website). It shows everything from the website **read-only** (each record has *Edit on
  the website ↗*), and it runs the live side: scoring (on the PC or on tablets and phones on its network), Graphics
  control, the template folder, themes, dashboards, timelines, variables and triggers, worship control, advert
  playout, devices and the play log. The menu opens on **Bridge**: website and CasparCG status, what is on air, and
  the live screens.
* **Internet down?** The PC carries on with its own copy of everything. Scores, graphics and the play log are kept
  on the PC. The Bridge page shows how many changes are waiting, and they go up to the website as soon as it is
  reachable again.
* **Signing in without internet:** Google needs the internet. An Admin can give a member a password for this PC only
  (Settings → Members on the PC).

## 4. Using it

| Area | What it does |
|---|---|
| **Assets** | Themes, competitions, players, venues, clubs and teams. A team inherits name, graphic name, abbreviation, colours and logo from its club unless it sets its own. |
| **Fixtures & Results** | Match name is generated from the teams unless you type one. Saving a fixture creates or updates a production for that venue and day. **Score** opens the live scorer for that match; **Put on air** makes it the match the graphics and monitors follow. Completed matches feed the competition log and player statistics. |
| **Rundown** | Per match or production. Start times follow on from durations; a typed time pins an item. Each line can have a colour. **Print** gives the run order sheet (header box, Item / Time / Content / Source / Sound / Graphics / Duration, coloured lines). **Monitor** opens the rundown monitor. |
| **Productions** | Event, TX time, remote studio, key contacts, crew by location with call and TX times, additional information, nearest hospitals, equipment and other costs. Costing shows cost, invoice, profit and margin. **Call sheet** prints with your production team's name, logo and details (Settings → Production team), followed by the run order. |
| **Adverts** | Images (full screen, lower banner, corner bug, side panel, or a custom position and size in pixels) or CasparCG video clips, single or as a playlist. Per advert: picture fit, background, transition and its time, CasparCG channel, layer and template, loop and clip volume, run from / until dates and most plays a day (playlists skip adverts outside their dates or over their daily plays). Every play is logged for proof of play with the time it was really on air. |
| **Timelines** | Live & graphics → Timelines: a show on tracks against time, run with PLAY and GO (see Timeline below). |
| **Play log** | Adverts & sponsors → Play log: everything that went to air (graphics and adverts) with start, end, time on air, channel-layer, the text on it, **who took it** (the screen, the person and their address: "Graphics control · Ruan · 100.64.0.7", "Timeline GO", "Trigger", "Companion", "Input", "Ad playlist"), who took it off, and the **production** and match. Filter by dates, kind, production, match, person / screen, text, and pick only certain graphics or adverts; totals per sponsor and advert; **Print report** (a printable page of what the filters show, with totals) and Export CSV. |
| **Monitors** | The short link for every screen on this PC. |
| **Worship** | Services, songs, CCLI report and Bibles (see Worship control below). |
| **Phones and tablets** | Every screen fits a phone and a tablet: the side menu opens from ☰, tab rows swipe sideways, scorers and Graphics control stack into one column, bigger touch targets, and the commentary and rundown monitors turn into one column you scroll when the screen is upright. On the Timeline hold a finger on a track to add a cue. |
| **Side menu** | One group open at a time (the one you are in, or the one you opened last). « makes the whole menu narrow; it remembers that per browser. |
| **Settings** | Accent colour, company details and logo, currency, custom fields on any record type, members, machine settings, save file. |

### One link per screen

Every screen has a short link on the production PC. The links belong to the device and follow whatever is live
on it, so they never change from match to match:

| Link | Screen | Access |
|---|---|---|
| `http://pc-name:8090/scorer` | The right scorer for the match on air (cricket or the sport's own) | Sign-in, Scorer role or higher |
| `http://pc-name:8090/graphics-control` | Graphics control | Sign-in; Producer for CasparCG settings |
| `http://pc-name:8090/confidence` | Commentary confidence monitor | Open, view-only |
| `http://pc-name:8090/rundown` | Rundown monitor | Open, view-only (cueing needs a sign-in) |
| `http://pc-name:8090/output`, `/preview` | Program and preview output | Open, view-only |
| `http://pc-name:8090/fill-key`, `/key`, `/fill` | Program output with a key signal (Raspberry Pi) | Open, view-only |
| `http://pc-name:8090/worship` | Worship control | Sign-in, Scorer role or higher |
| `http://pc-name:8090/stage` | Stage display | Open, view-only |

`pc-name` is the computer's name (its MagicDNS name on Tailscale); its Tailscale IP address works too. The
**Monitors** page lists the links for the PC you are on, and the console prints them at start-up.

- To drop the `:8090`, set `"port": 80` in `config.json` and restart (nothing else on the PC may use port 80).
- "Open" screens need no sign-in, so anyone who can reach the PC can view them. Set `"shortLinks": false` in
  `config.json` to make them ask for a sign-in or the screen key instead.
- Someone who is not signed in and opens `/scorer` is asked to sign in and is then taken back to the scorer.

**No set-up at the match.** The scorer takes the teams, squads, numbers, positions, colours, logos, competition
and venue from the match. The rules come from the match's **Format / rules** field, else the competition's,
else the sport's default (for example "Rugby: Rugby sevens (2 × 7)" or "Cricket: T20 (20 overs)").
The first match a scorer opens on a PC becomes that PC's live production. If `/scorer` is opened while nothing
is on air, it asks which match the production is, and every other screen follows.

These are the CricketCG screens, running inside RFP Manager. The match state is saved on the fixture, so
results, logs and player statistics come from the same data.

### Federation rules

| Sport | Rules built in |
|---|---|
| **Cricket** (ICC) | Presets: T20, one-day (50), T10, 100-ball, Test / first-class, or custom overs. Powerplay phases (scaled when overs are reduced), bowler over limits, no consecutive overs, free hit after a no-ball and the dismissals allowed on one, DLS par score and revised target (built-in table, or import the official one), super over, two-innings matches with declaration, follow-on and innings victory. A broken restriction is shown to the scorer, who can override it. |
| **Rugby** (World Rugby) | Union 2 × 40, U19 2 × 35, schools 2 × 30, sevens 2 × 7, sevens final 2 × 10, league 2 × 40. Try, conversion, penalty, drop goal, penalty try. Yellow card 10 minutes (2 in sevens), 20-minute red card, permanent red card. Log points with bonus points. |
| **Hockey** (FIH) | 4 × 15 or 2 × 35. Green card 2 minutes, yellow 5 or 10 minutes, red permanent. Penalty corners and strokes, shoot-out. |
| **Netball** (World Netball) | 4 × 15, super shot, Fast5. Centre pass tracking, warning, 2-minute suspension, ordered off. |
| **Tennis** (ITF) | Best of 3 or 5 with a tie-break at 6-6, Grand Slam 10-point final-set tie-break, match tie-break instead of a third set, no-ad doubles, advantage final set, short sets. Server and change of ends follow the rules. |
| **Also included** | Football (IFAB, incl. second yellow, shoot-out, futsal), basketball (FIBA, NBA, 3x3), padel, badminton, volleyball, baseball, athletics. |

The variant is guessed from the fixture's sport (for example "Rugby Sevens") and its period settings, and can
be changed in the scorer's set-up before the match starts.

### The tap scorer (rugby, hockey, football, netball, basketball)

The Score tab works like LIGR's scorer. One row per event (try, conversion, goal, cards, interchange …) with the
home team on the left and the away team on the right: tap a side and it is logged for that team, then pick the
player (on the field first, then the bench). The big number on each side is how many that team has.

- **Top bar:** History, Lineup, Match info, Undo, Moment (marks the moment for highlights), and the phase button:
  *Players entering* → *About to start* → **START FIRST HALF** → **END FIRST HALF** → **START SECOND HALF** … →
  **FULL TIME**. Starting a period starts the clock; ending one stops it. During the break the graphics read HALF TIME.
- **Clock row:** ✎ set the clock (or back to the start of the period), ▶ / ❚❚, and − / + one second.
- **On the field:** players on for each side, from the line-up, substitutions, sin bins and red cards. − / +
  corrects it by hand.
- **Lineup:** who starts, who is on the bench and who is not playing, with their number and position for this
  match. It starts from the team's squad (the *Starter* tick in Sport → Teams).
- **History:** every event, newest first. ⚑ marks a moment, ✎ changes the team, player or time, ✕ deletes it, and
  **+ Add event** logs one afterwards.
- **Match statistics** (tackles, carries, possession …) sit under the scoring rows unless the competition or match is
  set to *Stats to capture: Minimum*. *Ask for the player* (All / Scoring only / None) decides when the player list
  pops up.

### Data structure (same as LIGR)

| Record | Fields |
|---|---|
| Competition | Name, graphic name, short name, sport, format, season, age group, gender, division, colours, logo, two watermarks, theme, teams, **match settings** (periods, period and break length, overtime, golden point, kicking competition, sin bin, 20-minute red card, stats to capture, ask for the player, line-up and bench size, field-goal points), log points, archived |
| Club | Name, full graphic name, graphic name, abbreviation, home venue, primary / secondary colour and their text colours, logo, home / away / alternative kits, archived |
| Team | Club, sport, age group, gender, division, name and colours (from the club unless set), coach, players (number, player, position, position type, starter, captain), archived |
| Player | First and last name, graphic first and last name, sports, date of birth, height, weight, nationality, position, position type, photo, archived |
| Venue | Name, graphic name, address, city, country, home ground of (club), areas / fields, used for, capacity, surface, image |
| Match | Name, sport, competition, format, teams, dates and times, venue (the home club's ground if empty), status, scorer, commentators, officials, match settings (empty = from the competition) |

A match's settings win over its competition's; anything left empty uses the sport's rules. Archived records are
greyed out in the lists and left out of the pickers.

### Match statistics

Each sport records the statistics its federation and broadcasters report. They can be entered on the scorer
(open **Match statistics** under the score buttons) or by a second person on the **Stats entry** tab of the same
scorer link; both work on the same match at the same time.

| Sport | Statistics |
|---|---|
| **Rugby** | Possession and territory (by time), carries, line breaks, offloads, 22m entries, kicks from hand, handling errors, tackles made and missed, turnovers won and conceded, scrums, lineouts and rucks won and lost, mauls, penalties and free kicks conceded, plus points, tries and goal-kicking. |
| **Hockey** | Possession, shots on goal and wide, circle and 23m entries, penalty corners and conversion, penalty strokes, long corners, aerials, saves, interceptions, tackles, turnovers, fouls, video referrals. |
| **Netball** | Shooting percentage, centre pass receives, feeds, goal assists, gains, intercepts, deflections, rebounds, pick-ups, contact and obstruction penalties, turnovers by type. |
| **Tennis / padel** | Aces, double faults, first serve in, points won on first and second serve, receiving points won, break points won and saved, net points, winners, forced and unforced errors, longest run. Mark "1st serve fault" and "At the net" before the point for the serve and net figures. |
| **Football, basketball, volleyball, badminton** | The usual match sheet for each (shots, saves, possession; box score with offensive and defensive rebounds; attack, block, ace and error types). |
| **Cricket** | Full scorecard, partnerships, fall of wickets, bowling figures, run rates, extras (unchanged). |

- With **Ask which player** on, each stat is credited to a player and appears in the player table and lower
  thirds; off, one click records a team total.
- Possession and territory are counted between events, so they move when the next stat or score is entered.
- The **Stats** tab shows the full team and player tables and exports them as CSV.
- Graphics: **Team Stats (FS)** shows the first nine lines; **page 2** and **page 3** show the rest.

### Athletics: events and timing systems

**Events** are built from dropdowns on the scorer's Setup tab: gender, age group, discipline (sprints to combined events), round and heat. The name follows ("80m Hurdles Girls U16 · Heat 2"), the type (track or field) and the wind box come with the discipline. "+ Several events" makes one event for every gender and age group ticked (and every heat); "Copy as next heat" adds Heat 2, 3 …. Lanes, bibs, names and teams are picked from lists (names and teams you have used before; a known athlete brings their bib and team).

**On the day.** Graphics control → Athletics has the events as buttons (with ◀ Prev / Next ▶) and **Change events: automatically when the results are in** (straight away or after 5 s – 5 min): the next event becomes current and the graphics follow. Each lane (field events: each athlete) has a button: click for that athlete's lower third (lane, team, then PB / SB, attempts or the result), click again to take it off.

**Event numbers and the race clock.** Every event has a number (Setup: "Event no."; new events are numbered in order, FinishLynx brings its own) shown on the event buttons and as `ath_event_num`; the events list shows each event's gender and age group. The race clock shows 9.87 (hundredths) by default; choose 9 / 9.8 / 9.87 / 9.876 next to the clock on the scorer or in graphics control → Athletics (templates: `clock_digits`, or `data-digits` on a `data-clock` element).

**Field events** on the scorer: the athlete who is up is shown large; type the mark and press Enter (or X / – for a foul or a pass) and the next athlete comes up by themselves (fewest attempts first, in competition order). Rounds (3–6) and "top 8 after round 3" are set there. High jump and pole vault: choose the bar, then O / X / – per try; three failures in a row and the athlete is out, the bar goes up with +3 / +5 / +10 cm, and ties are broken on failures. "Up" makes anyone up now, ↶ removes their last attempt, "Skip ▶" moves on. Graphics: "Field: Athlete Up" and the fields `ath_up_name`, `ath_up_attempts`, `ath_up_best`, `ath_bar`, `ath_attempt_round`.

**Timing systems** connect on the scorer's **Timing** tab (athletics only, on the production PC). Add one from the list:

| Preset | In the timing system | Brings |
|---|---|---|
| FinishLynx – files | Options → Database: Input directory = a folder this PC can see, tick "Write LIF" | Start lists (lynx.evt / lynx.ppl from the meet software) and official results (.lif) |
| FinishLynx – running time | Scoreboard → New: a running-time script, Network (UDP), this PC's IP and the port | The race clock |
| FinishLynx – live results | Scoreboard → New: a results script, Network (Connect), this PC's IP and the port | Places, lanes, names, times, reaction times, wind as the race finishes |
| ALGE timer | RS-232 output (USB adapter is fine) | Starts (C0) start the race clock; net times (RT) and finishes (C1) become results by bib |
| Another system | Network (UDP / TCP), serial, or a folder of CSV / text files | Whatever your rules read |

"What comes in" shows every line received and how it was read. A line that isn't understood can be read with your own rules (What it sends → My own layout): which lines, what they are (result, start-list entry, running time, event name, wind, gun), how they split (control codes, comma, semicolon, tab, spaces) and which column is which, chosen from dropdowns while an example line shows its columns. "Try it" previews pasted lines or sends them into the meet by hand.

Events that aren't set up yet are made from the names the system sends (gender, age group and discipline are read from "Men's 100 Meter", "Girls U16 80m Hurdles"…), the race being timed becomes the current event (graphics follow), and the race clock runs from the system. Results from .lif files are official: lines from a scoreboard never overwrite them. Serial ports on Windows are read through PowerShell (no drivers or extra software). New template fields: `ath_gender`, `ath_age`, `ath_discipline`, `rsN_reaction`.

### Variables (Live & graphics → Variables)

Every value RFP Manager can put in a template, listed sport by sport: **Every sport** (the same names in cricket and the others), **All sports except cricket** (clocks, cards, statistics …), each sport's own names, **Production and devices** (date, team, timeline, vMix / ATEM, your own variables) and **Graphic fields** (what each built-in graphic sends: line1, player_name …). Each row has the name, what it is, an example from a sample match (green: the value now, with a match on air) and **Copy**; numbered series (sl1_name … sl16_name) are one row with a number to choose. Copy as `{key}` (text fields and actions), `key`, or `data-f="key"` (your own HTML). Search covers every sport at once; "Copy all" copies a whole group.

### Statistics graphics

Graphics control → **Scores & Stats** has a group "Statistics with team badges" (template `sport_stat`):

| Graphic | Shows |
|---|---|
| Stat comparison (LT) | One statistic you choose, both teams' badges, values and a bar |
| Key stats (LT) | The first three statistics that have numbers |
| Possession & territory (LT) | Possession, and territory where the sport has it |
| Player stats (LT) | Badge, number, name and up to eight counted statistics of one player |
| Team Stats (FS), pages 1 to 3 | The full table |

They update themselves while on air. They share the lower-third layer, so taking one replaces another lower third.

### Your own templates

**Templates** in the menu reads the HTML templates in a folder on the production PC, normally CasparCG's template
folder (`template-path` in `casparcg.config`). Set the folder at the top of the page; sub-folders are included
and nothing in the folder is ever changed.

1. **Load** a template. RFP Manager reads its variable fields and makes a graphic from it.
2. Set the name, kind, channel, layer and the starting value of each field. Image fields use the image library;
   the preview shows the template itself with your values.
3. It appears in Graphics control under **Captions / Custom → My templates**. The operator can still change any
   field in the Data panel before taking it. The same template can be loaded several times with different values.

How fields are found, in this order:

- declared by the template: `<meta name="rfp-fields" content="title, who:Speaker name, logo:image">`
- sample data in the template: `window.CG_DEMO = { title: 'Hello' }` (the sample becomes the starting value)
- bound in the markup: `data-f="key"`, `data-src="key"` and the like
- the CasparCG convention of elements with `id="f0"`, `id="f1"` …
- placeholders `{{key}}`, and what the script reads from its data (`data.title`, `d['name']`)

**Lottie templates** (LottieFiles / Bodymovin, with the animation in the page or in a `.json` / `.js` file next to
it) are read differently: the editable variables are the text layers you renamed, the pictures, and layers with
"colour" in their name. Each is listed with what the template shows now (its text, picture or colour), and that
text becomes the starting value. Text layers still carrying the name After Effects gave them (their own words)
are treated as fixed labels and offered separately, as are unnamed pictures. Layers starting with `#` are ignored.
The variable name is the layer name, which is what Lottie templates for CasparCG normally match on.

Detection reads the file's text, so an unusual template can be missed or over-read: use **+ Field** to add a
variable by name and ✕ to drop one. **Read from template** re-reads the file after you change it and keeps your values.

**Linking variables to live values.** Each field has **Link to live value…**, which lists everything RFP Manager
knows about the match on air with its current value: team names, short names, badges and colours, scores, period,
clock, statistics, competition, venue, your company name and logo. A linked field shows as a name in braces
(`{teamA_name}`) and follows the match while the graphic is on air; text can mix links and words
(`{teamA_name} v {teamB_name}`). When a template is loaded, variables whose names match a live value are linked
for you (`home`, `away_score`, `tournament`, `home_logo` and the like); check them, since the match is by name.
The preview fills links with what is on air now.

Live values include the competition's logo and colours (`competition_logo` / `tournament_logo`,
`competition_color1`), and cards give a colour as well as a name: `card_color`, `card_name`, `card_player`,
`card_team_name` for the latest card, `last_color` for the latest event (the card's colour, or the team's for a
score), and `sinbin1_color` … for players in the sin bin. For the card slots on a score bug each team has four:
`teamA_card1_color` … `teamA_card4_color` and the same for `teamB` (with `_name`, `_number`, `_key` and `_text`, the
sin-bin time left). They hold the cards in force: sendings-off first, then players in the sin bin, emptying as
sin bins end. Template variables named like `_t1card1` … `_t2card4` are linked to them automatically.

**Automatic updates.** A graphic with links has **Update automatically while on air** switched on: changes are
sent to the template as they happen, and a linked clock every half second, so a template that only shows text
keeps time without a clock of its own. Switch it off to change only on UPDATE.

**Transparent colours.** Any colour field can be set to Transparent, and a linked colour can be told to go
transparent when it has no value (no card yet, a team with no colour). Choose per graphic whether transparent is
sent as `transparent`, `#00000000` or `rgba(0,0,0,0)`, whichever your template understands.

**Variables in bulk.** **Export** on a graphic saves its variables as a CSV file (variable, label, type, value) that
opens in Excel; **Import** loads the same file back, or a JSON file, matching by variable name. Values, including
links such as `{teamA_name}`, are replaced; variables in the file that the graphic does not have are added.
Nothing is kept until you press Save.

**Hiding graphics.** Untick **Show in Graphics control** (or click Shown / Hidden in the Loaded graphics list) to
keep old or unused templates away from the operator. A hidden graphic still plays when it is linked to a built-in
button.

**Using a theme's graphics instead of the standard ones.** On a loaded graphic, set **Link to graphic** (for example your CLOCK instead of "Clock Only", or your bug instead of "Score Bug"). While that theme
is in use, the built-in button plays your template on your channel and layer, including TAKE BUG, quick graphics
and automatic wipes, and its links can use everything the built-in graphic sends.

One template can be linked to several built-in graphics. Cricket and the other sports have separate graphics with
the same names ("Score Bug" exists twice), so link both if the template should serve both; the list says which is
which. The editor tells you when a link cannot work yet (the theme is not in use, or the link is for the other kind
of match) and offers the fix.

Which theme is in use, first match wins:

1. the theme chosen in Graphics control → Production → **Theme** (kept for this PC; "Standard graphics only" turns themes off);
2. the theme of the competition of the match on air;
3. the production team's **Default theme** (Settings → Production team).

**Themes from folders.** Each folder inside the template folder is offered as a theme. **Load as theme** makes a
Theme and a graphic for every template in the folder. Set the theme on a competition and, for its matches:

- the theme's graphics are listed first in Graphics control, marked "this competition";
- a file in the theme folder named like a built-in template (`scorebug.html`, `lowerthird.html`, `fullframe.html`,
  `sport_bug.html`, `sport_full.html`, `sport_stat.html`, `wipe.html` …) replaces that built-in graphic. It receives
  the built-in graphic's data keys, so it must use those names. Anything the folder does not have still comes
  from the standard `rfp` folder.

### Scorer buttons and macros

Both scorers (cricket and the other sports) have **✎ BUTTONS** in the top bar. In that mode, click any button to:

- change its text and colour, its position, or move it under **More…** (a popup with extra buttons) or hide it;
- add actions that run after it scores (a moment later, so the graphics get the new score): take, update or take
  off a graphic with values (`line1 = TRY {team}`, `line2 = {team{team}_name}` – `{team}` is the side pressed, A
  or B, `{other}` the other side, and any live value in braces), invoke a template method, set a field, run a
  macro, send a vMix / ATEM / HyperDeck command, or send an AMCP command. Each action can have a delay.

**Shortcut** (in the same editor): **◉ Learn key** and press a key on the keyboard, and / or **◉ Learn button** and
press a MIDI pad or note, an X-keys key, a button on the Pi's GPI, or send the OSC message. The shortcut presses that
button exactly as a click does (a team's button: that team; set it on each team's button). Keyboard shortcuts work on
that screen; hardware shortcuts work on screens where the **HW KEYS** pill is on (it turns on where you learn one;
have it on in one scorer only, or a press scores twice). They are saved with the buttons, per theme.

**+ New button** adds a button that does only graphics (no scoring), on the scorer or under More…. **Macros…**
keeps named lists of actions that any button can run. Buttons and macros are saved per sport **with the theme in
use** (Graphics control → Production → Theme), or with the production team when no theme is chosen, so each
theme can have its own mapping. Keyboard shortcuts in the cricket scorer score as before but do not run the
button actions.

### Dashboards

Your own control panels: Live & graphics → Dashboards → new → **Design**. Drag controls onto the page, drag to move, drag the
corner to resize (snaps to the grid; Alt for free), and set each one up on the right:

| Control | Does |
|---|---|
| Button | runs actions (take / update / take off graphics, macros, adverts, playlists, device commands, set variables, Timeline, AMCP); can ask first; lights up while its graphic is on air or a live value is on |
| Take / out | one graphic: TAKE, and OUT while it is on air (lit red) |
| Toggle | on / off: sets an on / off variable, with actions for on and for off |
| Fader | up / down or sideways: sets a number variable and / or runs actions with `{value}` (on release, or while moving) |
| List | choices you type, the choices of a list variable, players of both teams (or one), the teams, adverts, playlists, graphics or macros: sets a variable and / or runs actions with `{value}` and `{label}` (adverts play, playlists start, graphics are taken, macros run when there are no actions) |
| Text box | sets a variable and / or runs actions with `{value}` |
| Number − / + | steps a number variable, with actions for + and − |
| Text / live value | any text with live values: `{teamA_name} {scoreA} – {scoreB}`, `{clock_text}`, `{var_attendance}` … |
| Clock | time of day, the game clock, the Timeline's time … |
| Image / logo | a picture address or a live value (`{teamA_logo}`) |
| Frame | a box with a title to group controls |

Several pages (tabs), sizes for a PC, an iPad (either way up) or a phone, dark or light, undo, copy / paste. **Use**
mode works on a PC, tablet or phone: the page scales to the screen (a phone held upright scrolls). Open it from the
dashboard's record, the `/dash` link (Monitors), or the app's tray menu. Using a dashboard needs the Scorer role;
designing one, Producer.

### Variables and game triggers (Live & graphics → Variables & triggers)

**Variables** are your own values: a name and a key, text, number (lowest / highest), on / off or one of a list,
kept as one value, one per sport, per competition or **per match**, and optionally only for one sport or competition.
They are live values `{var_<key>}` everywhere (templates, triggers, dashboards, action values). Set them on that page,
from dashboards, or with the action **Set a variable** (`12`, `+1`, `-1`, `toggle`, `{value}`, text with live values).
Values are kept on the production PC.

**Game triggers**: WHEN something happens in a game THEN run actions. Cricket: any ball, four, six, four or six,
wicket, dot, wide, no ball, any extra, end of an over, maiden, batter reaches 50 / 100, end of an innings. Other
sports: any score, try, conversion, penalty goal, drop goal, goal, point, any card, yellow, red, substitution,
time-out, new period, end, anything. Per team (either / A / B), sport and competition; every Nth time, a wait before,
not again within N seconds, most per match. Actions include **Play an advert**, **Start an ad playlist** and **Stop
the adverts** (also in scorer buttons, macros, dashboards and Timeline cues), so a sponsor's advert can follow every
second try. Values can use `{team}`, `{event}`, `{event_text}` and `{player}`. They run on the production PC for
the match on air; the play log shows them as "Game trigger".

### Timeline

A show laid out on tracks against time, for concerts, services, awards, half-time shows and anything that runs to a
plan. Make one under Live & graphics → Timelines (name, date, the production or match it belongs to, length, tempo), then
**Open timeline**.

- **Tracks** for shots, graphics, lyrics, lights, audio, playback, notes or anything else. A track can be switched
  off (●): its cues show but do not fire.
- **Cues** sit on a track at a time, as a moment or with a length. Double-click a track to add one, drag to move
  (also to another track), drag the end to lengthen. Each cue has a label, text for the crew (lyrics on a lyrics
  track) and **actions**, the same as scorer buttons: take / update / take off a graphic with values, invoke, set a
  field, run a macro, a vMix / ATEM / HyperDeck / Raspberry Pi GPIO command, AMCP, each with a delay. Values can use
  `{cue_label}`, `{cue_text}`, `{section}` and `{track}` as well as every live value.
- **Hold** cues stop the playhead until **GO**. GO also jumps to the next cue on an armed track and fires it, so a
  show can run on the clock, on GO, or both.
- **Sections** (songs, segments, breaks) on their own strip. A section can have its own tempo: switch the ruler to
  **Bars** and the grid shows bars and beats, starting at bar 1 for that section. Snap follows the grid (Alt drags
  freely).
- **Import rundown** brings the rundown of the production or match in as sections and a Rundown track.
- **Comments** at a moment on the timeline, from the editor or from a crew screen, with done / delete.
- Keys: Space play / pause, Enter GO, Home back to the start, N new cue, M new section, Delete, Ctrl+D, Ctrl+C /
  Ctrl+V, Ctrl+Z / Ctrl+Y, ←/→ nudge, Ctrl + mouse wheel zoom.

The timeline runs on the production PC: every screen shows the same playhead, and the actions go out from there.
The website can edit timelines and show them, but not run them. **Crew view** (Monitors → Timeline crew view, or the
`/crew` link) shows each person the tracks they pick: what is on now, what is next with a countdown that turns to
STAND BY, the section, and the next eight cues. Opened from the `/crew` link it follows whichever timeline was
started last. Live values for templates: `timeline_name`, `timeline_state`, `timeline_time`, `timeline_remaining`,
`timeline_section`, `timeline_section_left`, `timeline_next`, `timeline_next_in`.

Not in this version yet: recording rehearsal takes into the timeline, timecode in / out, and exporting markers to
editing software. (OSC, MIDI and Art-Net cues work through Device command actions.)

### Raspberry Pi as a GPO / GPI box

`tools/pi-gpio.py` turns a Raspberry Pi with a relay board into contact closures (GPO) and contact inputs (GPI).
Never wire the Pi's pins straight to broadcast equipment: use an isolated relay board (dry contacts) or optocouplers.

```
python3 pi-gpio.py                    try it (Ctrl+C stops it)
python3 pi-gpio.py --mock             try it without a relay board
sudo python3 pi-gpio.py --install     start it with the Pi (remove: --remove)
```

Pins (BCM numbers) are set with `OUTPUTS=26,20,21` and `INPUTS=5,6,13,19` in front of the command, `ACTIVE_LOW=1`
for relay boards that switch on when the pin is low, `PORT=8095`. Outputs start off, also after a restart; inputs
are on when closed to ground. Needs python3 and gpiozero (both come with Raspberry Pi OS).

In RFP Manager add a **Raspberry Pi GPIO** device (Graphics control → Settings → Devices) with the Pi's address.
Commands: `pulse` (`gpo=1 ms=200`), `on`, `off`, `toggle` (`gpo=2`). Live values: `<id>_gpo1`…, `<id>_gpi1`…, so a
trigger can take a graphic when a button on GPI 1 is pressed, and a cue can fire a relay. Expect a frame or two from
the command to the contact closing.

### Connections (Settings → Connections)

Everything this production PC talks to, in one place (Admins, on the production PC):

- **CasparCG**: on / off, host, AMCP port, program and preview channel, template data (JSON / XML), images as file
  paths or web addresses, default template folder, clear after OUT, reconnect, and a box to send any AMCP command.
- **Devices and software**: vMix, ATEM, HyperDeck, OBS Studio, Bitfocus Companion, OSC, Art-Net, MIDI, X-keys and the
  Raspberry Pi GPIO box, with live status and **Try a command**. Graphics control → Settings shows the same status.
- **Input mappings**: when a live value is pressed / let go / changes / becomes a value, run actions. **◉ Learn**
  fills in the value from the next key, pad, note, GPI or OSC message (15 seconds to press it); **◉ Learn a new one**
  makes a new mapping from it. For example
  X-keys key 5 → Timeline GO, MIDI note 60 → take everything off, `pi_gpi1` → take the scorebug, an OSC message → a
  macro. Actions: macro, Timeline (GO, play, pause, stop, back), take / take off a graphic, take everything off, a
  device command, AMCP, each with a delay.
- **Control RFP Manager from Companion or a Stream Deck**: addresses Companion's "Generic HTTP" module can call
  (no key from the same PC, `?key=<screen key>` from another machine):
  `/live/api/companion/macro/<name>`, `/timeline/go` (play, pause, stop, prev), `/take/<graphic id>`,
  `/out/<graphic id>`, `/hideall`, `/device/<device id>/<command>?value=…`, and `/values` (every live value as JSON).
- **vMix Data Sources**: JSON tables vMix's Data Source Manager reads, so vMix titles show RFP Manager's data
  (`/live/api/vmix/values`, `/teams`, `/graphic/<id>`, `/rows/<id>`, `/onair/lt` …; see What's new 1.9.8).

**MIDI and X-keys** plugged into the production PC connect by themselves, like vMix: add a MIDI or X-keys device in
Settings → Connections (optionally the part of the port / unit name to use; the ports found on the PC are listed
under it) and it goes green. Nothing to install: on Windows RFP Manager starts `tools/rfp-hw.ps1` (PowerShell, which
talks to Windows' own MIDI and HID drivers); on Linux it reads `/dev/snd/midiC*D*` and `/dev/hidraw*` (the user needs
access, e.g. the `audio` group and a udev rule for X-keys). Close other programs holding a MIDI port: some Windows
MIDI drivers let only one program open it. Gear plugged into another computer can still come in through the hardware
bridge page (`/live/bridge.html`) in Chrome or Edge there; browsers allow MIDI / USB only on https or localhost.

| Device | Live values | Commands |
|---|---|---|
| OBS Studio (obs-websocket 5, port 4455, password) | `program_scene`, `preview_scene`, `studio_mode`, `streaming`, `streaming_time`, `recording`, `recording_time`, `recording_paused`, `scenes` | `scene` / `preview` (scene name), `transition`, `stream-start` / `-stop` / `-toggle`, `record-start` / `-stop` / `-toggle` / `-pause` / `-resume`, `mute` / `unmute` / `toggle-mute` (source), `source-show` / `-hide` / `-toggle` (`Scene \| Source`), or any obs-websocket request with JSON |
| Bitfocus Companion (HTTP API, port 8000) | `last_press` | `press`, `down`, `up`, `rotate-left`, `rotate-right` (`1/0/2` = page / row / column), `set-variable` (`name=value`) |
| OSC (UDP) | with a listen port: every address received, e.g. `/1/fader1` → `<id>_1_fader1`, and `last_in` | the address as the command (`/eos/key/go_0`), the arguments as the value (`1 0.5 "text"`) |
| Art-Net (UDP 6454, a universe) | `ch1`… for the channels set | `set` (`1=255 2=128 10-12=50%`), `fade` (`1=255 time=2`), `blackout` |
| MIDI | `note60` (velocity while held), `cc7`, `program`, `last` | `note` (`note=60 vel=127 ch=1`, on and off), `note-on`, `note-off`, `cc` (`cc=7 value=100`), `pc` (`program=3`) |
| X-keys | `key1`…, `last` | `light-on`, `light-off`, `light-flash` (`key=5`, `red=1` for the red bank), `lights-off` |

### vMix, ATEM and HyperDeck

Graphics control → Settings → **Devices**: add vMix (HTTP API, port 8088), Blackmagic ATEM switchers (port 9910)
and HyperDeck recorders (port 9993), with a host and an id. Their state becomes live values named
`<id>_<value>`, usable in template fields, triggers and button values like any other (listed in the template
editor under "Devices"):

| Device | Live values |
|---|---|
| vMix | `active`, `active_title`, `preview`, `preview_title`, `fadetoblack`, `streaming`, `streaming_time`, `recording`, `recording_time`, `external`, `overlay1`…`overlay4` with `_title` and `_onair`, `version` |
| ATEM | `program`, `program_name`, `preview`, `preview_name`, `ftb`, `key1_onair`…, `dsk1_onair`, `dsk1_transition`…, `streaming`, `streaming_state`, `streaming_time`, `recording`, `recording_time`, `model` (other MEs: `me2_program` …) |
| HyperDeck | `status`, `recording`, `playing`, `timecode`, `clip`, `slot` |
| Raspberry Pi GPIO | `gpo1`…, `gpi1`…, `name` |
| all | `<id>_connected` |

On/off values are `1` or empty, so a trigger can use "= 1" or "is not empty". A graphic showing a device value
updates by itself (a stream clock: `LIVE {vmix_streaming_time}`). vMix streaming time is counted from when RFP
Manager first saw the stream running.

Commands (a **Device command** action in scorer buttons, macros and graphic buttons, or **Try a command** in
Settings):

- vMix: any function name with its values, e.g. `Cut`, `OverlayInput1In` with `Input=3`, `SetText` with
  `Input=2&SelectedName=Title.Text&Value={teamA_name}`, `StartStreaming`, `StartRecording`.
- ATEM: `cut`, `auto`, `program` / `preview` (`input=2 me=1`), `key-on` / `key-off` (`key=1`), `dsk-on`,
  `dsk-off`, `dsk-auto` (`dsk=1`), `ftb`, `stream-start`, `stream-stop`, `record-start`, `record-stop`.
- HyperDeck: the protocol's own text commands, e.g. `record`, `stop`, `play`, `goto: clip id:` with `2`.

### Worship control

For church services, in the style of presentation software such as ProPresenter. Open it from the Dashboard,
from **Services** or **Songs**, or at `/worship`.

- **Left**: the order of service (songs, scripture, text slides, media, headings) and the library to add from.
- **Middle**: the slides of the selected item, coloured by section. Click a slide to put it on screen.
- **Right**: the program output, what is next, and tabs for speaker names, the stage display, your own buttons
  and settings.
- Keys: `→` or `Space` next, `←` previous, `F1` clear all, `F2` clear slide, `F3` blank, `F4` logo, `F5` clear name.

**Songs.** Lyrics use `[Verse 1]`, `[Chorus]` headings; a blank line starts a new slide and long sections are
split to the lines-per-slide setting. Chords in `[G]` brackets are kept in the song but not shown.

**CCLI.** CCLI has closed its SongSelect API to new software, so RFP Manager cannot search or download songs from
CCLI itself. Instead:

1. In SongSelect, download a song's lyrics file (`.txt` or `.usr`); ChordPro files work too.
2. **Songs → Import song files…** reads the title, writers, copyright and CCLI song number. Importing a song you
   already have (same CCLI number) updates it.
3. Set your CCLI licence number in Worship control → Settings. The copyright line and licence number are shown on
   the first and last slide of each song.
4. **CCLI report** lists every song put on screen, once per service day, with projected and streamed counts, and
   exports CSV for your reporting.

**Bibles** are files on the production PC (**Bibles** in the menu).

- The King James Version (public domain) downloads with one click; it needs internet once.
- Afrikaans 1933/53, Afrikaans 2020, Nuwe Lewende Vertaling and most modern translations are copyrighted and
  cannot be shipped with the app. If you have the text from the publisher or the Bible Society, import it as
  OSIS XML, Zefania XML, USFM (select all the book files together) or JSON.
- References work in English and Afrikaans: `John 3:16-18`, `Joh 3:16`, `1 Kor 13:4-7`, `Ps 23`. You can also
  search for words.

**Outputs** (Settings tab, saved on the PC):

| Output | Default | Notes |
|---|---|---|
| Audience screen | program channel, layer 60, full slides | |
| Stream lower third | off; layer 61 | Shows the first lines of each slide as a lower third. Give it its own channel for a keyed stream feed. |
| Name super | layer 62 | Fired from the Names tab; saved names are kept for the team. |
| Your buttons | – | Each button sends the AMCP commands you type, one per line: play a sting, fire a lower third from your own template, switch a background. |

Channel 0 means the program channel. Any output can use your own template instead of `worship`; it receives
`layout`, `text`, `line1…`, `label`, `caption`, `footer`, colours and font. You can add more outputs (a second
room, a foyer screen).

**Stage display** (`/stage`): the current and next slide, clock, a countdown timer and messages from the operator.

### Monitors over Tailscale

Open the links above from any device on the tailnet. The commentary confidence monitor switches between cricket
and other sports by itself. On the rundown monitor, signed-in crew (Scorer or higher) can cue with the arrow keys;
everyone else watches.

### Text of several lines and colours

**Several lines in a template text box**, any of these:

- In Graphics control's Data panel press **Shift+Enter** in a text field, or click **¶** next to it, and the field
  becomes a box of several lines (Enter = new line). Pasting text with line breaks does the same. **Ctrl+Enter**
  (Cmd+Enter on a Mac) sends it: UPDATE if the graphic is on air, TAKE if it is not. ¶ again goes back to one line
  (line breaks become spaces). The choice is remembered per graphic and field on that browser.
- Templates → a field's type **Text, several lines**: that field is always a box of several lines, in the template
  editor and in Graphics control. A template can declare it too: `<meta name="rfp-fields" content="body:multiline">`.
  Linking a live value to such a field puts it on a new line.
- In buttons, macros, triggers, the Timeline and Companion: write `{nl}` for a line break, e.g.
  `line1 = FIRST LINE{nl}SECOND LINE`.
- Dashboards: a Text box with **Several lines** ticked (Enter = new line, Ctrl+Enter = Set).

Line breaks reach CasparCG as `\n` in JSON data and as `&#10;` in XML data. The built-in templates show them (`data-f`
fields get the class `cg-ml` with `white-space: pre-line`); in your own HTML templates use
`white-space: pre-line` (or `pre-wrap`) on the element, or replace `\n` with `<br>` when you set `innerHTML`.

**Colours**: every colour box in RFP Manager opens the same picker: a colour square, colour and transparency sliders,
HEX, R, G, B and A (%) fields, a CSS field (`rgb()`, `rgba()`, `hsl()`, names like `orange`), an eyedropper (Chrome /
Edge), Transparent, recent colours, preset colours and, in Graphics control, the colours of the match. Escape or
Cancel puts the colour back. A colour without transparency is stored as `#rrggbb`, one with transparency as
`#rrggbbaa` (CasparCG 2.3+ HTML templates understand both). The accent colour stays solid.

### Customising

- **Custom fields**: Settings → Production team. Add a field to any record type; it appears on the form.
- **Graphics**: Graphics control → Settings. Per graphic you can set your own template, channel and layer.
- **Themes**: copy `templates/rfp` to a new folder, restyle it, create a Theme pointing at that folder and set
  it on a competition.
- **Save file**: Settings → Save file exports and imports XML in the layout of the original save file template.

### Music rights, cue sheets and the production report

- **Music library** (Media & music → Music library): every track with its title, artist, composers, publishers, ISWC / ISRC, length, and its rights: where it comes from (commercial release, production music library, royalty-free, commissioned …), whether it is cleared, what for (TV, stream, social, PA, radio) and from / until when. Admins and Producers edit it.
- **Theme music**: a competition has its own theme music (Competition → Theme music), and a production can add more (Production → Music & report). Music playout on the production PC shows the theme music of the match on air first, then the whole library.
- **What gets logged, by itself**: tracks played from Music playout (CasparCG, layer 60 of the program channel), a vMix input whose title is a track's "vMix input title" while it runs (and is not muted), and the music under stream slates (Master control). Anything else (a DJ, the stadium PA, a band, the ATEM) goes on the production under "Music used (added by hand)". Tracks that are not cleared ask before they play and are flagged on the report.
- **After the production**: Production → Report & cue sheet. The report has the summary, matches and results, commentators and officials, crew and costs, the graphics and adverts that went to air, the music, the stream's viewers and recordings, and the incidents logged on the production (PDF or print). The music cue sheet comes in the SAMRO layout and a broadcaster layout, each as PDF or CSV, timed from the TX time.
- **Rights holders**: Media & music → Music use report lists every use over a period for a composer, publisher or library (CSV to send them).

### Production numbers, completing a production and its report

- Every production gets a number when the website first saves it: **P + year + order**, e.g. P2026-014. Numbers are per production team, never reused and never changed by an edit; older productions were numbered oldest first. The number shows in lists, pickers, the call sheet, the report and the cue sheet.
- **Complete production** (on the production, or on its report) opens the report form: 1–5 stars for Overall, Cameras & vision, Audio, Graphics, Stream, Crew, Timing, Equipment and Client satisfaction (each with a note; leave out what did not apply), the issues (kind, severity Minor → Critical, what was done, resolved or still open) and a summary. Completing sets the status to Completed and opens the report with the rating, issues, matches, crew and costs, what went to air, the music and the stream (PDF too). "Edit report" changes it later.

### Match centre on the public website

Click a match on regemarkfp.com (Matches, or Live matches on the home page) for its match centre at /match/<id>: the score and running clock, what happened (scores, cards, substitutions), team statistics, players and line-ups, match officials; the full scorecard for cricket. It updates every few seconds while the match is live. The same live stats show under the video on a watch page when the stream has a match (the picture covers them in full screen). Matches show when the team has "Show matches on the website" on, or when they are in a production that streams.

### Verse of the day (per person)

Settings → My account → Verse of the day: switch it on or off for your home page, pick the translation (the website's Bibles first, then Bibles imported on that machine under Worship → Bibles, then the free online ones: KJV, WEB, BBE, Open English Bible, Portuguese Almeida, Romanian, Latin Vulgate) and the time your day turns over (midnight unless you choose another, e.g. 05:00). The day is your computer's day, and the card turns over by itself at that time.

**Bibles on the website** (Settings → Website, site admins): search the Beblia collection (github.com/Beblia/Holy-Bible-XML-Format, 1000+ translations in 200+ languages, e.g. Afrikaans 1933/1953, 1983, 2020, NLV), pick one and add it. The website keeps it compressed in its database (and the NAS folder), so everyone can choose it for their verse of the day, on the website and on production PCs (they ask the website). Most modern translations are under copyright: you confirm the website may use it, and its copyright line shows with every verse.

### Following teams and clubs (match updates, like Google)

- On regemarkfp.com, **Teams** lists every club and team of production teams that show their matches on the website. A fan signs in and presses **Follow** on a club (all its teams) or one team: on the Teams page, a club's or team's page (/team/<id>), or under a match.
- They choose what they hear about, per team: line-ups, kick-off, every score, half time and full time, red cards and big moments (cricket: wickets, fifties and hundreds, end of the innings, the result). **Following** (/following) lists their teams with these choices.
- The updates go to the RFP Manager app for Android (Firebase push, once the site admin has added the Firebase files under Settings → Server), to the browser (Chrome, Edge, Firefox on phone or PC; on an iPhone after "Add to Home Screen") and to the inbox. After the first follow the site offers to turn on notifications in that browser; Notifications → "Turn on" does it too. Quiet hours apply.
- **How often, per team**: updates as it happens and in the digest, as it happens only, or only in the digest; scores every time, only when the lead changes, or at most every 10 / 15 / 30 minutes; and which kinds of update.
- **How often, overall** (Following → How often): a score digest (off, the evening of a match day, every day, or once a week on a chosen day) at the fan's time in their own time zone, with coming fixtures or not, as a notification and/or by email ("Send me one now" to try it); and a pause for all live updates (1 hour, until tomorrow, a week). One match can be muted from its page.
- The website works them out from the match as the scorer saves it (it reaches the website by sync), so it does not matter which PC or phone scores. Matches more than two days old are not announced.

### Software downloads (regemarkfp.com/software)

Settings → Website → Software on the website (site admins): add an app with its GitHub repository (e.g. regemarkfp/Regemark-Replay). Publish releases on GitHub as usual; every 6 hours (or with Sync) the website copies the installers of the last five releases (.exe, .msi, .dmg, .pkg, .AppImage, .deb, .rpm, archives) to the NAS (`/srv/nas/software` on the home server) and serves them from there. Each app can have an icon (Edit → App icon: upload, the image library or an image address; square, 256×256 or larger), shown on /software and its page. Each app gets a page with download buttons for the visitor's system first, release notes and earlier versions; downloads are counted. A price makes an app paid: until buying is switched on only the emails you list can download it. Apps can check for updates at `/api/software/<app>/latest`. A private repository needs a GitHub token in the config (`"software": { "token": "…" }`).

### Running the company

- **Clients** (Clients & sales → Clients): name, logo, kind, accounts email, phone, website, VAT and registration numbers, address, contact people, a custom discount (%) given on every new quote and invoice, their own prices for certain products or services, payment terms, private notes. A production or booking links to its client.
- **Products & services** (Clients & sales → Products & services): item, description, price, your cost, per (day, km …), default quantity, category. On a quote or invoice, type an item or pick it from the list: the description and price (or the client's own price) fill in.
- **Quotes & invoices** (Clients & sales → Quotes & invoices, on each production and on each client): numbered **RFPQ0001** and **RFPINV0001** (prefixes, digits and the next numbers under Billing details, e.g. carry on from Invoice Ninja at RFPINV0557). Every new one starts with the **booking fee** (R1 500 by default, with a description of what it is for; amount, wording or off under Billing details), then the production's costing when made from a production. Everything stays editable like in Invoice Ninja: client, production, title, number, dates, PO number, status, and every line (item, production/rental date, description, unit cost, quantity, discount %), a discount on the whole (% or rand), VAT, invoice terms and a note; payments are recorded (Partial / Paid) or added by PayFast. A quote becomes an invoice with **Convert**; **Copy** makes a new one. The PDF follows RegemarkFP's Invoice Ninja layout: logo and company, the numbers and balances with the client's details, the lines with their dates, invoice terms with the banking details and the totals, then the terms and conditions and the tagline (Billing details). **Quote and invoice terms** under Billing details apply to every document that has no terms of its own. Signing a quote is a **contract**: in their portal the client opens a popup with the terms and conditions, types their name and draws their signature or loads a picture of it. The quote PDF stays clean; the signature, the terms as they stood at that moment and a fingerprint (SHA-256) are kept with the quote, and **Contract (PDF)** shows the signed agreement (in the Studio and the portal). Signing confirms the production and tells the team.
- **Client portal** (`/portal/<link>`): emailing a quote or invoice gives the client a portal with all their quotes (to read and sign), invoices (to pay with PayFast), productions, bookings and reviews, and their adverts. Everyone on it has their own link; they add colleagues themselves, and you see and remove them on the client's page (Invite to the portal).
- **Ad spaces** (Adverts & sponsors → Ad spaces): sizes and places for client adverts (per sport or General, layout, width × height in pixels, seconds on screen, file types, price per match / month / season). Clients upload their picture in the portal; it waits as **Pending** under Adverts until you set it to Approved (only approved adverts play), and a paid space gets an invoice they pay in the portal.
- **Importing from Invoice Ninja** (Quotes & invoices → Import from Invoice Ninja, Admins): your Invoice Ninja address and an API token (Settings → Account Management → Integrations → API Tokens; used once, not kept). Clients with their contacts, products, quotes and invoices (with what was paid, the line dates, and a copy of each Invoice Ninja PDF) come across as a backup; run it again for anything newer. Quotes and invoices kept on productions before 0.1.48 moved to the new list by themselves.
- **Crew answers from the call sheet email**: "I'm in" / "Can't make it" buttons, no sign-in needed; the producer is told. Crew mark the days they cannot work (My availability); a production shows clashes (not available, booked twice the same day, declined).
- **Kit out / in** per production: scan a barcode (or type a serial or name) as kit goes out and comes back; damaged and missing items; service and insurance dates on equipment.
- **Client page**: a private link per production with its call sheet, stream, recordings, report and the quotes and invoices you have sent.
- **Sponsor reports** (Adverts & sponsors → Sponsor reports): proof of play per sponsor per month from the playout log, as a PDF and emailed to the sponsor email on their adverts.
- **Health alerts** during a show: a weak stream for a minute, a live match with no scoring for 12 minutes, a production PC going offline on a production day.

### For fans

Competitions can be followed (with a log table), an hour-before-kick-off reminder, the fixtures of your teams as a calendar subscription (Following → Add to my calendar), predictions before kick-off and the fans' player of the match, ▶ replays of each moment from the stream recording, player profiles (only when the team switches on "Show player profiles"), the sermon archive on church channels (Sermon fields on a production), and gift tickets and passes.

### Production teams

Each production team has its own name on the website: a second team with the same name is refused. Two teams that
should be one (for example one made on a production PC before it was linked) are merged under
**Settings → Production team → Merge another production team into this one** (you must be an Admin of both).
Everything in the other team moves across, the other team is removed, and linked PCs follow by themselves.

### The Android app and the RegemarkFP look

In the Android app the Studio looks like an Android app: an app bar on top (logo, production team, notifications bell,
your picture → Settings) and tabs at the bottom (Home, Matches, Productions, Calendar, More; Crew, Coaches and Officials
get their own), with More listing everything else, your account and Sign out. Forms open as bottom sheets. The website
and production PCs keep the side menu (`/app?android=1` shows the app layout in a browser, `?android=0` turns it off).
Admins, Producers, Scorers and Crew who open the website or the Studio in a phone's browser on Android (not in the app) is offered the app once
(Download / Not now; asked again after 14 days).
Buttons, text fields, cards, panels, chat bubbles and video thumbnails everywhere are slanted like the RFP logo (add class `noslant` to keep one square).

### People and roles

Settings → Members (Admins). Adding someone emails them an invitation: **Accept the invitation** opens `/join/<link>`,
where they set their own password (no Google account needed) and go straight into the team, or they sign in with Google
using that email. The link works for 14 days and stops working once they have a password or are removed; **Send invite**
on their row emails a fresh one. When someone accepts, the team's Admins get a notification (app, browser and inbox) and an email
(switch it off under Settings → Notifications → "someone accepts their invitation").

Phone numbers (booking form, crew, bookings, call sheets, My account) have a country picker and are saved with the code,
e.g. `+27 82 123 4567`. A number typed with a 0 gets the default code: the WhatsApp country (Settings → Server →
WhatsApp), otherwise South Africa (+27).

The roles:

| Role | Can |
|---|---|
| Admin | everything, including members and team settings |
| Producer | productions, crew, crew roles, equipment, bookings, costing, approving expenses, and every other record |
| Scorer | score matches (on the production PC) and control graphics |
| Crew | see productions, and add their own expenses with receipts |
| Coach | change their own clubs, those clubs' teams and players, and pick the team sheet for their matches |
| Official | see the matches they are named on, and confirm the result |

* **Coach:** after choosing the role, tick the club(s) they look after. Their home page is **My teams**: their
  clubs and teams, the next matches (with a reminder to pick the team sheet) and results. On a match they pick the
  **team sheet**: who plays, numbers, positions, captain and bench. The scorer and the graphics use that team sheet
  for that match. Coaches do not see productions, crew or costs.
* **Official:** after choosing the role, type their name as it is written under *Match officials* on the matches
  ("Referee: A Name"). Their home page is **My matches**. After the game they open the match and press **Confirm the
  result** (score, cards and incidents, notes). The result shows on the fixtures list and goes to the coaches and
  producers by email.
* **Pictures:** everyone signed in with Google shows with their Google profile picture (menus, members, expenses).
  It updates when they next sign in after changing it in their Google account. Settings → My account has their
  phone number too.

### Calendar, and what crew members see

**Productions → Calendar** shows every production by month (or as a list on a phone); tick *Matches too* to add the
fixtures. Click one to open it.

People with the **Crew** role see only: **My gigs** (their upcoming gigs, what they earned in the last 30 days and
what they are still owed), the **Calendar**, **My expenses** and Settings. On the calendar their own gigs are green;
clicking one shows the details, their role and call time, the crew they work with (with phone numbers), notes and
hospitals. Crew are matched by the email on their Crew record. Pay is the crew role's day rate × days (or the
*Day rate* on that booking); producers tick **Paid** on the booking once paid. *Still owed* is past gigs not yet paid
plus approved expenses not yet paid back. Crew never see rates, costs or what others are paid.

### Verse of the day

Every dashboard shows a verse of the day, the same for everyone that day. It comes from a Bible on the production
PC (worship control), or else the King James Version from bible-api.com.

### Expenses and receipts

On a production, **+ Add expense**: what it was for, category, amount (and VAT), and the receipt. On a phone
**📷 Photo** opens the camera; **File or PDF** takes a PDF or a picture from the gallery. Crew members see only their
own expenses. Producers and Admins see all of them on the production and under **Productions → Expenses**, and set
each one to **Approved**, **Rejected** or **Paid back**. Approved expenses are added to the production's
**Costing**; tick *Invoice to the client* to add them to what you invoice too. Receipts can only be opened by the
person who added them and by Producers and Admins.

### Email notifications

The website emails people when:

* they are added to a production team (with what their role lets them do),
* they are booked as crew on a production (role, date, call time, venue): their email is on their Crew record,
* they are named as an official on a match,
* an expense is waiting for approval (Producers and Admins), or theirs was approved, rejected or paid back,
* the officials confirmed a result (the coaches of both teams, Producers and Admins).

Each person can switch emails off under Settings → My account. To switch emails on for the website, add these on
Render (Environment), or on your own server in `/etc/rfp-manager/env`:

* **Brevo** (free for 300 emails a day; easiest): make a free account at brevo.com, add and confirm your sender
  address (Senders), create an API key (SMTP & API → API keys), then set `MAIL_PROVIDER=brevo`,
  `MAIL_FROM=RFP Manager <info@yourdomain>` and `MAIL_API_KEY=<the key>`.
* **Resend**: `MAIL_PROVIDER=resend`, `MAIL_FROM`, `MAIL_API_KEY` (your domain must be verified at resend.com).
* **SMTP** (your own server only; Render's free plan blocks mail ports): `SMTP_URL=smtps://user:password@smtp.host:465`
  and `MAIL_FROM`. With Google Workspace use smtp.gmail.com with an app password.

### The booking form (/book)

One page, in sections: **You** (name, organisation, email, WhatsApp number, best way to reach them), **The event**
(service, date and last day, start and end time, venue and town), questions for **the kind of job**, **What you need**
(deliverables, cameras, where to stream, internet and power at the venue, indoors or outdoors) and **Anything else**
(budget band, how they heard of you, notes). The job questions follow the service and the kind of event:

* **Sport broadcasts:** the sport, level, teams or age groups, the matches, how many matches and fields at once, the
  competition, what the broadcast needs (score bug and graphics, commentary, replays, line-ups and stats, sponsor
  adverts, drone, big screen, stats for coaches, highlights per match) and sponsors.
* **Church service:** kind of service, how often, what goes on screen (lyrics, Bible verses, names), what happens
  afterwards (sermon archive, clips, podcast) and their own equipment.
* **Wedding / funeral:** guests, coverage, what the family receives, names for titles.
* **Conference, concert, school event:** audience, speakers, rooms at once, slides, hybrid speakers, Q&A, lower thirds,
  sponsor branding, the programme.
* **Video & photography:** what is needed, hours, final length, deadline and where it will be used.

**Everything is yours to change** in Settings → Website → **Booking form** (site admins): the line under the heading;
each standard field on or off, required or not, and its label (and the choices for *best way to reach you*, *budget*
and *how did you hear*); the *kind of event* question, its kinds and the services that skip it; and the **sections of
questions**: add, remove, rename and reorder them, choose the services or kinds of event each one shows for (none =
every service), and edit their questions (short or long text, number, date, pick one, tick any; required; full width;
the choices; a hint). *Back to the standard form* undoes it all. Name and service are always asked, and people give an
email or a phone number. Required fields are checked by the website too.

The answers are on the booking (*What they need*), in the email to the Admins and the client's copy, and in the
description of the production made when a Producer accepts it (its TX time is the start time).

### Booking requests: tracking and messages (email + WhatsApp)

Every booking request from the website gets its own private page, **/track/<key>**, like a parcel. The link is shown
after sending the request and is in the thank-you email. The page shows the steps, each with the date it was reached:

Received → Being reviewed → Quote sent → Confirmed → Crew booked → Event day → Completed (or Declined / Cancelled)

* **The step follows the work.** A Producer is allocated: *Being reviewed*. A quote on its production is sent: *Quote
  sent*. The booking is *Booked* or its production *Confirmed*: *Confirmed*. A crew member is ticked confirmed: *Crew
  booked*. The date of the event: *Event day*. The production is *Completed*: *Completed*. *Not going ahead* or a
  cancelled production: *Declined* (never confirmed) or *Cancelled*. **Client sees** on the booking sets a step by hand.
* **Each new step is sent to the client** by email and WhatsApp, unless **Quiet** is ticked on the booking.
* **Messages.** On the booking, under *Client & messages*, the Producer writes to the client: it goes by email and
  WhatsApp at once (untick either), with the tracking link. Each message shows whether the email went and the WhatsApp
  ticks (sent, delivered, read). The client answers on the tracking page or on WhatsApp; the answer appears on the
  booking and the Producer (or the Admins when nobody is allocated) gets an email and a notification.
* **Copy tracking link** and **What the client sees ↗** are on the booking.
* **The way the client talks to you decides the channel.** A client whose last message came by WhatsApp, or who chose
  WhatsApp on the form, is written to on WhatsApp only (replies and step updates; email only if WhatsApp fails, marked
  "instead of WhatsApp"). One who chose email gets email only. Otherwise both. The reply box ticks Email / WhatsApp to
  match, and you can tick the other to send it there too.

**Ratings after the event.** When a booking reaches *Completed*, the client's message asks them to rate it, with a
link straight to the rating on their tracking page (and one reminder three days later if they have not). They give
1–5 stars overall and for quality, communication, punctuality and setup, and value for money, a comment, and say
whether you may show it on the website (and under what name). The team gets an email and a notification; the rating
is on the booking and on **Clients & sales → Ratings** (averages and every rating). Reviews clients allowed show under
*What clients say* on the home page (hide one from the booking; switch them all off in Settings → Website).

Google does not let a website post a review for someone, so after rating, clients get a **Share it on Google too**
button that opens your Google review page, where they post it themselves (the home page has *Review us on Google*).
Put your link in Settings → Website → *Google review link*: Google Business Profile → *Ask for reviews* → copy the link
(a Place ID starting ChIJ works too). Every client gets the button, whatever they rated: Google does not allow asking
only happy clients.

**WhatsApp (Settings → Server → WhatsApp, site admins)** works one of two ways.

*Link my WhatsApp (phone)*: the business's own WhatsApp is linked to the website the way WhatsApp Web is, with a QR
code (or a code typed in WhatsApp → Linked devices → Link with phone number instead). Messages then go from that number
by themselves and the clients' answers come back to the booking. Nothing to set up at Meta. **This is not an official
WhatsApp API: WhatsApp's terms do not allow it and it can ban the number.** The website keeps the risk down: it only
writes to people who sent a booking request, one message at a time with a pause between them, at most 60 an hour. Use
a WhatsApp Business number rather than a personal one. The first link installs the library it uses (Baileys) into the
data folder (`whatsapp/lib`, with npm, a few minutes); the linked session is kept in `whatsapp/auth`. Unlink there, or
on the phone under Linked devices. The phone has to come online now and then, or WhatsApp unlinks the website.

*Meta Business API*: the official way, sent through Meta's WhatsApp Business Cloud API from a business number (not
one already on the WhatsApp app):

1. developers.facebook.com → *Create app* (Business) → add **WhatsApp**, linked to your Meta Business account.
2. *WhatsApp → API setup*: add and verify the business number; copy its **Phone number ID** into the settings.
3. business.facebook.com → *Settings → System users*: add an Admin system user, assign it the app and the WhatsApp
   account, and generate a token (never expires) with `whatsapp_business_messaging` and
   `whatsapp_business_management`. Paste it into the settings yourself; it is a secret.
4. *WhatsApp Manager → Message templates*: create **booking_update**, category *Utility*, English, body
   `Hi {{1}}, there is an update on {{2}}: {{3}} Follow your booking here: {{4}}`. WhatsApp only lets a business start a
   conversation with an approved template; once the client writes back, messages go as normal text for 24 hours.
5. *WhatsApp → Configuration → Webhook*: the **callback URL** and **verify token** shown in the settings, then
   subscribe to `messages`. The **App secret** (*App settings → Basic*) makes the website check that calls come from Meta.
6. A payment method in WhatsApp Manager: Meta charges per conversation it starts with a template.

Numbers people type with a leading 0 get the country code from the settings (27: 068 … → 2768 …).

### Payments with PayFast (Settings → Server → PayFast)

One PayFast merchant account for the website takes every payment: stream tickets and channel passes, **invoices**
(a *Pay now* button in the invoice email and on the client page; paid invoices turn *Paid* by themselves), **booking
deposits** (set *Deposit* on a booking request; the client pays on their tracking page and the booking turns
*Booked*, which the client sees as *Confirmed*) and **software** with a price (on /software/<app>; the buyer signs in,
pays, and their account may download it from then on). The payer gets a receipt by email and the team is told.

Set up: a PayFast business account (payfast.io) → *Settings → Developer settings*: copy the **Merchant ID** and
**Merchant Key** and set a **Passphrase**, then type the three into Settings → Server → PayFast (site admins). Try it
first with a sandbox account (sandbox.payfast.co.za) and **Sandbox** ticked. PayFast confirms each payment to
`<site>/api/pay/payfast/itn`; the website checks the signature, PayFast's address, the amount and asks PayFast to
confirm before anything counts as paid. The `PAYFAST_*` variables still work and are used when nothing is saved there.

### Android app

The Android app is an APK that opens the website as an app (full screen, its own icon, Google sign-in, the camera
for receipts). It runs through Chrome, which every Android phone has.

* **Getting it:** the app is for the production team only (Admins, Producers, Scorers, Crew): signed in on an Android phone's browser they are offered it, and `/app/rfp-manager.apk` downloads only for them (others are asked to sign in, or told it is for the team). The installed app's own updates still download.
  Open the downloaded file and allow installing from your browser when Android asks (it is not from the Play Store).
* **Building it:** GitHub builds it by itself. The `android` folder and `.github/workflows/android.yml` are in the
  repository; whenever the `android` folder changes (or Actions → Android app → Run workflow), GitHub builds the APK,
  puts it into `public/app/rfp-manager.apk` and Render publishes it. The build is also kept as a download on the
  workflow run.
* **Another website address:** change `site` at the top of `android/app/build.gradle`, and the app is rebuilt.
* **Signing key:** `android/rfp-release.keystore` with its passwords in `android/keystore.properties`. Every update
  must be signed with the same key, so keep a copy of both. The key's fingerprint is what the website serves at
  `/.well-known/assetlinks.json` (setting `android.sha256`, or `ANDROID_SHA256`); that file is what lets the app open
  without an address bar. The key is in your private repository. If the repository is ever made public, make a new
  key and keep it out of the repository.
* People can also skip the APK: in Chrome on the website, ⋮ → **Add to Home screen** / **Install app**.

## 5. Templates

Set **Templates → Template folder on this PC** to CasparCG's template folder (`template-path` in casparcg.config).
RFP Manager then copies its own templates (`rfp/` and the themes that come with it) into that folder at every start
and update – only files that changed, your own templates are never touched – and "Copy RFP Manager's templates now"
does it by hand.

**CasparCG on another computer (e.g. a headless Ubuntu server):** share its template folder and point RFP Manager at
the share. On the server: `sudo apt install samba`, add to `/etc/samba/smb.conf`

```
[template]
   path = /opt/casparcg/template        # CasparCG's template-path
   read only = no
   valid users = caspar                 # the Linux user that runs CasparCG
```

then `sudo smbpasswd -a caspar` and `sudo systemctl restart smbd` (`sudo ufw allow samba` with a firewall). On the PC,
open `\\<server-ip>\template` in Explorer once and tick *Remember my credentials*, then use `\\<server-ip>\template`
as the template folder. Also set **Settings → Connections → Images in templates → Web address** (the server can't open
`file:///C:/…` paths on the PC). If the share is offline, RFP Manager tries again every five minutes.

The templates folder holds the CricketCG templates plus three for productions:

| Template | Used for |
|---|---|
| `scorebug`, `lowerthird`, `fullframe`, `wipe` | Cricket graphics |
| `sport_bug`, `sport_full` (+ `lowerthird`, `wipe`) | All other sports |
| `countdown`, `table`, `advert` | Countdown to a time of day, log table and fixtures, adverts |
| `worship` | Worship slides, stream lower thirds and name supers |
| `sport_stat` | Statistics lower thirds with team badges, player stats |
| `lottie-template`, `debug` | Your own Lottie animations (`tools/wrap-lottie.ps1`), and a data inspector |

Data is a flat `key → text` map. Graphics control shows the exact keys and values for the selected graphic,
lets you edit them before a take, and has preview (PVW channel), **TAKE / UPDATE / OUT**, auto wipes and a
ticker line. Team, competition and player images are sent to CasparCG as `file:///` paths into this machine's
image folder, and to browser outputs as web addresses.

**Browser output**: `/live/output.html?key=<output key>` mirrors every take, update and out with the same
templates. Use it as an OBS or vMix browser source (1920×1080). With CasparCG switched off it is the only output.

**Update animations**: when a value changes while a graphic is on air, the template can animate it by itself (the
match templates in `templates/rfp`, which use `lib/cgx.js`). Add `data-anim` to an element:

```html
<span data-f="runs" data-anim="roll-up"></span>
<span data-f="wickets" data-anim="flip pop" data-anim-dur="500"></span>
<div class="cell" data-anim="highlight" data-anim-on="scoreA" data-anim-when="up"><span data-f="scoreA" data-anim="roll-up"></span></div>
```

| Attribute | Meaning |
|---|---|
| `data-anim` | One or more names, separated by spaces. An unknown name is added as a CSS class for the duration, so your own `@keyframes` work too. |
| `data-anim-on="k1,k2"` | Trigger on these values instead of the element's own. On an element without `data-f` it only plays an accent (`*` = any value). |
| `data-anim-when` | `any` (default), `up`, `down` (numbers), `set` (not empty), `clear`, or values such as `4\|6\|W`. |
| `data-anim-dur` / `-delay` / `-ease` | Milliseconds, milliseconds and a CSS easing (default 500, 0, ease-out). |

- Old value out, new value in: `roll-up roll-down flip fade slide-left slide-right wipe blur zoom`.
- Plays on the new value: `pop pulse flash glow shake bounce highlight tada` (colours: `--cgx-glow`, `--cgx-hl`).
- `count` counts numbers from the old value to the new one; `type` types the text out.
- JavaScript: `CGX.on('change', changes => …)` (`changes.runs.from` / `.to`), `CGX.canAnimate()`, `CGX.animate(el, 'pop')`,
  `CGX.anim.register('name', { type: 'accent', run(el, t) {…} })`.
- Lottie: a marker `update` plays when a value used by a text layer changes; `update:runs,wickets` (or `update_runs`)
  only for those values and is checked first. A `swap` marker inside it is where the text changes. Afterwards the
  animation goes back to `loop`, or holds on the last frame of `in`.
- They never play on the first data, on TAKE or off air. Every graphic gets `_anim` (`1`/`0`) from *Update animations*
  in Graphics control → Settings or Connections → CasparCG; set `_anim` to `0` in the Data panel for one graphic, or add
  `?noanim` to a template address.
- Open `templates/rfp/anim-gallery.html` in a browser and press Space to see every animation.

**Visual editor for templates**: Templates → open a graphic → *Visual editor*. The preview shows a box on every variable
the template draws (green = follows a live value, amber = fixed value, grey = empty). Click a box or a name, then type a
value or click a live value to link it; Shift-click adds it to the text; live values can be dragged onto a box.
"Auto-link all" links every variable whose name matches a live value. Colours and variables the template is not showing
at the moment have no box but are in the list. *Settings and table* is the full list with channel, layer and theme.

**Buttons (invokes and actions)**: Templates → a graphic → *Settings and table* → Buttons. A button has a text and one or
more actions that all happen on one press: invoke a method on this or another graphic (`showStats`, `page(2)`), take,
take off or update this or another graphic, set a field of this graphic, or send an AMCP command (`{channel}` and
`{layer}` stand for this graphic's). Each action can have a delay in seconds after the press. Functions found in the
template file are offered to add. In Graphics control the buttons show on the graphic's row in the On air list, and under
TAKE / UPDATE / OUT when the selected graphic is in Program, with NEXT and a box to send any other method.
A trigger can also react to an invoke: `IF invoke is <method, or empty for any> THEN update this graphic`, and every
show / hide / update trigger can have a delay.

**Triggers on a template**: Templates → a graphic → *Settings and table* → Triggers. Rules of the form
IF *live value* *is / is more than / contains / changes …* THEN *show this graphic (for N seconds) / take it off / update it /
set a field to …*. Show, hide and update fire at the moment the IF becomes true while a match is on air (checked twice a
second), never for what was already true. "Set a field" holds for as long as the IF is true. All triggers can be switched
off in Graphics control → Production.

**Choosing instead of typing in Graphics control**: in the Data panel of a loaded template, a text field offers the people
and teams of the match, a picture field lists logos, player photos and the image library, and a colour field has a colour
box plus the match colours and Transparent. Choosing a name fills the picture and colour fields that share its prefix
(`x_name` → `x_image`, `x_color`).

**Table templates (fixtures, results, standings)**: a loaded template whose variables are numbered (`_t1name1` … `_t1name12`,
`_time1` …) gets a rows editor in Graphics control: select it and press *Edit rows…*. Each row is one line with a "kind of
row" choice made from the template's `…-opacityN` variables (Heading / Fixture / Result / Off), the row's texts and its
picture; rows can be moved and cleared, and the preview follows. *Fill from matches* fills the rows from the matches in
RFP Manager for a competition and date range (date headings, times for fixtures, scores for results). "Shown =" is the
value sent for a visible row (100 for an opacity in percent, 1 for on/off). Use *Save as preset* to keep a filled table.

**Blue Slate Cricket theme**: `templates/blue-slate-cricket` is a ready-made cricket theme (score bug, lower thirds,
full screens) in blue, charcoal and white. Copy the folder into the CasparCG template folder, load it as a theme under
Templates, and set it on a competition; the normal cricket buttons then play it. Colours are at the top of `theme.css`.

**Fill and key on a Raspberry Pi**: a Pi 4 or Pi 5 with both HDMI outputs into a vision mixer gives the program
graphics as fill (HDMI 0) and key (HDMI 1). Copy `tools/pi-output.sh` to the Pi and run

    ./pi-output.sh http://pc-name:8090            # try it
    ./pi-output.sh install http://pc-name:8090    # start with the Pi from now on

It opens `/fill-key`: one 3840×1080 page, fill on the left and key on the right, drawn in the same frame. The key is
white where a graphic is solid, black where there is none and grey where it is see-through (soft edges, shadows).
The fill is over black, so set the mixer's key to **pre-multiplied**. Options: `RATE=50` (default) or `RATE=60`,
`SWAP=1` (key on HDMI 0), `CH=pvw`, and a second word `two` (two separate windows), `key` or `fill` (one screen).
The Pi must use X11 (raspi-config → Advanced Options → Wayland → X11). Page options: `output.html?mode=key | fillkey`,
`&swap=1`, `&invert=1`. Each graphic is drawn twice in fill + key, so heavy animated templates need a Pi 5.


## 6. Files

```
server.js            start here (console banner, keys)
lib/app.js           configuration, database, services
lib/store-sqlite.js  local database          lib/store-mongo.js   online database + image storage
lib/blobs.js         per-machine image folder
lib/auth.js          Google sign-in, passwords, sessions, machine keys
lib/api.js           HTTP API                lib/hub.js           WebSocket for the management app
lib/bookings.js      booking tracking (/track/<key>) and client messages
shared/bookingform.js the booking form as data (the standard one, cleaning, which sections show)
lib/payments.js      PayFast for invoices, booking deposits and software (lib/pay.js: the checkout)
lib/whatsapp.js      WhatsApp: Meta Cloud API (send, webhook) or a linked phone (lib/walinked.js, Baileys)
lib/live.js          live match sessions, scorer/control/monitor WebSocket, rundown monitor API
lib/gfx.js           graphics catalog, CasparCG playout, adverts and playlists, play log, button actions
lib/devices.js       vMix, ATEM, HyperDeck, OBS, Companion, OSC, Art-Net, MIDI, X-keys, Pi GPIO; input mappings
lib/actor.js         who did it (screen, person, address) for the play log
lib/automation.js    custom variables and game triggers
lib/timeline.js      Timeline: cues, holds, GO, crew screens, comments, rundown import
lib/templates.js     reads the template folder and each template's variable fields
lib/worship.js       worship control (outputs, stage display, CCLI log)   lib/bible.js   Bibles on this PC
lib/sync.js          PC <-> website sync     lib/domain.js        match names, automatic productions
lib/amcp.js          CasparCG client         lib/xml.js           XML save file
lib/mail.js          email (Brevo, Resend, SMTP)   lib/notify.js   who gets which email
android/             the Android app (Trusted Web Activity), built by .github/workflows/android.yml
public/js/people-pages.js  coaches, officials, team sheets, results, expenses
lib/stream.js        streaming channels: MediaMTX checks, live status, watch pages   lib/tarball.js  the program as .tar.gz
tools/server/install.sh   sets up a server: website + MediaMTX + Caddy (VM, or at home with --tunnel)   public/watch.html  the viewer page
shared/schema.js     every record type and field (forms, lists and the save file come from this)
shared/cricket.js    cricket engine (ICC)    shared/sports.js     rules for every other sport
shared/scoring.js    results, log tables and player statistics across sports
shared/worship.js    lyrics to slides, song file import, Bible references
public/              the management app      public/live/         scorers, control, monitors, outputs
public/live/js/padkit.js   scorer button editor (✎ BUTTONS), More… popup and macros
public/live/js/actions.js  the action list editor (scorer buttons, macros, Timeline cues)
lib/hw.js / tools/rfp-hw.ps1  MIDI and X-keys on this PC     public/live/bridge.html  hardware bridge (other computers)   public/js/connections.js  Settings → Connections
public/live/dash.html      dashboards (design and use)        public/js/automation-pages.js  Variables & triggers
tools/launcher/      RFP Manager.exe (tray app)          tools/build-exe.ps1  builds it ("Build RFP Manager app.cmd")
public/live/timeline.html  Timeline editor and crew view      tools/pi-gpio.py   Raspberry Pi GPO / GPI service
templates/rfp/       CasparCG templates      tests/               npm test
```

To add a field, add it to `shared/schema.js`. To add a graphic, add an entry to `createCatalog` in `lib/gfx.js`.
To change a sport's rules or add a variant, edit its entry in `shared/sports.js`.

## 7. Tests

`npm test` runs 60 tests: the cricket engine (ICC conditions, DLS, super over, two-innings matches), the rules
and statistics of every other sport, worship control (slides, outputs, CCLI log, song and Bible file formats),
the short screen links, the live scorer and graphics control over the WebSocket against a stand-in CasparCG
server, the rundown monitor, accounts and roles, the image folder, Google token checks (against a locally
generated key), XML export and import, sync between an online instance and production PCs, scorer buttons and
macros per theme, advert options and the play log, vMix, ATEM, HyperDeck, Raspberry Pi GPIO, OBS, Companion, OSC, Art-Net, MIDI and X-keys (the Windows helper's line protocol, and Linux device files) against small stand-ins, input mappings, the Companion addresses, who took each graphic, the Timeline (cues, holds, GO,
crew screens, comments, rundown import), custom variables, game triggers (adverts on tries), dashboards, text of several lines (JSON, XML and `{nl}`), linking a PC by signing in on the website or with Google on the PC (a stand-in Google key), and remote access through the website (live pages, WebSocket, settings, adverts, screen keys, team checks, a forged identity, the PC going offline), the bridge PC (records read-only on the PC, no scoring through the website, working offline and catching up afterwards), coaches, officials and expenses (who may change what, team sheets used by the graphics, results, receipts and who may open them, costing), email notifications (each kind, switching off, an SMTP conversation), the Android app files (app link, manifest, service worker), the crew view (gigs, earnings, what is owed, no rates shown), the verse of the day (against a stand-in), streams on productions and branded channels (recordings as videos, the public front page, subscribing and the go-live email), streaming (stream keys, who may publish and watch, viewer tokens, passwords, live status against a stand-in MediaMTX) and the server setup command (bundle, settings, who may make it).

Not covered by the tests, so check these on your own setup first: a real CasparCG server, real vMix, ATEM,
HyperDeck, OBS, Companion, lighting desks and X-keys / MIDI hardware (built from their published protocols, tested only
against stand-ins; the Windows MIDI / X-keys helper and RFP Manager.exe (with its WebView2 windows) could not be built or run on the build machine; the X-keys key numbering and
backlight commands vary by model), a real relay board on a Pi
(pi-gpio.py was tried in its --mock mode only), the Android build (written for GitHub Actions and Android's tools, which this build machine could not reach; not built here), real Brevo / Resend / SMTP servers, a real MediaMTX server and tools/server/install.sh on a real VM (written to MediaMTX's documented settings; not run here), a real MongoDB Atlas
cluster (the tests use an in-memory stand-in for the driver), a real Google client ID, Windows (the tests
ran on Linux), the King James download (the address could not be reached from the build machine), and real
SongSelect and publisher Bible files (the importers were tested with files written to the published formats).

## 8. Notes

- Image addresses (`/media/<id>`) are unguessable but need no sign-in, so templates and outputs can load them.
  Do not upload anything confidential as an image.
- Score a match from one place. Several scorer screens on the same instance work together, but if the website
  and a PC both score the same match while apart, the newest save replaces the other.
- Two machines' clocks decide which edit is newer. Keep Windows time sync on.
- The federation rules are built from the published laws. Check the playing conditions of your own competition
  (bonus points, card times, tie-break format) in the scorer's set-up before the first match.
- Back up: `data/rfpmanager.db` on each PC, and Atlas for the website. The XML export is a readable copy.
