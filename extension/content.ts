import { complete, type Completion, type Option } from './completion.js';
import { isConversation, REGISTRY_MESSAGE } from './scope.js';

const EDITOR = 'textarea#new_comment_field, form.js-new-comment-form textarea[name="comment[body]"], form#new_comment_form textarea';
const MENU = 'tofarev-completion';

let route: string | null = null;
let editor: HTMLTextAreaElement | null = null;
let registry: RegistryReply = null;
let loading: Promise<RegistryReply> | undefined;
let menu: HTMLElement | null = null;
let selection: Completion | undefined;
let active = 0;
let composing = false;
let previousDraft: string | undefined;
let dismissedDraft: string | undefined;
let attributes: [string, string | null][] = [];

function draftKey(target: HTMLTextAreaElement) {
  return JSON.stringify([target.value, target.selectionStart, target.selectionEnd]);
}

function close() {
  if (menu) {
    for (const [name, value] of attributes) {
      if (value === null) editor?.removeAttribute(name);
      else editor?.setAttribute(name, value);
    }
    menu.remove();
    menu = null;
  }
  selection = undefined;
}

function position() {
  if (!editor || !menu) return;
  const rect = editor.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom;
  const above = rect.top;
  const top = below >= Math.min(menu.scrollHeight + 10, 240) || below >= above;
  menu.style.left = `${Math.max(4, rect.left)}px`;
  menu.style.width = `${Math.max(0, Math.min(rect.width, window.innerWidth - Math.max(4, rect.left) - 4))}px`;
  menu.style.maxHeight = `${Math.max(0, Math.min(230, (top ? below : above) - 8))}px`;
  menu.style.top = top ? `${rect.bottom + 4}px` : 'auto';
  menu.style.bottom = top ? 'auto' : `${window.innerHeight - rect.top + 4}px`;
}

function highlight(index: number) {
  if (!editor || !menu) return;
  active = index;
  for (const [i, row] of Array.from(menu.children).entries()) row.setAttribute('aria-selected', String(i === active));
  const chosen = menu.children[active]!;
  editor.setAttribute('aria-activedescendant', chosen.id);
  chosen.scrollIntoView({ block: 'nearest' });
}

function accept(option: Option) {
  if (!editor || !selection) return;
  editor.setRangeText(option.text, selection.start, selection.end, 'end');
  dismissedDraft = option.continue ? undefined : draftKey(editor);
  previousDraft = undefined;
  editor.dispatchEvent(new Event('input', { bubbles: true }));
}

function show(target: HTMLTextAreaElement, choices: Completion) {
  menu = document.createElement('div');
  menu.id = MENU;
  menu.setAttribute('role', 'listbox');
  menu.setAttribute('aria-label', 'ToFaRev suggestions');
  choices.options.forEach((option, index) => {
    const row = document.createElement('div');
    row.id = `${MENU}-${index}`;
    row.setAttribute('role', 'option');
    const label = document.createElement('strong');
    label.textContent = option.label;
    row.append(label);
    if (option.detail) {
      const detail = document.createElement('span');
      detail.textContent = option.detail;
      row.append(detail);
    }
    row.addEventListener('pointerdown', event => event.preventDefault());
    row.addEventListener('click', () => accept(option));
    menu!.append(row);
  });
  attributes = ['aria-controls', 'aria-autocomplete', 'aria-activedescendant']
    .map(name => [name, target.getAttribute(name)]);
  target.setAttribute('aria-controls', MENU);
  target.setAttribute('aria-autocomplete', 'list');
  document.body.append(menu);
  position();
  highlight(0);
}

function refresh() {
  if (!editor || document.activeElement !== editor || !registry || composing) {
    close();
    previousDraft = undefined;
    return;
  }
  const key = draftKey(editor);
  if (previousDraft === key) return;
  previousDraft = key;
  close();
  if (dismissedDraft === key) return;
  dismissedDraft = undefined;
  selection = complete(editor.value, editor.selectionStart, editor.selectionEnd, registry);
  if (selection) show(editor, selection);
}

function syncPage() {
  const next = isConversation(new URL(location.href), CALLER_REPOSITORY) ? location.pathname : null;
  if (next !== route) {
    route = next;
    registry = null;
    loading = undefined;
    if (route) {
      const pending = chrome.runtime.sendMessage(REGISTRY_MESSAGE);
      loading = pending;
      void pending.then(options => {
        if (loading !== pending) return;
        registry = options;
        refresh();
      }).catch(() => undefined);
    }
  }
  const target = route ? document.querySelector<HTMLTextAreaElement>(EDITOR) : null;
  if (editor !== target) {
    close();
    editor = target;
    composing = false;
    previousDraft = undefined;
    dismissedDraft = undefined;
  }
  refresh();
}

document.addEventListener('keydown', event => {
  if (event.target !== editor || !editor || !selection || event.isComposing
    || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const { options } = selection;
  switch (event.key) {
    case 'Escape':
      dismissedDraft = draftKey(editor);
      close();
      break;
    case 'ArrowDown':
      highlight((active + 1) % options.length);
      break;
    case 'ArrowUp':
      highlight((active + options.length - 1) % options.length);
      break;
    case 'Tab':
    case 'Enter':
      accept(options[active]!);
      break;
    default:
      return;
  }
  event.preventDefault();
  event.stopPropagation();
}, true);

for (const name of ['focusin', 'input', 'selectionchange', 'pointerup', 'keyup']) document.addEventListener(name, refresh);
document.addEventListener('focusout', event => {
  if (event.target !== editor) return;
  close();
  previousDraft = undefined;
});
document.addEventListener('compositionstart', event => {
  if (event.target !== editor) return;
  composing = true;
  refresh();
});
document.addEventListener('compositionend', event => {
  if (event.target !== editor) return;
  composing = false;
  refresh();
});
document.addEventListener('scroll', position, true);
window.addEventListener('resize', position);
window.addEventListener('popstate', syncPage);
document.addEventListener('turbo:load', syncPage);
new MutationObserver(syncPage).observe(document.documentElement, { subtree: true, childList: true });
syncPage();
