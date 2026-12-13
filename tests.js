"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const engine = require("./nudge-engine.js");
const simulator = require("./simulator.js");

const DAY = 1440;
const at = (day, minute = 1200) => day * DAY + minute;
const activity = (day, minute = 1200, details = {}) => ({ day, minute, ...details });
const notification = (day, details = {}) => ({
  at: at(day), template_id: "drift_general", outcome: "opened", settledAt: at(day) + 60, ...details
});

function persona(overrides = {}) {
  return {
    joinedDay: -40,
    sessions: [activity(-5), activity(-2)],
    chats: [],
    preferences: { quietHours: { start: 1320, end: 480 }, maxPerWeek: 3, avoidTopics: [] },
    ...overrides
  };
}

const decide = (subject = persona(), day = 0, history = [], guardrails = true) =>
  engine.decideNudge({ persona: subject, day, history, guardrails });

test("quiet hours spanning midnight suppress a nudge in a fully blocked personal window", () => {
  const late = persona({ sessions: [activity(-2, 30), activity(-1, 60)] });
  const decision = decide(late);
  assert.equal(decision.send_time, null);
  assert.match(decision.reason, /quiet hours/i);
  assert.equal(decide(late, 0, [], false).send, true);
});

test("timing moves within the personal window to avoid quiet hours", () => {
  const late = persona({ sessions: [activity(-2, 1340), activity(-1, 1340)] });
  const decision = decide(late);
  assert.equal(decision.send, true);
  assert.ok(decision.send_time >= 1250 && decision.send_time < 1320);
});

function nightPersona(maxPerWeek = 3) {
  return persona({
    scheduleBeforeQuietHours: true,
    sessions: [activity(-5, 35), activity(-2, 35)],
    preferences: { quietHours: { start: 1350, end: 450 }, maxPerWeek, avoidTopics: [] }
  });
}

test("a night-time nudge moves to the final minute before quiet hours only with guardrails", () => {
  const night = nightPersona();
  assert.equal(decide(night).send_time, at(0, 1349));
  assert.equal(decide(night, 0, [], false).send_time, at(0, 35));

  night.preferences.quietHours.start = 0;
  assert.equal(decide(night).send_time, at(0, 1439));
});

test("a night-time nudge keeps the usual time at the exact end of quiet hours", () => {
  const night = nightPersona();
  const { end } = night.preferences.quietHours;
  night.sessions = [activity(-5, end - 1), activity(-2, end - 1)];
  assert.equal(decide(night).send_time, at(0, 1349));

  night.sessions = [activity(-5, end), activity(-2, end)];
  assert.equal(decide(night).send_time, at(0, end));
});

test("night-time nudges keep the rolling two-per-week cap and lower user preference", () => {
  const sends = [-5, -3].map(day => notification(day, { at: at(day, 1349) }));
  assert.match(decide(nightPersona(), 0, sends).reason, /Limit of 2 nudges/);
  assert.match(decide(nightPersona(1), 0, sends.slice(-1)).reason, /Limit of 1 nudges/);
  assert.equal(decide(nightPersona(), 2, sends).send_time, at(2, 1349));
});

test("moving night-time nudges preserves the cooldown and the pause after ignores", () => {
  const night = nightPersona();
  const recent = [notification(-1, { at: at(-1, 1349) })];
  assert.match(decide(night, 0, recent).reason, /36-hour cooldown/);

  const ignores = [-8, -5, -2].map(day => notification(day, {
    at: at(day, 1349), outcome: "ignored", settledAt: at(day + 1, 1349)
  }));
  assert.match(decide(night, 0, ignores).reason, /14-day backoff/);
  const retry = decide(night, 13, ignores);
  assert.equal(retry.template_id, "backoff_check_in");
  assert.equal(retry.send_time, at(13, 1349));
});

test("a night-time send still checks for a distress flag at the new time", () => {
  const night = nightPersona();
  night.chats = [{ at: at(0, 1300), theme: "sleep", distress: true }];
  const decision = decide(night);
  assert.equal(decision.template_id, "support_check_in");
  assert.equal(decision.send_time, at(0, 1349));
  night.preferences.supportMuted = true;
  assert.equal(decide(night).send, false);
});

test("the night-time example uses pre-quiet-hours sends in the guarded calendar", () => {
  const guarded = simulator.simulate(true).runs.find(run => run.persona.id === "night");
  const unguarded = simulator.simulate(false).runs.find(run => run.persona.id === "night");
  assert.ok(guarded.history.length > 0);
  assert.ok(unguarded.history.length > 0);
  assert.ok(guarded.history.every(item => engine.clockMinute(item.at) === 1349));
  assert.ok(unguarded.history.every(item => engine.clockMinute(item.at) < 450));
});

test("no fourth send in a rolling seven days, including across calendar weeks", () => {
  const sent = [notification(-6), notification(-4), notification(-2)];
  assert.match(decide(persona(), 0, sent).reason, /rolling 7 days/i);
  assert.equal(decide(persona(), 1, sent).send, true);
});

test("one send per calendar day and 36 hours between sends", () => {
  assert.match(decide(persona(), 0, [notification(0, { at: at(0, 600) })]).reason, /already sent today/i);
  assert.match(decide(persona(), 0, [notification(-1)]).reason, /36-hour cooldown/i);
});

test("distress blocks habit nudges and allows one private support check-in in either mode", () => {
  const flagged = persona({ chats: [{ at: at(-1), theme: "work stress", distress: true }] });
  for (const guardrails of [true, false]) {
    const decision = decide(flagged, 0, [], guardrails);
    assert.equal(decision.template_id, "support_check_in");
    const repeat = decide(flagged, 3, [notification(0, { template_id: decision.template_id })], guardrails);
    assert.equal(repeat.send, false);
    assert.match(repeat.reason, /support check-in already/i);
  }
  flagged.preferences.supportMuted = true;
  assert.match(decide(flagged).reason, /support check-ins are muted/i);
});

test("a future distress flag cannot influence an earlier decision", () => {
  const subject = persona({ chats: [{ at: at(0, 1300), theme: "sleep", distress: true }] });
  assert.equal(decide(subject).template_id, "drift_general");
});

test("a distress flag recorded at send time takes priority over a habit nudge", () => {
  const subject = persona({ chats: [{ at: at(0), theme: "sleep", distress: true }] });
  assert.equal(decide(subject).template_id, "support_check_in");
});

test("quiet hours still apply to the support check-in in comparison mode", () => {
  const late = persona({
    sessions: [activity(-2, 30), activity(-1, 60)],
    chats: [{ at: at(-1, 80), theme: "sleep", distress: true }]
  });
  const decision = decide(late, 0, [], false);
  assert.equal(decision.send, false);
  assert.match(decision.reason, /support check-ins always respect quiet hours/i);
});

test("three resolved ignores lead to 14 days of silence, one retry, and then a stop", () => {
  const ignored = [-6, -4, -2].map(day => notification(day, {
    outcome: "ignored", settledAt: at(day + 1)
  }));
  assert.match(decide(persona(), 12, ignored).reason, /14-day backoff/i);
  const retry = decide(persona(), 13, ignored);
  assert.equal(retry.template_id, "backoff_check_in");
  const finished = [...ignored, notification(13, { template_id: retry.template_id })];
  assert.match(decide(persona(), 15, finished).reason, /re-engagement attempt already sent/i);
});

test("pending ignores do not start backoff yet, and an opened nudge breaks the streak", () => {
  const sent = [-8, -6].map(day => notification(day, { outcome: "ignored" }));
  assert.equal(decide(persona(), 0, [...sent, notification(-2)]).send, true);
  const unresolved = notification(-2, { outcome: "ignored", settledAt: at(1) });
  assert.equal(decide(persona(), 0, [...sent, unresolved]).send, true);
});

test("the preferred template never repeats on consecutive guarded sends", () => {
  const first = decide();
  const next = decide(persona(), 2, [notification(0, { template_id: first.template_id })]);
  assert.equal(next.send, true);
  assert.notEqual(next.template_id, first.template_id);
});

test("every lock-screen template is topic-neutral", () => {
  assert.equal(engine.templates.length, 12);
  const sensitive = /\b(?:sleep|insomnia|anxiety|anxious|stress|work|break[- ]?up|relationship\w*|breath\w*|distress|crisis|mental health|support|panic|depress\w*|trauma|therapy|diagnos\w*|self[- ]harm|medication|grounding|reflection|wind[- ]down)\b/iu;
  for (const template of engine.templates) {
    assert.doesNotMatch(template.lockScreen, sensitive, template.id);
    assert.ok(template.segment && template.inApp && template.goal, template.id);
  }
});

test("every nudge uses brief lock-screen copy without pressure or medical claims", () => {
  const maxLockScreenLength = 80;
  const pressure = /\b(?:miss(?:es|ed|ing)?|haven['’]t|streak[\s-]+lost|lost[\s-]+(?:your[\s-]+)?streak|urgent(?:ly)?|must|right now|last chance|(?:act|start) now|don['’]t wait)\b/iu;
  const claims = /\b(?:cur(?:e|es|ed|ing)|guarantee\w*|clinically proven|medically proven|will (?:treat|heal|diagnose)|feel better in \d+)\b/iu;
  for (const { id, lockScreen, inApp } of engine.templates) {
    assert.doesNotMatch(lockScreen, /[!！]/u, `${id} lock screen`);
    assert.ok([...lockScreen].length <= maxLockScreenLength, `${id} exceeds ${maxLockScreenLength} characters`);
    for (const [surface, copy] of Object.entries({ lockScreen, inApp })) {
      assert.doesNotMatch(copy, pressure, `${id} ${surface} uses pressure`);
      assert.doesNotMatch(copy, claims, `${id} ${surface} makes a medical claim`);
    }
  }
});

test("the README's four replacement drafts exactly match lock-screen templates", () => {
  const lines = readFileSync(join(__dirname, "README.md"), "utf8").split(/\r?\n/);
  const header = lines.indexOf("| Rejected draft | Why it fails | What we use instead |");
  assert.notEqual(header, -1, "Missing the README's rejected-draft table");

  const replacements = [];
  for (const row of lines.slice(header + 2)) {
    if (!row.startsWith("|")) break;
    replacements.push(row.split("|")[3].trim());
  }
  assert.equal(new Set(replacements).size, 4);
  assert.equal(replacements.length, 4);
  const lockScreenCopy = new Set(engine.templates.map(template => template.lockScreen));
  for (const copy of replacements) assert.ok(lockScreenCopy.has(copy), `No exact template match for: ${copy}`);
});

test("topic-specific content needs a matching helpful exercise and an allowed theme", () => {
  const subject = persona({
    sessions: [activity(-4, 1200, { tool: "wind-down", helpful: "thumbs-up" }), activity(-2)],
    chats: [{ at: at(-3), theme: "sleep", distress: false }]
  });
  assert.equal(decide(subject).template_id, "drift_sleep");
  subject.preferences.avoidTopics = ["sleep"];
  assert.equal(decide(subject).template_id, "drift_general");
});

test("a resolved mute is respected with guardrails switched off", () => {
  assert.match(decide(persona(), 0, [notification(-2, { outcome: "muted" })], false).reason, /muted/i);
});

test("quiet and new users get a single segment-specific send", () => {
  const quiet = persona({ sessions: [activity(-16)] });
  const fresh = persona({ joinedDay: -2, sessions: [activity(-2, 1200, { kind: "onboarding" })] });
  for (const [subject, expected] of [[quiet, "quiet_welcome"], [fresh, "new_first_step"]]) {
    const first = decide(subject);
    assert.equal(first.template_id, expected);
    assert.equal(decide(subject, 2, [notification(0, { template_id: expected })]).send, false);
  }
});

test("a daily user gets only an occasional optional prompt", () => {
  const daily = persona({ sessions: Array.from({ length: 10 }, (_, index) => activity(index - 7)) });
  const first = decide(daily);
  assert.equal(first.template_id, "daily_pause");
  assert.equal(decide(daily, 3, [notification(0, { template_id: first.template_id })]).send, false);
});

test("all decisions carry the same required output fields", () => {
  for (const decision of [decide(), decide(persona({ sessions: [] }))]) {
    assert.equal(typeof decision.send, "boolean");
    assert.equal(typeof decision.reason, "string");
    assert.ok(Object.hasOwn(decision, "template_id") && Object.hasOwn(decision, "send_time"));
  }
});

test("the full demo compares delivery for the same six timelines without changing their visits", () => {
  const guarded = simulator.simulate(true);
  const comparison = simulator.simulate(false);
  assert.equal(guarded.runs.length, 6);
  for (const [index, run] of guarded.runs.entries()) {
    assert.equal(run.timeline.length, 30);
    assert.deepEqual(run.timeline.map(row => row.sessions), comparison.runs[index].timeline.map(row => row.sessions));
    for (const [sendIndex, send] of run.history.entries()) {
      assert.ok(run.history.filter(item => item.at <= send.at && item.at > send.at - 7 * DAY).length <= 3);
      if (sendIndex > 0) assert.notEqual(send.template_id, run.history[sendIndex - 1].template_id);
    }
  }
  assert.ok(comparison.metrics.perWeek > guarded.metrics.perWeek);
  assert.ok(comparison.metrics.muted > guarded.metrics.muted);
  assert.equal(guarded.metrics.sent, guarded.runs.reduce((total, run) => total + run.history.length, 0));
});
