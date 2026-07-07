/**
 * --------------------------------------------------------------------------
 * KNR - Gamified Cart Drawer
 * --------------------------------------------------------------------------
 */

(() => {
	const SELECTORS = {
		drawer: 'cart-drawer',
		openPanelButton: '[data-knr-open-samples-panel]',
		closePanelButton: '[data-knr-close-samples-panel]',
		samplesPanel: '[data-knr-samples-panel]',
	};

	let hasWarnedMissingGiftConfig = false;

	function initSamplesPanel() {
		document.addEventListener('click', async (event) => {
			const openButton = event.target.closest('[data-knr-open-samples-panel]');
			const closeButton = event.target.closest('[data-knr-close-samples-panel]');

			if (!openButton && !closeButton) return;

			const drawer = document.querySelector(SELECTORS.drawer);
			const panel = drawer?.querySelector(SELECTORS.samplesPanel);
			const currentOpenButton = drawer?.querySelector(SELECTORS.openPanelButton);

			if (!panel) return;

			if (openButton) {
				const cart = await CartApi.getCart();
				const progressElement = document.querySelector('[data-knr-progress]');
				if (!progressElement) return;

				const config = Rewards.getConfig(progressElement);
				const state = Rewards.getState(cart, config);

				if (!state.samplesUnlocked) return;

				panel.hidden = false;
				openButton.setAttribute('aria-expanded', 'true');
			}

			if (closeButton) {
				panel.hidden = true;
				currentOpenButton?.setAttribute('aria-expanded', 'false');
			}
		});
	}

	const CartApi = {
		async getCart() {
			const response = await fetch('/cart.js', {
				headers: { Accept: 'application/json' },
				cache: 'no-store',
			});

			if (!response.ok) {
				throw new Error('Unable to fetch cart');
			}

			return response.json();
		},

		async addItem(variantId, quantity = 1, properties = {}) {
			const response = await fetch('/cart/add.js', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Accept: 'application/json',
				},
				body: JSON.stringify({
					id: Number(variantId),
					quantity,
					properties,
				}),
				cache: 'no-store',
			});

			if (!response.ok) {
				throw new Error('Unable to add item to cart');
			}

			return response.json();
		},

		async changeItem(lineKey, quantity = 0) {
			const payload = {
				quantity,
			};

			if (Number.isInteger(lineKey)) {
				payload.line = lineKey;
			} else {
				payload.id = lineKey;
			}

			const response = await fetch('/cart/change.js', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Accept: 'application/json',
				},
				body: JSON.stringify(payload),
				cache: 'no-store',
			});

			if (!response.ok) {
				throw new Error('Unable to change cart item');
			}

			return response.json();
		},

		async updateItems(updates = {}) {
			const response = await fetch('/cart/update.js', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Accept: 'application/json',
				},
				body: JSON.stringify({ updates }),
				cache: 'no-store',
			});

			if (!response.ok) {
				throw new Error('Unable to update cart items');
			}

			return response.json();
		},
	};

	const Rewards = {
		isKnrSample(item) {
			if (!item.properties) return false;
			const flag = item.properties._knr_sample;
			return flag === 'true' || flag === true;
		},

		isKnrGift(item) {
			if (!item.properties) return false;
			const flag = item.properties._knr_free_gift;
			return flag === 'true' || flag === true;
		},

		getEligibleTotal(cart) {
			return cart.items.reduce((total, item) => {
				if (this.isKnrSample(item) || this.isKnrGift(item)) return total;
				return total + item.final_line_price;
			}, 0);
		},

		getConfig(progressElement) {
			return {
				freeShippingThreshold: Number(progressElement.dataset.freeShippingThreshold || 0),
				samplesThreshold: Number(progressElement.dataset.samplesThreshold || 0),
				freeGiftThreshold: Number(progressElement.dataset.freeGiftThreshold || 0),
				messageBeforeShipping: progressElement.dataset.messageBeforeShipping || '',
				messageBeforeSamples: progressElement.dataset.messageBeforeSamples || '',
				messageBeforeGift: progressElement.dataset.messageBeforeGift || '',
				messageAllRewards: progressElement.dataset.messageAllRewards || '',
			};
		},

		formatMoney(cents) {
			const amount = new Intl.NumberFormat('fr-FR', {
				minimumFractionDigits: 2,
				maximumFractionDigits: 2,
			}).format(cents / 100);

			return `${amount} €`;
		},

		getState(cart, config) {
			const eligibleTotal = this.getEligibleTotal(cart);
			const remainingShipping = Math.max(config.freeShippingThreshold - eligibleTotal, 0);
			const remainingSamples = Math.max(config.samplesThreshold - eligibleTotal, 0);
			const remainingGift = Math.max(config.freeGiftThreshold - eligibleTotal, 0);

			const segment = 100 / 3;
			const shippingThreshold = Math.max(config.freeShippingThreshold, 1);
			const samplesThreshold = Math.max(config.samplesThreshold, shippingThreshold + 1);
			const giftThreshold = Math.max(config.freeGiftThreshold, samplesThreshold + 1);

			let progressPercent = 0;

			if (eligibleTotal <= shippingThreshold) {
				progressPercent = (eligibleTotal / shippingThreshold) * segment;
			} else if (eligibleTotal <= samplesThreshold) {
				const localProgress = (eligibleTotal - shippingThreshold) / (samplesThreshold - shippingThreshold);
				progressPercent = segment + localProgress * segment;
			} else if (eligibleTotal <= giftThreshold) {
				const localProgress = (eligibleTotal - samplesThreshold) / (giftThreshold - samplesThreshold);
				progressPercent = segment * 2 + localProgress * segment;
			} else {
				progressPercent = 100;
			}

			let message = config.messageBeforeShipping.replace(
				'[amount]',
				`<strong>${this.formatMoney(remainingShipping)}</strong>`
			);

			if (eligibleTotal >= config.freeShippingThreshold && eligibleTotal < config.samplesThreshold) {
				/*message = `Plus que <strong>${this.formatMoney(remainingSamples)}</strong> pour obtenir vos échantillons gratuits.`;*/
				message = config.messageBeforeSamples.replace(
					'[amount]',
					`<strong>${this.formatMoney(remainingSamples)}</strong>`
				);
			}

			if (eligibleTotal >= config.samplesThreshold && eligibleTotal < config.freeGiftThreshold) {
				/*message = `Plus que <strong>${this.formatMoney(remainingGift)}</strong> pour obtenir votre produit offert.`;*/
				message = config.messageBeforeGift.replace(
					'[amount]',
					`<strong>${this.formatMoney(remainingGift)}</strong>`
				);
			}

			if (eligibleTotal >= config.freeGiftThreshold) {
				message = config.messageAllRewards;
			}

			message = message.replace(
				'[gras]',
				`<strong>`
			);

			message = message.replace(
				'[/gras]',
				`</strong>`	
			);

			return {
				eligibleTotal,
				progressPercent: Math.min(Math.max(progressPercent, 0), 100),
				freeShippingUnlocked: eligibleTotal >= config.freeShippingThreshold,
				samplesUnlocked: eligibleTotal >= config.samplesThreshold,
				giftUnlocked: eligibleTotal >= config.freeGiftThreshold,
				message,
			};
		},
	};

	const Samples = {
		getVariantIdsFromPanel() {
			return Array.from(document.querySelectorAll('[data-knr-sample-card][data-variant-id]'))
				.map((card) => Number(card.dataset.variantId))
				.filter((variantId) => !Number.isNaN(variantId));
		},

		isSampleVariant(variantId) {
			const sampleVariantIds = this.getVariantIdsFromPanel();
			return sampleVariantIds.includes(Number(variantId));
		},

		getItems(cart) {
			return cart.items.filter((item) => item.quantity > 0 && Rewards.isKnrSample(item));
		},

		isSelected(cart, variantId) {
			return this.getItems(cart).some((item) => Number(item.variant_id) === Number(variantId));
		},

		getLineKey(cart, variantId) {
			const item = this.getItems(cart).find((line) => Number(line.variant_id) === Number(variantId));
			return item ? item.key : null;
		},

		getLineNumber(cart, variantId) {
			const lineIndex = cart.items.findIndex(
				(line) => Rewards.isKnrSample(line) && Number(line.variant_id) === Number(variantId)
			);
			return lineIndex >= 0 ? lineIndex + 1 : null;
		},

		canAdd(cart, maxSamples) {
			return this.getItems(cart).length < maxSamples;
		},

		async sync(cart) {
			const progressElement = document.querySelector('[data-knr-progress]');
			if (!progressElement) return cart;

			const config = Rewards.getConfig(progressElement);
			const state = Rewards.getState(cart, config);
			const sampleItems = this.getItems(cart);

			if (state.samplesUnlocked || !sampleItems.length) {
				return cart;
			}

			for (const item of sampleItems) {
				await CartApi.changeItem(item.key, 0);
			}

			return CartApi.getCart();
		},

		async toggleSample(variantId, selectedLineKey = null) {
			isUpdatingKnrSample = true;

			try {
				const cart = await CartApi.getCart();
				const progressElement = document.querySelector('[data-knr-progress]');

				if (!progressElement) return;

				const config = Rewards.getConfig(progressElement);
				const state = Rewards.getState(cart, config);

				if (!state.samplesUnlocked) return;

				if (this.isSelected(cart, variantId)) {
					const lineKey = selectedLineKey || this.getLineKey(cart, variantId);

					if (lineKey) {
						await CartApi.updateItems({ [lineKey]: 0 });
					}
				} else {
					if (!this.canAdd(cart, Number(progressElement.dataset.maxSamples || 3))) return;

					await CartApi.addItem(variantId, 1, {
						_knr_sample: 'true',
					});
				}

				const updatedCart = await CartApi.getCart();
				updateProgress(updatedCart);
				updateSamplesUI(updatedCart);
			} finally {
				window.setTimeout(() => {
					isUpdatingKnrSample = false;
				}, 300);
			}
		},
	};

	const Gift = {
		getItem(cart) {
			return cart.items.find((item) => item.quantity > 0 && Rewards.isKnrGift(item));
		},

		getLineKey(cart) {
			const item = this.getItem(cart);
			return item ? item.key : null;
		},

		async sync(cart) {
			const giftRoot = document.querySelector('[data-knr-gift]');
			const progressElement = document.querySelector('[data-knr-progress]');
			if (!giftRoot || !progressElement) {
				if (!hasWarnedMissingGiftConfig) {
					hasWarnedMissingGiftConfig = true;
					console.warn('[KNR Gift] Missing gift configuration. Set KNR free gift product in theme settings.');
				}
				return cart;
			}

			const variantId = giftRoot.dataset.variantId;
			if (!variantId) {
				if (!hasWarnedMissingGiftConfig) {
					hasWarnedMissingGiftConfig = true;
					console.warn('[KNR Gift] Missing gift variant id. Check KNR free gift product setting.');
				}
				return cart;
			}

			const config = Rewards.getConfig(progressElement);
			const state = Rewards.getState(cart, config);
			const giftItem = this.getItem(cart);

			if (state.giftUnlocked && !giftItem) {
				await CartApi.addItem(variantId, 1, {
					_knr_free_gift: 'true',
				});

				return CartApi.getCart();
			}

			if (!state.giftUnlocked && giftItem) {
				await CartApi.updateItems({
					[giftItem.key]: 0,
				});

				return CartApi.getCart();
			}

			return cart;
		},
	};

	function updateProgress(cart) {
		const progressElement = document.querySelector('[data-knr-progress]');
		if (!progressElement) return;

		const config = Rewards.getConfig(progressElement);
		const state = Rewards.getState(cart, config);
		const rewardMessage = document.querySelector('[data-knr-reward-message]');
		const giftRoot = document.querySelector('[data-knr-gift]');

		if (rewardMessage) {
			rewardMessage.hidden = !state.freeShippingUnlocked;
		}

		if (giftRoot) {
			giftRoot.hidden = !state.giftUnlocked;
		}

		const message = progressElement.querySelector('[data-knr-progress-message]');
		const fill = progressElement.querySelector('[data-knr-progress-fill]');
		const bar = progressElement.querySelector('[data-knr-progress-bar]');
		const milestones = progressElement.querySelectorAll('[data-knr-milestone]');

		if (message) {
			message.innerHTML = state.message;
		}

		if (fill) {
			fill.style.width = `${state.progressPercent}%`;
		}

		if (bar) {
			bar.setAttribute('aria-valuenow', Math.round(state.progressPercent));
		}

		milestones.forEach((milestone) => {
			const threshold = Number(milestone.dataset.threshold || 0);
			const isUnlocked = state.eligibleTotal >= threshold;
			milestone.classList.toggle('is-unlocked', isUnlocked);
		});
	}

	function updateSamplesUI(cart) {
		const samplesRoot = document.querySelector('[data-knr-samples]');
		const panel = document.querySelector('[data-knr-samples-panel]');
		if (!samplesRoot || !panel) return;

		const progressElement = document.querySelector('[data-knr-progress]');
		const config = Rewards.getConfig(progressElement);
		const state = Rewards.getState(cart, config);

		samplesRoot.classList.toggle('is-hidden', !state.samplesUnlocked);

		const rewardMessage = document.querySelector('[data-knr-reward-message]');
		if (rewardMessage) {
			rewardMessage.hidden = !state.freeShippingUnlocked;
		}

		const selectedSamples = Samples.getItems(cart);
		const maxSamples = Number(samplesRoot.dataset.maxSamples || 3);
		const maxReached = selectedSamples.length >= maxSamples;

		samplesRoot.querySelectorAll('[data-knr-selected-samples-count]').forEach((el) => {
			el.textContent = selectedSamples.length;
		});

		panel.querySelectorAll('[data-knr-selected-samples-count]').forEach((el) => {
			el.textContent = selectedSamples.length;
		});

		document.querySelectorAll('[data-knr-sample-toggle]').forEach((button) => {
			const variantId = button.dataset.variantId;
			const isSelected = Samples.isSelected(cart, variantId);
			const selectedLine = selectedSamples.find((item) => Number(item.variant_id) === Number(variantId));
			const lineKey = selectedLine ? selectedLine.key : '';
			const isAtLimit = !isSelected && maxReached;

			button.textContent = isSelected ? 'Retirer' : 'Ajouter';
			button.dataset.lineKey = lineKey;
			button.disabled = isAtLimit;
			const card = button.closest('[data-knr-sample-card]');
			if (card) {
				card.dataset.lineKey = lineKey;
				card.classList.toggle('is-selected', isSelected);
				card.classList.toggle('is-disabled', isAtLimit);
			}
		});

		const slots = samplesRoot.querySelectorAll('.knr-cart-samples__slot');

		slots.forEach((slot, index) => {
			const sample = selectedSamples[index];

			if (sample?.image) {
				slot.innerHTML = `<img src="${sample.image}" alt="${sample.product_title || ''}">`;
				slot.classList.add('is-filled');
			} else {
				slot.textContent = '+';
				slot.classList.remove('is-filled');
			}
		});
	}

	let latestRefreshId = 0;
	let refreshTimeout;
	let isUpdatingKnrSample = false;

	async function refreshCartRewards() {
		if (isUpdatingKnrSample) return;

		const refreshId = ++latestRefreshId;

		try {
			let cart = await CartApi.getCart();

			cart = await Samples.sync(cart);
			cart = await Gift.sync(cart);

			if (refreshId !== latestRefreshId) return;

			updateProgress(cart);
			updateSamplesUI(cart);
		} catch (error) {
			console.error('[KNR Cart Drawer]', error);
		}
	}

	function scheduleCartRewardsRefresh(delay = 200) {
		window.clearTimeout(refreshTimeout);

		refreshTimeout = window.setTimeout(() => {
			refreshCartRewards();
		}, delay);
	}

	function initCartSync() {
		document.addEventListener('cart:updated', () => scheduleCartRewardsRefresh(200));
		document.addEventListener('cart:update', () => scheduleCartRewardsRefresh(200));
		document.addEventListener('cart-drawer:updated', () => scheduleCartRewardsRefresh(200));

		document.addEventListener('click', (event) => {
			if (event.target.closest('[data-knr-samples-panel]')) return;

			const isCartAction =
				event.target.closest('quantity-input') ||
				event.target.closest('cart-remove-button') ||
				event.target.closest('[name="minus"]') ||
				event.target.closest('[name="plus"]');

			if (!isCartAction) return;

			scheduleCartRewardsRefresh(200);
		});
	}

	function initSamplesSelection() {
		document.addEventListener('click', async (event) => {
			const button = event.target.closest('[data-knr-sample-toggle]');
			const card = button?.closest('[data-knr-sample-card]') || event.target.closest('[data-knr-sample-card]');
			if (!card) return;
			if (card.classList.contains('is-disabled')) return;

			const variantId = card.dataset.variantId;
			const lineKey = button?.dataset.lineKey || card.dataset.lineKey || null;
			if (!variantId) return;

			event.preventDefault();
			event.stopPropagation();

			if (button) {
				button.disabled = true;
			}
			card.classList.add('is-loading');

			try {
				await Samples.toggleSample(variantId, lineKey);
			} catch (error) {
				console.error('[KNR Samples]', error);
			} finally {
				if (button) {
					button.disabled = false;
				}
				card.classList.remove('is-loading');
			}
		});
	}

	function initCheckoutGuard() {
		document.addEventListener('click', async (event) => {
			const checkoutButton = event.target.closest('[name="checkout"], .cart__checkout-button');
			if (!checkoutButton) return;

			event.preventDefault();
			event.stopPropagation();

			try {
				let cart = await CartApi.getCart();
				cart = await Samples.sync(cart);
				cart = await Gift.sync(cart);

				updateProgress(cart);
				updateSamplesUI(cart);

				window.location.href = '/checkout';
			} catch (error) {
				console.error('[KNR Checkout Guard]', error);
				window.location.href = '/checkout';
			}
		});
	}

	document.addEventListener('DOMContentLoaded', () => {
		if (!document.querySelector('[data-knr-progress]')) return;

		initSamplesPanel();
		initCartSync();
		initSamplesSelection();
		initCheckoutGuard();
		refreshCartRewards();
	});
})();
