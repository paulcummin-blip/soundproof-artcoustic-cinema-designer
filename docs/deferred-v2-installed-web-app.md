# Deferred to V2.0: installed web app validation and reinstatement

**Status:** Install Sound Proof is withdrawn. It is not offered in the sidebar and no installation prompt is mounted. The install dialog and prompt hook remain in `src/components/install/` unreferenced, so they can be reinstated.

**Why:** A Safari Web App installation was observed with about 60 GB of storage growth in its `sqlite3-wal` file. The cause is not confirmed.

**What changed (local storage only):**
- The designer recovery copy and the Design Review handoff cache skip a write when the stored content is already identical.
- The handoff cache is limited to the 12 most recently published entries. The active design's entry and any version holding a browser recovery copy are never retired, and recovery copies are never touched.
- Nothing in existing browsers or installed web apps is cleared or uninstalled.

**Not claimed:** the Safari WAL growth is NOT confirmed resolved. These changes reduce unnecessary writes; they have not been tested in an installed Safari Web App.

**V2.0 requirement before reinstating installation:**
1. Install on Safari (macOS and iOS) and run a long designer session with autosave, ADI runs, report generation and project switching.
2. Measure the `sqlite3-wal` size and total origin storage at start, hourly and at the end.
3. Confirm storage stays bounded and returns to a stable level; identify the writer if it does not.
4. Only then reinstate the Install Sound Proof entry.

The web manifest (`display: standalone`) is unchanged, so a user can still add the site to the Dock or Home Screen from the browser itself. This was left alone deliberately and should be reviewed with the validation above.
