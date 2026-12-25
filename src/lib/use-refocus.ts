import { useEffect, useRef } from "react";

/**
 * A button disabled while its action runs loses the keyboard focus. Call the returned function when the action
 * starts: if the button is still there at the end (the action failed), it gets the focus back, ready to retry.
 */
export function useRefocus(pending: boolean): () => void {
  const pressed = useRef<Element | null>(null);
  useEffect(() => {
    if (pending) return;
    const button = pressed.current;
    pressed.current = null;
    if (button instanceof HTMLElement && document.activeElement === document.body) button.focus();
  }, [pending]);
  return () => {
    pressed.current = document.activeElement;
  };
}
