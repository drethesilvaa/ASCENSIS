/**
 * The app's own confirmations and menus, in place of the phone's system dialogs.
 *
 * `dialog.alert`  a centred confirmation or notice (same arguments as `Alert.alert`).
 * `dialog.menu`   a bottom sheet of choices, with Cancel apart at the bottom.
 * `dialog.prompt` a confirmation with one text field (works on Android too).
 *
 * `DialogHost` (mounted once in the root layout) draws whatever is requested here.
 * Do not call `Alert.alert` / `Alert.prompt` anywhere else; `test/dialog-native.test.ts` checks.
 */

export type DialogButtonStyle = 'default' | 'cancel' | 'destructive';

export interface DialogButton {
  text: string;
  style?: DialogButtonStyle;
  onPress?: () => void;
}

export interface PromptButton {
  text: string;
  style?: DialogButtonStyle;
  onPress?: (value: string) => void;
}

export interface DialogOptions {
  /** Back button or a tap outside closes it. Default true. */
  cancelable?: boolean;
  /** Runs when it is closed without choosing a button. Defaults to the Cancel button's action. */
  onDismiss?: () => void;
}

export type DialogRequest =
  | { kind: 'alert'; title: string; message?: string; buttons: DialogButton[]; options: DialogOptions }
  | { kind: 'menu'; title: string; message?: string; buttons: DialogButton[]; options: DialogOptions }
  | { kind: 'prompt'; title: string; message?: string; buttons: PromptButton[]; defaultValue: string; options: DialogOptions };

interface State { current: DialogRequest | null; queue: DialogRequest[] }

let state: State = { current: null, queue: [] };
const listeners = new Set<() => void>();
const set = (next: State) => { state = next; listeners.forEach((l) => l()); };

export const subscribeDialog = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const currentDialog = () => state.current;

function enqueue(request: DialogRequest) {
  if (state.current) set({ ...state, queue: [...state.queue, request] });
  else set({ ...state, current: request });
}

/** Closes the open dialog and shows the next one waiting, if any. Call before running a button's action so a follow-up dialog replaces this one without a flash. */
export function closeDialog() {
  const [next, ...rest] = state.queue;
  set({ current: next ?? null, queue: rest });
}

const OK: DialogButton[] = [{ text: 'OK' }];

export const dialog = {
  alert(title: string, message?: string, buttons?: DialogButton[], options: DialogOptions = {}) {
    enqueue({ kind: 'alert', title, message, buttons: buttons?.length ? buttons : OK, options });
  },
  menu(title: string, message: string | undefined, buttons: DialogButton[], options: DialogOptions = {}) {
    enqueue({ kind: 'menu', title, message, buttons, options });
  },
  prompt(title: string, message: string | undefined, buttons: PromptButton[], defaultValue = '', options: DialogOptions = {}) {
    enqueue({ kind: 'prompt', title, message, buttons, defaultValue, options });
  },
};
