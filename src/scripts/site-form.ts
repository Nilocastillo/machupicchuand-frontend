import { todayInPeru } from '@/lib/booking/peru-date';
import { failureMessage } from '@/lib/booking/trip-planner';

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/**
 * DOM wiring for simple single-step forms (contact form, complaints book), rendered inside <site-form>.
 *
 * Markup contract:
 * - the <form> is `novalidate` and has `data-endpoint` (a same-origin JSON API);
 * - each control may set `data-msg-required` and `data-msg-invalid`, and textareas `data-min-length` / `data-counter`;
 * - `[data-field-error="<name>"]` holds a field's inline message; the element that owns it (input or fieldset)
 *   carries `data-error="<message id>"`;
 * - `[data-form-error]`, `[data-form-status]`, `[data-form-success]` (with optional `[data-success-code]` and
 *   `[data-copy-warning]`) and the `[data-submit-label]` inside the submit button;
 * - optional steps: `[data-step-panel]` fieldsets shown one at a time, `[data-step-indicator]` items, a
 *   `[data-step-prev]` button, and `data-next-label` on the form for the submit button's label before the last step;
 * - date inputs with `data-min-today` cannot go before today in Peru.
 */
class SiteFormElement extends HTMLElement {
  #initialized = false;

  connectedCallback() {
    const form = this.querySelector<HTMLFormElement>('form[data-endpoint]');
    if (!form || this.#initialized) return;
    this.#initialized = true;

    const $ = <T extends Element>(selector: string) => this.querySelector<T>(selector);
    const error = $<HTMLElement>('[data-form-error]')!;
    const status = $<HTMLElement>('[data-form-status]')!;
    const success = $<HTMLElement>('[data-form-success]')!;
    const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
    const submitLabel = submit.querySelector<HTMLElement>('[data-submit-label]')!;
    const finalLabel = submitLabel.textContent ?? '';
    const panels = [...form.querySelectorAll<HTMLFieldSetElement>('[data-step-panel]')];
    const indicators = [...this.querySelectorAll<HTMLElement>('[data-step-indicator]')];
    const previous = form.querySelector<HTMLButtonElement>('[data-step-prev]');
    let stepIndex = 0;
    const isLastStep = () => stepIndex >= panels.length - 1;
    const idleLabel = () => (isLastStep() ? finalLabel : form.dataset.nextLabel ?? finalLabel);
    const fieldErrors = new Map([...form.querySelectorAll<HTMLElement>('[data-field-error]')].map((node) => [node.dataset.fieldError!, node]));
    const controls = (root: ParentNode = form) => [...root.querySelectorAll<Control>('input[name], textarea[name], select[name]')]
      .filter((control) => control.name !== 'website' && !control.disabled);

    let sending = false;
    let lastSubmission: { signature: string; requestId: string } | undefined;

    const scrollBehavior = (): ScrollBehavior => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    const focusField = (node: HTMLElement) => {
      node.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
      node.focus({ preventScroll: true });
    };

    const messageFor = (control: Control): string => {
      const minLength = Number(control.dataset.minLength ?? 0);
      const empty = control.validity.valueMissing;
      if (empty) return control.dataset.msgRequired ?? 'Please fill in this field.';
      if (!control.validity.valid || (minLength && control.value.trim().length < minLength)) {
        return control.dataset.msgInvalid ?? control.dataset.msgRequired ?? 'Please check this field.';
      }
      return '';
    };

    const linkError = (owner: HTMLElement, errorId: string, shown: boolean) => {
      const ids = (owner.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length) owner.setAttribute('aria-describedby', ids.join(' '));
      else owner.removeAttribute('aria-describedby');
    };
    const showFieldError = (name: string, message: string) => {
      form.querySelectorAll(`[name="${name}"]`).forEach((input) => input.setAttribute('aria-invalid', String(Boolean(message))));
      const node = fieldErrors.get(name);
      if (!node) return;
      node.textContent = message;
      node.hidden = !message;
      form.querySelectorAll<HTMLElement>(`[data-error="${node.id}"]`).forEach((owner) => linkError(owner, node.id, Boolean(message)));
    };

    /** Checks every field of the current step (or the whole form) once, radio groups by name, and focuses the first problem. */
    const validate = () => {
      const seen = new Set<string>();
      let firstInvalid: HTMLElement | undefined;
      for (const control of controls(panels[stepIndex] ?? form)) {
        if (seen.has(control.name)) continue;
        seen.add(control.name);
        const message = messageFor(control);
        showFieldError(control.name, message);
        if (message && !firstInvalid) {
          firstInvalid = control instanceof HTMLInputElement && control.type === 'radio'
            ? form.querySelector<HTMLInputElement>(`[name="${control.name}"]:checked`) ?? control
            : control;
        }
      }
      if (firstInvalid) focusField(firstInvalid);
      return !firstInvalid;
    };

    const showStep = (index: number) => {
      stepIndex = index;
      panels.forEach((panel, panelIndex) => { panel.hidden = panelIndex !== index; });
      indicators.forEach((item, itemIndex) => {
        item.dataset.state = itemIndex < index ? 'done' : itemIndex === index ? 'current' : 'todo';
        if (itemIndex === index) item.setAttribute('aria-current', 'step');
        else item.removeAttribute('aria-current');
      });
      if (previous) previous.hidden = index === 0;
      submitLabel.textContent = idleLabel();
      error.hidden = true;
      const title = panels[index]?.querySelector<HTMLElement>('[data-step-title]');
      if (title) focusField(title);
    };
    if (panels.length) {
      panels.forEach((panel, panelIndex) => { panel.hidden = panelIndex !== 0; });
      if (previous) previous.hidden = true;
      submitLabel.textContent = idleLabel();
    }
    previous?.addEventListener('click', () => { if (!sending && stepIndex > 0) showStep(stepIndex - 1); });
    form.querySelectorAll<HTMLInputElement>('input[type="date"][data-min-today]').forEach((input) => {
      input.min = todayInPeru();
      // Open the native calendar from anywhere in the field.
      input.addEventListener('click', () => { try { input.showPicker(); } catch { /* unsupported: native behaviour remains */ } });
    });

    // Validation timing: while typing only clear a fixed error; check a field when the visitor leaves it.
    const edited = new WeakSet<EventTarget>();
    const isControl = (target: EventTarget | null): target is Control => (
      (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement)
      && Boolean(target.name) && target.name !== 'website'
    );
    const clearIfFixed = (event: Event) => {
      if (!isControl(event.target)) return;
      edited.add(event.target);
      error.hidden = true;
      if (fieldErrors.get(event.target.name)?.hidden === false && !messageFor(event.target)) showFieldError(event.target.name, '');
    };
    form.addEventListener('input', clearIfFixed);
    form.addEventListener('change', clearIfFixed);
    form.addEventListener('focusout', (event) => {
      if (!isControl(event.target) || !edited.has(event.target) || event.target.type === 'radio') return;
      showFieldError(event.target.name, messageFor(event.target));
    });

    // Live character counters ("120 / 2000").
    form.querySelectorAll<HTMLTextAreaElement>('textarea[data-counter]').forEach((textarea) => {
      const counter = form.querySelector<HTMLElement>(`#${textarea.dataset.counter}`);
      const update = () => { if (counter) counter.textContent = `${textarea.value.length} / ${textarea.maxLength}`; };
      textarea.addEventListener('input', update);
      update();
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (sending || !validate()) return;
      if (!isLastStep()) {
        showStep(stepIndex + 1);
        return;
      }
      const payload = Object.fromEntries(
        [...new FormData(form)].map(([key, value]) => [key, typeof value === 'string' ? value : '']),
      );
      const signature = JSON.stringify(payload);
      // Same content, same identifier: a retry after a timeout is delivered only once.
      if (!lastSubmission || lastSubmission.signature !== signature) lastSubmission = { signature, requestId: crypto.randomUUID() };
      sending = true;
      submit.disabled = true;
      if (previous) previous.disabled = true;
      form.setAttribute('aria-busy', 'true');
      submitLabel.textContent = 'Sending…';
      status.textContent = 'Sending your form…';
      error.hidden = true;
      try {
        const response = await fetch(form.dataset.endpoint!, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ ...payload, requestId: lastSubmission.requestId }),
          signal: AbortSignal.timeout(30_000),
        });
        const result = await response.json().catch(() => null) as Record<string, unknown> | null;
        if (!response.ok || result?.success !== true) {
          throw new Error(typeof result?.error === 'string' ? result.error : 'Your form could not be sent. Please try again.');
        }
        const code = $<HTMLElement>('[data-success-code]');
        if (code && typeof result.code === 'string') code.textContent = result.code;
        const copyWarning = $<HTMLElement>('[data-copy-warning]');
        if (copyWarning) copyWarning.hidden = result.copySent !== false;
        form.hidden = true;
        success.hidden = false;
        indicators.forEach((item) => { item.dataset.state = 'done'; item.removeAttribute('aria-current'); });
        status.textContent = '';
        focusField(success.querySelector<HTMLElement>('[tabindex="-1"]') ?? success);
      } catch (failure) {
        error.textContent = failureMessage(failure);
        error.hidden = false;
        status.textContent = '';
        focusField(error);
      } finally {
        sending = false;
        submit.disabled = false;
        if (previous) previous.disabled = false;
        form.removeAttribute('aria-busy');
        submitLabel.textContent = idleLabel();
      }
    });
  }
}

if (!customElements.get('site-form')) customElements.define('site-form', SiteFormElement);
