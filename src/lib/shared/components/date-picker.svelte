<script lang="ts">
	import { CalendarDate, getLocalTimeZone, today, type DateValue } from '@internationalized/date';
	import { Calendar } from '@/shared/components/ui/calendar';
	import * as InputGroup from '@/shared/components/ui/input-group';
	import * as Popover from '@/shared/components/ui/popover';
	import { parsePlainDate, toPlainDateString } from '@/shared/utils';
	import CalendarIcon from '@lucide/svelte/icons/calendar';
	import type { HTMLInputAttributes } from 'svelte/elements';

	interface Props extends Omit<
		HTMLInputAttributes,
		'value' | 'type' | 'files' | 'min' | 'max' | 'onchange' | 'oninput'
	> {
		/** Selected date as a plain `YYYY-MM-DD` string (Postgres `date`). */
		value?: string;
		onValueChange?: (value: string | undefined) => void;
		/** Earliest selectable date. Also bounds the year dropdown when set. */
		minValue?: DateValue;
		/** Latest selectable date. Also bounds the year dropdown when set. */
		maxValue?: DateValue;
		/** First selectable year when `minValue` is not set. */
		startYear?: number;
		/** Last selectable year when `maxValue` is not set. */
		endYear?: number;
		class?: string;
	}

	const currentYear = today(getLocalTimeZone()).year;
	const SEPARATOR = /[/\-. ]/;
	const SEPARATED_DATE = new RegExp(
		`^(\\d{1,2})${SEPARATOR.source}(\\d{1,2})${SEPARATOR.source}(\\d{4})$`
	);
	const COMPACT_DATE = /^(\d{2})(\d{2})(\d{4})$/;
	const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
	const DIGIT = /\d/;
	const NON_DIGITS = /\D/g;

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
	// Selectable window: `minValue`/`maxValue` when given, otherwise the whole of `startYear`/`endYear`.
	// Bounds the calendar, the year dropdown and typed dates alike.
	const minDate = $derived<DateValue>(minValue ?? new CalendarDate(startYear, 1, 1));
	const maxDate = $derived<DateValue>(maxValue ?? new CalendarDate(endYear, 12, 31));
	const years = $derived(
		Array.from({ length: Math.max(0, maxDate.year - minDate.year + 1) }, (_, i) => minDate.year + i)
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
		const match = t.match(SEPARATED_DATE) ?? t.match(COMPACT_DATE);
		if (!match) return undefined;

		const [day, month, year] = match.slice(1).map(Number);
		if (month < 1 || month > 12 || day < 1) return undefined;

		const firstOfMonth = new CalendarDate(year, month, 1);
		if (day > firstOfMonth.calendar.getDaysInMonth(firstOfMonth)) return undefined;
		return firstOfMonth.set({ day });
	}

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
			if (DIGIT.test(masked[i]) && ++seen === count) return i + 1;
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
		const iso = raw.trim().match(ISO_DATE);
		if (iso) {
			const text = `${iso[3]}/${iso[2]}/${iso[1]}`;
			return { text, caret: text.length };
		}

		const inserting = inputType.startsWith('insert');
		let digits = raw.replace(NON_DIGITS, '');
		let before = raw.slice(0, caret).replace(NON_DIGITS, '').length;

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
		return date.compare(minDate) >= 0 && date.compare(maxDate) <= 0;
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
		{...restProps}
	/>
	<InputGroup.Addon align="inline-end">
		<Popover.Root
			bind:open
			onOpenChange={(isOpen) => {
				if (isOpen) placeholder = selected ?? today(getLocalTimeZone());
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
			>
				<Calendar
					type="single"
					value={selected}
					bind:placeholder
					captionLayout="dropdown"
					{years}
					minValue={minDate}
					maxValue={maxDate}
					fixedWeeks
					preventDeselect
					onValueChange={(v) => {
						if (!v) return;
						commit(toPlainDateString(v));
						text = formatInput(v);
						open = false;
					}}
				/>
			</Popover.Content>
		</Popover.Root>
	</InputGroup.Addon>
</InputGroup.Root>
