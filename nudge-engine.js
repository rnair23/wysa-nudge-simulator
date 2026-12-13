"use strict";

// Classic script for file:// browsers, CommonJS for the dependency-free Node tests.
(function exposeEngine(createEngine) {
  const engine = createEngine();
  if (typeof module === "object" && module.exports) module.exports = engine;
  else globalThis.NudgeEngine = engine;
})(function createEngine() {
  const DAY = 1440;
  const WEEK = 7 * DAY;
  const COOLDOWN = 36 * 60;
  const WINDOW_RADIUS = 90;

  // Tone: warm, optional and non-clinical. Lock-screen copy is fixed, generic and never interpolated.
  const templates = [
    { id: "daily_pause", segment: "daily", lockScreen: "A little room for yourself, if you’d like.",
      inApp: "If a short pause would fit today, you could revisit an exercise you liked.", goal: "Offer a low-pressure option during a steady routine." },
    { id: "daily_reset", segment: "daily", lockScreen: "A small moment, whenever it fits.",
      inApp: "You can choose a familiar exercise or leave it for another day.", goal: "Offer a familiar option without asking for more engagement." },
    { id: "daily_late", segment: "daily", lockScreen: "A quiet moment is here if you want it.",
      inApp: "If you have a minute, a familiar exercise is here. It’s fine to leave it for later.", goal: "Keep an optional prompt low-pressure for late-hour users." },
    { id: "drift_sleep", segment: "drifting", lockScreen: "A familiar option is here if you’d like it.",
      inApp: "The wind-down exercise you tried is here if you’d like to revisit it.", goal: "Reduce the effort of finding a useful wind-down exercise." },
    { id: "drift_stress", segment: "drifting", lockScreen: "Something familiar, if it suits today.",
      inApp: "If work feels busy today, you could revisit the grounding exercise you tried.", goal: "Make a previously helpful grounding exercise easy to find." },
    { id: "drift_reflect", segment: "drifting", lockScreen: "There’s space for a small pause today.",
      inApp: "If you’d like space to think about a relationship, you can revisit the reflection exercise you tried.", goal: "Reoffer a reflection exercise that the user has tried." },
    { id: "drift_general", segment: "drifting", lockScreen: "A small step is here if you feel like it.",
      inApp: "You can pick up a familiar exercise or try a short one at your own pace.", goal: "Make a return feel easy with general copy." },
    { id: "drift_alternate", segment: "drifting", lockScreen: "A moment for yourself, if today allows.",
      inApp: "If you want to make a little time for yourself, you can choose a short exercise.", goal: "Offer a short exercise without repeating the previous wording." },
    { id: "quiet_welcome", segment: "quiet", lockScreen: "You’re welcome here whenever it feels right.",
      inApp: "Come in at your own pace. You can start with a short exercise or just look around.", goal: "Offer one warm way back with no streak pressure." },
    { id: "new_first_step", segment: "new", lockScreen: "One small next step, whenever you’re ready.",
      inApp: "If you’re curious, try one short exercise to see what feels useful to you.", goal: "Help a new user move beyond onboarding with one clear option." },
    { id: "backoff_check_in", segment: "re-engagement", lockScreen: "The door is open whenever it suits you.",
      inApp: "If you’d like to visit, start anywhere. You can change reminders in your preferences.", goal: "Offer one optional return after the backoff period." },
    { id: "support_check_in", segment: "support", lockScreen: "You can open the app whenever you’d like.",
      inApp: "Open the support area to see options for reaching a trusted person or finding local human help.", goal: "Make in-app support and human help easy to find." }
  ];

  const topicTemplates = {
    sleep: { tool: "wind-down", template: "drift_sleep" },
    "work stress": { tool: "grounding", template: "drift_stress" },
    relationships: { tool: "reflection", template: "drift_reflect" }
  };
  const templateById = new Map(templates.map(template => [template.id, template]));
  const clockMinute = absolute => ((absolute % DAY) + DAY) % DAY;
  const calendarDay = absolute => Math.floor(absolute / DAY);
  const sessionTime = session => session.day * DAY + session.minute;

  function circularDistance(first, second) {
    const difference = Math.abs(first - second);
    return Math.min(difference, DAY - difference);
  }

  function typicalMinute(sessions) {
    const minutes = sessions.slice(-14).map(session => session.minute);
    if (minutes.length === 0) return null;
    // Pick the observed time closest to the other observations. Midnight wraps naturally.
    const distanceSum = minute => minutes.reduce((total, other) => total + circularDistance(minute, other), 0);
    return minutes.reduce((best, minute) => distanceSum(minute) <= distanceSum(best) ? minute : best);
  }

  function insideQuietHours(minute, { start, end }) {
    if (start === end) return false;
    return start < end ? minute >= start && minute < end : minute >= start || minute < end;
  }

  function chooseMinute(preferred, quietHours, respectQuietHours, scheduleBeforeQuietHours) {
    if (!respectQuietHours || !insideQuietHours(preferred, quietHours)) return preferred;
    // This profile can use the final allowed minute on the evaluated calendar day.
    if (scheduleBeforeQuietHours) return clockMinute(quietHours.start - 1);
    // Search the personal window only. A day can use either end of a window spanning midnight.
    for (let offset = 1; offset <= WINDOW_RADIUS; offset++) {
      for (const minute of [clockMinute(preferred - offset), clockMinute(preferred + offset)]) {
        if (!insideQuietHours(minute, quietHours)) return minute;
      }
    }
    return null;
  }

  function getSignals(persona, history, at) {
    const day = calendarDay(at);
    const sessions = persona.sessions.filter(session => sessionTime(session) < at)
      .sort((first, second) => sessionTime(first) - sessionTime(second));
    const activeDays = new Set(sessions.map(session => session.day));
    const lastSession = sessions.at(-1);
    const daysSinceLast = lastSession ? day - lastSession.day : null;
    const age = day - persona.joinedDay + 1;
    const activityByWeek = [2, 1, 0].map(week => {
      const end = day - 7 * week;
      return [...activeDays].filter(active => active >= end - 7 && active < end).length;
    });
    let streak = 0;
    const end = activeDays.has(day) ? day : day - 1;
    while (activeDays.has(end - streak)) streak++;

    let segment = "drifting";
    if (age < 1) segment = "inactive";
    else if (sessions.length > 0 && sessions.every(session => session.kind === "onboarding")) segment = "new";
    else if (daysSinceLast >= 14) segment = "quiet";
    else if (streak >= 5 || activityByWeek[2] >= 5) segment = "daily";

    const chats = persona.chats.filter(chat => chat.at <= at).sort((first, second) => first.at - second.at);
    const recentChat = chats.at(-1);
    const distress = Boolean(recentChat?.distress);
    const lastUnflagged = chats.findLastIndex(chat => !chat.distress);
    const episodeStart = distress ? chats[lastUnflagged + 1].at : null;
    const notifications = history.filter(notification => notification.at <= at)
      .sort((first, second) => first.at - second.at);
    const settled = notifications.filter(notification => notification.settledAt <= at);
    const lastResponse = settled.at(-1);
    let consecutiveIgnores = 0;
    for (let index = settled.length - 1; index >= 0 && settled[index].outcome === "ignored"; index--) {
      consecutiveIgnores++;
    }

    return {
      age, segment, daysSinceLast, streak, activityByWeek, lastSession,
      preferred: typicalMinute(sessions.filter(session => session.day < day)),
      helpful: sessions.findLast(session => session.tool && ["thumbs-up", "completed"].includes(session.helpful)),
      theme: recentChat?.theme, distress, episodeStart, notifications, lastResponse, consecutiveIgnores,
      muted: persona.preferences.pushMuted || settled.some(notification => notification.outcome === "muted")
    };
  }

  function result(status, reason, at, template_id = null) {
    return { send: status === "sent", template_id, send_time: status === "sent" ? at : null,
      reason, status, evaluated_at: at };
  }

  function decideNudge({ persona, day, history = [], guardrails = true }) {
    const { quietHours, maxPerWeek, avoidTopics, supportMuted } = persona.preferences;
    const { scheduleBeforeQuietHours } = persona;
    const dayStart = day * DAY;
    const { preferred } = getSignals(persona, history, dayStart);
    const sendMinute = preferred === null ? null : chooseMinute(preferred, quietHours, guardrails, scheduleBeforeQuietHours);
    const at = dayStart + (sendMinute ?? preferred ?? DAY - 1);
    const signals = getSignals(persona, history, at);
    const { distress, notifications, lastResponse, consecutiveIgnores, segment } = signals;
    const latest = notifications.at(-1);
    const suppress = reason => result("suppressed", reason, at);
    const skip = reason => result("no-action", reason, at);

    // Check safety at the actual decision time. One support check-in per continuous flagged period.
    if (distress) {
      if (supportMuted || signals.muted || maxPerWeek === 0) return suppress("Support check-ins are muted or disabled. Habit nudges are blocked during a flagged period.");
      if (notifications.some(item => item.template_id === "support_check_in" && item.at >= signals.episodeStart)) {
        return suppress("Support check-in already sent for this flagged period. Habit nudges are blocked.");
      }
      if (!guardrails && preferred !== null && insideQuietHours(preferred, quietHours)) {
        return suppress("Support check-ins always respect quiet hours. Habit nudges are blocked.");
      }
    }

    // Consent remains active in both modes. Cadence rules use actual send times and resolved reactions.
    if (signals.muted || maxPerWeek === 0) return suppress("Notifications are muted or turned off in preferences.");
    if (preferred === null) return skip("No prior session time is known, so there is no personal send window.");
    if (sendMinute === null) return suppress("Quiet hours cover the entire personal send window.");

    let retry = false;
    if (guardrails) {
      if (notifications.some(item => item.template_id === "backoff_check_in")) {
        return suppress("One re-engagement attempt already sent. Automatic nudges have stopped.");
      }
      if (consecutiveIgnores >= 3) {
        if (at - lastResponse.settledAt < 14 * DAY) {
          return suppress("14-day backoff after three consecutive ignored nudges.");
        }
        retry = true;
      }
      if (latest && calendarDay(latest.at) === day) return suppress("A nudge was already sent today.");
      const lastWeek = notifications.filter(item => item.at > at - WEEK);
      const weeklyLimit = Math.min(scheduleBeforeQuietHours ? 2 : 3, maxPerWeek);
      if (lastWeek.length >= weeklyLimit) return suppress(`Limit of ${weeklyLimit} nudges in a rolling 7 days reached.`);
      if (latest && at - latest.at < COOLDOWN) return suppress("The 36-hour cooldown between sends is still active.");
    }

    // Choose a fixed template. A theme must agree with the last helpful exercise and user preferences.
    let candidates;
    let reason;
    if (distress) {
      candidates = ["support_check_in"];
      reason = "Habit nudges are blocked. A single private check-in points to in-app support and human help.";
    } else if (retry) {
      candidates = ["backoff_check_in"];
      reason = "The 14-day backoff ended. This is the only re-engagement attempt.";
    } else if (segment === "new") {
      if (notifications.some(item => item.template_id === "new_first_step")) return skip("The single onboarding follow-up was already sent.");
      if (signals.age < 3 || signals.age > 7) return skip("The new-user follow-up is offered on account days 3 to 7.");
      candidates = ["new_first_step"];
      reason = "Onboarding is the only activity so far. Offer a single small next step.";
    } else if (segment === "quiet") {
      const lastSessionAt = sessionTime(signals.lastSession);
      if (notifications.some(item => item.template_id === "quiet_welcome" && item.at > lastSessionAt)) {
        return skip("The single welcome-back message was already sent for this inactive period.");
      }
      candidates = ["quiet_welcome"];
      reason = `${signals.daysSinceLast} days since the last session. Offer a single warm welcome back.`;
    } else if (segment === "daily") {
      if (signals.daysSinceLast === 0) return skip("They already visited today. No extra prompt is needed.");
      if (guardrails && notifications.some(item => item.at > at - WEEK && templateById.get(item.template_id)?.segment === "daily")) {
        return skip("Their routine is steady. A daily-user prompt was already sent in the last 7 days.");
      }
      const late = preferred >= 1320 || preferred < 180;
      candidates = late ? ["daily_late", "daily_pause", "daily_reset"] : ["daily_pause", "daily_reset"];
      reason = "Recent visits are steady. Offer a light, optional prompt in their usual window.";
    } else {
      if (signals.daysSinceLast === 0) return skip("They already visited today. Leave space for that visit.");
      const match = Object.hasOwn(topicTemplates, signals.theme) ? topicTemplates[signals.theme] : undefined;
      const canPersonalize = match && signals.helpful?.tool === match.tool && !avoidTopics.includes(signals.theme);
      candidates = canPersonalize ? [match.template, "drift_general", "drift_alternate"] : ["drift_general", "drift_alternate"];
      reason = "Recent visits are irregular. Offer a short, optional exercise in their usual window.";
    }

    const template = candidates.find(id => !guardrails || id !== latest?.template_id);
    if (!template) return suppress("The eligible template matches the previous send. Skip to avoid repetition.");
    if (topicMatchFor(template)) reason += " In-app copy refers to a previously helpful exercise.";
    if (sendMinute !== preferred) {
      reason += scheduleBeforeQuietHours ? " Send time moved to the minute before their quiet hours start."
        : " Send time moved within their personal window to respect quiet hours.";
    }
    return result("sent", reason, at, template);
  }

  function topicMatchFor(templateId) {
    return Object.values(topicTemplates).some(item => item.template === templateId);
  }

  return { DAY, WINDOW_RADIUS, templates, templateById, clockMinute, getSignals, decideNudge };
});
