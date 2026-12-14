// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

// Foundry macro (type: Script). Run it as a GM.
// Imports the rules text for weapon and tool tags from a JSON file into the world Journal Entries
// "Weapon Tags" and "Tool Tags", with one page per tag. Items read these pages to offer tags in the
// "add tag" picker, to accept tags dragged from the journal, and to build the chat card for each tag.
// Pages are matched on their tag ID, so re-running updates them instead of duplicating them.
// You can also edit the pages in the journal by hand afterwards.
//
// The JSON file looks like:
// { "weaponTags": [{ "id": "brutal", "name": "Brutal", "description": "<p>...</p>" }], "toolTags": [...] }

const SYSTEM_ID = "curseborne";
const JOURNALS = { weaponTags: "Weapon Tags", toolTags: "Tool Tags" };

const file = await foundry.applications.api.DialogV2.prompt({
	window: { title: "Import Equipment Tags" },
	content: `<p>Choose an equipment tags .json file to import.</p><input type="file" name="file" accept=".json" />`,
	ok: {
		label: "Import",
		callback: (_event, button) => button.form.elements.file.files[0] ?? null,
	},
	rejectClose: false,
});
if (!file) return;

let data;
try {
	data = JSON.parse(await file.text());
} catch (err) {
	return ui.notifications.error(`Could not read that file as JSON: ${err.message}`);
}

let added = 0;
let updated = 0;
for (const [kind, name] of Object.entries(JOURNALS)) {
	const entries = data[kind];
	if (!Array.isArray(entries)) continue;

	let journal = game.journal.find((j) => j.getFlag(SYSTEM_ID, "rulesJournal") === kind);
	if (!journal) {
		journal = await JournalEntry.create({
			name,
			// Everyone can read it, so that players see the rules text on their sheets
			ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
			flags: { [SYSTEM_ID]: { rulesJournal: kind } },
		});
	}

	const toCreate = [];
	const toUpdate = [];
	for (const { id, name: tagName, description } of entries) {
		const pageData = {
			name: tagName,
			type: "text",
			text: { content: description ?? "", format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML },
			flags: { [SYSTEM_ID]: { ruleId: id } },
		};
		const existing = journal.pages.find((p) => p.getFlag(SYSTEM_ID, "ruleId") === id);
		if (existing) toUpdate.push({ _id: existing.id, ...pageData });
		else toCreate.push(pageData);
	}
	if (toCreate.length) await journal.createEmbeddedDocuments("JournalEntryPage", toCreate);
	if (toUpdate.length) await journal.updateEmbeddedDocuments("JournalEntryPage", toUpdate);
	added += toCreate.length;
	updated += toUpdate.length;
}

for (const app of foundry.applications.instances.values()) {
	if (app.document?.documentName === "Actor" || app.document?.documentName === "Item") app.render();
}
ui.notifications.info(`Equipment tags import finished: ${added} added, ${updated} updated.`);
