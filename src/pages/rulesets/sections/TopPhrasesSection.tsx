import React, { useState, useMemo } from 'react';
import { HELP_TEXTS } from './rulesetAnalysis';

interface RulesetItem {
  id: string;
  name: string;
}

interface RulesetMetrics {
  loading?: boolean;
  error?: string | null;
  content?: string;
}

interface TopPhrasesSectionProps {
  currentRuleset: RulesetItem;
  currentMetrics: RulesetMetrics;
  rulesets: RulesetItem[];
  dataMap: Record<string, RulesetMetrics>;
  onTopPhrasesChange?: (phrases: { word: string; score: number; count: number }[]) => void;
}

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

export const TopPhrasesSection: React.FC<TopPhrasesSectionProps> = ({
  currentRuleset,
  currentMetrics,
  rulesets,
  dataMap,
  onTopPhrasesChange,
}) => {
  const [showTopWordsHelp, setShowTopWordsHelp] = useState<boolean>(false);
  const [selectedTopWord, setSelectedTopWord] = useState<string | null>(null);
  const [phraseLength, setPhraseLength] = useState<number>(1);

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

  React.useEffect(() => {
    onTopPhrasesChange?.(topWords);
  }, [topWords, onTopPhrasesChange]);

  const activeSelectedPhrase = selectedTopWord
    ? topWords.find((item) => item.word === selectedTopWord) || null
    : null;

  return (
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
  );
};