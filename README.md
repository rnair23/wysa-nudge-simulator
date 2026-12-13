Live demo: [https://rnair23.github.io/Project/](https://rnair23.github.io/wysa-nudge-simulator/)

Deployment is pending. The expected address uses the folder name `Project` because this checkout has no Git remote.

# Wysa - Problem 2: Personalised Nudges

## 1. Summary

A reminder should help someone return when it fits and stay quiet when it would add pressure.
I built a 30-day simulator for six synthetic personas, with a reason for every decision.
Both schedules use the same synthetic app visits.
Pick an example user in **Who**. **What we do** opens the first day with a sent nudge, or day 1 if no nudge is sent. Click any other day to see what happened. Turn on **Show what guardrails blocked** to reveal the extra nudges that would otherwise be sent. **Does it work** compares both schedules and describes how to test them. **Reset** restores the starting view.
The main idea is to personalise the decision to send as carefully as the message.

## Run it

Keep `index.html`, `styles.css`, `nudge-engine.js`, `simulator.js` and `app.js` together. Double-click `index.html` for a local demo. The same files also work on a static server at the site root or under `/docs/` because all asset paths are relative.

1. To publish from the repository root, leave the five app files there. To publish from `docs/`, put those same five files together inside `docs/`.
2. Create `rnair23/Project` on GitHub if needed and push the files to `main`. On GitHub Free, use a public repository for Pages.
3. In the repository, open **Settings > Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**. Select `main` and `/(root)` or `/docs`, matching step 1, then click **Save**.
4. In **Actions**, wait for the Pages deployment to succeed. Return to **Settings > Pages**, click **Visit site**, and check that all six users and the calendar load. Both publishing folders use the project address at the top of this README.

[GitHub Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 2. Approach

- **Daily user.** A steady routine needs only an occasional prompt.
- **Drifting user.** Offer a familiar exercise to make an irregular routine easier to pick up.
- **Gone quiet.** Offer one welcome per inactive period after 14 days away.
- **New user.** Offer one follow-up on account days 3 to 7 after onboarding-only activity.
- **Night-time user.** If their usual visit falls in quiet hours, move an eligible nudge to the final allowed minute before quiet hours begin. If their usual time is already allowed, keep it. Apply at most two sends in any seven days, along with the existing limits and pause after ignores.
- **Sensitive-period user.** Test whether support can stay available while habit nudges are blocked.

| Signal | Why it is used |
| --- | --- |
| Account age and visit history | Identify onboarding-only, irregular, steady and quiet patterns. Five active days in the past week or a five-day streak qualifies as daily. |
| Prior local session times | Find a personal send window. Skip if timing history is missing. |
| Latest theme and last completed or liked exercise | Choose specific in-app copy for drifting users only when the theme and exercise match and the topic is allowed. |
| Latest distress flag | Block habit nudges and check support eligibility. |
| Sends and resolved reactions | Limit frequency, avoid repetition, pause after ignores and honour mutes. |
| Quiet hours, frequency, excluded topics and mutes | Apply the user's explicit choices. |

I excluded raw chat text, diagnoses, demographics and location to limit sensitive data use. Coarse tags and activity are enough for the decisions this prototype makes.

**Simulated examples with guardrails**

- **Gone quiet, day 1 at 17:45 local.** “You’re welcome here whenever it feels right.” Their last visit was 17 days ago. The welcome uses their usual time and asks for no commitment.
- **Daily user, day 2 at 08:35 local.** “A little room for yourself, if you’d like.” They have a steady routine and have yet to visit at decision time. On day 1 they had already visited, so the engine skipped the prompt.
- **Night-time user, day 1 at 22:29 local.** Their usual time is 00:35, inside their quiet hours of 22:30 to 07:30. The nudge moves to the last minute before quiet hours begin. Their steady routine keeps their reminders to one per rolling week, within the two-send night-time cap.

**Guardrails.** One send per local day, at least 36 hours apart, with up to three sends in a rolling seven days or the user’s lower cap. The night-time policy sets a maximum of two, and steady-routine reminders are still limited to one per rolling week. Other profiles look for an allowed time inside the usual window. After three ignored nudges, pause 14 days, retry once, then stop. Skip repeated wording.

**Both schedules** honour mutes, push-off preferences and excluded topics. A flag blocks habit nudges and allows at most one optional support check-in per flagged period, subject to quiet hours and preferences. Lock-screen copy is fixed and generic. Tailored copy appears inside the preview. The **Without guardrails** comparison omits cadence limits, habit quiet hours, the pause after ignores and wording rotation.

## What makes a good nudge

- **Always optional.** An invitation lets people choose whether now is a good time.
- **No guilt or streak shaming.** People can return at their own pace without feeling they owe the app a visit.
- **No urgency or medical claims.** A routine reminder should set realistic expectations and avoid pressure.
- **Nothing sensitive on the lock screen.** Someone nearby can read it, so keep topics and exercise names inside the app.
- **One clear, small next step.** A single manageable action makes the message easy to use.

| Rejected draft | Why it fails | What we use instead |
| --- | --- | --- |
| You haven't checked in for 5 days! | Keeps score and makes a gap feel like a failure. | You’re welcome here whenever it feels right. |
| Time to work on your anxiety. | Reveals a sensitive topic on the lock screen. | Something familiar, if it suits today. |
| Feel better in 60 seconds. Start now! | Promises fast relief and pushes for immediate action. | A little room for yourself, if you’d like. |
| Open the app, log your mood, and finish a full session. | Gives the person several tasks at once. | One small next step, whenever you’re ready. |

The replacements are exact lock-screen templates. The tests cap this copy at 80 characters and check for exclamation marks, sensitive words, and pressure phrases. Read the lock-screen and in-app copy together to judge tone and whether the next step is clear.

## 3. Measurement plan

| Metric | What I would measure |
| --- | --- |
| 7-day return, primary | Share who visit in the seven days after first eligibility. |
| Session depth and helpfulness | Exercises started or completed per assigned user. Optional in-app rating with response rate. |
| Fatigue and opt-out | Mutes or opt-outs, OS notification disables and uninstalls where measurable, and nudges per user per week. |

Randomise opted-in users within starting segments to guarded nudges or a no-nudge holdout. Log first eligibility in both groups and compare by assignment. Exclude flagged periods from habit nudges and apply the same reviewed support policy in both groups.

**Proposed pilot minimum.** Run for four weeks plus seven days of follow-up for the last enrolment. Size the test for a pre-agreed useful return lift. Pause on a verified privacy or distress-policy breach. Rework cadence if mutes, opt-outs or OS disables rise by two percentage points versus holdout, a proposed threshold. Revise before expanding if the test misses the agreed lift.

**Example only.** Visits and reactions are scripted. The result compares what would be scheduled for the same user and days. The measurement section describes a real test.

## 4. Assumptions

1. **Permission.** Users have granted push permission. Check permission at delivery.
2. **Distress.** An existing classifier supplies a true-or-false flag per chat. Verify the input and review missed and false flags.
3. **Themes.** Chat tags contain coarse themes and no raw text. Check the event schema and sample payloads.
4. **Timing.** Session history can identify a usual local time. The prototype uses up to 14 prior-day sessions and a 90-minute radius, with an explicit pre-quiet-hours exception for the night-time example. Check the fit against later visits.
5. **Preferences.** Quiet hours, frequency, avoided topics and mute controls exist in settings. Verify they reach the engine.
6. **Thresholds.** Three sends per week and re-engagement after 14 inactive days are starting hypotheses. So is the separate 14-day pause after three ignores. Test them against return and opt-outs.
7. **Response signals.** The simulator treats an unanswered nudge as ignored after 24 hours and completion as a possible sign of helpfulness. Check both proxies against delivery events and user feedback.

## 5. Risks and ethics

**Distress.** When the latest chat has a distress flag, the engine sends no habit or re-engagement nudges. It can send at most one gentle, optional check-in per continuous flagged period, subject to timing, reminder limits and the user’s preferences. The check-in points to in-app support and human help. A nudge at a vulnerable moment can feel intrusive or harmful, so silence is the safer default.

### Clinical review before launch

- Missed and false distress flags, including when a flagged period starts and ends.
- Whether a check-in is appropriate at all, and how consent, quiet hours and timing should affect that choice.
- Lock-screen wording, the in-app route to support, access to appropriate local human help, and escalation when someone needs more help.

### Other risks

**Fatigue and dependence.** Ask design colleagues to review mute controls and check that prompts feel optional, without pressure to keep a streak or spend more time.

**Lock-screen privacy.** Check shared-device previews with users. The body is generic, but the app name is visible.

## 6. How I used AI

- **Where AI helped.** My brief set the audience, sections and demo scenarios. I used Codex to draft the README and demo script from the existing project and propose a four-week experiment.
- **What was checked.** Codex ran the engine and copy tests, checked the exact text in the rejected-draft table, and verified that the app loads from root and nested static paths. Earlier Chrome checks covered all six calendars, the blocked-nudge switch and the support preview.
- **What I revised or rejected.** I used Codex to replace the draft’s generic examples with verified times and copy. I ruled out treating toggle differences as impact evidence because visits are scripted. Earlier code fixes and copy edits were unverified in this checkout and chat.

## 7. Test results

All 26 tests passed with Node v24.19.0. Run `node --test tests.js` to reproduce the check.

Tests cover the night-time send minute, the end-of-quiet-hours boundary, the two-send cap, the pause after ignores, distress, wording rotation, lock-screen wording, the README copy examples, topic matching, mutes and the six-persona comparison. The suite does not exercise the UI, live delivery, classifier accuracy or real outcomes.

## 8. Limitations and what I would do next

### Not built

Live user testing, chat or classifier integrations, push permissions or delivery, a settings editor, production support routing, LLM-generated copy, real experiment tracking or in-app helpfulness collection. The demo uses synthetic inputs and fixed templates.

### Next steps

1. With consent, replay the rules on de-identified event histories to check timing, missing inputs and likely volumes.
2. Test copy, settings and lock-screen previews with users. Review support with clinical and design colleagues.
3. Run the opt-in holdout and review return, helpfulness and opt-outs by starting segment.

## 9. Extra links

- **GitHub** shows my implementation work on prototypes and tools. <https://github.com/rnair23>
- **LinkedIn** gives context on my product and technical work behind the prototype and measurement plan. <https://www.linkedin.com/in/rohanofficial/>
- **FreelanceInvoice.in**, a GST-compliant invoicing MVP, shows how I turn structured inputs into useful outputs. <https://freelanceinvoice.in>
- **Cruzer**, private screen-time analytics with an on-device LLM and weekly summaries, is related work on private behavioural reporting.
- **Full-stack habit tracking app** is related work on representing repeat activity over time.
