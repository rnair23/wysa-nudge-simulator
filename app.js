"use strict";

const { DAY, WINDOW_RADIUS, templateById, clockMinute } = window.NudgeEngine;
const { DAYS, personas, simulate } = window.NudgeSimulator;
const guardedRuns = simulate(true).runs;
const unguardedRuns = simulate(false).runs;
const get = id => document.getElementById(id);
const pad = number => String(number).padStart(2, "0");
const plural = (amount, word) => `${amount} ${word}${amount === 1 ? "" : "s"}`;
const timeOf = absolute => {
  const minute = clockMinute(absolute);
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
};

function element(tag, className, contents) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (contents !== undefined) node.textContent = contents;
  return node;
}

function definition(label, value) {
  const row = element("div");
  row.append(element("dt", "", label), element("dd", "", value));
  return row;
}

// The guarded run always supplies the actual calendar. The switch only adds missed sends from the comparison.
const defaultUser = "drifting";
let selectedUser = defaultUser;
let selectedDay = null;
const switchControl = get("show-blocked");
const cardDescriptions = {
  daily: "Visits every day",
  drifting: "Visits less each week",
  quiet: "Has been away a while",
  new: "Just set up the app",
  night: "Visits during quiet hours",
  sensitive: "May need extra support"
};

const userCards = personas.map(persona => {
  const button = element("button", "user-card");
  button.type = "button";
  button.append(element("strong", "", persona.name), element("span", "", cardDescriptions[persona.id]));
  button.addEventListener("click", () => {
    selectedUser = persona.id;
    selectedDay = null;
    get("all-signals").open = false;
    get("why-signals").open = false;
    get("action-body").scrollTop = 0;
    render();
  });
  return button;
});
get("users").append(...userCards);

const days = Array.from({ length: DAYS }, (_, day) => {
  const button = element("button", "day");
  button.type = "button";
  const marker = element("span", "day-marker");
  marker.setAttribute("aria-hidden", "true");
  marker.append(element("span", "bell"));
  button.append(element("span", "", day + 1), marker);
  button.addEventListener("click", () => {
    selectedDay = day;
    render();
  });
  return button;
});
get("calendar").append(...days);

function describePersona(persona, firstDay) {
  const { activityByWeek, daysSinceLast, helpful, age, lastSession, preferred, distress } = firstDay.signals;
  const [, previousWeek, latestWeek] = activityByWeek;
  const exercise = helpful ? `They found the ${helpful.tool} exercise helpful.` : "They haven’t marked an exercise as helpful yet.";
  switch (persona.id) {
    case "daily": return `They opened the app on ${latestWeek} of the seven days before this calendar. ${exercise}`;
    case "drifting": return `They’ve been visiting less often. They visited on ${plural(latestWeek, "day")} last week, down from ${previousWeek}.`;
    case "quiet": return `When this calendar started, they hadn’t opened the app in ${plural(daysSinceLast, "day")}. ${exercise}`;
    case "new": return `The calendar starts on day ${age} with the app. ${lastSession?.kind === "onboarding" ? "So far, they’ve only set up their account." : "They’ve already tried the app."}`;
    case "night": return `Their usual visit time of ${timeOf(preferred)} falls during quiet hours. If a nudge is due, we send it at ${timeOf(persona.preferences.quietHours.start - 1)}, just before quiet hours begin.`;
    case "sensitive": return `${distress ? "Their last chat showed signs of distress." : "Their last chat showed no signs of distress."} ${persona.preferences.supportMuted ? "They’ve turned off private support check-ins." : "They allow private support check-ins."}`;
  }
}

function renderProfile(persona, row, firstDay) {
  const { signals, decision } = row;
  const { quietHours, maxPerWeek, avoidTopics, supportMuted } = persona.preferences;
  const { daysSinceLast, streak, preferred, activityByWeek, helpful, notifications, age, distress } = signals;
  const lastVisit = daysSinceLast === null ? "No visits yet" : daysSinceLast === 0 ? "Earlier today" : `${plural(daysSinceLast, "day")} ago`;
  get("profile-summary").textContent = describePersona(persona, firstDay);
  get("facts").replaceChildren(
    definition("Last visit", lastVisit),
    definition("Usual visit time", preferred === null ? "Too early to tell" : `Around ${timeOf(preferred)}`),
    definition("Quiet hours", `${timeOf(quietHours.start)} to ${timeOf(quietHours.end)}`),
    definition("Days in a row", plural(streak, "day"))
  );

  const outcomes = { opened: 0, dismissed: 0, ignored: 0 };
  for (const notice of notifications) {
    if (notice.settledAt <= decision.evaluated_at && Object.hasOwn(outcomes, notice.outcome)) outcomes[notice.outcome]++;
  }
  get("remaining-signals").replaceChildren(
    definition("Account age", `Day ${age}`),
    definition("Visits over the last three weeks", `${activityByWeek.join(", ")} days per week, oldest first`),
    definition("Helpful exercise", helpful ? `${helpful.tool} (${helpful.helpful})` : "None yet"),
    definition("Chat topic", signals.theme ?? "None recorded"),
    definition("Signs of distress in last chat", distress ? "Yes" : "No"),
    definition("Past nudges", `${notifications.length} sent · ${outcomes.opened} opened · ${outcomes.dismissed} dismissed · ${outcomes.ignored} ignored`),
    definition("Notifications", signals.muted ? "Muted" : "On"),
    definition("Weekly limit they chose", plural(maxPerWeek, "nudge")),
    definition("Topics they asked us to avoid", avoidTopics.join(", ") || "None"),
    definition("Support check-ins", supportMuted ? "Muted" : "On")
  );
}

function dayState(guarded, unguarded, showBlocked) {
  if (guarded.notification) return "sent";
  if (showBlocked && unguarded.notification) return "blocked";
  return guarded.sessions.length ? "visited" : "empty";
}

const stateCopy = {
  sent: "Sent a nudge",
  blocked: "Blocked a nudge",
  visited: "They opened the app on their own",
  empty: "Stayed quiet"
};

function renderCalendar(guarded, unguarded, showBlocked, activeDay) {
  get("blocked-legend").hidden = !showBlocked;
  for (const [day, button] of days.entries()) {
    const row = guarded.timeline[day];
    const state = dayState(row, unguarded.timeline[day], showBlocked);
    const alsoVisited = state !== "visited" && row.sessions.length > 0;
    button.className = `day ${state}`;
    button.setAttribute("aria-pressed", day === activeDay);
    button.setAttribute("aria-label", `Day ${day + 1}: ${stateCopy[state]}${alsoVisited ? ", and they opened the app on their own" : ""}`);
  }
}

// Present the engine's reasons in plain language, without changing the rules that produced them.
const quietCopy = [
  [/^Quiet hours cover|^Support check-ins always respect/, row => `Their usual visit time of ${timeOf(row.decision.evaluated_at)} falls during their quiet hours.`],
  [/^Support check-ins are muted/, "Routine reminders are paused and they turned off support check-ins."],
  [/^Support check-in already/, "We already sent one support check-in and wanted to give them space."],
  [/^Notifications are muted/, "This user turned off notifications."],
  [/^No prior session time/, "We don’t know when they usually open the app yet."],
  [/^One re-engagement attempt/, "We already sent one last invitation to come back."],
  [/^14-day backoff/, "We wait 14 days after three nudges go ignored."],
  [/^A nudge was already sent today/, "We already sent this user a nudge today."],
  [/^Limit of (\d+) nudges/, (_, limit) => `We already sent ${plural(limit, "nudge")} in the past seven days.`],
  [/^The 36-hour cooldown/, "We leave at least 36 hours between nudges."],
  [/^The single onboarding follow-up/, "We already sent one message with a next step after setup."],
  [/^The new-user follow-up/, "We only send the first reminder from account day three through seven."],
  [/^The single welcome-back message/, "We already sent one invitation to return after their break."],
  [/^They already visited today/, "They’d already opened the app before we would have sent a nudge."],
  [/^Their routine is steady/, "They visit regularly and already got an optional nudge in the last seven days."],
  [/^The eligible template matches/, "We wanted to avoid sending the same message twice in a row."]
];

function quietExplanation(row) {
  for (const [pattern, copy] of quietCopy) {
    const match = row.decision.reason.match(pattern);
    if (match) return typeof copy === "function" ? copy(row, match[1]) : copy;
  }
  return row.decision.reason.split(/(?<=\.) /)[0];
}

function isQuietTime(minute, { start, end }) {
  if (start === end) return false;
  return start < end ? minute >= start && minute < end : minute >= start || minute < end;
}

function sentTiming(row, quietHours) {
  const minute = clockMinute(row.notification.at);
  const preferred = row.signals.preferred;
  if (isQuietTime(minute, quietHours)) return "during quiet hours";
  if (minute === clockMinute(quietHours.start - 1) && isQuietTime(preferred, quietHours)) return "just before quiet hours";
  const difference = Math.abs(minute - preferred);
  return Math.min(difference, DAY - difference) <= WINDOW_RADIUS ? "around their usual visit time" : "outside quiet hours";
}

function sendExplanation(row, template, persona) {
  const timing = sentTiming(row, persona.preferences.quietHours);
  if (timing === "just before quiet hours") return "Their usual visit time falls during quiet hours, so we sent the nudge just before quiet hours began.";
  switch (template.segment) {
    case "support": return "Their last chat showed signs of distress, so we offered one private message pointing to support.";
    case "re-engagement": return "We waited 14 days after three ignored nudges and then offered one last invitation back.";
    case "new": return "They’d only set up the app, so we offered one small next step.";
    case "quiet": return `They hadn’t visited in ${plural(row.signals.daysSinceLast, "day")}, so we sent one gentle invitation back.`;
    case "daily": return "They already visit regularly, so we offered a small, optional reminder.";
    default: return `Their visits have become less regular, so we offered a short exercise ${timing}.`;
  }
}

function renderPreview(notification, template) {
  const preview = get("preview");
  preview.hidden = !notification;
  preview.replaceChildren();
  if (!notification) return;

  const card = element("div", "notification");
  const header = element("div", "notification-header");
  header.append(element("strong", "", "Wysa"), element("span", "", timeOf(notification.at)));
  card.append(header, element("p", "", template.lockScreen));
  const phone = element("div", "phone");
  phone.append(element("p", "phone-caption", "Lock-screen preview"), card);

  const inApp = element("details", "disclosure in-app");
  inApp.append(element("summary", "", "Open notification"), element("p", "", template.inApp));
  if (template.segment === "support") {
    const support = element("details", "disclosure");
    const choices = element("ul");
    choices.append(element("li", "", "Reach out to someone you trust."),
      element("li", "", "Look for a local mental health support service or speak to a health professional."));
    support.append(element("summary", "", "See support options"), choices);
    inApp.append(support);
  }
  preview.append(phone, inApp);
}

function renderDay(guarded, unguarded, persona, showBlocked) {
  const { day, notification } = guarded;
  const { quietHours } = persona.preferences;
  const state = dayState(guarded, unguarded, showBlocked);
  const template = notification && templateById.get(notification.template_id);
  const visibility = showBlocked ? " · blocked nudges shown" : "";
  get("day-heading").textContent = `Day ${day + 1} - with guardrails${visibility}`;
  get("day-action").textContent = notification ? `Sent a nudge at ${timeOf(notification.at)}.`
    : state === "blocked" ? "Blocked a nudge." : "Stayed quiet.";

  let reason;
  const wouldArriveDuringQuietHours = showBlocked && unguarded.notification
    && sentTiming(unguarded, quietHours) === "during quiet hours";
  if (notification && wouldArriveDuringQuietHours) {
    reason = `We moved the nudge from ${timeOf(unguarded.notification.at)} to ${timeOf(notification.at)} to respect their quiet hours.`;
  } else if (notification) {
    reason = sendExplanation(guarded, template, persona);
  } else if (state === "blocked" && wouldArriveDuringQuietHours) {
    reason = `The nudge would arrive at ${timeOf(unguarded.notification.at)}, during their quiet hours.`;
  } else {
    reason = quietExplanation(guarded);
  }
  get("day-reason").textContent = reason;

  get("day-details").hidden = !template;
  get("day-details").open = false;
  get("day-meta").replaceChildren(...(template ? [definition("Template ID", template.id), definition("Goal", template.goal)] : []));
  renderPreview(notification, template);
}

function describeSendTimes(run) {
  if (!run.history.length) return "No notifications in these 30 days";
  const byTiming = new Map();
  for (const row of run.timeline) {
    if (!row.notification) continue;
    const timing = sentTiming(row, run.persona.preferences.quietHours);
    byTiming.set(timing, (byTiming.get(timing) ?? 0) + 1);
  }
  if (byTiming.size === 1) {
    const [timing] = byTiming.keys();
    return run.history.length === 1 ? `Sent ${timing}` : `All ${timing}`;
  }
  return [...byTiming].map(([timing, count]) => `${count} ${timing}`).join(" · ");
}

function renderResult(guarded, unguarded) {
  const sent = guarded.history.length;
  const without = unguarded.history.length;
  const hasSends = sent + without > 0;
  const quietHours = unguarded.persona.preferences.quietHours;
  const overnight = unguarded.history.filter(notice => isQuietTime(clockMinute(notice.at), quietHours)).length;
  const sameSchedule = sent === without
    && guarded.history.every((notice, index) => notice.at === unguarded.history[index].at);
  let message = "Guardrails changed when nudges would arrive over these 30 days.";
  if (!hasSends) message = "Both schedules stay quiet for all 30 days.";
  else if (sent < without) message = `Guardrails would send ${without - sent} fewer ${without - sent === 1 ? "nudge" : "nudges"} over these 30 days.`;
  else if (sent > without) message = `Guardrails would send ${sent - without} more ${sent - without === 1 ? "nudge" : "nudges"} over these 30 days.`;
  else if (sameSchedule) message = "Both versions send at the same times over these 30 days.";
  else if (overnight) message = "Guardrails move nudges out of quiet hours while keeping the total the same.";

  get("result-sentence").textContent = message;
  get("result-counts").hidden = !hasSends;
  get("figure-label").hidden = !hasSends;
  get("without-count").textContent = without ? plural(without, "nudge") : "";
  get("without-timing").textContent = without ? `${overnight} during quiet hours` : "No notifications in these 30 days";
  get("with-count").textContent = sent ? plural(sent, "nudge") : "";
  get("with-timing").textContent = describeSendTimes(guarded);
}

function render() {
  const index = personas.findIndex(persona => persona.id === selectedUser);
  const guarded = guardedRuns[index];
  const unguarded = unguardedRuns[index];
  const showBlocked = switchControl.checked;
  for (const [cardIndex, card] of userCards.entries()) card.setAttribute("aria-pressed", cardIndex === index);

  const activeDay = selectedDay ?? guarded.timeline.find(row => row.notification)?.day ?? 0;
  const actualDay = guarded.timeline[activeDay];
  renderProfile(guarded.persona, actualDay, guarded.timeline[0]);
  renderCalendar(guarded, unguarded, showBlocked, activeDay);
  renderDay(actualDay, unguarded.timeline[activeDay], guarded.persona, showBlocked);
  renderResult(guarded, unguarded);
}

switchControl.addEventListener("change", render);
get("reset").addEventListener("click", () => {
  selectedUser = defaultUser;
  selectedDay = null;
  switchControl.checked = false;
  get("all-signals").open = false;
  get("why-signals").open = false;
  render();
  for (const body of document.querySelectorAll(".pane-body")) body.scrollTop = 0;
});
render();
