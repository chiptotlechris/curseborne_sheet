// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

// Foundry macro (type: Script). Run it as a GM.
// Imports tricks from a JSON file as world Items of the type "trick", grouped in a "Tricks" folder.
// The trick picker in chat shows them, with the groups that suit the roll listed first.
// Tricks are matched on their identifier, so re-running updates them instead of duplicating them.
// You can also edit the items by hand afterwards.
//
// Each entry in the JSON file looks like:
// { "id": "dodge", "name": "Dodge", "type": "defense", "costType": "variable", "min": 1, "max": 3,
//   "description": "<p>...</p>" }

const file = await foundry.applications.api.DialogV2.prompt({
	window: { title: "Import Tricks" },
	content: `<p>Choose a tricks .json file to import.</p><input type="file" name="file" accept=".json" />`,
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

let folder = game.folders.find((f) => f.type === "Item" && f.name === "Tricks");
folder ??= await Folder.create({ name: "Tricks", type: "Item" });

const toCreate = [];
const toUpdate = [];
for (const entry of entries) {
	const data = {
		name: entry.name,
		type: "trick",
		folder: folder.id,
		// Everyone can read tricks, so that players can buy them
		ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
		system: {
			identifier: entry.id,
			type: entry.type,
			description: entry.description ?? "",
			cost: {
				type: entry.costType,
				value: entry.min,
				min: entry.min,
				max: entry.max,
			},
		},
	};
	const existing = game.items.find((i) => i.type === "trick" && i.system.identifier === entry.id);
	if (existing) toUpdate.push({ _id: existing.id, ...data });
	else toCreate.push(data);
}

if (toCreate.length) await Item.createDocuments(toCreate);
if (toUpdate.length) await Item.updateDocuments(toUpdate);
ui.notifications.info(`Tricks import finished: ${toCreate.length} added, ${toUpdate.length} updated.`);
