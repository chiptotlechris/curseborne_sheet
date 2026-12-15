// SPDX-FileCopyrightText: © 2025 chiptotlechris
//
// SPDX-License-Identifier: CC0-1.0

// Foundry macro (type: Script). Run it as a GM.
// Gives the system's status effects (Agony, Bleeding, Awed...) icons from a folder in your own assets.
// A file matches a status effect when its name, ignoring case, spaces, dashes and underscores, is the
// status effect's name or ID: "Aggravated Wound" matches "aggravated-wound.webp" or "AggravatedWound.png".
// The choices are stored in a world setting, so they apply to the Token HUD, the sheets' status lists
// and any status effect applied from then on. Effects already on characters are updated too.

const SYSTEM_ID = "curseborne";

const settings = await foundry.applications.api.DialogV2.prompt({
	window: { title: "Apply status icons" },
	content: `
		<div class="form-group"><label>Icon folder</label>
			<div class="form-fields"><input type="text" name="folder" placeholder="curseborne/status" required></div></div>
		<div class="form-group"><label>Include sub-folders</label>
			<div class="form-fields"><input type="checkbox" name="deep" checked></div></div>
		<div class="form-group"><label>Moth for the rest</label>
			<div class="form-fields"><input type="checkbox" name="moth"></div>
			<p class="hint">Status effects with no matching icon get the file called Moth from the same folder.</p></div>
		<div class="form-group"><label>Start afresh</label>
			<div class="form-fields"><input type="checkbox" name="reset"></div>
			<p class="hint">Forget icons set by an earlier run first.</p></div>`,
	ok: {
		label: "Apply",
		callback: (_event, button) => {
			const f = button.form.elements;
			return {
				folder: f.folder.value.trim().replace(/^\/+|\/+$/g, ""),
				deep: f.deep.checked,
				moth: f.moth.checked,
				reset: f.reset.checked,
			};
		},
	},
	rejectClose: false,
});
if (!settings?.folder) return ui.notifications.warn("Apply status icons: no folder given, nothing done.");

async function run() {
	const FilePicker = foundry.applications.apps.FilePicker.implementation;
	const onForge = typeof ForgeVTT !== "undefined" && ForgeVTT.usingTheForge;
	const sources = onForge ? ["forgevtt", "data"] : ["data"];
	const IMAGE = /\.(webp|png|jpe?g|svg|gif|avif)$/i;
	const keyOf = (text) =>
		String(text ?? "")
			.normalize("NFD")
			.replace(/[̀-ͯ]/g, "")
			.toLowerCase()
			.replace(/[^a-z0-9]/g, "");

	const icons = new Map();
	async function scan(path) {
		let result = null;
		for (const source of sources) {
			try {
				result = await FilePicker.browse(source, path);
				if (result.files.length || result.dirs.length) break;
			} catch (err) {
				console.warn(`[apply-status-icons] ${source} could not open "${path}"`, err);
			}
		}
		if (!result) return ui.notifications.error(`Could not open the folder "${path}".`);
		for (const file of result.files) {
			if (!IMAGE.test(file)) continue;
			const key = keyOf(decodeURIComponent(file.split("/").pop()).replace(IMAGE, ""));
			if (key && !icons.has(key)) icons.set(key, file);
		}
		if (settings.deep) for (const dir of result.dirs) await scan(dir);
	}
	ui.notifications.info("Scanning for icons...");
	await scan(settings.folder);
	if (!icons.size) return ui.notifications.warn(`No icons found in "${settings.folder}".`);

	const stored = settings.reset ? {} : foundry.utils.deepClone(game.settings.get(SYSTEM_ID, "statusIcons") ?? {});
	const moth = settings.moth ? (icons.get("moth") ?? null) : null;
	const used = new Set();
	const noIcon = [];
	for (const status of CONFIG.statusEffects) {
		const name = status.name ? game.i18n.localize(status.name) : status.id;
		const hit = icons.get(keyOf(status.id)) ?? icons.get(keyOf(name));
		if (hit) {
			stored[status.id] = hit;
			used.add(hit);
		} else {
			noIcon.push(`${name} (${status.id})${moth ? " - got the Moth icon" : ""}`);
			if (moth) stored[status.id] = moth;
		}
	}
	await game.settings.set(SYSTEM_ID, "statusIcons", stored);

	// Effects already on characters
	let updated = 0;
	for (const actor of game.actors) {
		const updates = [];
		for (const effect of actor.effects) {
			const id = [...(effect.statuses ?? [])].find((s) => stored[s]);
			if (id && effect.img !== stored[id]) updates.push({ _id: effect.id, img: stored[id] });
		}
		if (updates.length) {
			await actor.updateEmbeddedDocuments("ActiveEffect", updates);
			updated += updates.length;
		}
	}

	const unused = [...icons.values()]
		.filter((f) => !used.has(f))
		.map((f) => decodeURIComponent(f.split("/").pop()))
		.sort();
	const report = [
		`STATUS EFFECTS WITH NO ICON (${noIcon.length}):`,
		...noIcon.sort(),
		"",
		`ICON FILES NOT USED (${unused.length}):`,
		...unused,
	].join("\n");
	console.log(`[apply-status-icons] report\n${report}`);
	await foundry.applications.api.DialogV2.prompt({
		window: { title: "Status icons applied" },
		position: { width: 520 },
		content: `<p>${icons.size} icons found; ${Object.keys(stored).length} status effects now have one. ${updated} effects already on characters updated.</p>
			<textarea readonly rows="14" style="width:100%;font-family:monospace">${foundry.utils.escapeHTML(report)}</textarea>`,
		ok: { label: "Close" },
	});
}

try {
	await run();
} catch (err) {
	console.error("[apply-status-icons]", err);
	ui.notifications.error(`Apply status icons failed: ${err.message}`);
}
