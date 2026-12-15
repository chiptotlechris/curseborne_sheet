// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

// Foundry macro (type: Script). Run it as a GM.
// Imports spells from a JSON file into the world compendium "Spells" (created if missing).
// Spells are matched on their identifier, so re-running with the same file updates them
// instead of creating duplicates, and new files simply add to what is already there.
//
// Spells are filed in folders by practice, then sub-practice, from each entry's "folder" list,
// e.g. ["Haunting", "Emotional Manipulation"]. Re-running moves existing spells into their folders.
//
// Each entry in the JSON file looks like:
// { "name", "identifier", "group", "folder": [practice, sub-practice], "cost": { "type", "value" },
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

// Folders, created as needed along each spell's folder path
const folderCache = new Map();
async function folderFor(path) {
	if (!path?.length) return null;
	let parent = null;
	let key = "";
	for (const name of path) {
		key += `/${name}`;
		if (!folderCache.has(key)) {
			let folder = pack.folders.find(
				(f) => f.name === name && (f.folder?.id ?? null) === (parent?.id ?? null),
			);
			folder ??= await Folder.create(
				{ name, type: "Item", folder: parent?.id ?? null },
				{ pack: PACK_ID },
			);
			folderCache.set(key, folder);
		}
		parent = folderCache.get(key);
	}
	return parent;
}

const index = await pack.getIndex({ fields: ["system.identifier"] });
const toCreate = [];
const toUpdate = [];
for (const entry of entries) {
	const { name, identifier, group, cost, attunements, description, advanceList } = entry;
	const folder = await folderFor(entry.folder);
	const data = {
		name,
		type: "spell",
		folder: folder?.id ?? null,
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
