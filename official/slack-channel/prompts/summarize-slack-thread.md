# Summarize Slack Thread & Action Items

Read the target Slack channel or thread and turn the discussion into actionable engineering notes:

1. If no `channelId` was provided, call `plugin__slack-channel__list_channels` to find the matching channel.
2. Call `plugin__slack-channel__read_channel_history` with `channelId` (and `threadTs` when targeting a specific thread).
3. Produce a concise summary covering:
   - Core topic & context
   - Key technical decisions made
   - Open questions / blockers
   - Action items with owners (referencing Slack user IDs or names mentioned in the thread)
4. Cross-check any mentioned files, branches, or services against the active workspace and suggest concrete next steps.
