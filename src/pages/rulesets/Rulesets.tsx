import React, { useState, useMemo } from 'react';
import {
  HELP_TEXTS,
  calculateJaccardSimilarity,
  formatSizeComparison,
  getDistinctTopWords,
} from './sections/rulesetAnalysis';
import { getDateColor, formatRelativeAge } from '../../utils/dateUtils';
import { useRulesetData } from './sections/useRulesetData';
import { useManifest } from '../../useManifest';

interface PlayerCountParts {
  oldest: number;
  diff: number | null;
}

const MAX_BAR_HEIGHT_PX = 48;

const extractNgrams = (content: string, n: number): Map<string, number> => {
  const tokens = content
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !/\d/.test(w) && !w.startsWith('http'));

  const counts = new Map<string, number>();
  for (let i = 0; i <= tokens.length - n; i++) {
    const ngram = tokens.slice(i, i + n).join(' ');
    counts.set(ngram, (counts.get(ngram) || 0) + 1);
  }
  return counts;
};

const getPlayerCountParts = (counts?: number[]): PlayerCountParts | null => {
  if (!Array.isArray(counts) || counts.length === 0) return null;
  const oldest = counts[0];
  if (counts.length === 1) {
    return { oldest, diff: null };
  }
  const latest = counts[counts.length - 1];
  return { oldest, diff: latest - oldest };
};

const renderPlayerCountDisplay = (parts: PlayerCountParts | null) => {
  if (!parts) return null;
  if (parts.diff === null) {
    return <>{parts.oldest}</>;
  }

  const isPositive = parts.diff >= 0;
  const sign = isPositive ? '+' : '-';
  const deltaValue = Math.abs(parts.diff);
  const deltaColor = isPositive ? '#16a34a' : '#dc2626';

  return (
    <>
      {parts.oldest}{' '}
      <span style={{ color: deltaColor, fontWeight: 600 }}>
        {sign}
        <span style={{ marginLeft: '0.12em' }}>{deltaValue}</span>
      </span>
    </>
  );
};

const getColumnTooltip = (indexFromEnd: number, count: number) => {
  const playerLabel = count === 1 ? 'player' : 'players';
  if (indexFromEnd === 0) {
    return `${count} active ${playerLabel} (latest update)`;
  }
  if (indexFromEnd === 1) {
    return `${count} active ${playerLabel} (1 week older than latest update)`;
  }
  return `${count} active ${playerLabel} (${indexFromEnd} weeks older than latest update)`;
};

export function RulesetAnalysisView() {
  const { rulesets, dataMap } = useRulesetData();
  const { manifest } = useManifest();

  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [showRawText, setShowRawText] = useState<boolean>(false);
  const [showTopWordsHelp, setShowTopWordsHelp] = useState<boolean>(false);
  const [showUniqueWordsHelp, setShowUniqueWordsHelp] = useState<boolean>(false);
  const [selectedTopWord, setSelectedTopWord] = useState<string | null>(null);
  const [similarityFilter, setSimilarityFilter] = useState<'All' | 'Games' | 'Templates'>('All');
  const [phraseLength, setPhraseLength] = useState<number>(1);

  const groupedRulesets = useMemo(
    () => ({
      Games: rulesets.filter((r) => r.category === 'Games'),
      Templates: rulesets.filter((r) => r.category === 'Templates'),
    }),
    [rulesets]
  );

  const maxRulesetWords = useMemo(() => {
    let max = 0;
    rulesets.forEach((r) => {
      const metrics = dataMap[r.id];
      if (metrics && !metrics.loading && !metrics.error && metrics.words > max) {
        max = metrics.words;
      }
    });
    return max || 1;
  }, [rulesets, dataMap]);

  const maxPlayersCount = useMemo(() => {
    let max = 0;
    rulesets.forEach((r) => {
      const counts = manifest[r.id]?.player_counts;
      const latestPlayerCount =
        Array.isArray(counts) && counts.length > 0 ? counts[counts.length - 1] : 0;
      if (typeof latestPlayerCount === 'number' && latestPlayerCount > max) {
        max = latestPlayerCount;
      }
    });
    return max || 1;
  }, [rulesets, manifest]);

  const getScaledSizePct = (words: number) => {
    if (!words || words <= 0) return 0;
    const sqrtVal = Math.sqrt(words);
    const sqrtMax = Math.sqrt(maxRulesetWords);
    return Math.min(100, Math.max(0, (sqrtVal / sqrtMax) * 100));
  };

  const currentRuleset = rulesets.find((r) => r.id === activeTabId) || null;
  const currentMetrics = currentRuleset ? dataMap[currentRuleset.id] : null;
  const currentManifest = currentRuleset ? manifest[currentRuleset.id] : undefined;

  const currentCounts = currentManifest?.player_counts;
  const visiblePlayerCounts = useMemo(() => {
    if (!Array.isArray(currentCounts) || currentCounts.length === 0) return [];
    const validCounts = currentCounts.filter(
      (c): c is number => typeof c === 'number' && !Number.isNaN(c)
    );
    return validCounts.slice(-4);
  }, [currentCounts]);

  const maxVisiblePlayerCount = useMemo(() => {
    if (visiblePlayerCounts.length === 0) return 1;
    return Math.max(...visiblePlayerCounts, 1);
  }, [visiblePlayerCounts]);

  const dateColor = useMemo(
    () => getDateColor(currentManifest?.lastModified),
    [currentManifest?.lastModified]
  );

  const relativeAge = useMemo(
    () => formatRelativeAge(currentManifest?.lastModified),
    [currentManifest?.lastModified]
  );

  const comparisons = useMemo(() => {
    if (!currentRuleset || !currentMetrics || currentMetrics.loading || currentMetrics.error) {
      return [];
    }

    return rulesets
      .filter((r) => r.id !== currentRuleset.id)
      .filter((r) => similarityFilter === 'All' || r.category === similarityFilter)
      .map((other) => {
        const otherMetrics = dataMap[other.id];
        if (!otherMetrics || otherMetrics.loading || otherMetrics.error) {
          return {
            ruleset: other,
            score: null,
            sizeText: null,
            otherWords: 0,
            indicatorColor: 'inherit',
            error: otherMetrics?.error || 'Loading...',
          };
        }

        const score = calculateJaccardSimilarity(currentMetrics.wordSet, otherMetrics.wordSet);
        const sizeText = formatSizeComparison(currentMetrics.words, otherMetrics.words);
        const indicatorColor = getDateColor(manifest[other.id]?.lastModified);

        return {
          ruleset: other,
          score,
          sizeText,
          otherWords: otherMetrics.words,
          indicatorColor,
          error: null,
        };
      })
      .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
  }, [currentRuleset, currentMetrics, dataMap, rulesets, similarityFilter, manifest]);

  const uniqueWordsWithCounts = useMemo(() => {
    if (!currentRuleset || !currentMetrics || currentMetrics.loading || currentMetrics.error) {
      return [];
    }

    const otherWordsSet = new Set<string>();
    rulesets.forEach((r) => {
      if (r.id !== currentRuleset.id && dataMap[r.id] && !dataMap[r.id].loading) {
        dataMap[r.id].wordSet.forEach((w) => otherWordsSet.add(w));
      }
    });

    const uniqueList: { word: string; count: number }[] = [];
    currentMetrics.wordSet.forEach((word) => {
      const containsDigit = /\d/.test(word);
      const isHttp = word.startsWith('http');

      if (word.length > 1 && !containsDigit && !isHttp && !otherWordsSet.has(word)) {
        uniqueList.push({
          word,
          count: currentMetrics.wordCounts.get(word) || 1,
        });
      }
    });

    return uniqueList.sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
  }, [currentRuleset, currentMetrics, dataMap, rulesets]);

  const topWords = useMemo(() => {
    if (!currentRuleset || !currentMetrics || currentMetrics.loading || currentMetrics.error) {
      return [];
    }

    const n = Math.max(1, phraseLength);
    const currentNgrams = extractNgrams(currentMetrics.content || '', n);
    const otherNgramCounts = new Map<string, number>();
    let otherTotalNgrams = 0;

    rulesets.forEach((r) => {
      if (r.id !== currentRuleset.id && dataMap[r.id] && !dataMap[r.id].loading) {
        const ngrams = extractNgrams(dataMap[r.id].content || '', n);
        ngrams.forEach((count, phrase) => {
          otherNgramCounts.set(phrase, (otherNgramCounts.get(phrase) || 0) + count);
          otherTotalNgrams += count;
        });
      }
    });

    if (otherTotalNgrams === 0) return [];

    let currentTotalNgrams = 0;
    currentNgrams.forEach((c) => {
      currentTotalNgrams += c;
    });

    const scoredList: { word: string; score: number; count: number }[] = [];

    currentNgrams.forEach((countInCurrent, phrase) => {
      const isValidWord = n === 1 ? phrase.length > 2 : true;

      if (countInCurrent >= 2 && isValidWord) {
        const countInOthers = otherNgramCounts.get(phrase) || 0;
        const frequencyInCurrent = (countInCurrent + 1) / (currentTotalNgrams + 1);
        const frequencyInOthers = (countInOthers + 1) / (otherTotalNgrams + 1);
        const score = frequencyInCurrent / frequencyInOthers;

        if (score >= 1.5) {
          scoredList.push({
            word: phrase,
            count: countInCurrent,
            score,
          });
        }
      }
    });

    return scoredList.sort((a, b) => b.score - a.score).slice(0, 150);
  }, [currentRuleset, currentMetrics, dataMap, rulesets, phraseLength]);

  const akaListWords = useMemo(
    () => getDistinctTopWords(topWords, currentRuleset?.name || '', 4),
    [topWords, currentRuleset]
  );

  const handleExportTs = () => {
    const templateRulesets = rulesets.filter((r) => r.category === 'Templates');

    const exportData = templateRulesets.map((r) => {
      const metrics = dataMap[r.id];
      return {
        id: r.id,
        name: r.name,
        linkUrl: r.linkUrl,
        homeUrl: r.homeUrl,
        content: metrics?.content || '',
        metrics: {
          words: metrics?.words || 0,
          characters: metrics?.characters || 0,
          uniqueWordCount: metrics?.wordSet?.size || 0,
          wordSet: metrics?.wordSet ? Array.from(metrics.wordSet) : [],
          wordCounts: metrics?.wordCounts ? Object.fromEntries(metrics.wordCounts) : {},
        },
      };
    });

    const tsContent = `// Auto-generated precomputed template ruleset data
export interface PrecomputedRuleset {
  id: string;
  name: string;
  linkUrl: string;
  homeUrl: string;
  content: string;
  metrics: {
    words: number;
    characters: number;
    uniqueWordCount: number;
    wordSet: string[];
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
  };

  const currentSizePct = getScaledSizePct(currentMetrics?.words || 0);
  const showRulesetAge = currentRuleset?.category !== 'Templates' && Boolean(relativeAge);
  const showPlayerColumns = visiblePlayerCounts.length > 0;
  const activeSelectedPhrase = selectedTopWord
    ? topWords.find((item) => item.word === selectedTopWord) || null
    : null;

  return (
    <div className="layout-body">
      <aside className="sidebar-nav">
        {Object.entries(groupedRulesets).map(([category, items]) => {
          if (items.length === 0) return null;
          const isTemplateCategory = category === 'Templates';

          return (
            <div key={category} className="nav-group">
              <div className="group-label">{category}</div>
              <div className="nav-list">
                {items.map((ruleset, index) => {
                  const isActive = ruleset.id === activeTabId;
                  const isTemplate = ruleset.category === 'Templates';
                  const metadata = manifest[ruleset.id];
                  const counts = metadata?.player_counts;

                  const latestPlayers =
                    !isTemplate && Array.isArray(counts) && counts.length > 0
                      ? counts[counts.length - 1]
                      : null;
                  const playerParts = !isTemplate ? getPlayerCountParts(counts) : null;

                  const playersDisplay =
                    playerParts !== null
                      ? renderPlayerCountDisplay(playerParts)
                      : !isTemplate
                        ? 'N/A'
                        : null;
                  const playerNum = latestPlayers !== null ? latestPlayers : 0;
                  const playerPct = Math.min(100, Math.max(6, (playerNum / maxPlayersCount) * 100));

                  const daysOld = metadata?.lastModified
                    ? Math.max(
                        0,
                        Math.floor(
                          (Date.now() - new Date(metadata.lastModified).getTime()) /
                            (1000 * 60 * 60 * 24)
                        )
                      )
                    : null;

                  const rankNumber = index + 1;

                  return (
                    <button
                      key={ruleset.id}
                      onClick={() => setActiveTabId(ruleset.id)}
                      className={`nav-item ${isActive ? 'active' : ''}`}
                    >
                      {!isTemplateCategory ? (
                        <span className="nav-rank-badge">#{rankNumber}</span>
                      ) : (
                        <span className="nav-template-badge">📄</span>
                      )}

                      <div className="nav-item-content">
                        <span className="nav-item-name">{ruleset.name}</span>

                        {!isTemplate && (
                          <div className="nav-item-progress-track">
                            <div
                              className="nav-item-progress-fill"
                              style={{ width: `${playerPct}%` }}
                            />
                          </div>
                        )}
                      </div>

                      <div className="nav-item-meta">
                        {!isTemplate && (
                          <span
                            className="nav-player-count"
                            title={
                              latestPlayers === null
                                ? 'Active players unknown'
                                : `${latestPlayers} Active Players (was ${counts![0]} approximately 4 weeks ago)`
                            }
                          >
                            {playersDisplay}
                          </span>
                        )}
                        {daysOld !== null && (
                          <span
                            className="nav-days-old"
                            title={`Ruleset age: ${daysOld} days old`}
                          >
                            {daysOld}d
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </aside>

      <main className="main-content">
        {!activeTabId || !currentRuleset ? (
          <div className="card welcome-card">
            <h2>Welcome to NomicHub</h2>
            <p>
              Select any game from the sidebar to dive in. Try out <strong>Crypto Dice</strong> for a
              quick roll, or check out <strong>External Resources</strong> to explore further.
            </p>
          </div>
        ) : !currentMetrics || currentMetrics.loading ? (
          <p>Loading ruleset data...</p>
        ) : currentMetrics.error ? (
          <div className="card error-card">
            <h3 className="error-title">Error Loading {currentRuleset.name}</h3>
            <p className="error-text">{currentMetrics.error}</p>
            <p className="error-footer-text">
              Sorry for the error. Please visit the new frontend on{' '}
              <a
                href="https://www.intronomic.workers.dev/"
                target="_blank"
                rel="noreferrer"
                className="error-link"
              >
                https://www.intronomic.workers.dev/ ↗
              </a>
              . I have fixed more errors there.
            </p>
          </div>
        ) : (
          <div>
            <div className="header-container">
              <div>
                <h2 className="title-primary">{currentRuleset.name}</h2>
                {akaListWords.length > 0 && (
                  <p className="aka-subtitle">
                    aka{' '}
                    {akaListWords
                      .map((word) => `${word.charAt(0).toUpperCase() + word.slice(1)} Nomic`)
                      .join(' aka ') + ' 😉'}
                  </p>
                )}
              </div>

              <div className="header-links">
                {currentRuleset.category === 'Templates' ? (
                  <span className="template-badge">Template</span>
                ) : (
                  currentRuleset.homeUrl !== '#' && (
                    <a
                      href={currentRuleset.homeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="external-link"
                    >
                      View Game ↗
                    </a>
                  )
                )}

                {currentRuleset.linkUrl !== '#' && (
                  <a
                    href={currentRuleset.linkUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="external-link"
                  >
                    View Ruleset ↗
                  </a>
                )}
              </div>
            </div>

            {(showRulesetAge || showPlayerColumns) && (
              <div className="game-status-banner">
                {showRulesetAge && (
                  <div className="status-badge-item">
                    <span className="status-label">Ruleset Age</span>
                    <span className="status-value" style={{ color: dateColor }}>
                      🗓️ {relativeAge}
                    </span>
                  </div>
                )}

                {showPlayerColumns && (
                  <div className="status-badge-item">
                    <span className="status-label">Active players in last 4 weeks</span>
                    <div className="player-bars-row">
                      {visiblePlayerCounts.map((count, idx) => {
                        const safeCount = Math.max(0, count);
                        const barHeightPx =
                          safeCount === 0
                            ? 4
                            : Math.max(
                                8,
                                Math.round((safeCount / maxVisiblePlayerCount) * MAX_BAR_HEIGHT_PX)
                              );
                        const indexFromEnd = visiblePlayerCounts.length - 1 - idx;
                        const tooltip = getColumnTooltip(indexFromEnd, count);

                        return (
                          <div
                            key={`${idx}-${count}`}
                            title={tooltip}
                            className="player-bar-column"
                          >
                            <div
                              style={{
                                width: '20px',
                                height: `${barHeightPx}px`,
                                backgroundColor: '#00b4d8',
                                borderRadius: '4px 4px 0 0',
                              }}
                            />
                            <span className="last-changed-value">{count}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="card">
              <div className="section-header similarity-header">
                <div className="section-title-group">
                  <h3 className="section-title">Top Phrases in Ruleset</h3>
                  <button
                    onClick={() => setShowTopWordsHelp(!showTopWordsHelp)}
                    className="help-button"
                    title={HELP_TEXTS.topWords(currentRuleset.name)}
                  >
                    ?
                  </button>
                </div>

                <div className="similarity-filter-group phrase-length-group">
                  <label htmlFor="phrase-length-input" className="phrase-length-label">
                    Phrase length (words):
                  </label>
                  <input
                    id="phrase-length-input"
                    type="number"
                    min={1}
                    max={20}
                    value={phraseLength}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setPhraseLength(isNaN(val) || val < 1 ? 1 : val);
                      setSelectedTopWord(null);
                    }}
                    className="phrase-length-input"
                  />
                </div>
              </div>

              {showTopWordsHelp && (
                <p className="help-text" title={HELP_TEXTS.topWords(currentRuleset.name)}>
                  {HELP_TEXTS.topWords(currentRuleset.name)}
                </p>
              )}

              <div className="words-container top-words-container">
                {topWords.length > 0 ? (
                  topWords.map(({ word, score, count }) => {
                    const textContent = `Appears ${count} times. ${score.toFixed(1)}x more frequent than in normalized ruleset.`;
                    const isSelected = selectedTopWord === word;

                    return (
                      <span
                        key={word}
                        title={textContent}
                        onClick={() => setSelectedTopWord(isSelected ? null : word)}
                        className={`word-badge help-cursor ${isSelected ? 'selected-badge' : ''}`}
                      >
                        <span>{word}</span>
                        <span className="count-pill">{count}</span>
                      </span>
                    );
                  })
                ) : (
                  <span className="empty-words-text">
                    No top phrases found for {phraseLength}-word phrase{phraseLength > 1 ? 's' : ''}.
                  </span>
                )}
              </div>

              {activeSelectedPhrase && (
                <div className="help-text top-word-detail">
                  <span>
                    <strong>{activeSelectedPhrase.word}:</strong> Appears {activeSelectedPhrase.count}{' '}
                    times. {activeSelectedPhrase.score.toFixed(1)}x more frequent than in normalized
                    ruleset.
                  </span>
                  <button
                    onClick={() => setSelectedTopWord(null)}
                    className="close-detail-button"
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>

            <div className="metrics-grid">
              <div className="metric-card">
                <div className="metric-label">Ruleset size</div>
                <div className="metric-value">{currentMetrics.words.toLocaleString()} words</div>
                <div className="progress-bar-track size-bar-track">
                  <div
                    className="progress-bar-fill size-bar-fill"
                    style={
                      {
                        '--progress-width': `${currentSizePct}%`,
                      } as React.CSSProperties
                    }
                  />
                </div>
              </div>
              <div className="metric-card">
                <div className="metric-label">Unique words</div>
                <div className="metric-value highlight">
                  {currentMetrics.wordSet.size.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="card">
              <div className="section-header similarity-header">
                <h3 className="similarity-header-title">Similarity to Other Nomics</h3>
                <div className="similarity-filter-group">
                  {(['All', 'Games', 'Templates'] as const).map((filter) => (
                    <button
                      key={filter}
                      onClick={() => setSimilarityFilter(filter)}
                      className={`similarity-filter-button ${similarityFilter === filter ? 'active' : ''}`}
                    >
                      {filter}
                    </button>
                  ))}
                </div>
              </div>

              <div className="comparisons-list">
                {comparisons.length > 0 ? (
                  comparisons.map(({ ruleset, score, sizeText, otherWords, indicatorColor, error }) => {
                    const otherSizePct = getScaledSizePct(otherWords);
                    return (
                      <div key={ruleset.id} className="comparison-item">
                        <div className="comparison-header">
                          <div className="comparison-title-container">
                            <button
                              onClick={() => setActiveTabId(ruleset.id)}
                              className="comparison-title-button"
                            >
                              {ruleset.name}
                            </button>
                            {ruleset.category === 'Templates' ? (
                              <span className="template-badge badge-template-small">Template</span>
                            ) : (
                              <span
                                className="badge-game"
                                style={{
                                  color:
                                    indicatorColor !== 'inherit'
                                      ? indicatorColor
                                      : 'var(--text-secondary, #666)',
                                  background:
                                    indicatorColor !== 'inherit'
                                      ? `${indicatorColor}15`
                                      : 'rgba(0,0,0,0.05)',
                                  fontWeight: indicatorColor !== 'inherit' ? 600 : 400,
                                }}
                              >
                                Game
                              </span>
                            )}
                          </div>
                          <span>{score !== null ? `${score.toFixed(1)}% match` : error}</span>
                        </div>

                        {score !== null && (
                          <div className="progress-bar-track">
                            <div
                              className="progress-bar-fill"
                              style={
                                {
                                  '--progress-width': `${Math.min(100, Math.max(0, score))}%`,
                                } as React.CSSProperties
                              }
                            />
                          </div>
                        )}

                        {score !== null && sizeText !== null && (
                          <div className="comparison-size-container">
                            <div className="comparison-size">
                              Size: {sizeText} ({otherWords.toLocaleString()} words)
                            </div>
                            <div className="progress-bar-track size-bar-track comparison-sub-track">
                              <div
                                className="progress-bar-fill size-bar-fill"
                                style={
                                  {
                                    '--progress-width': `${otherSizePct}%`,
                                  } as React.CSSProperties
                                }
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <span className="empty-words-text">
                    No matching rulesets found for this filter.
                  </span>
                )}
              </div>
            </div>

            <div className="card">
              <div className="section-header unique-words-header">
                <h3 className="section-title">Unique Words in Ruleset</h3>
                <button
                  onClick={() => setShowUniqueWordsHelp(!showUniqueWordsHelp)}
                  className="help-button"
                  title={HELP_TEXTS.uniqueWords(currentRuleset.name)}
                >
                  ?
                </button>
              </div>

              {showUniqueWordsHelp && (
                <p className="help-text" title={HELP_TEXTS.uniqueWords(currentRuleset.name)}>
                  {HELP_TEXTS.uniqueWords(currentRuleset.name)}
                </p>
              )}

              <div className="words-container unique-words-container">
                {uniqueWordsWithCounts.length > 0 ? (
                  uniqueWordsWithCounts.map(({ word, count }) => (
                    <span key={word} className="word-badge">
                      <span>{word}</span>
                      <span className="count-pill">{count}</span>
                    </span>
                  ))
                ) : (
                  <span className="empty-words-text">No unique words found.</span>
                )}
              </div>
            </div>

            <div>
              <button
                onClick={() => setShowRawText(!showRawText)}
                className="preview-toggle-button"
              >
                📄 {showRawText ? 'Hide' : 'Show'} Ruleset Preview
              </button>

              {showRawText && <pre className="raw-text-preview">{currentMetrics.content}</pre>}
            </div>
          </div>
        )}

        {currentRuleset?.category === 'Templates' && (
          <div className="export-trigger-container">
            <button
              onClick={handleExportTs}
              aria-label="Export"
              className="export-trigger-button"
            >
              .
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

export default RulesetAnalysisView;