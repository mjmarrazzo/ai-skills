# gh commands for review threads

Loaded at steps 4 and 15. REST does not expose thread resolution, so threads use GraphQL.

## List review threads

Save this query to a file in the scratch directory, for example `list-threads.graphql`:

```graphql
query ListReviewThreads($owner: String!, $name: String!, $num: Int!, $threadCursor: String, $commentCursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $num) {
      reviewThreads(first: 100, after: $threadCursor) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id
          isResolved
          isOutdated
          path
          line
          originalLine
          comments(first: 50, after: $commentCursor) {
            pageInfo { hasNextPage endCursor }
            nodes {
              id
              databaseId
              author { login __typename }
              body
              path
              originalLine
              diffHunk
              url
              outdated
            }
          }
        }
      }
    }
  }
}
```

Run it:

```bash
gh api graphql -f query="$(cat list-threads.graphql)" \
  -F owner="$OWNER" -F name="$REPO" -F num=$PR_NUMBER
```

## Pagination

1. `reviewThreads.pageInfo.hasNextPage` is true: run again with `-F threadCursor="<endCursor>"`. Append the nodes. Repeat until false.
2. A thread's `comments.pageInfo.hasNextPage` is true: run again with `-F commentCursor="<endCursor>"`, or fetch that thread with `node(id:)`. Repeat until false.

The list is complete only when both levels are done.

## Fields

- Thread `id`: the GraphQL node id. `resolveReviewThread` needs it.
- Comment `databaseId`: the REST integer id. The reply endpoint needs it. It equals `id` from the REST `/pulls/{num}/comments` list.
- `isOutdated` on the thread or `outdated` on the comment: the anchor line moved. Treat it as stale.

## Reply on an inline thread

```bash
gh api "repos/$OWNER/$REPO/pulls/$PR_NUMBER/comments/$COMMENT_DATABASE_ID/replies" \
  -f body="Fixed in $SHORT_SHA. <what changed>."
```

## Post a conversation comment

Conversation comments have no thread and cannot be resolved. The `@login` mention links the reply.

```bash
gh api "repos/$OWNER/$REPO/issues/$PR_NUMBER/comments" \
  -f body="Re: @$ORIG_AUTHOR: fixed in $SHORT_SHA. <what changed>."
```

## Resolve a thread

```bash
gh api graphql \
  -f query='mutation($id:ID!){resolveReviewThread(input:{threadId:$id}){thread{isResolved}}}' \
  -F id="$THREAD_ID"
```

Success returns `isResolved: true`. On a non-zero exit, show stderr to the user and stop. Do not retry.
