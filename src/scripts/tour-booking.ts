import { todayInPeru } from '@/lib/booking/peru-date';
import {
  bookingPayload, departureLabel, failureMessage, parseSavedTrip, priceBreakdown, priceLabel, quote,
  readBookingResponse, selectionLabel, totalLabel, travelersLabel, validationMessage, type ClientRate, type Room,
} from '@/lib/booking/trip-planner';

/**
 * DOM wiring for the step-by-step booking form rendered by TripPlanner.astro
 * (dates → hotel → details; the hotel step only exists when the tour includes hotels).
 * Pricing and payload rules live in lib/booking/trip-planner.
 */
class TourBookingElement extends HTMLElement {
  #observer?: IntersectionObserver;
  #initialized = false;

  connectedCallback() {
    const planner = this.querySelector<HTMLElement>('#enquiry');
    const form = this.querySelector<HTMLFormElement>('#trip-planner');
    const currency = planner?.dataset.currency;
    const tourSlug = planner?.dataset.slug;
    if (!planner || !form || !currency || !tourSlug) return;
    if (this.#initialized) {
      this.#observer?.observe(planner);
      return;
    }
    this.#initialized = true;

    const rates = JSON.parse(planner.dataset.rates!) as ClientRate[];
    const basePrice = planner.dataset.basePrice === undefined ? null : Number(planner.dataset.basePrice);
    const $ = <T extends Element>(selector: string, root: ParentNode = planner) => root.querySelector<T>(selector);

    // Fields
    const travelers = $<HTMLInputElement>('[name="travelers"]', form)!;
    const travelerButtons = form.querySelectorAll<HTMLButtonElement>('[data-traveler-step]');
    const date = $<HTMLInputElement>('[name="departure"]', form)!;
    const accommodationFields = $<HTMLElement>('#planner-accommodation-fields', form);
    const roomField = $<HTMLFieldSetElement>('#planner-room-field', form);
    const roomPrices = form.querySelectorAll<HTMLElement>('[data-room-price]');
    const name = $<HTMLInputElement>('[name="name"]', form)!;
    const email = $<HTMLInputElement>('[name="email"]', form)!;
    const phone = $<HTMLInputElement>('[name="phone"]', form)!;
    const message = $<HTMLTextAreaElement>('[name="message"]', form)!;
    const website = $<HTMLInputElement>('[name="website"]', form)!;
    const checked = (field: string) => $<HTMLInputElement>(`input[name="${field}"]:checked`, form) ?? undefined;
    const fieldErrors = new Map([...form.querySelectorAll<HTMLElement>('[data-field-error]')].map((node) => [node.dataset.fieldError!, node]));

    // Steps
    const stepItems = [...planner.querySelectorAll<HTMLElement>('[data-planner-step]')];
    const steps = stepItems.map((item) => item.dataset.plannerStep!);
    const stepTitles: Record<string, string> = { when: 'dates and travelers', stay: 'hotel and room', contact: 'your details' };
    const hasStayStep = steps.includes('stay');
    const panels = new Map([...form.querySelectorAll<HTMLFieldSetElement>('[data-step-panel]')].map((panel) => [panel.dataset.stepPanel!, panel]));
    const stepAnnouncement = $<HTMLElement>('#planner-step')!;
    const back = $<HTMLButtonElement>('#planner-back', form)!;
    const send = $<HTMLButtonElement>('#planner-send', form)!;
    const sendLabel = $<HTMLElement>('#planner-send-label', form)!;

    // Price and summary
    const estimate = $<HTMLElement>('#planner-estimate')!;
    const breakdownNode = $<HTMLElement>('#planner-breakdown')!;
    const selectionNode = $<HTMLElement>('#planner-selection')!;
    const totalRow = $<HTMLElement>('#planner-total-row')!;
    const totalNode = $<HTMLElement>('#planner-total')!;
    const totalLabelNode = $<HTMLElement>('#planner-total-label')!;
    const priceNote = $<HTMLElement>('#planner-price-note')!;
    const summaryNote = $<HTMLElement>('#summary-price-note')!;
    const summaryUnit = $<HTMLElement>('#summary-unit')!;

    // Feedback
    const status = $<HTMLElement>('#planner-status', form)!;
    const error = $<HTMLElement>('#planner-error', form)!;
    const success = $<HTMLElement>('#planner-success')!;
    const successTitle = $<HTMLElement>('#planner-success-title')!;
    const mobileBar = this.querySelector<HTMLElement>('[data-booking-bar]')!;
    const mobilePrice = this.querySelector<HTMLElement>('[data-booking-price]')!;
    const mobileSelection = this.querySelector<HTMLElement>('[data-booking-selection]')!;

    let stepIndex = 0;
    let sent = false;
    let isSubmitting = false;
    let lastSubmission: { signature: string; requestId: string } | undefined;

    const currentStep = () => steps[stepIndex];
    const currentRate = () => rates.find((rate) => rate.id === Number(checked('rateId')?.value));
    const roomInput = () => roomField?.disabled ? undefined : checked('room');
    const currentRoom = () => roomInput()?.value as Room | undefined;
    const travelerCount = () => travelers.validity.valid ? travelers.valueAsNumber : null;
    const currentQuote = () => quote(currentRate(), currentRoom(), basePrice, travelerCount());
    const currentSelection = () => selectionLabel(currentRate(), roomInput()?.dataset.label);
    const price = (value: number | null) => priceLabel(value, currency);
    const clearError = () => { error.hidden = true; error.textContent = ''; status.textContent = ''; };
    const storageKey = `tour-booking:${tourSlug}`;
    const storage = (() => { try { return window.sessionStorage; } catch { return undefined; } })();

    const scrollBehavior = (): ScrollBehavior => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    const focusField = (field: HTMLElement) => {
      field.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
      field.focus({ preventScroll: true });
    };
    /**
     * A new step can be much shorter than the one before. If the traveler pressed "Continue" at the bottom,
     * bring the top of the form back into view so the next step never seems to disappear.
     */
    const revealStep = (field: HTMLElement) => {
      if (form.getBoundingClientRect().top < 0) {
        form.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
        field.focus({ preventScroll: true });
      } else {
        focusField(field);
      }
    };
    /** First thing to answer on a step: the chosen option for radio groups, otherwise the first field. */
    const firstField = (step: string): HTMLElement => {
      if (step === 'stay') return checked('rateId') ?? $<HTMLInputElement>('input[name="rateId"]', form)!;
      if (step === 'contact') return name;
      return travelers;
    };

    /**
     * Inline message under the field, in the site's language. The element that owns the message (the input, or the
     * fieldset of a radio group) carries data-error="<id>"; that id is listed in aria-describedby only while the
     * message is shown, because text aria-describedby references is announced even when it is hidden.
     */
    const errorOwners = (field: string) => [...form.querySelectorAll<HTMLElement>('[data-error]')]
      .filter((owner) => fieldErrors.get(field)?.id === owner.dataset.error);
    const linkError = (owner: HTMLElement, errorId: string, shown: boolean) => {
      const ids = (owner.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length) owner.setAttribute('aria-describedby', ids.join(' '));
      else owner.removeAttribute('aria-describedby');
    };
    const showFieldError = (field: string, message: string) => {
      form.querySelectorAll(`[name="${field}"]`).forEach((input) => input.setAttribute('aria-invalid', String(Boolean(message))));
      const node = fieldErrors.get(field);
      if (!node) return;
      node.textContent = message;
      node.hidden = !message;
      errorOwners(field).forEach((owner) => linkError(owner, node.id, Boolean(message)));
    };
    const fieldMessage = (control: HTMLInputElement | HTMLTextAreaElement) => (
      control.validity.valid ? '' : validationMessage(control.name, control.validity)
    );
    const fieldAnnouncer = $<HTMLElement>('#planner-field-announcer')!;
    let announceTimer: number | undefined;
    /** One polite live region for the whole form, a moment later so it doesn't talk over the next field. */
    const announceFieldError = (message: string) => {
      window.clearTimeout(announceTimer);
      announceTimer = window.setTimeout(() => { fieldAnnouncer.textContent = message; }, 250);
    };
    /** Checks only the visible step; radio groups are checked once, by name. Focuses the first problem. */
    const validatePanel = (panel: HTMLFieldSetElement) => {
      const seen = new Set<string>();
      let firstInvalid: HTMLElement | undefined;
      for (const control of panel.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[name], textarea[name]')) {
        if (control.name === 'website' || control.matches(':disabled') || seen.has(control.name)) continue;
        seen.add(control.name);
        const message = fieldMessage(control);
        showFieldError(control.name, message);
        if (message && !firstInvalid) firstInvalid = control.type === 'radio' ? (checked(control.name) ?? control) : control;
      }
      if (firstInvalid) focusField(firstInvalid);
      return !firstInvalid;
    };

    /** Trip choices survive a reload or a detour to the itinerary; personal details are never stored. */
    const saveTrip = () => {
      storage?.setItem(storageKey, JSON.stringify({
        travelers: travelers.validity.valid ? travelers.valueAsNumber : undefined,
        departure: date.value || undefined,
        rateId: currentRate()?.id,
        room: checked('room')?.value,
      }));
    };
    const restoreTrip = () => {
      const saved = parseSavedTrip(storage?.getItem(storageKey) ?? null, rates, date.min);
      if (saved.travelers) travelers.value = String(saved.travelers);
      if (saved.departure) date.value = saved.departure;
      const rateInput = saved.rateId === undefined ? null : $<HTMLInputElement>(`input[name="rateId"][value="${saved.rateId}"]`, form);
      if (rateInput) rateInput.checked = true;
      const roomInput = saved.room ? $<HTMLInputElement>(`input[name="room"][value="${saved.room}"]`, form) : null;
      if (roomInput) roomInput.checked = true;
    };

    const syncPrice = () => {
      travelerButtons.forEach((button) => {
        const count = travelers.valueAsNumber;
        const atLimit = button.dataset.travelerStep === 'down' ? count <= Number(travelers.min) : count >= Number(travelers.max);
        button.setAttribute('aria-disabled', String(atLimit));
      });
      const rate = currentRate();
      const noHotel = rate?.noHotel === true;
      if (roomField && accommodationFields) {
        accommodationFields.dataset.noHotel = String(noHotel);
        roomField.hidden = noHotel;
        roomField.disabled = noHotel;
      }
      // Each room option shows its per-person price for the chosen hotel category.
      roomPrices.forEach((node) => {
        const roomPrice = rate && !rate.noHotel ? rate[`${node.dataset.roomPrice as Room}Price`] : null;
        node.textContent = roomPrice === null ? 'On request' : price(roomPrice);
      });
      const { unit, total, tourOnly } = currentQuote();
      breakdownNode.textContent = priceBreakdown(unit, travelerCount(), currency);
      // Before the hotel step the price assumes the preselected hotel, so say so.
      selectionNode.textContent = hasStayStep && currentStep() === 'when'
        ? `Estimated with ${currentSelection()} · choose your hotel next`
        : currentSelection();
      priceNote.hidden = !tourOnly;
      totalRow.hidden = total === null;
      totalNode.textContent = total === null ? '' : price(total);
      totalLabelNode.textContent = totalLabel(tourOnly);
      mobilePrice.textContent = price(total ?? unit);
      mobileSelection.textContent = total === null
        ? (unit === null ? currentSelection() : 'Per person')
        : totalLabel(tourOnly);
    };

    const fillSummary = () => {
      const { unit, total, tourOnly } = currentQuote();
      const values: Record<string, string> = {
        selection: currentSelection(),
        departure: departureLabel(date.value),
        travelers: travelersLabel(travelers.valueAsNumber),
        'total-label': totalLabel(tourOnly),
        price: price(total),
        unit: unit === null ? '' : `${price(unit)} per person`,
      };
      summaryNote.hidden = !tourOnly;
      summaryUnit.hidden = unit === null;
      // Rows can be absent (no hotel row on tours without hotels): fill what exists, never stop at a missing one.
      Object.entries(values).forEach(([key, value]) => {
        const node = $<HTMLElement>(`#summary-${key}`);
        if (node) node.textContent = value;
      });
    };

    const showStep = (index: number) => {
      stepIndex = index;
      const step = currentStep();
      const isLast = index === steps.length - 1;
      panels.forEach((panel, id) => { panel.hidden = id !== step; });
      stepItems.forEach((item, itemIndex) => {
        item.dataset.state = itemIndex < index ? 'done' : itemIndex === index ? 'current' : 'todo';
        if (itemIndex === index) item.setAttribute('aria-current', 'step');
        else item.removeAttribute('aria-current');
      });
      planner.dataset.step = step;
      stepAnnouncement.textContent = `Step ${index + 1} of ${steps.length}: ${stepTitles[step] ?? step}`;
      syncPrice();
      if (step === 'contact') fillSummary();
      // The contact step has its own summary, so the running estimate steps aside.
      estimate.hidden = step === 'contact';
      back.hidden = index === 0;
      sendLabel.textContent = isLast ? 'Send reservation request' : 'Continue';
      clearError();
      revealStep(firstField(step));
    };

    const submitRequest = async () => {
      const payload = bookingPayload({
        tourSlug,
        rate: currentRate(),
        room: currentRoom(),
        departure: date.value,
        travelers: travelers.value,
        name: name.value,
        email: email.value,
        phone: phone.value,
        message: message.value,
        website: website.value,
      });
      const signature = JSON.stringify(payload);
      if (!lastSubmission || lastSubmission.signature !== signature) lastSubmission = { signature, requestId: crypto.randomUUID() };
      isSubmitting = true;
      send.disabled = true;
      back.disabled = true;
      form.setAttribute('aria-busy', 'true');
      sendLabel.textContent = 'Sending request…';
      status.textContent = 'Sending your reservation request…';

      try {
        const response = await fetch('/api/bookings', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ ...payload, requestId: lastSubmission.requestId }),
          signal: AbortSignal.timeout(30_000),
        });
        const { reference: bookingReference } = readBookingResponse(response.ok, await response.json().catch(() => null));
        sent = true;
        storage?.removeItem(storageKey);
        form.hidden = true;
        success.hidden = false;
        planner.dataset.step = 'sent';
        stepItems.forEach((item) => { item.dataset.state = 'done'; item.removeAttribute('aria-current'); });
        stepAnnouncement.textContent = 'Request sent';
        if (bookingReference) {
          const reference = $<HTMLElement>('#planner-reference')!;
          reference.textContent = `Reference: ${bookingReference}`;
          reference.hidden = false;
        }
        focusField(successTitle);
      } catch (failure) {
        error.textContent = failureMessage(failure);
        error.hidden = false;
        status.textContent = '';
        focusField(error);
      } finally {
        isSubmitting = false;
        send.disabled = false;
        back.disabled = false;
        form.removeAttribute('aria-busy');
        if (!sent) sendLabel.textContent = 'Send reservation request';
      }
    };

    date.min = todayInPeru();
    restoreTrip();
    accommodationFields?.addEventListener('change', syncPrice);
    travelers.addEventListener('input', syncPrice);
    travelerButtons.forEach((button) => button.addEventListener('click', () => {
      if (button.getAttribute('aria-disabled') === 'true') return;
      if (button.dataset.travelerStep === 'down') travelers.stepDown();
      else travelers.stepUp();
      travelers.dispatchEvent(new Event('input', { bubbles: true }));
    }));
    // Open the native calendar from anywhere in the field.
    date.addEventListener('click', () => {
      try { date.showPicker(); } catch { /* unsupported, or already open: native behaviour remains */ }
    });
    form.addEventListener('input', clearError);
    // Validation timing: while typing only clear a fixed error; check when the traveler leaves a field they edited;
    // a "Continue" or "Send" checks the whole step and moves focus to the first problem (validatePanel).
    const edited = new WeakSet<EventTarget>();
    const isField = (target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement => (
      (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && Boolean(target.name) && target.name !== 'website'
    );
    const clearIfFixed = (event: Event) => {
      if (!isField(event.target)) return;
      edited.add(event.target);
      if (fieldErrors.get(event.target.name)?.hidden === false && event.target.validity.valid) showFieldError(event.target.name, '');
    };
    form.addEventListener('input', clearIfFixed);
    form.addEventListener('change', clearIfFixed);
    form.addEventListener('focusout', (event) => {
      if (!isField(event.target) || !edited.has(event.target) || event.target.type === 'radio') return;
      const message = fieldMessage(event.target);
      showFieldError(event.target.name, message);
      if (message) announceFieldError(message);
    });
    form.addEventListener('change', saveTrip);
    travelers.addEventListener('input', saveTrip);
    planner.querySelectorAll<HTMLButtonElement>('[data-edit-step]').forEach((button) => button.addEventListener('click', () => {
      const index = steps.indexOf(button.dataset.editStep!);
      if (index >= 0 && !isSubmitting) showStep(index);
    }));
    back.addEventListener('click', () => { if (!isSubmitting && stepIndex > 0) showStep(stepIndex - 1); });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (isSubmitting || sent) return;
      // The form is `novalidate`: only the visible step is checked, so hidden steps never block "Continue".
      const panel = panels.get(currentStep());
      if (!panel || !validatePanel(panel)) return;
      if (stepIndex < steps.length - 1) showStep(stepIndex + 1);
      else void submitRequest();
    });

    syncPrice();

    if ('IntersectionObserver' in window) {
      const hideBarAt = 0.3;
      this.#observer = new IntersectionObserver(([entry]) => {
        mobileBar.hidden = entry.isIntersecting && entry.intersectionRatio >= hideBarAt;
      }, { rootMargin: '-76px 0px -80px', threshold: hideBarAt });
      this.#observer.observe(planner);
    }

    // "Plan my trip" in the aside card and the mobile bar: jump to the form and put the cursor in the current step.
    document.querySelectorAll<HTMLAnchorElement>('[data-open-planner]').forEach((link) => link.addEventListener('click', (event) => {
      event.preventDefault();
      planner.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
      (sent ? successTitle : firstField(currentStep())).focus({ preventScroll: true });
    }));
  }

  disconnectedCallback() {
    this.#observer?.disconnect();
  }
}

if (!customElements.get('tour-booking')) customElements.define('tour-booking', TourBookingElement);
