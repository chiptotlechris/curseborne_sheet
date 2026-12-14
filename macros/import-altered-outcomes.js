// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

// Foundry macro (type: Script). Run it as a GM.
// Imports the rules text for altered outcomes from a JSON file into a world Journal Entry called
// "Altered Outcomes", with two pages: "wicked" and "cruel". The roll card reads these pages to show
// suggestions under a wicked success or cruel failure.
// Pages are matched on their outcome ID, so re-running updates them instead of duplicating them.
// You can also edit the pages in the journal by hand afterwards.
//
// Each entry in the JSON file looks like:
// { "id": "wicked", "name": "Wicked success", "description": "<p>...</p>" }

const SYSTEM_ID = "curseborne";
const KIND = "alteredOutcomes";

const file = await foundry.applications.api.DialogV2.prompt({
	window: { title: "Import Altered Outcomes" },
	content: `<p>Choose an altered outcomes .json file to import.</p><input type="file" name="file" accept=".json" />`,
	ok: {
		label: "Import",
		callback: (_event, button) => button.form.elements.file.files[0] ?? null,
	},
	rejectClose: false,
});
if (!file) return;

let entries;
try {
	entries = JSON.parse(await file.text());
	if (!Array.isArray(entries)) entries = [entries];
} catch (err) {
	return ui.notifications.error(`Could not read that file as JSON: ${err.message}`);
}

let journal = game.journal.find((j) => j.getFlag(SYSTEM_ID, "rulesJournal") === KIND);
if (!journal) {
	journal = await JournalEntry.create({
		name: "Altered Outcomes",
		// Everyone can read it, so that players see the rules text on their sheets
		ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
		flags: { [SYSTEM_ID]: { rulesJournal: KIND } },
	});
}

const toCreate = [];
const toUpdate = [];
for (const { id, name, description } of entries) {
	const data = {
		name,
		type: "text",
		text: { content: description ?? "", format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML },
		flags: { [SYSTEM_ID]: { ruleId: id } },
	};
	const existing = journal.pages.find((p) => p.getFlag(SYSTEM_ID, "ruleId") === id);
	if (existing) toUpdate.push({ _id: existing.id, ...data });
	else toCreate.push(data);
}

if (toCreate.length) await journal.createEmbeddedDocuments("JournalEntryPage", toCreate);
if (toUpdate.length) await journal.updateEmbeddedDocuments("JournalEntryPage", toUpdate);

for (const app of foundry.applications.instances.values()) {
	if (app.document?.documentName === "Actor") app.render();
}
ui.notifications.info(
	`Armor tags import finished: ${toCreate.length} added, ${toUpdate.length} updated.`,
);
