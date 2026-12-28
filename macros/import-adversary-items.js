// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

// Foundry macro (type: Script). Run it as a GM.
// Imports adversary qualities, dread powers and templates from a JSON file as world Items,
// grouped in "Adversary Qualities", "Adversary Dread Powers" and "Adversary Templates" folders.
// On an adversary sheet, the list button next to each section adds copies of them.
// Items are matched on their identifier, so re-running updates them instead of duplicating them.
//
// The JSON file has three lists, "qualities", "dreadPowers" and "templates".

const file = await foundry.applications.api.DialogV2.prompt({
	window: { title: "Import Adversary Items" },
	content: `<p>Choose the adversary items .json file to import.</p><input type="file" name="file" accept=".json" />`,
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

const folderFor = async (name) => {
	let folder = game.folders.find((f) => f.type === "Item" && f.name === name);
	folder ??= await Folder.create({ name, type: "Item" });
	return folder;
};

const groups = [
	{ list: data.qualities ?? [], type: "quality", folder: "Adversary Qualities" },
	{ list: data.dreadPowers ?? [], type: "dreadPower", folder: "Adversary Dread Powers" },
	{ list: data.templates ?? [], type: "template", folder: "Adversary Templates" },
];

const toCreate = [];
const toUpdate = [];
for (const { list, type, folder: folderName } of groups) {
	if (!list.length) continue;
	const folder = await folderFor(folderName);
	for (const entry of list) {
		let system = { identifier: entry.id, description: entry.description ?? "" };
		if (type === "dreadPower") {
			system.type = { value: entry.type, custom: entry.customType ?? "" };
			system.injuries = entry.injuries ?? "";
		} else if (type === "template") {
			system = {
				...system,
				pools: entry.pools,
				defense: entry.defense,
				integrity: entry.integrity,
				injuries: entry.injuries,
				armor: entry.armor,
				initiative: entry.initiative,
				complication: entry.complication,
			};
		}
		const doc = {
			name: entry.name,
			type,
			folder: folder.id,
			ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
			system,
		};
		const existing = game.items.find((i) => i.type === type && i.system.identifier === entry.id);
		if (existing) toUpdate.push({ _id: existing.id, ...doc });
		else toCreate.push(doc);
	}
}

if (toCreate.length) await Item.createDocuments(toCreate);
if (toUpdate.length) await Item.updateDocuments(toUpdate);
ui.notifications.info(`Adversary items import finished: ${toCreate.length} added, ${toUpdate.length} updated.`);
