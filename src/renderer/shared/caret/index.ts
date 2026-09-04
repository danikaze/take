import { useCallback, useEffect, useRef } from 'react';

/**
 * Caret preservation for controlled text inputs whose value is replaced
 * programmatically (the `↑`/`↓` stepping in `NumberInput`/`TimecodeInput`):
 * when React commits the new value it rewrites the input's `value`, which
 * drops the caret to the end of the text.
 */

/**
 * Keeps an input's caret where the caller wants it across a programmatic
 * value change. The returned scheduler is called inside the event handler
 * (before the state update renders) with the caret position the NEXT render
 * should show; an after-render effect then puts the caret back once the new
 * value is committed to the DOM.
 *
 * @returns The restore scheduler for this component instance.
 */
export function useCaretRestore(): (
  input: HTMLInputElement,
  caret: number
) => void {
  const pending = useRef<
    { input: HTMLInputElement; caret: number } | undefined
  >(undefined);

  useEffect(() => {
    if (!pending.current) return;
    const { input, caret } = pending.current;
    pending.current = undefined;
    input.setSelectionRange(caret, caret);
  });

  return useCallback((input, caret) => {
    pending.current = { input, caret };
  }, []);
}
