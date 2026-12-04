import { Repo, Sha } from './types.js';
export function consumerWorkflow(repository: string, ref: string) {
  Repo.parse(repository); Sha.parse(ref);
  return `# Install on the target repository's default branch.
name: ToFaRev
on:
  issue_comment:
    types: [created]
permissions:
  contents: read
  actions: read
jobs:
  review:
    if: >-
      github.event.issue.pull_request &&
      github.event.comment.user.type == 'User' &&
      contains(fromJSON('["hellt","flosch62","FloSch62","kaelemc"]'), github.event.comment.user.login) &&
      (contains(github.event.comment.body, '@tofarev') || contains(github.event.comment.body, '/tofarev'))
    uses: ${repository}/.github/workflows/review.yml@${ref}
    with:
      bot_repository: ${repository}
      bot_ref: ${ref}
      trusted_config: '{"shareSessions":true,"botUserId":\${{ vars.TOFAREV_BOT_USER_ID }}}'
    secrets:
      TOFAREV_API_KEY: \${{ secrets.TOFAREV_API_KEY }}
      TOFAREV_PAGES_DEPLOY_KEY: \${{ secrets.TOFAREV_PAGES_DEPLOY_KEY }}
      TOFAREV_BOT_TOKEN: \${{ secrets.TOFAREV_BOT_TOKEN }}
`;
}
