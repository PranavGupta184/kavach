# Kavach (कवच)

**A voice-triggered safety pendant for women in India.** She says one ordinary sentence she chose, for example *"मेरे जूते टूट गए हैं।"* ("My shoes are broken."), and the people she picked get an SMS with her live location. It works in English, Hindi, Bengali, Tamil and Marathi. The pendant makes no sound and shows nothing. A second sentence flags 112 Police and the 181 Women Helpline. Only a trusted contact with her PIN can end the alert.

Built for **India Runs on Voice** (Scaler × Wispr Flow), theme **Everyday access for all**.

**Demo video: https://youtu.be/5Ery2_3UCnM** (1:45; the live site, recorded in one take with a real voice)

**Live demo: https://kavach-b6p9.onrender.com** (open in Chrome or Edge; the first load can take up to a minute while the free server wakes up. The hosted demo is shared by everyone, so press **Reset demo** on the dashboard first.)

- Pendant: https://kavach-b6p9.onrender.com/pendant.html
- Family dashboard: https://kavach-b6p9.onrender.com/dashboard.html

![Kavach website: the secret sentence "मेरे जूते टूट गए हैं।"](docs/website.webp)

| The pendant (setup by voice, then dark) | The family dashboard during an alert |
| --- | --- |
| <img src="public/img/pendant-setup.webp" width="200" alt="Pendant setup"> <img src="public/img/pendant-armed.webp" width="200" alt="Pendant armed and dark"> | <img src="public/img/dashboard.webp" alt="Family dashboard during an alert: Escalated, phone-disconnected banner, live map and what was said"> |

> Kavach is a prototype, not an emergency service. **In an emergency in India, dial 112.** The pendant hardware, its SIM, the 112/181 links and the speaker check are simulated and labelled as such.

## Run it (one command, no keys)

```bash
docker compose up --build
```

Open **http://localhost:3000** in **Chrome or Edge**.

| Page | URL | What it is |
| --- | --- | --- |
| Website | http://localhost:3000 | The story and the 60-second demo steps |
| Pendant | http://localhost:3000/pendant.html | A phone browser plays the pendant: voice setup, then silent listening |
| Dashboard | http://localhost:3000/dashboard.html | Family / police view: live map, transcript, audio, SMS, 112/181, Mark safe, complaint draft |

No `.env` is needed. Without Twilio keys, SMS go to a **mock outbox** shown on the dashboard, labelled "Twilio key not set".

Without Docker: `npm install && npm start` (Node 20+), then open http://localhost:3000.

## Try the demo in a minute

1. Open the **dashboard** and press **Reset demo** first: the hosted demo is shared.
2. Open the **pendant** in a second normal window, side by side with the dashboard. On a phone, the **Simulator controls** are below the pendant: scroll down.
3. Under Simulator controls, press **Load demo profile**. Allow the microphone and location (if you block location, the demo uses a fixed spot in Kolkata, labelled "demo location").
   Demo profile: Priya, Hindi, contacts Mummy 98300 12345 and Didi 98765 43210, PIN 1234.
4. Say **"टूट गए मेरे जूते!"** (shuffled words). It scores 0.40, below the 0.75 alert line, so no alert is sent.
5. Say **"मेरे जूते टूट गए हैं।"** ("My shoes are broken.") The pendant stays dark; the dashboard lights up with the map, both SMS and what was said. 10-second audio clips follow.
6. On the pendant page, under Simulator controls, tick **Phone disconnected**. The dashboard shows the alert continuing "via the pendant SIM (simulated)".
7. Say **"नौ बजे से पहले बिल्ली को खाना देना।"** ("Feed the cat before nine.") The 112 and 181 panels light up, marked SIMULATED.
8. On the dashboard, try PIN 0000 (refused), then enter **1234** and press **Mark safe**.
9. The pendant asks what happened. Speak a sentence or two and end with **"done"** (or tap **Finish**). A complaint draft appears on the dashboard, downloadable as .txt.

**No microphone?** Open **Debug** on the pendant page. **Simulate speech** feeds typed text in exactly as if it were heard, and the chips fill in the demo sentences. Debug also shows the live match scores.

**Full voice setup:** press **Start voice setup** instead of loading the demo. Kavach speaks every question in her language (Hindi, Bengali, Tamil, Marathi or English): her name, then 1 to 5 contacts, each name and 10-digit number spoken (every number read back 3-3-4 and confirmed yes/no), the alert sentence once, the escalation sentence once, a 4-digit PIN, and a test that sends no alert. If you set it up by voice, use your own two sentences and PIN in the steps above. After two failed spoken answers, tap buttons, a text box or a keypad appear.

## How detection works

Kavach never tries to understand everything she says. It only listens for the sentence she chose, compared with how the recogniser heard it in her own voice at setup.

- Recogniser output in Devanagari, Bengali or Latin script is transliterated and folded (aa/a, ee/i, z/j, aspirates, double letters), so *माँ को बोल देना* and *maa ko bol dena* compare equal. Possessives fold too (*neighbour's* = *neighbours*).
- Her sentence is aligned word by word against what was heard, **in her order**. One lost or misheard word still matches; the same words shuffled (*"My green kurta, did the tailor finish?"*) score 0.57, below the 0.75 alert line, so no alert is sent.
- **Alert** at score ≥ 0.75, or two partial matches ≥ 0.6 within 6 s. A near miss (0.5 to 0.75) opens 30 s of heightened listening where ≥ 0.6 fires. She is never asked to repeat.
- Setup rejects alarm words (help, police, bachao, madad, kaapaathu…), very common phrases, sentences outside 3 to 8 words, and an escalation sentence too close to the alert sentence (≥ 0.5).
- **Armed = silent.** After arming, nothing is spoken and the pendant screen never changes, even during an alert.
- **No voice cancel.** Only a contact with her PIN can mark her safe. Five wrong PINs lock it for a minute.
- **She chooses who is alerted.** There is no "alert all family" default.

## Optional keys

Copy `.env.example` to `.env` and fill in what you want. The app works without any of them.

| Variable | Effect |
| --- | --- |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Send real SMS through Twilio instead of the mock outbox |
| `PUBLIC_URL` | Base URL used for the "Live:" link inside SMS (set this when hosted) |

## Project layout

```
server/index.js        Express app: profiles, alert lifecycle, SSE live stream, audio, PIN resolve, report
server/sms.js          Twilio SMS if keys are set, else mock outbox
server/report.js       Complaint draft built from her account and the alert record
public/index.html      Website
public/pendant-3d.html 3D design model of the pendant (three.js)
public/pendant.html    Pendant simulator
public/dashboard.html  Family / police dashboard
public/js/match.js     Transliteration, folding, in-order phrase matching, detector rules, number/PIN parsing
public/js/i18n.js      Spoken prompts in hi, bn, ta, mr, en; yes/no/done words
public/js/voice.js     Web Speech API wrapper (recognition + speech) with typed fallback
public/js/pendant.js   Voice setup, armed listening, alert/escalation, evidence capture, voice report
public/js/dashboard.js Live alerts, Leaflet map, transcript, audio, outbox, 112/181, Mark safe, report
public/js/site.js      Home page motion
public/img/            Screenshots and renders used on the home page
tests/                 Unit tests for matching and an end-to-end API lifecycle test
```

Stack: Node 20 + Express (the only dependency), plain HTML/CSS/JS with no build step, Server-Sent Events for live updates, in-memory state.

## Tests

```bash
npm install
npm test
```

21 tests: phrase matching (scripts, spelling variants, dropped words, shuffled words, the 6 s and 30 s rules), setup rules, spoken numbers in several languages, and the whole alert lifecycle over HTTP with no keys.

## Known limits

- Speech recognition uses the browser's Web Speech API: **Chrome and Edge only**, and it needs internet. The microphone only works on **http://localhost or https**, so opening the app over a LAN IP on http blocks it.
- Browsers stop listening when the tab is in the background or the screen locks. The real pendant listens on the device.
- Map tiles load from the internet (OpenStreetMap). Offline, the dashboard shows coordinates.
- State is in memory: restarting the server clears profiles and alerts. The pendant can re-register with **Resume saved profile**.
- If the browser can't get a GPS fix, the demo uses a fixed location in Kolkata and labels it "demo location".
