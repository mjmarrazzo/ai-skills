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

// Each person's latest verdict, as login -> APPROVED or CHANGES_REQUESTED. Bots and the viewer do not count.
export function verdictsByPerson(pr, viewer) {
  const verdicts = pr.reviews.nodes
    .filter((r) => r.author && r.author.__typename !== 'Bot' && r.author.login !== viewer)
    .filter((r) => r.state === 'APPROVED' || r.state === 'CHANGES_REQUESTED')
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  return new Map(verdicts.map((r) => [r.author.login, r.state]));
}

// GitHub leaves reviewDecision null in repos that require no review, so it cannot be the only signal.
export function personApproved(pr, viewer) {
  if (pr.reviewDecision && pr.reviewDecision !== 'APPROVED') return false;
  const latest = [...verdictsByPerson(pr, viewer).values()];
  return latest.includes('APPROVED') && !latest.includes('CHANGES_REQUESTED');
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
    // Bots review after the PR opens, a push, or "ready", so quiet time counts from the latest of them.
    settledFrom: [pr.createdAt, head?.committedDate, pr.timelineItems.nodes[0]?.createdAt].filter(Boolean).sort().at(-1),
  };
}

// opts: { since, seenFail, settleMs, now, noApproval }. Returns the event to act on, or null to keep waiting.
export function decide(pr, viewer, opts) {
  const s = summarize(pr);
  const base = { ...s, now: new Date(opts.now).toISOString() };
  if (s.state !== 'OPEN') return { event: 'closed', ...base };
  const items = newActivity(pr, viewer, opts.since);
  const activity = items.length ? { event: 'activity', items, ...base } : null;
  if (activity && !s.draft) return activity;
  if (s.mergeable === 'CONFLICTING') return { event: 'conflict', ...base };
  if (s.checks.pending.length) return null;
  // A failure the user already saw must not block the PR for good. The event still lists it in checks.fail.
  if (s.checks.fail.length && s.head !== opts.seenFail) return { event: 'checks-failed', ...base };
  const settled = !s.settledFrom || opts.now - Date.parse(s.settledFrom) >= opts.settleMs;
  if (!settled) return null;
  // No reviewer waits on a draft, so its comments come as one round, after CI and the quiet time.
  if (s.draft) return activity ?? { event: 'draft-green', ...base };
  if (!opts.noApproval && !personApproved(pr, viewer)) return null;
  const changesRequested = [...verdictsByPerson(pr, viewer)].filter(([, v]) => v === 'CHANGES_REQUESTED').map(([login]) => login);
  return { event: 'ready', changesRequested, ...base };
}
