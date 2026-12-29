<script lang="ts">
	import {
		CalendarDate,
		DateFormatter,
		endOfMonth,
		getLocalTimeZone,
		today,
		type DateValue,
	} from '@internationalized/date';
	import { buttonVariants } from '@/shared/components/ui/button';
	import * as Cal from '@/shared/components/ui/calendar';
	import * as InputGroup from '@/shared/components/ui/input-group';
	import * as Popover from '@/shared/components/ui/popover';
	import { cn, parsePlainDate, toPlainDateString } from '@/shared/utils';
	import CalendarIcon from '@lucide/svelte/icons/calendar';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import { Calendar as CalendarPrimitive } from 'bits-ui';
	import { tick } from 'svelte';
	import type { HTMLInputAttributes } from 'svelte/elements';

	/**
	 * Variant of `date-picker.svelte`: instead of month/year dropdowns, pressing the calendar
	 * header drills up into a grid of years, then a grid of months, then back to the days.
	 */

	interface Props extends Omit<
		HTMLInputAttributes,
		'value' | 'type' | 'files' | 'min' | 'max' | 'onchange' | 'oninput'
	> {
		/** Selected date as a plain `YYYY-MM-DD` string (Postgres `date`). */
		value?: string;
		onValueChange?: (value: string | undefined) => void;
		/** Earliest selectable date. Also bounds the year grid when set. */
		minValue?: DateValue;
		/** Latest selectable date. Also bounds the year grid when set. */
		maxValue?: DateValue;
		/** First year in the year grid when `minValue` is not set. */
		startYear?: number;
		/** Last year in the year grid when `maxValue` is not set. */
		endYear?: number;
		class?: string;
	}

	const currentYear = today(getLocalTimeZone()).year;

	let {
		value = $bindable(),
		onValueChange,
		minValue,
		maxValue,
		startYear = currentYear - 100,
		endYear = currentYear + 30,
		placeholder: inputPlaceholder = 'DD/MM/YYYY',
		disabled,
		class: className,
		...restProps
	}: Props = $props();

	let open = $state(false);
	let anchor = $state<HTMLElement | null>(null);
	let text = $state('');
	// Month the calendar shows; reset to the selected date each time it opens.
	let placeholder = $state<DateValue>(today(getLocalTimeZone()));
	// Last value this component emitted, so external changes (form reset, edit) resync the text.
	let committed: string | undefined = undefined;

	const selected = $derived(parsePlainDate(value));
	const firstYear = $derived(minValue?.year ?? startYear);
	const lastYear = $derived(maxValue?.year ?? endYear);

	type View = 'days' | 'months' | 'years';
	const LOCALE = 'en-US';
	const GRID_COLUMNS = 3;
	const todayDate = today(getLocalTimeZone());
	const headingFormatter = new DateFormatter(LOCALE, { month: 'long', year: 'numeric' });
	const monthFormatter = new DateFormatter(LOCALE, { month: 'short' });
	const monthNames = Array.from({ length: 12 }, (_, i) =>
		monthFormatter.format(new Date(2000, i, 1))
	);

	// Which body the popover shows; always starts on the days.
	let view = $state<View>('days');
	// First year of the decade shown in the year grid.
	let decadeStart = $state(Math.floor(todayDate.year / 10) * 10);
	let panel = $state<HTMLElement | null>(null);
	// Size of the days view, so the year/month grids take the same space and the popover doesn't jump.
	let daysWidth = $state(0);
	let daysHeight = $state(0);

	// The decade plus one year either side, like Outlook's year picker (12 cells, 3 per row).
	const yearCells = $derived(Array.from({ length: 12 }, (_, i) => decadeStart - 1 + i));

	function isYearEnabled(year: number) {
		return year >= firstYear && year <= lastYear;
	}

	function isMonthEnabled(year: number, month: number) {
		if (!isYearEnabled(year)) return false;
		const first = new CalendarDate(year, month, 1);
		if (maxValue && first.compare(maxValue) > 0) return false;
		if (minValue && endOfMonth(first).compare(minValue) < 0) return false;
		return true;
	}

	/** Switch the popover body, then move focus into it so keyboard users aren't stranded. */
	async function showView(next: View) {
		if (next === 'years') decadeStart = Math.floor(placeholder.year / 10) * 10;
		view = next;
		await tick();
		panel?.querySelector<HTMLElement>('[data-focus-target]')?.focus();
	}

	function pickYear(year: number) {
		placeholder = placeholder.set({ year });
		showView('months');
	}

	function pickMonth(month: number) {
		placeholder = placeholder.set({ month });
		showView('days');
	}

	/** Arrow-key navigation between the cells of the year/month grids. */
	function handleGridKeydown(e: KeyboardEvent & { currentTarget: HTMLElement }) {
		const offsets: Record<string, number> = {
			ArrowLeft: -1,
			ArrowRight: 1,
			ArrowUp: -GRID_COLUMNS,
			ArrowDown: GRID_COLUMNS,
		};
		const offset = offsets[e.key];
		if (!offset) return;
		e.preventDefault();
		const cells = [...e.currentTarget.querySelectorAll('button')];
		const index = cells.indexOf(document.activeElement as HTMLButtonElement);
		const target = cells[index + offset];
		if (index !== -1 && target && !target.disabled) target.focus();
	}

	function gridCellClass(isSelected: boolean, isCurrent: boolean, muted = false) {
		return cn(
			buttonVariants({ variant: 'ghost' }),
			'h-full w-full rounded-(--cell-radius) p-0 font-normal',
			muted && 'text-muted-foreground',
			isCurrent && !isSelected && 'bg-accent text-accent-foreground',
			isSelected &&
				'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground'
		);
	}

	const navButtonClass = cn(
		buttonVariants({ variant: 'ghost' }),
		'size-(--cell-size) bg-transparent p-0 select-none disabled:opacity-50'
	);
	const headingButtonClass = cn(
		buttonVariants({ variant: 'ghost' }),
		'relative z-10 h-(--cell-size) gap-1 px-2 text-sm font-medium'
	);

	$effect.pre(() => {
		if (value !== committed) {
			committed = value;
			text = formatInput(parsePlainDate(value));
		}
	});

	/** Format a calendar date as DD/MM/YYYY for the text input. */
	function formatInput(date: DateValue | undefined): string {
		if (!date) return '';
		return `${String(date.day).padStart(2, '0')}/${String(date.month).padStart(2, '0')}/${date.year}`;
	}

	/**
	 * Parse user input into a CalendarDate. Accepts D/M/YYYY with `/`, `-`, `.` or space
	 * as separators, or 8 digits (DDMMYYYY). Returns undefined for anything invalid.
	 */
	function parseInput(text: string): CalendarDate | undefined {
		const t = text.trim();
		const match =
			t.match(/^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{4})$/) ?? t.match(/^(\d{2})(\d{2})(\d{4})$/);
		if (!match) return undefined;

		const [day, month, year] = match.slice(1).map(Number);
		if (month < 1 || month > 12 || day < 1) return undefined;

		const firstOfMonth = new CalendarDate(year, month, 1);
		if (day > firstOfMonth.calendar.getDaysInMonth(firstOfMonth)) return undefined;
		return firstOfMonth.set({ day });
	}

	const SEPARATOR = /[/\-. ]/;

	/**
	 * Lay out up to 8 digits as DD/MM/YYYY. With `trailing`, a slash is also added right after a
	 * complete day or month, so it appears as the user types; without it (deleting), it isn't, so
	 * Backspace can remove the slash.
	 */
	function maskDigits(digits: string, trailing: boolean): string {
		let out = digits.slice(0, 2);
		if (digits.length > 2 || (trailing && digits.length === 2)) out += '/';
		out += digits.slice(2, 4);
		if (digits.length > 4 || (trailing && digits.length === 4)) out += '/';
		return out + digits.slice(4, 8);
	}

	/** Index in `masked` just after its `count`-th digit. */
	function caretAfterDigits(masked: string, count: number): number {
		if (count === 0) return 0;
		let seen = 0;
		for (let i = 0; i < masked.length; i++) {
			if (/\d/.test(masked[i]) && ++seen === count) return i + 1;
		}
		return masked.length;
	}

	/**
	 * Apply the DD/MM/YYYY mask to what the user typed. Returns the masked text and where the caret
	 * should go.
	 */
	function applyMask(
		raw: string,
		caret: number,
		inputType: string,
		data: string | null
	): { text: string; caret: number } {
		// A pasted ISO date (YYYY-MM-DD) is converted rather than mangled.
		const iso = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
		if (iso) {
			const text = `${iso[3]}/${iso[2]}/${iso[1]}`;
			return { text, caret: text.length };
		}

		const inserting = inputType.startsWith('insert');
		let digits = raw.replace(/\D/g, '');
		let before = raw.slice(0, caret).replace(/\D/g, '').length;

		// Typing a separator after a single-digit day or month pads it: "1/" -> "01/".
		if (inserting && data != null && SEPARATOR.test(data) && (before === 1 || before === 3)) {
			digits = digits.slice(0, before - 1) + '0' + digits.slice(before - 1);
			before++;
		}

		digits = digits.slice(0, 8);
		before = Math.min(before, digits.length);
		// Only add a trailing slash when the caret is at the end of the input.
		const text = maskDigits(digits, inserting && before === digits.length);
		let pos = caretAfterDigits(text, before);
		if (inserting && text[pos] === '/') pos++;
		return { text, caret: pos };
	}

	function isInRange(date: DateValue) {
		if (minValue && date.compare(minValue) < 0) return false;
		if (maxValue && date.compare(maxValue) > 0) return false;
		return true;
	}

	function commit(next: string | undefined) {
		committed = next;
		value = next;
		onValueChange?.(next);
	}

	function handleInput(e: InputEvent & { currentTarget: HTMLInputElement }) {
		const input = e.currentTarget;
		const masked = applyMask(
			input.value,
			input.selectionStart ?? input.value.length,
			e.inputType ?? '',
			e.data
		);
		if (input.value !== masked.text) input.value = masked.text;
		input.setSelectionRange(masked.caret, masked.caret);

		const raw = masked.text;
		text = raw;
		if (raw.trim() === '') {
			if (value) commit(undefined);
			return;
		}
		const date = parseInput(raw);
		if (date && isInRange(date)) {
			const next = toPlainDateString(date);
			if (next !== value) commit(next);
		}
	}

	/** On blur/Enter: normalise valid input, or revert invalid input to the last valid date. */
	function normalise() {
		text = formatInput(selected);
	}
</script>

<InputGroup.Root bind:ref={anchor} class={className} data-disabled={disabled}>
	<InputGroup.Input
		type="text"
		inputmode="numeric"
		autocomplete="off"
		placeholder={inputPlaceholder}
		{disabled}
		value={text}
		maxlength={10}
		oninput={(e) => handleInput(e as InputEvent & { currentTarget: HTMLInputElement })}
		onblur={normalise}
		onkeydown={(e) => {
			if (e.key === 'Enter') {
				e.preventDefault();
				normalise();
			} else if (e.key === 'ArrowDown' && e.altKey) {
				e.preventDefault();
				open = true;
			}
		}}
		{...restProps}
	/>
	<InputGroup.Addon align="inline-end">
		<Popover.Root
			bind:open
			onOpenChange={(isOpen) => {
				if (isOpen) {
					placeholder = selected ?? today(getLocalTimeZone());
					view = 'days';
				}
			}}
		>
			<Popover.Trigger {disabled}>
				{#snippet child({ props })}
					<InputGroup.Button {...props} size="icon-xs" aria-label="Open calendar">
						<CalendarIcon />
					</InputGroup.Button>
				{/snippet}
			</Popover.Trigger>
			<Popover.Content
				class="w-auto overflow-hidden p-0"
				customAnchor={anchor}
				side="bottom"
				align="start"
				avoidCollisions={false}
				onEscapeKeydown={(e) => {
					// Escape steps back to the days before it closes the popover.
					if (view !== 'days') {
						e.preventDefault();
						showView('days');
					}
				}}
			>
				<div bind:this={panel}>
					{#if view === 'days'}
						<div bind:clientWidth={daysWidth} bind:clientHeight={daysHeight}>
							<CalendarPrimitive.Root
								type="single"
								value={selected}
								bind:placeholder
								{minValue}
								{maxValue}
								locale={LOCALE}
								weekdayFormat="short"
								fixedWeeks
								preventDeselect
								class="group/calendar p-3 [--cell-radius:var(--radius-md)] [--cell-size:--spacing(8)]"
								onValueChange={(v) => {
									if (!v) return;
									commit(toPlainDateString(v));
									text = formatInput(v);
									open = false;
								}}
							>
								{#snippet children({ months, weekdays })}
									<Cal.Months>
										<Cal.Nav>
											<Cal.PrevButton />
											<Cal.NextButton />
										</Cal.Nav>
										{#each months as month (month)}
											<Cal.Month>
												<Cal.Header>
													<button
														type="button"
														class={headingButtonClass}
														aria-label="Choose year and month"
														data-focus-target
														onclick={() => showView('years')}
													>
														{headingFormatter.format(month.value.toDate(getLocalTimeZone()))}
														<ChevronDownIcon class="size-3.5 text-muted-foreground" />
													</button>
												</Cal.Header>
												<Cal.Grid>
													<Cal.GridHead>
														<Cal.GridRow class="select-none">
															{#each weekdays as weekday, i (i)}
																<Cal.HeadCell>{weekday.slice(0, 2)}</Cal.HeadCell>
															{/each}
														</Cal.GridRow>
													</Cal.GridHead>
													<Cal.GridBody>
														{#each month.weeks as weekDates (weekDates)}
															<Cal.GridRow class="mt-2 w-full">
																{#each weekDates as date (date)}
																	<Cal.Cell {date} month={month.value}>
																		<Cal.Day />
																	</Cal.Cell>
																{/each}
															</Cal.GridRow>
														{/each}
													</Cal.GridBody>
												</Cal.Grid>
											</Cal.Month>
										{/each}
									</Cal.Months>
								{/snippet}
							</CalendarPrimitive.Root>
						</div>
					{:else}
						<div
							class="flex flex-col gap-4 p-3 [--cell-radius:var(--radius-md)] [--cell-size:--spacing(8)]"
							style:width={daysWidth ? `${daysWidth}px` : undefined}
							style:height={daysHeight ? `${daysHeight}px` : undefined}
						>
							<div class="flex h-(--cell-size) items-center justify-between gap-1">
								{#if view === 'years'}
									<button
										type="button"
										class={navButtonClass}
										aria-label="Previous decade"
										disabled={decadeStart <= firstYear}
										onclick={() => (decadeStart -= 10)}
									>
										<ChevronLeftIcon class="size-4" />
									</button>
									<span class="text-sm font-medium select-none">
										{decadeStart} – {decadeStart + 9}
									</span>
									<button
										type="button"
										class={navButtonClass}
										aria-label="Next decade"
										disabled={decadeStart + 9 >= lastYear}
										onclick={() => (decadeStart += 10)}
									>
										<ChevronRightIcon class="size-4" />
									</button>
								{:else}
									<button
										type="button"
										class={navButtonClass}
										aria-label="Previous year"
										disabled={placeholder.year <= firstYear}
										onclick={() => (placeholder = placeholder.subtract({ years: 1 }))}
									>
										<ChevronLeftIcon class="size-4" />
									</button>
									<button
										type="button"
										class={headingButtonClass}
										aria-label="Choose year"
										onclick={() => showView('years')}
									>
										{placeholder.year}
										<ChevronDownIcon class="size-3.5 text-muted-foreground" />
									</button>
									<button
										type="button"
										class={navButtonClass}
										aria-label="Next year"
										disabled={placeholder.year >= lastYear}
										onclick={() => (placeholder = placeholder.add({ years: 1 }))}
									>
										<ChevronRightIcon class="size-4" />
									</button>
								{/if}
							</div>

							<div
								class="grid flex-1 grid-cols-3 grid-rows-4 gap-2"
								role="grid"
								tabindex="-1"
								onkeydown={handleGridKeydown}
							>
								{#if view === 'years'}
									{#each yearCells as year (year)}
										{@const outside = year < decadeStart || year > decadeStart + 9}
										<button
											type="button"
											class={gridCellClass(
												selected?.year === year,
												todayDate.year === year,
												outside
											)}
											disabled={!isYearEnabled(year)}
											data-focus-target={year === placeholder.year ? '' : undefined}
											onclick={() => pickYear(year)}
										>
											{year}
										</button>
									{/each}
								{:else}
									{#each monthNames as name, i (i)}
										{@const month = i + 1}
										<button
											type="button"
											class={gridCellClass(
												selected?.year === placeholder.year && selected?.month === month,
												todayDate.year === placeholder.year && todayDate.month === month
											)}
											disabled={!isMonthEnabled(placeholder.year, month)}
											data-focus-target={month === placeholder.month ? '' : undefined}
											onclick={() => pickMonth(month)}
										>
											{name}
										</button>
									{/each}
								{/if}
							</div>
						</div>
					{/if}
				</div>
			</Popover.Content>
		</Popover.Root>
	</InputGroup.Addon>
</InputGroup.Root>
