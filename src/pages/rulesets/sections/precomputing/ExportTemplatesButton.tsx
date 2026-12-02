import { useState } from 'react';
import { exportPrecomputedTemplatesTs } from './exportPrecomputedTemplates';

export function ExportTemplatesButton() {
  const [isExporting, setIsExporting] = useState(false);

  const handleClick = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      await exportPrecomputedTemplatesTs();
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="export-trigger-container">
      <button
        type="button"
        onClick={handleClick}
        disabled={isExporting}
        aria-label="Export"
        className="export-trigger-button"
      >
        {isExporting ? 'Exporting Templates.ts...' : 'Export Precomputed Templates.ts'}
      </button>
    </div>
  );
}