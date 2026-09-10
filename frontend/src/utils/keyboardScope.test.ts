import { expect, it } from 'vitest';
import { blocksStreamKeyboard } from './keyboardScope';

it('blocks editable ancestors including plaintext-only, native controls and modal focus', () => {
  for (const markup of ['<input>', '<textarea></textarea>', '<select></select>', '<div contenteditable="plaintext-only"><span></span></div>', '<div contenteditable=""><span></span></div>', '<button><span></span></button>', '<div role="dialog"><span></span></div>']) {
    const host = document.createElement('div');
    host.innerHTML = markup;
    const target = host.querySelector('span') ?? host.firstElementChild;
    expect(blocksStreamKeyboard({ target, defaultPrevented: false, isComposing: false })).toBe(true);
  }
});

it('allows stream rows but not composition, prevented events or an open modal elsewhere', () => {
  const event = { target: document.createElement('tr'), defaultPrevented: false, isComposing: false };
  expect(blocksStreamKeyboard(event)).toBe(false);
  expect(blocksStreamKeyboard({ ...event, isComposing: true })).toBe(true);
  expect(blocksStreamKeyboard({ ...event, defaultPrevented: true })).toBe(true);
  const dialog = document.createElement('dialog');
  dialog.open = true;
  document.body.append(dialog);
  expect(blocksStreamKeyboard(event)).toBe(true);
  dialog.remove();
});
