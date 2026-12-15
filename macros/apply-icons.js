// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

// Foundry macro (type: Script). Run it as a GM.
// Attaches icons from a folder in your own assets to the items in the Paths and Spells compendiums
// (and, if you like, to the copies already on your characters).
//
// An icon matches an item when its file name, ignoring case, spaces, dashes and underscores, is the
// item's name: "Get of Lyka" matches "get-of-lyka.webp" or "Get_of_Lyka.png". Spells fall back to
// the icon of their sub-practice folder, then their practice folder (e.g. "Emotional Manipulation",
// "Haunting"). Nothing is changed for items that have no matching icon, and a report lists them.

const TYPES = ["lineage", "family", "role", "spell"];
const DEFAULTS = new Set(["", "icons/svg/item-bag.svg", "icons/svg/mystery-man.svg"]);

const settings = await foundry.applications.api.DialogV2.prompt({
	window: { title: "Apply icons" },
	content: `
		<div class="form-group"><label>Icon folder</label>
			<div class="form-fields"><input type="text" name="folder" placeholder="curseborne/icons" required></div></div>
		<div class="form-group"><label>Compendiums</label>
			<div class="form-fields"><select name="packs">
				<option value="both">Paths and Spells</option>
				<option value="paths">Paths only</option>
				<option value="spells">Spells only</option>
			</select></div></div>
		<div class="form-group"><label>Include sub-folders</label>
			<div class="form-fields"><input type="checkbox" name="deep" checked></div></div>
		<div class="form-group"><label>Replace existing icons</label>
			<div class="form-fields"><input type="checkbox" name="overwrite"></div>
			<p class="hint">Off: only items still on the default icon are changed.</p></div>
		<div class="form-group"><label>Also update characters</label>
			<div class="form-fields"><input type="checkbox" name="actors" checked></div>
			<p class="hint">Their lineage, family, role and spells, matched by name.</p></div>`,
	ok: {
		label: "Apply",
		callback: (_event, button) => {
			const f = button.form.elements;
			return {
				folder: f.folder.value.trim().replace(/^\/+|\/+$/g, ""),
				packs: f.packs.value,
				deep: f.deep.checked,
				overwrite: f.overwrite.checked,
				actors: f.actors.checked,
			};
		},
	},
	rejectClose: false,
});
if (!settings?.folder) return;

// Collect the icon files
const FilePicker = foundry.applications.apps.FilePicker.implementation;
const source =
	typeof ForgeVTT !== "undefined" && ForgeVTT.usingTheForge ? "forgevtt" : "data";
const IMAGE = /\.(webp|png|jpe?g|svg|gif|avif)$/i;
const icons = new Map();
async function scan(path) {
	let result;
	try {
		result = await FilePicker.browse(source, path);
	} catch (err) {
		return ui.notifications.error(`Could not open "${path}": ${err.message}`);
	}
	for (const file of result.files) {
		if (!IMAGE.test(file)) continue;
		const base = decodeURIComponent(file.split("/").pop()).replace(IMAGE, "");
		const key = base.toLowerCase().replace(/[^a-z0-9]/g, "");
		if (key && !icons.has(key)) icons.set(key, file);
	}
	if (settings.deep) for (const dir of result.dirs) await scan(dir);
}
await scan(settings.folder);
if (!icons.size) return ui.notifications.warn(`No icons found in "${settings.folder}".`);

const keyOf = (text) => String(text ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const unmatched = new Set();

// Work out the icon for an item from its name, then (for spells) its folder chain
function iconFor(name, folderNames = []) {
	for (const candidate of [name, ...folderNames]) {
		const hit = icons.get(keyOf(candidate));
		if (hit) return hit;
	}
	return null;
}

let changed = 0;
const packIds = [];
if (settings.packs !== "spells") packIds.push("world.paths");
if (settings.packs !== "paths") packIds.push("world.spells");
const iconByIdentifier = new Map();

for (const id of packIds) {
	const pack = game.packs.get(id);
	if (!pack) {
		ui.notifications.warn(`The compendium ${id} doesn't exist yet.`);
		continue;
	}
	const docs = await pack.getDocuments();
	const updates = [];
	for (const doc of docs) {
		if (!TYPES.includes(doc.type)) continue;
		const chain = [];
		for (let f = doc.folder; f; f = f.folder) chain.push(f.name);
		const icon = iconFor(doc.name, doc.type === "spell" ? chain : []);
		if (!icon) {
			unmatched.add(`${doc.name} (${doc.type})`);
			continue;
		}
		iconByIdentifier.set(`${doc.type}:${doc.system.identifier}`, icon);
		if (settings.overwrite || DEFAULTS.has(doc.img)) {
			if (doc.img !== icon) updates.push({ _id: doc.id, img: icon });
		}
	}
	if (updates.length) await Item.updateDocuments(updates, { pack: id });
	changed += updates.length;
}

// Copies on characters
let onActors = 0;
if (settings.actors) {
	for (const actor of game.actors) {
		const updates = [];
		for (const item of actor.items) {
			if (!TYPES.includes(item.type)) continue;
			const icon = iconByIdentifier.get(`${item.type}:${item.system.identifier}`);
			if (!icon || item.img === icon) continue;
			if (settings.overwrite || DEFAULTS.has(item.img)) updates.push({ _id: item.id, img: icon });
		}
		if (updates.length) {
			await actor.updateEmbeddedDocuments("Item", updates);
			onActors += updates.length;
		}
	}
}

const list = [...unmatched].sort();
await foundry.applications.api.DialogV2.prompt({
	window: { title: "Icons applied" },
	content: `<p>${changed} compendium items and ${onActors} items on characters updated, from ${icons.size} icons found.</p>
		${list.length ? `<p>No icon found for ${list.length}:</p><div style="max-height:14rem;overflow:auto"><ul>${list.map((n) => `<li>${foundry.utils.escapeHTML(n)}</li>`).join("")}</ul></div>` : ""}`,
	ok: { label: "Close" },
});
