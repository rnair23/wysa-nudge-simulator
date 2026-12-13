"use strict";

(function exposeSimulator(createSimulator) {
  if (typeof module === "object" && module.exports) module.exports = createSimulator(require("./nudge-engine.js"));
  else globalThis.NudgeSimulator = createSimulator(globalThis.NudgeEngine);
})(function createSimulator(engine) {
  const { DAY, decideNudge } = engine;
  const DAYS = 30;
  const asMinutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const timestamp = (day, time) => day * DAY + asMinutes(time);
  const dayRange = (start, end) => Array.from({ length: end - start + 1 }, (_, index) => start + index);

  // Day 0 is the first visible day. Negative days seed the signals already known at the start.
  // These fixtures contain local clock times and coarse tags only, with no chat transcripts.
  const fixtures = [
    {
      id: "daily", name: "Daily user", scenario: "Opens each day and regularly completes exercises.",
      joinedDay: -65, times: ["08:35", "08:45", "08:30", "08:40"], days: dayRange(-30, 29),
      tool: "grounding", feedback: "completed", chats: [[-8, "09:02", "work stress", false]],
      quiet: ["22:00", "07:00"], max: 2, avoid: [], responses: ["opened", "ignored", "opened", "dismissed"]
    },
    {
      id: "drifting", name: "Drifting user", scenario: "Visits fell from seven to four to two over three weeks.",
      joinedDay: -81, times: ["19:40", "19:55", "19:45"],
      days: [...dayRange(-21, -15), -14, -12, -10, -8, -6, -2, 1, 12, 23],
      tool: "grounding", feedback: "thumbs-up", chats: [[-2, "20:01", "work stress", false]],
      quiet: ["22:00", "07:00"], max: 3, avoid: [], responses: ["ignored", "ignored", "ignored", "opened", "dismissed", "muted"]
    },
    {
      id: "quiet", name: "Gone quiet", scenario: "Last opened the app 17 days before the first decision.",
      joinedDay: -112, times: ["17:25", "17:50", "17:45"], days: [-30, -28, -24, -21, -17],
      tool: "reflection", feedback: "completed", chats: [[-17, "18:10", "relationships", false]],
      quiet: ["21:00", "08:00"], max: 1, avoid: ["relationships"], responses: ["ignored"]
    },
    {
      id: "new", name: "New user", scenario: "Starts on account day three with onboarding as the only session.",
      joinedDay: -2, times: ["18:15"], days: [-2],
      chats: [[-2, "18:29", "sleep", false]], quiet: ["21:00", "07:30"], max: 2, avoid: [], responses: ["opened"]
    },
    {
      id: "night", name: "Night-time user", scenario: "Visits late at night, so any nudge moves to just before quiet hours.",
      scheduleBeforeQuietHours: true,
      joinedDay: -40, times: ["23:40", "00:20", "00:45", "01:10", "00:35"],
      days: dayRange(-30, 29).filter(day => (day + 30) % 7 !== 2),
      tool: "wind-down", feedback: "thumbs-up", chats: [[-2, "01:25", "sleep", false]],
      quiet: ["22:30", "07:30"], max: 2, avoid: [], responses: ["opened", "ignored", "dismissed", "ignored", "muted"]
    },
    {
      id: "sensitive", name: "Sensitive-period user", scenario: "Latest chat was flagged. Support check-ins are enabled.",
      joinedDay: -54, times: ["18:10", "18:30", "18:20"], days: [-26, -20, -14, -9, -5, -1, 3, 12, 22],
      tool: "reflection", feedback: "completed", chats: [[-1, "18:45", "relationships", true]],
      quiet: ["20:00", "08:00"], max: 2, avoid: ["relationships"], responses: ["opened"]
    }
  ];

  const personas = fixtures.map(fixture => ({
    id: fixture.id, name: fixture.name, scenario: fixture.scenario, joinedDay: fixture.joinedDay,
    scheduleBeforeQuietHours: fixture.scheduleBeforeQuietHours,
    preferences: {
      quietHours: { start: asMinutes(fixture.quiet[0]), end: asMinutes(fixture.quiet[1]) },
      maxPerWeek: fixture.max, avoidTopics: fixture.avoid, supportMuted: false, pushMuted: false
    },
    sessions: fixture.days.map((day, index) => ({
      day, minute: asMinutes(fixture.times[index % fixture.times.length]),
      kind: fixture.id === "new" ? "onboarding" : "session",
      tool: fixture.tool, helpful: index % 4 === 0 ? undefined : fixture.feedback
    })),
    chats: fixture.chats.map(([day, time, theme, distress]) => ({ at: timestamp(day, time), theme, distress })),
    responses: fixture.responses
  }));

  const outcomeDelay = { opened: 20, dismissed: 45, muted: 30, ignored: DAY };

  function simulatePersona(persona, guardrails) {
    const history = [];
    const timeline = dayRange(0, DAYS - 1).map(day => {
      const decision = decideNudge({ persona, day, history, guardrails });
      const signals = engine.getSignals(persona, history, decision.evaluated_at);
      const sessions = persona.sessions.filter(session => session.day === day);
      let notification = null;
      if (decision.send) {
        const outcome = persona.responses[history.length % persona.responses.length];
        notification = {
          at: decision.send_time, template_id: decision.template_id, outcome,
          settledAt: decision.send_time + outcomeDelay[outcome]
        };
        history.push(notification);
      }
      return { day, decision, signals, sessions, notification };
    });
    return { persona, timeline, history };
  }

  function measure(runs) {
    const allSends = runs.flatMap(run => run.history);
    const settled = allSends.filter(item => item.settledAt < DAYS * DAY);
    const muted = runs.filter(run => run.history.some(item => item.outcome === "muted" && item.settledAt < DAYS * DAY));
    // Observe a full seven calendar days after each persona's first send. Sessions are fixed for both modes.
    const eligible = runs.filter(run => run.history.length > 0 && Math.floor(run.history[0].at / DAY) + 7 < DAYS);
    const returned = eligible.filter(run => {
      const firstDay = Math.floor(run.history[0].at / DAY);
      return run.persona.sessions.some(session => session.day > firstDay && session.day <= firstDay + 7);
    });
    return {
      sent: allSends.length, opened: settled.filter(item => item.outcome === "opened").length, settled: settled.length,
      returned: returned.length, eligible: eligible.length, muted: muted.length,
      users: runs.length, perWeek: allSends.length / runs.length / (DAYS / 7)
    };
  }

  function simulate(guardrails) {
    const runs = personas.map(persona => simulatePersona(persona, guardrails));
    return { runs, metrics: measure(runs) };
  }

  return { DAYS, personas, simulate };
});
