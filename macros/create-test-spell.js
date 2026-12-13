// Foundry macro (type: Script). Run it as a GM.
// Creates a world "Spells" Item compendium if it doesn't exist yet, then adds (or updates)
// a made-up test spell with embedded advances, so the new spell layout can be tried out.
// Safe to run repeatedly: the test spell is matched on its identifier.

const PACK_NAME = "spells";
const PACK_ID = `world.${PACK_NAME}`;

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
	ui.notifications.info("Created the world compendium 'Spells'.");
}

const data = {
	name: "Test Spell",
	type: "spell",
	system: {
		identifier: "testSpell",
		group: "emotionalManipulation",
		cost: { type: "bleed", value: 1, additional: false },
		attunements: ["emotional", "psychic"],
		description: "<p>This is a made-up spell used to test embedded advances.</p>",
		advanceList: [
			{
				name: "First Test Advance",
				entanglement: 1,
				description: "<p>A first advance. Tick it on the character sheet to mark it as owned.</p>",
				owned: false,
			},
			{
				name: "Second Test Advance",
				entanglement: 2,
				description: "<p>A second advance, a little further along.</p>",
				owned: false,
			},
			{
				name: "Third Test Advance",
				entanglement: 3,
				description: "<p>A third advance.</p>",
				owned: false,
			},
		],
	},
};

const index = await pack.getIndex({ fields: ["system.identifier"] });
const existing = index.find((e) => e.system?.identifier === data.system.identifier);
if (existing) {
	await Item.updateDocuments([{ _id: existing._id, ...data }], { pack: PACK_ID });
	ui.notifications.info("Updated 'Test Spell' in the Spells compendium.");
} else {
	await Item.createDocuments([data], { pack: PACK_ID });
	ui.notifications.info("Added 'Test Spell' to the Spells compendium.");
}
