/**
 * Shared form styles (booking, contact and complaints forms): one field height (48px), one radius, one gold focus halo.
 * `outline-hidden` keeps a transparent outline so forced-colors mode still paints a focus ring.
 */
export const label = 'mb-2 flex items-center gap-1.5 text-small font-medium text-ink';
export const focusRing = 'focus-visible:border-ink focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-gold/45';
export const control = `min-h-12 w-full min-w-0 rounded-lg border border-ink/60 bg-paper px-3.5 py-2 text-control leading-normal text-ink scheme-light transition-[border-color,box-shadow] hover:border-ink/80 aria-[invalid=true]:border-danger-dark aria-[invalid=true]:bg-danger-tint ${focusRing}`;
export const fieldError = 'mt-1.5 text-small font-medium text-danger-dark';
export const fieldHint = 'mt-1.5 text-caption text-muted';
// Gold, like "Plan my trip" on the home page; red stays reserved for errors.
export const primaryButton = 'group/cta flex min-h-13 items-center justify-center gap-2.5 rounded-lg bg-gold px-6 py-3 text-control leading-normal font-semibold text-ink-deep shadow-[0_8px_20px_-12px_var(--color-gold-dark)] transition-[background-color,box-shadow] hover:bg-gold-dark focus-visible:outline-offset-3 disabled:cursor-progress disabled:opacity-65 motion-reduce:transition-none';
export const ctaArrow = 'shrink-0 transition-transform duration-200 group-hover/cta:translate-x-0.5 motion-reduce:transition-none';
/** Bordered radio option with a title and a short description; checked state follows `has-checked`. */
export const choiceOption = 'flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border border-border bg-paper px-4 py-3 transition-[border-color,background-color,box-shadow] hover:border-ink/45 has-checked:border-ink has-checked:bg-gold/10 has-checked:shadow-[inset_0_0_0_1px_var(--color-ink)] has-focus-visible:ring-4 has-focus-visible:ring-gold/45 motion-reduce:transition-none';
export const formError = 'mt-4 rounded-lg border border-danger bg-danger-tint px-3.5 py-3 text-body leading-[1.6] text-danger-dark';

// Minimal, centered step forms (contact form, complaints book).
export const capsLabel = 'mb-2 flex items-center gap-1.5 text-small font-semibold tracking-[.06em] text-ink uppercase';
export const optionalTag = 'font-normal tracking-normal text-muted normal-case';
export const stepTitle = 'text-center font-display text-h3 font-medium outline-none';
export const stepIntro = 'mx-auto mt-2 mb-8 max-w-xl text-center text-body text-muted';
export const secondaryButton = 'flex min-h-13 items-center justify-center gap-2 rounded-lg border border-ink/60 px-6 font-medium text-ink transition-colors hover:bg-surface-muted disabled:opacity-65 motion-reduce:transition-none';
/** Radio option on a soft tile, centered, for short choices (hotel quality, claim type). */
export const choiceTile = 'grid cursor-pointer justify-items-center gap-2 rounded-xl bg-surface-muted px-4 py-5 text-center transition-[background-color,box-shadow] hover:bg-gold/10 has-checked:bg-gold/15 has-checked:shadow-[inset_0_0_0_1.5px_var(--color-ink)] has-focus-visible:ring-4 has-focus-visible:ring-gold/45 motion-reduce:transition-none';
