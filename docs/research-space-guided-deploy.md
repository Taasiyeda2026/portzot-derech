# Guided research questions – deployment prerequisite

The student UI now stores stable option IDs in `*_choices` strings and short free-text answers in `*_detail` strings. Existing answer keys remain readable for the proposal, progress and poster integrations. Unedited legacy values are retained and can be edited as free text. No change is needed to group codes or roster storage.

**Before merging/deploying this frontend, the shared production Supabase RPC must support the new keys.** Apply the reviewed `docs/research-space-deploy.sql` from the research-space change only after verifying its contents against the current live function and backing up the current function definitions. Do not replace a newer live RPC with an older definition. Confirm that the validator accepts the new string keys, that the save path preserves existing keys and validates the same group session and optimistic version, and that other program actions are unchanged. Test with a disposable group or a rollback-only database transaction, never by editing a real group's answers.

The previous production RPC may reject the new keys with `invalid`; a successful frontend CI run alone does not establish production compatibility. No database update is performed by this PR.
