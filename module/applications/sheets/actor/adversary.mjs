// SPDX-FileCopyrightText: © 2025 Ethaks <ethaks@pm.me>
//
// SPDX-License-Identifier: LicenseRef-CopyrightEthaks

import { staticID, systemTemplate } from "@helpers/utils.mjs";
import { CurseborneActorSheet } from "./base.mjs";
import { CurseborneTooltipManager } from "@applications/tooltip.mjs";
import { AccursedSheet } from "./accursed.mjs";

const { TextEditor } = foundry.applications.ux;

export class AdversarySheet extends CurseborneActorSheet {
	/** @inheritDoc */
	static DEFAULT_OPTIONS = {
		classes: ["adversary"],
		actions: {
			roll: this._onRoll,
			rollInitiative: this._onRollInitiative,
			setUses: this._onSetUses,
			refreshUses: this._onRefreshUses,
			rollEnhancement: this._onRollEnhancement,
			stepBoxes: this._onStepBoxes,
			setCover: this._onSetCover,
			pickItems: this._onPickItems,
			toggleEquipped: this._onToggleEquipped,
			sendItemText: this._onSendItemText,
			addEnhancement: this._onAddEnhancement,
			removeEnhancement: this._onRemoveEnhancement,
		},
	};

	/** @inheritDoc */
	static PARTS = {
		header: { template: systemTemplate("actor/adversary-header") },
		tabs: { template: "templates/generic/tab-navigation.hbs" },
		main: { template: systemTemplate("actor/adversary-main") },
		effects: { template: systemTemplate("actor/effects") },
	};

	/** @inheritDoc */
	static TABS = {
		primary: {
			tabs: [
				{ id: "main", icon: "fa-solid fa-list" },
				{ id: "effects", icon: "fa-solid fa-person-rays" },
			],
			initial: "main",
		},
	};

	/** @inheritDoc */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		context.rollData ??= this.actor.getRollData();
		context.drive = await TextEditor.implementation.enrichHTML(this.actor.system.drive, {
			relativeTo: this.actor,
			rollData: context.rollData,
			secrets: this.actor.isOwner,
		});

		const advTemplate = this.actor.itemTypes.template[0];
		if (advTemplate) {
			context.template = {
				id: advTemplate.id,
				name: advTemplate.name,
				img: advTemplate.img,
				tooltip: CurseborneTooltipManager.implementation.createPlaceholder({
					uuid: advTemplate.uuid,
				}),
			};
		}

		context.pools = {};
		for (const pool of ["primary", "secondary", "desperation"]) {
			const field = this.actor.system.schema.getField(`pools.${pool}`);
			const categories = context.editable
				? context.source.system.pools[pool].categories
				: await TextEditor.implementation.enrichHTML(this.actor.system.pools[pool].categories, {
						relativeTo: this.actor,
						secrets: this.actor.isOwner,
						rollData: context.rollData,
					});
			context.pools[pool] = {
				id: pool,
				label: game.i18n.localize(`CURSEBORNE.Actor.Adversary.FIELDS.pools.${pool}.short`),
				// Always the total, template included; the template share is taken off again on submit
				value: this.actor.system.pools[pool].value,
				field: field.fields.value,
				categories: {
					field: this.actor.system.schema.getField(`pools.${pool}.categories`),
					value: categories,
					dataset: { tooltip: categories },
				},
				dataset: {
					action: "roll",
					pool,
				},
			};
		}

		context.defenseValue = this.actor.system.defense;
		context.integrityValue = this.actor.system.integrity;

		const { cover, armor, injuries } = await this._prepareInjuries(context);
		Object.assign(context, { cover, armor, injuries });

		// The actions the adversary gains an enhancement on
		context.enhancementRows = this.actor.system.enhancements.map((entry, index) => ({
			index,
			action: entry.action,
			value: entry.value,
		}));

		context.equipmentItems = this.actor.itemTypes.equipment
			.sort((a, b) => a.sort - b.sort)
			.map((item) => ({
				id: item.id,
				item,
				system: item.system,
				img: item.img,
				name: item.name,
				isArmor: item.system.type === "armor",
				tags: item.system.tagContext.map((t) => t.label),
				tooltip: CurseborneTooltipManager.implementation.createPlaceholder({ uuid: item.uuid }),
			}));

		// Tags of the armor in use are shown next to the armor boxes
		const bestArmor = this.actor.itemTypes.equipment
			.filter((item) => item.system.type === "armor" && item.system.equipped)
			.sort((x, y) => (y.system.armor || 0) - (x.system.armor || 0))[0];
		context.armorTags = bestArmor ? bestArmor.system.tagContext.map((t) => t.label) : [];

		context.qualities = await this._prepareQualities(context);
		context.dreadPowers = await this._prepareDreadPowers(context);

		return context;
	}

	/**
	 * The fields show totals including the template, so what the template adds is taken off again
	 * before saving; only the adjustment on top of the template is stored.
	 *
	 * @inheritDoc
	 */
	_processFormData(event, form, formData) {
		const data = super._processFormData(event, form, formData);
		const template = this.actor.itemTypes.template[0]?.system;
		const system = data.system;
		if (template && system) {
			for (const pool of ["primary", "secondary", "desperation"]) {
				const entry = system.pools?.[pool];
				if (entry && entry.value !== undefined) entry.value = Number(entry.value) - (template.pools[pool] || 0);
			}
			for (const key of ["defense", "integrity"]) {
				if (system[key] !== undefined) system[key] = Number(system[key]) - (template[key] || 0);
			}
		}
		return data;
	}

	/** @inheritDoc */
	async _preparePartContext(partId, context) {
		context = await super._preparePartContext(partId, context);

		if (partId === "effects") {
			// Prepare active effects
			context.effects = this._prepareActiveEffectCategories(this.actor.allApplicableEffects());
			for (const category of Object.values(context.effects)) {
				category.effects = category.effects.filter(
					(effectCtx) =>
						!context.statusEffects.some(
							(status) => staticID(`curse${status.id}`) === effectCtx.effect.id,
						),
				);
			}
		}

		return context;
	}

	async _prepareQualities(_context) {
		const qualities = [];
		await Promise.all(
			this.actor.itemTypes.quality.map(async (quality) => {
				const qualityContext = {
					id: quality.id,
					item: quality,
					system: quality.system,
					img: quality.img,
					name: quality.name,
					text: quality.system.description,
					tooltip: CurseborneTooltipManager.implementation.createPlaceholder({
						uuid: quality.uuid,
					}),
				};
				qualities.push(qualityContext);
			}),
		);
		qualities.sort((a, b) => a.item.sort - b.item.sort);
		return qualities;
	}

	async _prepareDreadPowers(_context) {
		const dreadPowers = [];
		await Promise.all(
			this.actor.itemTypes.dreadPower.map(async (dreadPower) => {
				const dreadPowerContext = {
					id: dreadPower.id,
					item: dreadPower,
					system: dreadPower.system,
					img: dreadPower.img,
					name: dreadPower.name,
					isComplication: String(dreadPower.system.type?.value).startsWith("complication"),
					uses: Array.from({ length: Math.min(dreadPower.system.uses.max, 6) }, (_, i) => ({
						index: i,
						spent: i >= dreadPower.system.uses.value,
					})),
					text: dreadPower.system.description,
					tooltip: CurseborneTooltipManager.implementation.createPlaceholder({
						uuid: dreadPower.uuid,
						tooltipDirection: foundry.helpers.interaction.TooltipManager.TOOLTIP_DIRECTIONS.RIGHT,
					}),
				};
				dreadPowers.push(dreadPowerContext);
			}),
		);
		dreadPowers.sort((a, b) => a.item.sort - b.item.sort);
		return dreadPowers;
	}

	async _prepareInjuries(_context) {
		const healthContext = {};

		// Cover
		const cover = this.actor.system.cover;
		const coverButtons = Object.entries(curseborne.config.coverTypes).map(
			([id, { label, icon }]) => {
				const isCurrent = cover.current === id;
				return {
					id,
					isCurrent,
					label: game.i18n.localize(label),
					cssClass: isCurrent ? "active" : "",
					icon,
				};
			},
		);
		healthContext.cover = {
			// show cover if a current type is set, or if the max value is greater than 0
			enabled: true,
			max: cover.max,
			label: game.i18n.localize("CURSEBORNE.Actor.base.FIELDS.cover.value.label"),
			field: this.actor.system.schema.fields.cover,
			buttons: coverButtons,
		};

		// Armor
		const armor = this.actor.system.armor;
		healthContext.armor = {
			enabled: armor.max > 0,
			label: game.i18n.localize("CURSEBORNE.Actor.base.FIELDS.armor.value.label"),
			// Reversed so that armor damage fills from left to right; indices are unchanged
			boxes: Array.from({ length: armor.max }, (_, i) => ({
				index: i,
				filled: i >= armor.value,
			})).reverse(),
		};

		// Injuries
		const injuries = this.actor.system.injuries;
		healthContext.injuries = {
			label: game.i18n.localize("CURSEBORNE.Actor.base.FIELDS.injuries.value.label"),
			// Reversed so that injuries fill from left to right; indices are unchanged
			boxes: Array.from({ length: injuries.max }, (_, i) => ({
				index: i,
				filled: i >= injuries.value,
			})).reverse(),
		};
		return healthContext;
	}

	/**
	 * Roll initiative, which for an adversary is its desperation pool.
	 *
	 * @this {AdversarySheet}
	 * @param {Event} event - The triggering event
	 * @param {HTMLElement} target - The clicked element
	 */
	static async _onRollInitiative(event, target) {
		return AccursedSheet._onRollInitiative.call(this, event, target);
	}

	/**
	 * Mark a use of a dread power as spent or restored.
	 *
	 * @this {AdversarySheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The skull, with `data-index`
	 */
	static async _onSetUses(_event, target) {
		if (!this.actor.isOwner) return;
		const item = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
		if (!item) return;
		const index = Number(target.dataset.index);
		const current = item.system.uses.value;
		// Skulls fill from the left; clicking the last remaining one spends it
		const value = current === index + 1 ? index : index + 1;
		return item.update({ "system.uses.value": value });
	}

	/**
	 * Roll the primary pool with one of the listed enhancements preselected.
	 *
	 * @this {AdversarySheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The row, with `data-index`
	 */
	static async _onRollEnhancement(_event, target) {
		const index = Number(target.closest("[data-index]")?.dataset.index);
		const entry = this.actor.system.enhancements[index];
		if (!entry) return;
		const choice = this.actor.system._getAbilityRollModifiers().enhancements[`adversary-enhancement-${index}`];
		const data = choice ? { enhancements: { [choice.id]: choice } } : {};
		return this.actor.system.roll("primary", {
			token: this.token,
			itemName: entry.action || undefined,
			data,
		});
	}

	/**
	 * Restore every use of every dread power.
	 *
	 * @this {AdversarySheet}
	 */
	static async _onRefreshUses() {
		if (!this.actor.isOwner) return;
		const updates = this.actor.itemTypes.dreadPower.map((item) => ({
			_id: item.id,
			"system.uses.value": item.system.uses.max,
		}));
		if (updates.length) await this.actor.updateEmbeddedDocuments("Item", updates);
	}

	/**
	 * Change the number of armor or injury boxes.
	 *
	 * @this {AdversarySheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The button, with `data-field` and `data-change`
	 */
	static async _onStepBoxes(_event, target) {
		if (!this.actor.isOwner) return;
		const field = target.dataset.field;
		const change = Number(target.dataset.change);
		const source = foundry.utils.getProperty(this.actor._source.system, `${field}.max`) ?? 0;
		const derived = foundry.utils.getProperty(this.actor.system, `${field}.max`) ?? 0;
		// Never go below zero boxes in total
		if (change < 0 && derived <= 0) return;
		return this.actor.update({ [`system.${field}.max`]: source + change });
	}

	/**
	 * Create a roll from the actor sheet.
	 *
	 * @this {AdversarySheet}
	 * @param {Event} event The originating click event.
	 * @param {HTMLElement} target The clicked element.
	 * @returns {Promise<void>}
	 */
	static async _onRoll(event, target) {
		// Rows of equipment roll the primary pool with the item's enhancement
		const itemId = target.closest("[data-item-id]")?.dataset.itemId;
		if (itemId) return this.actor.items.get(itemId)?.system.roll({ event });

		const pool = target.dataset.pool;
		return this.actor.system.roll(pool, { token: this.token });
	}

	/**
	 * Pick items of a type from the world's item directory and add copies of them to the adversary.
	 *
	 * @this {AdversarySheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The button; `data-type` is the item type
	 */
	static async _onPickItems(_event, target) {
		if (!this.actor.isOwner) return;
		const type = target.dataset.type;
		const owned = new Set(this.actor.itemTypes[type]?.map((i) => i.name));
		const choices = game.items.filter((i) => i.type === type).sort((a, b) => a.name.localeCompare(b.name));
		const typeLabel = game.i18n.localize(`TYPES.Item.${type}`);
		const createBlank = () =>
			this.actor.createEmbeddedDocuments("Item", [
				{ name: game.i18n.format("DOCUMENT.New", { type: typeLabel }), type },
			]);
		// With nothing to choose from, just make a blank one
		if (!choices.length) return createBlank();

		const single = type === "template";
		const list = choices
			.map(
				(i) => `<label class="pick-row" data-name="${foundry.utils.escapeHTML(i.name.toLowerCase())}">
					<input type="${single ? "radio" : "checkbox"}" name="pick" value="${i.id}" ${owned.has(i.name) ? "disabled" : ""}>
					<span>${foundry.utils.escapeHTML(i.name)}</span>
					${type === "dreadPower" ? `<span class="pick-uses-group" title="${game.i18n.localize("CURSEBORNE.Item.DreadPower.FIELDS.uses.label")}">${[1, 2, 3]
						.map(
							(n) =>
								`<label><input type="radio" class="pick-uses" name="uses-${i.id}" value="${n}" ${n === Math.min(3, Math.max(1, i.system.uses?.max ?? 1)) ? "checked" : ""}><i class="fa-solid fa-skull"></i></label>`,
						)
						.join("")}</span>` : ""}
				</label>`,
			)
			.join("");
		const content = `<div class="pick-items">
			<input type="search" class="pick-filter" placeholder="${game.i18n.localize("CURSEBORNE.Actor.Adversary.FilterItems")}">
			<div class="pick-list">${list}</div>
		</div>`;

		const ids = await foundry.applications.api.DialogV2.wait({
			window: { title: game.i18n.format("CURSEBORNE.Actor.Adversary.AddItems", { type: typeLabel }) },
			classes: ["curseborne", "pick-items-dialog"],
			content,
			render: (_event, dialog) => {
				const root = dialog.element;
				root.querySelector(".pick-filter").addEventListener("input", (e) => {
					const q = e.target.value.toLowerCase().trim();
					for (const row of root.querySelectorAll(".pick-row")) row.hidden = !row.dataset.name.includes(q);
				});
			},
			buttons: [
				{
					action: "add",
					default: true,
					label: game.i18n.localize("CURSEBORNE.Actor.Adversary.AddSelected"),
					callback: (_event, button) =>
						[...button.form.querySelectorAll('input[name="pick"]:checked')].map((el) => ({
							id: el.value,
							uses: Number(el.closest(".pick-row").querySelector(".pick-uses:checked")?.value) || null,
						})),
				},
				{
					action: "blank",
					label: game.i18n.localize("CURSEBORNE.Actor.Adversary.CreateBlank"),
					callback: () => "blank",
				},
			],
			rejectClose: false,
		});
		if (ids === "blank") return createBlank();
		if (!ids?.length) return;

		const data = ids.map(({ id, uses }) => {
			const source = game.items.get(id).toObject();
			if (uses) {
				source.system.uses = { ...source.system.uses, max: uses, value: uses };
			}
			delete source._id;
			delete source.folder;
			delete source.ownership;
			return source;
		});
		return this.actor.createEmbeddedDocuments("Item", data);
	}

	/**
	 * Put a piece of equipment on or off; armor put on is fresh.
	 *
	 * @this {AdversarySheet}
	 * @param {Event} event - The triggering event
	 * @param {HTMLElement} target - An element in the row
	 */
	static async _onToggleEquipped(event, target) {
		return AccursedSheet._onToggleEquipped.call(this, event, target);
	}

	/**
	 * Send an item's text to chat.
	 *
	 * @this {AdversarySheet}
	 * @param {Event} event - The triggering event
	 * @param {HTMLElement} target - An element in the row
	 */
	static async _onSendItemText(event, target) {
		return AccursedSheet._onSendItemText.call(this, event, target);
	}

	/**
	 * Add a row to the actions the adversary has an enhancement on.
	 *
	 * @this {AdversarySheet}
	 */
	static async _onAddEnhancement() {
		if (!this.actor.isOwner) return;
		const list = this.actor.system.toObject().enhancements;
		list.push({ action: "", value: 1 });
		return this.actor.update({ "system.enhancements": list });
	}

	/**
	 * Remove a row from the actions the adversary has an enhancement on.
	 *
	 * @this {AdversarySheet}
	 * @param {Event} _event - The triggering event
	 * @param {HTMLElement} target - The button inside the row, with `data-index`
	 */
	static async _onRemoveEnhancement(_event, target) {
		if (!this.actor.isOwner) return;
		const index = Number(target.closest("[data-index]")?.dataset.index);
		const list = this.actor.system.toObject().enhancements;
		list.splice(index, 1);
		return this.actor.update({ "system.enhancements": list });
	}
}
