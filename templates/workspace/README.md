# Private workspace template
Generate the actual template locally without private data using:
`node studio.cjs workspace init <new-empty-directory>`
The runtime template is canonical in src/v9/workspace.cjs. It creates a bare main with README, AGENTS, MEMORY, profile, templates, workspace.json and index placeholders; new sessions create isolated branches with their own SESSION, context, tasks, memory/records/resources/progress tree.
No private chat, credentials, or real project names are embedded here; do not commit the generated private workspace to this public extension repository.
