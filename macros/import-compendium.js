// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

// Foundry macro (type: Script). Run it as a GM.
// Imports items (paths, roles, motifs, edges, torments) from a JSON file into a world compendium,
// creating the compendium and its folders if they are missing. Items are matched on their type and
// identifier, so re-running with the same file updates them instead of creating duplicates.
// Use it once per file: paths, edges and torments each go into their own compendium.
//
// The JSON file looks like:
// { "pack": { "name": "paths", "label": "Paths" },
//   "items": [{ "type", "name", "folder": ["Families", "Dead"], "identifier", "description", ... }] }

const file = await foundry.applications.api.DialogV2.prompt({
	window: { title: "Import Compendium Items" },
	content: `<p>Choose a .json file to import (paths, edges or torments).</p><input type="file" name="file" accept=".json" />`,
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
const { pack: packInfo, items } = data;
if (!packInfo?.name || !Array.isArray(items)) {
	return ui.notifications.error("That file does not look like a compendium import.");
}

const packId = `world.${packInfo.name}`;
let pack = game.packs.get(packId);
if (!pack) {
	const CompendiumCollection =
		foundry.documents?.collections?.CompendiumCollection ?? globalThis.CompendiumCollection;
	pack = await CompendiumCollection.createCompendium({
		type: "Item",
		label: packInfo.label ?? packInfo.name,
		name: packInfo.name,
		packageType: "world",
	});
}
const options = { pack: pack.collection };

// Folders, created as needed along each item's folder path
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
				options,
			);
			folderCache.set(key, folder);
		}
		parent = folderCache.get(key);
	}
	return parent;
}

const OBSERVER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER;
function systemData(entry) {
	if (entry.system) return entry.system;
	const base = { identifier: entry.identifier, description: entry.description ?? "" };
	switch (entry.type) {
		case "lineage":
		case "family":
		case "role":
			return {
				...base,
				skills: entry.skills ?? [],
				attributes: { major: entry.major ?? {}, minor: entry.minor ?? {} },
				inheritance: entry.inheritance ?? "",
				damnation: entry.damnation ?? "",
				majorDamnation: entry.majorDamnation ?? "",
				shifts: entry.shifts ?? [],
				damnationPicks: entry.damnationPicks ?? 0,
				// Only lineages have an ability
				...(entry.type === "lineage" && entry.ability ? { ability: entry.ability } : {}),
			};
		case "edge":
			return {
				...base,
				dots: { type: entry.costType, value: entry.min, min: entry.min, max: entry.max },
			};
		case "torment":
			return { ...base, type: entry.tormentType, lineage: entry.lineage ?? "" };
		case "motif":
			return { ...base, family: entry.family };
		default:
			return base;
	}
}

const index = await pack.getIndex({ fields: ["system.identifier"] });
const toCreate = [];
const toUpdate = [];
for (const entry of items) {
	const folder = await folderFor(entry.folder);
	const doc = {
		name: entry.name,
		type: entry.type,
		folder: folder?.id ?? null,
		ownership: { default: OBSERVER },
		system: systemData(entry),
	};
	const existing = index.find(
		(i) => i.type === entry.type && i.system?.identifier === entry.identifier,
	);
	if (existing) toUpdate.push({ _id: existing._id, ...doc });
	else toCreate.push(doc);
}

if (toCreate.length) await Item.createDocuments(toCreate, options);
if (toUpdate.length) await Item.updateDocuments(toUpdate, options);
ui.notifications.info(
	`${packInfo.label ?? packInfo.name}: ${toCreate.length} added, ${toUpdate.length} updated.`,
);
