export interface PrecomputedRuleset {
  id: string;
  name: string;
  linkUrl: string;
  homeUrl: string;
  content: string;
  metrics: {
    words: number;
    uniqueWordCount: number;
    wordCounts: Record<string, number>;
  };
}

interface ParsedTemplateFile {
  id: string;
  name: string;
  linkUrl: string;
  homeUrl: string;
  content: string;
}

function parseTemplateFile(path: string, rawText: string): ParsedTemplateFile {
  const lines = rawText.split(/\r?\n/);
  const filename = path.split('/').pop() || 'template';
  const name = filename.endsWith('.txt') ? filename.slice(0, -4) : filename;

  const id = lines[0]?.trim() || name;
  const linkUrl = lines[1]?.trim() || '#';
  const homeUrl = lines[2]?.trim() || '#';
  const content = lines.slice(3).join('\n').trim();

  return {
    id,
    name,
    linkUrl,
    homeUrl,
    content,
  };
}

function buildMetrics(content: string) {
  const tokens = content
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);

  const wordCountsMap = new Map<string, number>();
  for (const token of tokens) {
    wordCountsMap.set(token, (wordCountsMap.get(token) || 0) + 1);
  }

  return {
    words: tokens.length,
    uniqueWordCount: wordCountsMap.size,
    wordCounts: Object.fromEntries(wordCountsMap),
  };
}

export async function loadNomicTemplateRulesets(): Promise<PrecomputedRuleset[]> {
  const templateModules = import.meta.glob('./nomic_templates/*', {
    query: '?raw',
    import: 'default',
  }) as Record<string, () => Promise<string>>;

  const entries = await Promise.all(
    Object.entries(templateModules).map(async ([path, loadRaw]) => {
      const rawText = await loadRaw();
      const parsed = parseTemplateFile(path, rawText);
      return {
        id: parsed.id,
        name: parsed.name,
        linkUrl: parsed.linkUrl,
        homeUrl: parsed.homeUrl,
        content: parsed.content,
        metrics: buildMetrics(parsed.content),
      };
    })
  );

  return entries.sort(
    (a, b) => a.metrics.words - b.metrics.words || a.name.localeCompare(b.name)
  );
}

export async function exportPrecomputedTemplatesTs(): Promise<void> {
  const exportData = await loadNomicTemplateRulesets();

  const tsContent = `// Auto-generated precomputed template ruleset data
export interface PrecomputedRuleset {
  id: string;
  name: string;
  linkUrl: string;
  homeUrl: string;
  content: string;
  metrics: {
    words: number;
    uniqueWordCount: number;
    wordCounts: Record<string, number>;
  };
}

export const PRECOMPUTED_RULESETS: PrecomputedRuleset[] = ${JSON.stringify(exportData, null, 2)};
`;

  const blob = new Blob([tsContent], { type: 'text/typescript' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = 'precomputedTemplates.ts';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}