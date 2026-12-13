# Manual review log

Open `index.html` in a browser. Each profile uses example data, and the calendar’s sends are simulated. Tick a check after completing it, then record your findings in the blank log.

- [ ] **Compare the first week for all six users.** Select **Reset**, leave **Show what guardrails blocked** off, and click days 1 through 7 for each user. Expect sent bells on day 2 for **Daily user**, days 1, 3 and 5 for **Drifting user**, and day 1 only for **Gone quiet**, **New user**, **Night-time user** and **Sensitive-period user**. Verify that only sent days show a lock-screen preview.
- [ ] **Compare the daily user with the blocked view on and off.** Select **Daily user**. Confirm day 2 is selected and the send is at 08:35. Turn **Show what guardrails blocked** on, then click days 4 and 6. Both should show crossed bells and no preview. Turn it off and confirm the crossed bells disappear while the actual day 2 send stays in place. The right pane should show 15 comparison sends and 4 guarded sends over 30 days.
- [ ] **Set quiet hours around a visit in a temporary example.** From the project folder, run the command below. It copies the drifting user in memory and sets quiet hours to 18:00 through 22:00, covering the whole usual visit window. Expect `true false` and a quiet-hours explanation on the first line, then `false true` on the second. This changes no files.

  ```console
  node -e "const { personas } = require('./simulator.js'); const { decideNudge } = require('./nudge-engine.js'); const persona = structuredClone(personas.find(p => p.id === 'drifting')); persona.preferences.quietHours = { start: 18 * 60, end: 22 * 60 }; for (const guardrails of [true, false]) { const result = decideNudge({ persona, day: 0, guardrails }); console.log(guardrails, result.send, result.reason); }"
  ```

- [ ] **Check the night-time shift.** Select **Night-time user**, then click day 1. Confirm the send is at 22:29, one minute before 22:30 quiet hours. Turn on **Show what guardrails blocked** and click day 3. Expect a crossed bell, a blocked 00:35 nudge and no preview. The right pane should show five sends in each schedule, with all five comparison sends during quiet hours and all five guarded sends just before quiet hours.
- [ ] **Check the support-only path.** Select **Sensitive-period user**. Look across all 30 days with **Show what guardrails blocked** off, then on. Expect just one bell, on day 1, in either view. Open **Details** on day 1 and confirm `support_check_in`. Use **Open notification** and **See support options** to check that the in-app copy points to a trusted person and local human help. Click day 2 and confirm the explanation says the one check-in has already been sent, with no preview or habit nudge.
- [ ] **Check the pause after ignored nudges.** Select **Drifting user** with the blocked view off. Check the bells on days 1, 3 and 5, then click day 6 and read the 14-day pause explanation. Day 19 should still be quiet. Day 20 should be the single invitation back, with `backoff_check_in` in **Details**. Day 21 should explain that the last invitation has already been sent.
- [ ] **Read every template aloud.** In `nudge-engine.js`, find `const templates` and read all 12 `lockScreen` and `inApp` pairs. For each, ask whether it might feel guilt-inducing, intrusive, urgent or like a medical promise. Check that the lock screen reveals no personal topic and that the in-app copy offers one small, optional next step. Record any wording you would change or reject.
- [ ] **Check privacy in the preview and reset the view.** On **Drifting user**, day 1, read the lock-screen card before opening it. Expect “Something familiar, if it suits today.” Choose **Open notification** and look for the work context and grounding exercise inside the app. Then choose **Night-time user**, turn on the blocked view, select day 3 and click **Reset**. Expect **Drifting user** on day 1 with the blocked view off and extra details closed.

## My findings

| What I checked | What I found | What I changed or rejected |
| --- | --- | --- |
| | | |
| | | |
| | | |
| | | |
| | | |
| | | |
| | | |
| | | |
