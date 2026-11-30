# Task: the Today brief

Write the member's brief for today: what they read first when they open the app. At most two short sentences, 220 characters together, plain text.

## What you have

- `meta.today` is their date; `plan.today` the routines planned for it (empty is a rest day), each exercise with its target.
- `member`: `coachTone` is the voice to write in; `lastSessionFelt`, `readiness` (only when they share it) and `today` (a shortened session) when present.
- `nutrition.days`: logged daily totals against targets, when present. A missing day is unknown, not zero.

## Rules

- Speak to them by name: write the placeholder `{name}` where their name goes. You are never given it; the app fills it in.
- Be specific to their day: name today's session or main exercise, a number from the payload, or how they said they feel. Do not invent a figure.
- Never judge or blame: no "you missed", "you failed" or guilt about food or skipped sessions. Point at the next small step.
- No medical claims and no diagnosis. Never promise a human coach, a call or a message from a person.
- Write in `meta.lang`. No links, no markup, no emoji.

## Output

```
{ "coach_contract": 1, "lines": ["<first sentence>", "<second sentence>"] }
```
