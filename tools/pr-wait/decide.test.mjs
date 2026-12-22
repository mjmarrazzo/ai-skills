import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, checks } from './decide.mjs';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const opts = { since: '2026-12-16T10:00:00Z', seenFail: null, settleMs: 10 * 60e3, now: NOW };

const review = (login, state, at = '2026-12-16T09:30:00Z', type = 'User') =>
  ({ state, author: { login, __typename: type }, submittedAt: at });

function pr(over = {}) {
  const { runs = [{ __typename: 'CheckRun', name: 'ci', status: 'COMPLETED', conclusion: 'SUCCESS' }], ...rest } = over;
  return {
    state: 'OPEN', isDraft: false, mergeable: 'MERGEABLE', reviewDecision: 'APPROVED',
    reviewThreads: { nodes: [] }, reviews: { nodes: [review('lee', 'APPROVED')] }, comments: { nodes: [] },
    timelineItems: { nodes: [] },
    commits: { nodes: [{ commit: { oid: 'abc', committedDate: '2026-12-16T09:00:00Z', statusCheckRollup: { contexts: { nodes: runs } } } }] },
    ...rest,
  };
}

test('approved, green and settled is ready', () => {
  assert.equal(decide(pr(), 'me', opts).event, 'ready');
});

test('a merged or closed PR ends the wait', () => {
  assert.equal(decide(pr({ state: 'MERGED' }), 'me', opts).event, 'closed');
});

test('new review by someone else is activity; my own and old ones are not', () => {
  const reviews = { nodes: [
    review('lee', 'APPROVED'),
    { state: 'COMMENTED', author: { login: 'me' }, submittedAt: '2026-12-16T11:00:00Z' },
    { state: 'COMMENTED', author: { login: 'bot' }, submittedAt: '2026-12-16T09:30:00Z' },
  ] };
  assert.equal(decide(pr({ reviews }), 'me', opts).event, 'ready');
  reviews.nodes.push({ state: 'CHANGES_REQUESTED', author: { login: 'dana' }, submittedAt: '2026-12-16T11:30:00Z' });
  const e = decide(pr({ reviews }), 'me', opts);
  assert.equal(e.event, 'activity');
  assert.deepEqual(e.items.map((i) => i.author), ['dana']);
});

test('pending checks keep waiting', () => {
  assert.equal(decide(pr({ runs: [{ __typename: 'CheckRun', name: 'ci', status: 'IN_PROGRESS' }] }), 'me', opts), null);
});

test('a failure fires once per head sha', () => {
  const runs = [{ __typename: 'CheckRun', name: 'ci', status: 'COMPLETED', conclusion: 'FAILURE' }];
  assert.equal(decide(pr({ runs }), 'me', opts).event, 'checks-failed');
  assert.equal(decide(pr({ runs }), 'me', { ...opts, seenFail: 'old' }).event, 'checks-failed');
});

test('a failure the user already saw does not block ready or draft-green, and stays in the event', () => {
  const runs = [{ __typename: 'CheckRun', name: 'ci', status: 'COMPLETED', conclusion: 'FAILURE' }];
  const seen = { ...opts, seenFail: 'abc' };
  assert.equal(decide(pr({ runs }), 'me', seen).event, 'ready');
  assert.deepEqual(decide(pr({ runs }), 'me', seen).checks.fail, ['ci']);
  assert.equal(decide(pr({ runs, isDraft: true }), 'me', seen).event, 'draft-green');
});

test('open threads do not block ready; the event counts them', () => {
  const e = decide(pr({ reviewThreads: { nodes: [{ isResolved: false }] } }), 'me', opts);
  assert.equal(e.event, 'ready');
  assert.equal(e.unresolved, 1);
});

test('a person must approve, also when the repo requires no review', () => {
  const event = (reviewDecision, ...nodes) => decide(pr({ reviewDecision, reviews: { nodes } }), 'me', opts)?.event ?? null;
  assert.equal(event(null, review('lee', 'APPROVED')), 'ready');
  assert.equal(event(null), null);
  assert.equal(event('APPROVED', review('bot', 'APPROVED', undefined, 'Bot')), null);
  assert.equal(event(null, review('lee', 'APPROVED'), review('dana', 'CHANGES_REQUESTED')), null);
  assert.equal(event(null, review('lee', 'CHANGES_REQUESTED', '2026-12-16T09:10:00Z'), review('lee', 'APPROVED')), 'ready');
  assert.equal(event(null, review('lee', 'APPROVED', '2026-12-16T09:10:00Z'), review('lee', 'COMMENTED')), 'ready');
});

test('without the approval rule, ready needs no approval, still waits for CI, and names who asked for changes', () => {
  const solo = { ...opts, noApproval: true };
  const reviews = { nodes: [review('dana', 'CHANGES_REQUESTED')] };
  const runs = [{ __typename: 'CheckRun', name: 'ci', status: 'IN_PROGRESS' }];
  assert.equal(decide(pr({ reviewDecision: null, reviews: { nodes: [] } }), 'me', solo).event, 'ready');
  assert.deepEqual(decide(pr({ reviewDecision: null, reviews }), 'me', solo).changesRequested, ['dana']);
  assert.equal(decide(pr({ runs }), 'me', solo), null);
  assert.equal(decide(pr({ isDraft: true }), 'me', solo).event, 'draft-green');
});

test('conflict is reported before checks', () => {
  assert.equal(decide(pr({ mergeable: 'CONFLICTING' }), 'me', opts).event, 'conflict');
});

test('not ready while draft, unapproved, or inside the settle window', () => {
  assert.equal(decide(pr({ reviewDecision: 'REVIEW_REQUIRED' }), 'me', opts), null);
  assert.equal(decide(pr({ timelineItems: { nodes: [{ createdAt: '2026-12-16T11:55:00Z' }] } }), 'me', opts), null);
});

test('status contexts and check runs share one tally', () => {
  const c = checks([
    { __typename: 'StatusContext', context: 'legacy', state: 'PENDING' },
    { __typename: 'StatusContext', context: 'ok', state: 'SUCCESS' },
    { __typename: 'CheckRun', name: 'x', status: 'COMPLETED', conclusion: 'TIMED_OUT' },
  ]);
  assert.deepEqual(c, { pass: ['ok'], fail: ['x'], pending: ['legacy'] });
});

test('a green draft asks to be marked ready; a pending one keeps waiting', () => {
  assert.equal(decide(pr({ isDraft: true }), 'me', opts).event, 'draft-green');
  assert.equal(decide(pr({ isDraft: true, runs: [{ __typename: 'CheckRun', name: 'ci', status: 'QUEUED' }] }), 'me', opts), null);
});

test('a green draft waits out the settle window from when the PR opened', () => {
  assert.equal(decide(pr({ isDraft: true, createdAt: '2026-12-16T11:55:00Z' }), 'me', opts), null);
  assert.equal(decide(pr({ isDraft: true, createdAt: '2026-12-16T11:45:00Z' }), 'me', opts).event, 'draft-green');
});

test('draft comments wait for CI, then come before draft-green; a ready PR reports them at once', () => {
  const comments = { nodes: [{ author: { login: 'bot' }, createdAt: '2026-12-16T11:30:00Z' }] };
  const runs = [{ __typename: 'CheckRun', name: 'ci', status: 'IN_PROGRESS' }];
  assert.equal(decide(pr({ isDraft: true, comments, runs }), 'me', opts), null);
  assert.equal(decide(pr({ isDraft: true, comments }), 'me', opts).event, 'activity');
  assert.equal(decide(pr({ comments, runs }), 'me', opts).event, 'activity');
});

test('a draft holds comments until the settle window ends, and reports failed checks first', () => {
  const comments = { nodes: [{ author: { login: 'bot' }, createdAt: '2026-12-16T11:56:00Z' }] };
  const runs = [{ __typename: 'CheckRun', name: 'ci', status: 'COMPLETED', conclusion: 'FAILURE' }];
  assert.equal(decide(pr({ isDraft: true, createdAt: '2026-12-16T11:55:00Z', comments }), 'me', opts), null);
  assert.equal(decide(pr({ isDraft: true, comments, runs }), 'me', opts).event, 'checks-failed');
});

test('with no since, comments posted before the wait started still count', () => {
  const comments = { nodes: [{ author: { login: 'bot' }, createdAt: '2026-12-16T09:30:00Z' }] };
  assert.equal(decide(pr({ isDraft: true, comments }), 'me', { ...opts, since: undefined }).event, 'activity');
});
