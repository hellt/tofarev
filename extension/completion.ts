import { MENTION_COMMANDS, MENTION_HANDLES, MODEL_ARGUMENT, MODEL_ASSIGNMENT } from '../src/command-syntax.js';
import type { ModelOption } from '../src/model-registry.js';

export type Option = { label: string; text: string; detail?: string; continue?: true };
export type Completion = { start: number; end: number; options: Option[] };
const ASSIGNMENT = new RegExp(String.raw`^${MODEL_ARGUMENT}[ \t]*=[ \t]*`);

export function complete(draft: string, start: number, end: number, models: readonly ModelOption[]): Completion | undefined {
  if (/[\r\n]/.test(draft)) return;
  const prefix = /^[ \t]*(@[\w-]+)[ \t]+([a-z]*)/i.exec(draft);
  if (!prefix) return;
  const [command, handle, verb] = prefix;
  if (!handle || verb === undefined || !MENTION_HANDLES.some(known => handle.toLowerCase() === known)) return;

  const verbStart = command.length - verb.length;
  const suffix = draft.slice(command.length);
  if (suffix && !/^[ \t]/.test(suffix)) return;

  function match(from: number, to: number, options: readonly Option[]): Completion | undefined {
    if (start < from || end > to) return;
    const typed = draft.slice(from, start).toLowerCase();
    const choices = options.filter(option => option.label.startsWith(typed));
    if (choices.length) return { start: from, end: to, options: choices };
  }

  if (end <= command.length) {
    const commands: Option[] = MENTION_COMMANDS
      .filter(option => !suffix.trim() || option === 'review')
      .map(label => label === 'review' && !suffix ? { label, text: `${label} `, continue: true } : { label, text: label });
    return match(verbStart, command.length, commands);
  }
  if (verb !== 'review') return;

  const spacing = /^[ \t]+/.exec(suffix)?.[0];
  if (!spacing) return;
  const argumentStart = command.length + spacing.length;
  const argument = draft.slice(argumentStart);
  const assignment = ASSIGNMENT.exec(argument)?.[0];
  if (assignment) {
    const valueStart = argumentStart + assignment.length;
    const value = /^([a-z0-9.-]*)[ \t]*$/i.exec(draft.slice(valueStart))?.[1];
    if (value === undefined) return;
    return match(valueStart, valueStart + value.length, models.map(({ selector, id, family }) => ({
      label: selector, text: selector, detail: family ? `Latest · ${id}` : id,
    })));
  }
  if (!/^[a-z]*$/i.test(argument)) return;
  return match(argumentStart, draft.length, [{ label: MODEL_ASSIGNMENT, text: MODEL_ASSIGNMENT, continue: true }]);
}
