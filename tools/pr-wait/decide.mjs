// Pure: turns one GraphQL snapshot of a PR into the next event for the land loop. No IO here.

const FAILED = ['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'ERROR'];

export const EXIT = { ready: 0, 'checks-failed': 10, activity: 11, conflict: 12, 'draft-green': 13, closed: 20, timeout: 30 };

export function checks(nodes) {
  const out = { pass: [], fail: [], pending: [] };
  for (const n of nodes) {
    const name = n.name ?? n.context;
    if (n.__typename === 'StatusContext') {
      (n.state === 'SUCCESS' ? out.pass : FAILED.includes(n.state) ? out.fail : out.pending).push(name);
    } else if (n.status !== 'COMPLETED') out.pending.push(name);
    else (FAILED.includes(n.conclusion) ? out.fail : out.pass).push(name);
  }
  return out;
}

// Reviews and conversation comments by anyone but the viewer, newer than `since`.
export function newActivity(pr, viewer, since) {
  const items = [
    ...pr.reviews.nodes.map((r) => ({ kind: 'review', state: r.state, author: r.author?.login, at: r.submittedAt, url: r.url })),
    ...pr.comments.nodes.map((c) => ({ kind: 'comment', author: c.author?.login, at: c.createdAt, url: c.url })),
  ];
  return items.filter((i) => i.author !== viewer && i.at && (!since || i.at > since)).sort((a, b) => a.at.localeCompare(b.at));
}

export function summarize(pr) {
  const head = pr.commits.nodes[0]?.commit;
  return {
    state: pr.state,
    draft: pr.isDraft,
    head: head?.oid,
    mergeable: pr.mergeable,
    decision: pr.reviewDecision,
    unresolved: pr.reviewThreads.nodes.filter((t) => !t.isResolved).length,
    checks: checks(head?.statusCheckRollup?.contexts.nodes ?? []),
    // Bots review after a push or after "ready", so quiet time counts from the later of the two.
    settledFrom: [head?.committedDate, pr.timelineItems.nodes[0]?.createdAt].filter(Boolean).sort().at(-1),
  };
}

// opts: { since, seenFail, settleMs, now }. Returns the event to act on, or null to keep waiting.
export function decide(pr, viewer, opts) {
  const s = summarize(pr);
  const base = { ...s, now: new Date(opts.now).toISOString() };
  if (s.state !== 'OPEN') return { event: 'closed', ...base };
  const activity = newActivity(pr, viewer, opts.since);
  if (activity.length) return { event: 'activity', items: activity, ...base };
  if (s.mergeable === 'CONFLICTING') return { event: 'conflict', ...base };
  if (s.checks.pending.length) return null;
  if (s.checks.fail.length) return s.head === opts.seenFail ? null : { event: 'checks-failed', ...base };
  if (s.draft) return { event: 'draft-green', ...base };
  const settled = !s.settledFrom || opts.now - Date.parse(s.settledFrom) >= opts.settleMs;
  if (s.decision === 'APPROVED' && s.unresolved === 0 && settled) return { event: 'ready', ...base };
  return null;
}
