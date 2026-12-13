// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

// Foundry macro (type: Script). Run it as a GM.
// Imports spells from a JSON file into the world compendium "Spells" (created if missing).
// Spells are matched on their identifier, so re-running with the same file updates them
// instead of creating duplicates, and new files simply add to what is already there.
//
// Each entry in the JSON file looks like:
// { "name", "identifier", "group", "cost": { "type", "value" },
//   "attunements": [...], "description": "<p>...</p>",
//   "advanceList": [{ "name", "entanglement", "cost", "attunements", "description", "owned" }] }

const PACK_NAME = "spells";
const PACK_ID = `world.${PACK_NAME}`;

const file = await foundry.applications.api.DialogV2.prompt({
	window: { title: "Import Spells" },
	content: `<p>Choose a spells .json file to import.</p><input type="file" name="file" accept=".json" />`,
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

let pack = game.packs.get(PACK_ID);
if (!pack) {
	const CompendiumCollection =
		foundry.documents?.collections?.CompendiumCollection ?? globalThis.CompendiumCollection;
	pack = await CompendiumCollection.createCompendium({
		type: "Item",
		label: "Spells",
		name: PACK_NAME,
		packageType: "world",
	});
}

const index = await pack.getIndex({ fields: ["system.identifier"] });
const toCreate = [];
const toUpdate = [];
for (const entry of entries) {
	const { name, identifier, group, cost, attunements, description, advanceList } = entry;
	const data = {
		name,
		type: "spell",
		system: {
			identifier,
			group,
			cost: { type: cost?.type ?? "bleed", value: cost?.value ?? 0 },
			attunements: attunements ?? [],
			description: description ?? "",
			advanceList: advanceList ?? [],
		},
	};
	const existing = index.find((e) => e.system?.identifier === identifier);
	if (existing) toUpdate.push({ _id: existing._id, ...data });
	else toCreate.push(data);
}

if (toCreate.length) await Item.createDocuments(toCreate, { pack: PACK_ID });
if (toUpdate.length) await Item.updateDocuments(toUpdate, { pack: PACK_ID });
ui.notifications.info(
	`Spells import finished: ${toCreate.length} added, ${toUpdate.length} updated.`,
);
