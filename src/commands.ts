import { MENTION_COMMANDS, MENTION_HANDLES, MODEL_ARGUMENT } from './command-syntax.js';
import { Selector } from './models.js';

export type Command = { verb: 'review'; model?: string } | { verb: 'help'; model?: never };

const COMMAND = new RegExp(String.raw`^(\S+)[ \t]+(${MENTION_COMMANDS.join('|')})(?:[ \t]+${MODEL_ARGUMENT}[ \t]*=[ \t]*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\r\n]*)))?$`);

export function parseCommand(body: string): Command | null {
  const match = body.trim().match(COMMAND);
  if (!match) return null;
  const [, handle, verb, doubleQuoted, singleQuoted, unquoted] = match;
  const prefix = handle!.toLowerCase();
  const mention = MENTION_HANDLES.some(value => value === prefix);
  const raw = doubleQuoted ?? singleQuoted ?? unquoted;
  if (verb === 'help') return mention && raw === undefined ? { verb } : null;
  if (!mention && prefix !== '/tofarev') return null;
  if (raw === undefined) return { verb: 'review' };
  const model = Selector.safeParse(raw);
  return model.success ? { verb: 'review', model: model.data } : null;
}
