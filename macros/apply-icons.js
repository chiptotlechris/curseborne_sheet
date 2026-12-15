// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

// Foundry macro (type: Script). Run it as a GM.
// Attaches icons from a folder in your own assets to the items in the Paths and Spells compendiums
// (and, if you like, to the copies already on your characters).
//
// Icons are matched by file name, ignoring case, spaces, dashes and underscores:
//   lineages: SymbolLineageDead.webp (plural also fine: SymbolLineageOutcasts.webp)
//   families: SymbolSorcererFamilyFaceless.webp (lineage, "Family", family name)
//   spells:   the symbol of their practice's lineage (Haunting: Dead, Predation: Hungry,
//             Manifestation: Outcast, Maelstrom: Primal, Invocation: Sorcerer)
// Anything else matches a file simply named after the item. Items with no matching icon get the
// file called Moth (Moth.png) from the same folder, and a report lists them.

const TYPES = ["lineage", "family", "role", "motif", "spell"];
// Used for anything without a matching icon: a file called Moth in the icon folder
const FALLBACK_NAME = "moth";
// Foundry's built-in placeholder icons and the system's own count as "default"
const isDefault = (img) => !img || img.startsWith("icons/svg/") || img.includes("systems/curseborne/");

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
if (!settings?.folder) {
	console.warn("[apply-icons] no settings returned from the dialog", settings);
	return ui.notifications.warn("Apply icons: no folder given, nothing done.");
}

console.log("[apply-icons] starting", settings);

async function run(settings) {
// Collect the icon files
const FilePicker = foundry.applications.apps.FilePicker.implementation;
const onForge = typeof ForgeVTT !== "undefined" && ForgeVTT.usingTheForge;
// On The Forge the Assets Library is its own source; otherwise it's the user data folder
const sources = onForge ? ["forgevtt", "data"] : ["data"];
let source = sources[0];
const IMAGE = /\.(webp|png|jpe?g|svg|gif|avif)$/i;
const icons = new Map();
async function scan(path) {
	let result = null;
	for (const candidate of sources) {
		try {
			result = await FilePicker.browse(candidate, path);
			source = candidate;
			console.log(`[apply-icons] ${candidate}: ${result.files.length} files, ${result.dirs.length} folders in "${path}"`);
			if (result.files.length || result.dirs.length) break;
		} catch (err) {
			console.warn(`[apply-icons] ${candidate} could not open "${path}"`, err);
		}
	}
	if (!result) return ui.notifications.error(`Could not open the folder "${path}".`);
	for (const file of result.files) {
		if (!IMAGE.test(file)) continue;
		const base = decodeURIComponent(file.split("/").pop()).replace(IMAGE, "");
		const key = base.toLowerCase().replace(/[^a-z0-9]/g, "");
		if (key && !icons.has(key)) icons.set(key, file);
	}
	if (settings.deep) for (const dir of result.dirs) await scan(dir);
}
ui.notifications.info("Scanning for icons...");
await scan(settings.folder);
console.log(`[apply-icons] ${icons.size} icons found`, [...icons.keys()]);
if (!icons.size) return ui.notifications.warn(`No icons found in "${settings.folder}".`);

const keyOf = (text) =>
	String(text ?? "")
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]/g, "");
const unmatched = new Set();

// Spells use the symbol of the lineage their practice belongs to
const PRACTICE_LINEAGE = {
	haunting: "dead",
	predation: "hungry",
	manifestation: "outcast",
	maelstrom: "primal",
	invocation: "sorcerer",
};

function lineageIcon(lineage) {
	const k = keyOf(lineage);
	// File names may use the plural, e.g. SymbolLineageOutcasts
	for (const key of [`symbollineage${k}`, `symbollineage${k}s`, `symbollineage${k}es`]) {
		if (icons.has(key)) return icons.get(key);
	}
	return null;
}

// Work out the icon for an item. Families are SymbolSorcererFamilyFaceless style, lineages
// SymbolLineageDead style, and spells take their practice's lineage symbol. Anything else falls
// back to a file simply named after the item.
function iconFor(doc, chain) {
	const name = keyOf(doc.name);
	if (doc.type === "lineage") return lineageIcon(doc.name) ?? icons.get(name) ?? null;
	if (doc.type === "family") {
		// Item names are often plural or longer ("Furies", "The Faceless", "Spawn of Vodnik"), while
		// file names use the short singular, so compare the start of the names
		const forms = new Set([name, name.replace(/^the/, "")]);
		for (const f of [...forms]) if (f.endsWith("ies")) forms.add(`${f.slice(0, -3)}y`);
		const find = (prefix) => {
			let best = null;
			for (const [key, file] of icons) {
				if (!key.startsWith(prefix)) continue;
				const short = key.slice(prefix.length);
				if (short.length < 3) continue;
				for (const form of forms) {
					if ((form.startsWith(short) || short.startsWith(form)) && (!best || short.length > best.length)) {
						best = { length: short.length, file };
					}
				}
			}
			return best?.file ?? null;
		};
		for (const lineage of chain) {
			const hit = find(`symbol${keyOf(lineage)}family`);
			if (hit) return hit;
		}
		return find("symbol") ?? icons.get(name) ?? null;
	}
	if (doc.type === "spell") {
		for (const folder of chain) {
			const lineage = PRACTICE_LINEAGE[keyOf(folder)];
			if (lineage) return lineageIcon(lineage);
		}
		return icons.get(name) ?? null;
	}
	return icons.get(name) ?? null;
}

let changed = 0;
let matched = 0;
const used = new Set();
let kept = 0;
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
		let icon = iconFor(doc, chain);
		if (!icon) {
			icon = icons.get(FALLBACK_NAME) ?? null;
			unmatched.add(`${doc.name} (${doc.type})${icon ? " - got the fallback icon" : ""}`);
			if (!icon) continue;
		}
		matched++;
		used.add(icon);
		iconByIdentifier.set(`${doc.type}:${doc.system.identifier}`, icon);
		if (settings.overwrite || isDefault(doc.img)) {
			if (doc.img !== icon) updates.push({ _id: doc.id, img: icon });
		} else kept++;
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
			if (settings.overwrite || isDefault(item.img)) updates.push({ _id: item.id, img: icon });
		}
		if (updates.length) {
			await actor.updateEmbeddedDocuments("Item", updates);
			onActors += updates.length;
		}
	}
}

const list = [...unmatched].sort();
const baseName = (file) => decodeURIComponent(file.split("/").pop());
const unused = [...icons.values()].filter((f) => !used.has(f)).map(baseName).sort();
const report = [
	`ITEMS WITH NO ICON (${list.length}):`,
	...list,
	"",
	`ICON FILES NOT USED (${unused.length}):`,
	...unused,
].join("\n");
console.log(`[apply-icons] report\n${report}`);
await foundry.applications.api.DialogV2.prompt({
	window: { title: "Icons applied" },
	position: { width: 520 },
	content: `<p>${icons.size} icons found. ${matched} compendium items matched an icon; ${changed} updated${kept ? `, ${kept} left alone because they already have their own icon (tick "Replace existing icons" to change them)` : ""}. ${onActors} items on characters updated.</p>
		<p>Items with no icon, and icon files that matched nothing (select all and copy):</p>
		<textarea readonly rows="14" style="width:100%;font-family:monospace">${foundry.utils.escapeHTML(report)}</textarea>`,
	ok: { label: "Close" },
});
}

try {
	await run(settings);
} catch (err) {
	console.error("[apply-icons]", err);
	ui.notifications.error(`Apply icons failed: ${err.message}`);
}
