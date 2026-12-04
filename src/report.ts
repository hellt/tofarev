import { FOOTER, footer, marker } from './requests.js';
import { type Finding, type Manifest, type Request, type Result, RequestSchema, ResultSchema, SessionUrl, validateLocations } from './types.js';
import { ModelId } from './models.js';

// Literal text fields: encode Markdown/HTML punctuation before assembling trusted markup.
export function escape(text: string): string {
  return text.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/[&<>"'`|@\[\]()*_#!\\:]/g, c => `&#${c.charCodeAt(0)};`);
}
// Preserve explicit inline code while keeping every model-provided character literal.
// Trusted code tags also work inside HTML summaries and Markdown table cells.
export function prose(text: string, markdown = false): string {
  let output = '', offset = 0;
  for (const match of text.matchAll(/(?<!`)`([^`\r\n]+)`(?!`)/g)) {
    output += escape(text.slice(offset, match.index)) + (markdown ? '`' + match[1]!.replace(/\|/g, '\\|') + '`' : `<code>${escape(match[1]!)}</code>`);
    offset = match.index + match[0].length;
  }
  return output + escape(text.slice(offset));
}
// Reuse the model's explicit code references across titles and coverage notes.
// Also recognize dotted and mixed-case identifiers when the model omits markers.
export function formatInlineCode(result: Result): Result {
  const fields = ['title', 'problem', 'trigger', 'impact', 'suggestion'] as const;
  const values = [...result.findings.flatMap(f => fields.map(k => f[k])), ...result.coverage.notes];
  const names = new Set(values.flatMap(v => [...v.matchAll(/`([^`\r\n]+)`/g)].map(m => m[1]!)));
  const identifiers = /(?<![\w.-])(?:(?:[\w.-]+\/)+[\w.-]+\.\w+(?::\d+(?:-\d+)?)?|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+|[a-z]\w*[A-Z]\w*|[A-Z][a-z]\w*[A-Z]\w*|[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\b/g;
  for (const v of values) for (const m of v.matchAll(identifiers)) {
    if (!['GitHub', 'OpenCode', 'ToFaRev', 'Markdown', 'Mermaid', 'e.g', 'i.e'].includes(m[0])) names.add(m[0]);
  }
  const escaped = [...names].filter(n => n.length <= 200).sort((a, b) => b.length - a.length)
    .map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!escaped.length) return result;
  const pattern = new RegExp('(?<![\\w.-])(?:' + escaped.join('|') + ')(?![\\w-]|\\.[\\w])', 'g');
  const format = (v: string, limit: number) => {
    const text = v.split(/(`[^`\r\n]+`)/g).map((part, i) => i % 2 ? part : part.replace(pattern, m => '`' + m + '`')).join('');
    return text.length <= limit ? text : v;
  };
  return { ...result, findings: result.findings.map(f => ({ ...f,
    ...Object.fromEntries(fields.map(k => [k, format(f[k], k === 'title' ? 200 : 8000)])),
  })), coverage: { ...result.coverage, notes: result.coverage.notes.map(n => format(n, 2000)) } };
}
export function sourceLink(r: Pick<Request, 'repository' | 'head' | 'mergeBase'>, f: Pick<Finding, 'location'>): string {
  const sha = f.location.revision === 'head' ? r.head : r.mergeBase;
  if (!sha) throw new Error('Missing source revision');
  const encoded = f.location.path.split('/').map(p => encodeURIComponent(p).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16)}`)).join('/');
  return `[${escape(f.location.path)}:${f.location.start}-${f.location.end}](https://github.com/${r.repository}/blob/${sha}/${encoded}#L${f.location.start}-L${f.location.end})`;
}

const findingDetails = (f: Finding) => [
  ['Problem', f.problem], ['Trigger', f.trigger], ['Impact', f.impact], ['Suggested correction', f.suggestion],
] as const;

export function renderInlineFinding(r: Pick<Request, 'repository' | 'head' | 'mergeBase'>, f: Finding) {
  const limit = 1500;
  const details = findingDetails(f).map(([label, text]) => {
    const summary = text.length <= limit ? text : text.slice(0, limit).replace(/\s+\S*$/, '') + '…';
    return `**${label}:** ${prose(summary)}`;
  });
  return [`**${f.priority} - ${prose(f.title)}**`, ...details, sourceLink(r, f)].join('\n\n');
}

// Grammar v1 is deliberately restricted to GitHub-compatible, non-interactive
// flowcharts and sequence messages. This parser is versioned with the bot, and
// emits only the accepted source; it never executes Mermaid/HTML directives.
export const DIAGRAM_GRAMMAR = 1;
export function diagram(input?: string): string | null {
  if (!input || input.length > 4000) return null;
  const lines = input.trim().split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length < 2 || lines.length > 60) return null;
  const first = lines.shift()!;
  const ids = new Set<string>(); let edges = 0;
  const reserved = /^(end|subgraph|direction|click|style|classdef|class|linkstyle|flowchart|graph|loop|alt|else|par|and|opt|rect|note|activate|deactivate|create|destroy|break|critical|option)$/i;
  if (/^flowchart (TD|TB|LR|RL|BT)$/.test(first)) {
    for (const line of lines) {
      const node = line.match(/^([A-Za-z][A-Za-z0-9_]*)\["([A-Za-z0-9 ,._()/+-]{1,100})"\]$/);
      if (node) { if (reserved.test(node[1]!) || ids.has(node[1]!)) return null; ids.add(node[1]!); continue; }
      const edge = line.match(/^([A-Za-z][A-Za-z0-9_]*) --> ([A-Za-z][A-Za-z0-9_]*)$/);
      if (!edge || !ids.has(edge[1]!) || !ids.has(edge[2]!)) return null; edges++;
    }
  } else if (first === 'sequenceDiagram') {
    for (const line of lines) {
      const participant = line.match(/^participant ([A-Za-z][A-Za-z0-9_]*)(?: as [A-Za-z0-9 ,._()/+-]{1,100})?$/);
      if (participant) { if (reserved.test(participant[1]!) || ids.has(participant[1]!)) return null; ids.add(participant[1]!); continue; }
      const edge = line.match(/^([A-Za-z][A-Za-z0-9_]*)(?:->>|-->>)([A-Za-z][A-Za-z0-9_]*): [A-Za-z0-9 ,._()/+-]{1,150}$/);
      if (!edge || !ids.has(edge[1]!) || !ids.has(edge[2]!)) return null; edges++;
    }
  } else return null;
  return edges ? [first, ...lines].join('\n') : null;
}

export function renderReport(request: Request, result: Result | null, manifest: Manifest | null,
  options: { notes?: string[]; currentHead?: string; currentBase?: string; maxBytes?: number; sessionUrl?: string; sharingEnabled?: boolean;
    sessionSyncPending?: boolean; model?: string; modelError?: string; reviewId?: number; inlineNotice?: string } = {}): { body: string; request: Request } {
  const model = options.model ? ModelId.parse(options.model) : undefined;
  const r = RequestSchema.parse(request);
  if (options.sessionUrl) SessionUrl.parse(options.sessionUrl);
  const checked = result && manifest ? formatInlineCode(validateLocations(ResultSchema.parse(result), manifest)) : null;
  const notes = [...new Set([...(options.notes ?? []), ...(checked?.coverage.notes ?? []), ...(manifest?.notes ?? [])])];
  let findings = [...(checked?.findings ?? [])].sort((a, b) => a.priority.localeCompare(b.priority) || a.location.path.localeCompare(b.location.path) || a.location.start - b.location.start);
  const total = findings.length;
  let shownNotes = Math.min(8, notes.length);
  const maxBytes = options.maxBytes ?? 60_000;
  for (;;) {
    const omitted = total - findings.length;
    r.state = !checked ? 'failed' : (!checked.coverage.complete || manifest?.incomplete || options.notes?.length || omitted) ? 'partial' : 'completed';
    let body = `${marker(r)}\n## ToFaRev review — ${r.state}\n\n`;
    if (r.head) body += `Reviewed [${r.head.slice(0, 12)}](https://github.com/${r.repository}/commit/${r.head})${model ? ` with \`${model}\`` : ''} · `;
    if (options.sessionUrl) body += `[Session log](${options.sessionUrl}) · `;
    body += `[Workflow run](${r.runUrl})`;
    if (Number.isSafeInteger(options.reviewId) && options.reviewId! > 0) {
      body += ` · [Inline review](https://github.com/${r.repository}/pull/${r.pr}#pullrequestreview-${options.reviewId})`;
    }
    body += '\n\n';
    if (options.sessionUrl && options.sessionSyncPending) body += 'The live session link is retained. Final report synchronization could not be confirmed; finding details are included below.\n\n';
    if (options.currentHead && options.currentHead !== r.head) body += '**Newer commits are present; they were not reviewed.**\n\n';
    if (options.currentBase && options.currentBase !== r.base) body += '**The target branch moved. This report uses the recorded comparison.**\n\n';
    if (r.state === 'partial') body += '**Partial review. The findings below do not cover all changes.**\n\n';
    if (r.state === 'failed') body += '**Review could not be completed. This is not a clean review.**\n\n';
    if (options.modelError) body += `${prose(options.modelError)}\n\n`;
    if (options.inlineNotice) body += `${prose(options.inlineNotice)}\n\n`;
    if (omitted) body += `**${omitted} findings omitted to fit the comment size limit.**\n\n`;
    if (findings.length) {
      body += '| Finding | Location |\n| --- | --- |\n';
      for (const f of findings) body += `| **${f.priority} - ${prose(f.title)}** | ${sourceLink(r, f)} |\n`;
      body += '\n## Detailed findings:\n\n';
      for (const f of findings) {
        body += `<details>\n<summary>${f.priority} - ${prose(f.title)}</summary>\n\n**Location:** ${sourceLink(r, f)}\n\n`;
        for (const [label, content] of findingDetails(f)) {
          body += `**${label}:** ${prose(content)}\n\n`;
        }
        const d = diagram(f.diagram); if (d) body += `\`\`\`mermaid\n${d}\n\`\`\`\n\n`;
        body += '</details>\n\n';
      }
    } else if (checked && !omitted) body += options.reviewId ? 'See the inline review for the previously published findings.\n\n'
      : r.state === 'completed' ? 'No actionable findings were found within the reviewed scope.\n\n' : 'No validated findings are available within the incomplete reviewed scope.\n\n';
    if (!options.sessionUrl && options.sharingEnabled) body += 'Review session link unavailable. Finding details are included above when available.\n\n';
    body += '<details>\n<summary>review conditions</summary>\n\nSource inspection only; PR code, tests, and benchmarks were not executed.\n\n';
    if (notes.length) {
      body += notes.slice(0, shownNotes).map(n => `- ${prose(n)}`).join('\n') + '\n';
      if (notes.length > shownNotes) body += `- ${notes.length - shownNotes} additional coverage limitations were recorded.\n`;
      body += '\n';
    }
    body += '</details>\n\n';
    body += `---\n${footer(model)}`;
    if (Buffer.byteLength(body) <= maxBytes) return { body, request: r };
    if (findings.length) findings = findings.slice(0, -1);
    else if (shownNotes) shownNotes--;
    else throw new Error('Report metadata exceeds the configured size limit');
  }
}

// Render the validated result so session readers see the same findings as GitHub.
export function renderSessionReview(request: Pick<Request, 'repository' | 'head' | 'mergeBase'>, result: Result, manifest?: Manifest): string {
  result = formatInlineCode(result);
  const text = (value: string) => {
    let rendered = '', offset = 0;
    for (const match of value.matchAll(/`?((?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.[A-Za-z0-9]+)(?::(\d+)(?:-(\d+))?)?`?/g)) {
      const reference = match[1]!, revision = reference.startsWith('base/') ? 'base' : 'head';
      const path = reference.replace(/^(head|base)\//, '');
      const candidates = manifest?.files.filter(f => f.revision === revision &&
        (f.path === path || (!path.includes('/') && f.path.endsWith('/' + path)))) ?? [];
      const file = candidates.length === 1 ? candidates[0] : undefined;
      const start = Number(match[2] ?? 1), end = Number(match[3] ?? start);
      if (!file || start < 1 || end < start || end > file.lines) continue;
      rendered += prose(value.slice(offset, match.index), true);
      const link = sourceLink(request, { location: { revision, path: file.path, start, end } });
      rendered += '[' + prose('`' + match[0].replace(/^`|`$/g, '') + '`', true) + link.slice(link.indexOf(']('));
      offset = match.index + match[0].length;
    }
    return rendered + prose(value.slice(offset), true);
  };
  const findings = [...result.findings].sort((a, b) => a.priority.localeCompare(b.priority));
  let body = `# ToFaRev review

${result.coverage.complete ? 'Review complete within the supplied scope.' : '**Partial review. Some analysis remains unfinished.**'}

Source inspection only; PR code, tests, and benchmarks were not executed.

`;
  if (findings.length) {
    body += '| Finding | Location |\n| --- | --- |\n';
    for (const f of findings) body += `| **${f.priority} - ${text(f.title)}** | ${sourceLink(request, f)} |\n`;
    for (const f of findings) {
      body += `\n## ${f.priority} - ${text(f.title)}\n\n**Location:** ${sourceLink(request, f)}\n\n`;
      for (const [label, content] of [['Problem', f.problem], ['Trigger', f.trigger], ['Impact', f.impact], ['Suggested correction', f.suggestion]]) {
        body += `**${label}:** ${text(content!)}\n\n`;
      }
      const d = diagram(f.diagram); if (d) body += '\x60\x60\x60mermaid\n' + d + '\n\x60\x60\x60\n';
    }
  } else body += 'No supported findings were reported within the reviewed scope.\n\n';
  body += '\n## Coverage\n\n' + result.coverage.notes.map(n => `- ${text(n)}`).join('\n') + `\n\n---\n${FOOTER}\n\n`;
  return body + '\x60\x60\x60json\n' + JSON.stringify(result, null, 2) + '\n\x60\x60\x60';
}
