export function focusFirstError() {
  // Wait for validation messages to render and the fieldset to be enabled.
  requestAnimationFrame(() => {
    const form = document.getElementById("ruleset-form");

    const firstError = form?.querySelector<HTMLElement>(
      '[aria-invalid="true"]:not(:disabled), [data-slot="field-error"][tabindex="-1"]',
    );

    firstError?.focus();
  });
}
