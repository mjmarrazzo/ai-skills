import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, checks } from './decide.mjs';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const opts = { since: '2026-12-16T10:00:00Z', seenFail: null, settleMs: 10 * 60e3, now: NOW };

function pr(over = {}) {
  const { runs = [{ __typename: 'CheckRun', name: 'ci', status: 'COMPLETED', conclusion: 'SUCCESS' }], ...rest } = over;
  return {
    state: 'OPEN', isDraft: false, mergeable: 'MERGEABLE', reviewDecision: 'APPROVED',
    reviewThreads: { nodes: [] }, reviews: { nodes: [] }, comments: { nodes: [] },
    timelineItems: { nodes: [] },
    commits: { nodes: [{ commit: { oid: 'abc', committedDate: '2026-12-16T09:00:00Z', statusCheckRollup: { contexts: { nodes: runs } } } }] },
    ...rest,
  };
}

test('approved, green, settled, no threads is ready', () => {
  assert.equal(decide(pr(), 'me', opts).event, 'ready');
});

test('a merged or closed PR ends the wait', () => {
  assert.equal(decide(pr({ state: 'MERGED' }), 'me', opts).event, 'closed');
});

test('new review by someone else is activity; my own and old ones are not', () => {
  const reviews = { nodes: [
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
  assert.equal(decide(pr({ runs }), 'me', { ...opts, seenFail: 'abc' }), null);
});

test('conflict is reported before checks', () => {
  assert.equal(decide(pr({ mergeable: 'CONFLICTING' }), 'me', opts).event, 'conflict');
});

test('not ready while draft, unapproved, threads open, or inside the settle window', () => {
  assert.equal(decide(pr({ reviewDecision: 'REVIEW_REQUIRED' }), 'me', opts), null);
  assert.equal(decide(pr({ reviewThreads: { nodes: [{ isResolved: false }] } }), 'me', opts), null);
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
