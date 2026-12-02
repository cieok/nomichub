import { useMemo } from 'react';
import { INITIAL_RULESETS } from './rulesetAnalysis';
import { PRECOMPUTED_RULESETS } from './precomputing/precomputedTemplates';

interface PlayerCountParts {
  oldest: number;
  diff: number | null;
}

export interface ManifestEntry {
  player_counts?: number[];
  lastModified?: string;
}

interface SidebarGameItem {
  id: string;
  name: string;
  player_counts?: number[];
  lastModified?: string;
}

interface SidebarTemplateItem {
  id: string;
  name: string;
}

interface RulesetSidebarProps {
  manifest: Record<string, ManifestEntry | undefined>;
  activeTabId: string | null;
  onSelectRuleset: (id: string) => void;
}

const getPlayerCountParts = (counts?: number[]): PlayerCountParts | null => {
  if (!Array.isArray(counts) || counts.length === 0) return null;
  const oldest = counts[0];
  if (counts.length === 1) {
    return { oldest, diff: null };
  }
  const latest = counts[counts.length - 1];
  return { oldest, diff: latest - oldest };
};

const getLatestPlayerCount = (counts?: number[]): number | null => {
  if (!Array.isArray(counts) || counts.length === 0) return null;
  const latest = counts[counts.length - 1];
  return typeof latest === 'number' && !Number.isNaN(latest) ? latest : null;
};

const getWeightedPlayerScore = (counts?: number[]): number | null => {
  if (!Array.isArray(counts) || counts.length === 0) return null;

  const validCounts = counts.filter(
    (c): c is number => typeof c === 'number' && !Number.isNaN(c)
  );
  if (validCounts.length === 0) return null;

  const oldest = validCounts[0];
  const latest = validCounts[validCounts.length - 1];

  // When only a single count exists, treat latest and oldest as equal (2 * latest - latest = latest)
  return 2 * latest - oldest;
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

export function RulesetSidebar({
  manifest,
  activeTabId,
  onSelectRuleset,
}: RulesetSidebarProps) {
  const nameById = useMemo(() => {
    const map = new Map<string, string>();
    INITIAL_RULESETS.forEach((r) => {
      map.set(r.id, r.name);
    });
    return map;
  }, []);

  const gameItems = useMemo<SidebarGameItem[]>(() => {
    return Object.entries(manifest)
      .filter((entry): entry is [string, ManifestEntry] => Boolean(entry[1]))
      .map(([id, data]) => ({
        id,
        name: nameById.get(id) ?? id,
        player_counts: data.player_counts,
        lastModified: data.lastModified,
      }))
      .sort((a, b) => {
        const aScore = getWeightedPlayerScore(a.player_counts) ?? -Infinity;
        const bScore = getWeightedPlayerScore(b.player_counts) ?? -Infinity;
        return bScore - aScore || a.name.localeCompare(b.name);
      });
  }, [manifest, nameById]);

  const templateItems = useMemo<SidebarTemplateItem[]>(() => {
    return PRECOMPUTED_RULESETS.map((t) => ({
      id: t.id,
      name: t.name || nameById.get(t.id) || t.id,
    }));
  }, [nameById]);

  const maxPlayersCount = useMemo(() => {
    let max = 0;
    gameItems.forEach((item) => {
      const latestPlayerCount = getLatestPlayerCount(item.player_counts);
      if (latestPlayerCount !== null && latestPlayerCount > max) {
        max = latestPlayerCount;
      }
    });
    return max || 1;
  }, [gameItems]);

  return (
    <aside className="sidebar-nav">
      {gameItems.length > 0 && (
        <div className="nav-group">
          <div className="group-label">Games</div>
          <div className="nav-list">
            {gameItems.map((item, index) => {
              const isActive = item.id === activeTabId;
              const counts = item.player_counts;

              const latestPlayers = getLatestPlayerCount(counts);
              const playerParts = getPlayerCountParts(counts);

              const playersDisplay =
                playerParts !== null ? renderPlayerCountDisplay(playerParts) : 'N/A';
              const playerNum = latestPlayers !== null ? latestPlayers : 0;
              const playerPct = Math.min(100, Math.max(6, (playerNum / maxPlayersCount) * 100));

              const daysOld = item.lastModified
                ? Math.max(
                    0,
                    Math.floor(
                      (Date.now() - new Date(item.lastModified).getTime()) /
                        (1000 * 60 * 60 * 24)
                    )
                  )
                : null;

              const rankNumber = index + 1;

              return (
                <button
                  key={item.id}
                  onClick={() => onSelectRuleset(item.id)}
                  className={`nav-item ${isActive ? 'active' : ''}`}
                >
                  <span className="nav-rank-badge">#{rankNumber}</span>

                  <div className="nav-item-content">
                    <span className="nav-item-name">{item.name}</span>

                    <div className="nav-item-progress-track">
                      <div
                        className="nav-item-progress-fill"
                        style={{ width: `${playerPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="nav-item-meta">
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
      )}

      {templateItems.length > 0 && (
        <div className="nav-group">
          <div className="group-label">Templates</div>
          <div className="nav-list">
            {templateItems.map((template) => {
              const isActive = template.id === activeTabId;

              return (
                <button
                  key={template.id}
                  onClick={() => onSelectRuleset(template.id)}
                  className={`nav-item ${isActive ? 'active' : ''}`}
                >
                  <span className="nav-template-badge">📄</span>

                  <div className="nav-item-content">
                    <span className="nav-item-name">{template.name}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}