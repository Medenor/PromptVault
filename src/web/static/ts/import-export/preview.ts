/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { t } from '@/utils/i18n';
import { hideElement, showElement } from '@/utils/dom';
import type { OperationType } from './operations';

export function generateExportPreview(prompts: Record<string, unknown>, format: string): string {
  const promptCount = Object.keys(prompts).length;
  let content = '';

  switch (format) {
    case 'csv':
      content = `Title,Prompt,Category,Tags,Favorite\n`;
      content += `${t('importExport.previewExample')} 1,"${t('importExport.previewContent')}","${t('importExport.previewWork')}","tag1, tag2","Yes"\n`;
      content += `${t('importExport.previewExample')} 2,"${t('importExport.previewAnotherContent')}","${t('importExport.previewPersonal')}","tag3","No"\n`;
      content += t('importExport.previewMore', { count: Math.max(0, promptCount - 2) });
      break;
    case 'markdown':
      content = `# ${t('importExport.previewExample')} 1\n\n`;
      content += `**${t('form.category')}** ${t('importExport.previewWork')}\n`;
      content += `**${t('form.tags')}** tag1, tag2\n`;
      content += `**${t('actions.favorite')}:** ${t('importExport.previewYes')}\n\n`;
      content += `## ${t('form.content')}\n`;
      content += `${t('importExport.previewContent')}\n\n`;
      content += `---\n\n`;
      content += `# ${t('importExport.previewExample')} 2\n\n`;
      content += `**${t('form.category')}** ${t('importExport.previewPersonal')}\n`;
      content += `**${t('form.tags')}** tag3\n`;
      content += `**${t('actions.favorite')}:** ${t('importExport.previewNo')}\n\n`;
      content += `## ${t('form.content')}\n`;
      content += `${t('importExport.previewAnotherContent')}\n\n`;
      content += `---\n\n`;
      content += t('importExport.previewMore', { count: Math.max(0, promptCount - 2) });
      break;
    case 'json': {
      const sampleData = {
        export_timestamp: new Date().toISOString(),
        total_prompts: promptCount,
        prompts: {
          '1': {
            data: {
              title: `${t('importExport.previewExample')} 1`,
              prompt: t('importExport.previewContent'),
              category: t('importExport.previewWork'),
              tags: ['tag1', 'tag2'],
              favorite: true,
            },
          },
          '2': {
            data: {
              title: `${t('importExport.previewExample')} 2`,
              prompt: t('importExport.previewAnotherContent'),
              category: t('importExport.previewPersonal'),
              tags: ['tag3'],
              favorite: false,
            },
          },
        },
      };
      content = JSON.stringify(sampleData, null, 2);
      content += `\n\n${t('importExport.previewMore', { count: Math.max(0, promptCount - 2) })}`;
      break;
    }
    default:
      break;
  }

  return content;
}

export async function generateImportPreview(filename: string): Promise<string> {
  const extension = filename.split('.').pop()?.toLowerCase();

  if (extension === 'csv') {
    return `${t('importExport.previewCsv')}:\n\nTitle,Prompt,Category,Tags,Favorite\n${t('importExport.previewExample')} 1,"${t('importExport.previewContent')}","${t('importExport.previewWork')}","tag1, tag2","Yes"\n${t('importExport.previewExample')} 2,"${t('importExport.previewAnotherContent')}","${t('importExport.previewPersonal')}","tag3","No"\n\n${t('importExport.previewRows', { count: Math.floor(Math.random() * 10) + 5 })}`;
  }
  if (extension === 'json') {
    return `${t('importExport.previewJson')}:\n\n{\n  "title": "${t('importExport.previewExample')}",\n  "prompt": "${t('importExport.previewContent')}",\n  "category": "${t('importExport.previewWork')}",\n  "tags": ["tag1", "tag2"],\n  "favorite": false\n}\n\n${t('importExport.previewItems', { count: Math.floor(Math.random() * 5) + 3 })}`;
  }
  return `${t('importExport.previewMarkdown')}:\n\n# ${t('importExport.previewExample')}\n\n**${t('form.category')}** ${t('importExport.previewWork')}\n**${t('form.tags')}** tag1, tag2\n**${t('actions.favorite')}:** ${t('importExport.previewNo')}\n\n## ${t('form.content')}\n${t('importExport.previewContent')}\n\n---\n\n${t('importExport.previewSections', { count: Math.floor(Math.random() * 5) + 3 })}`;
}

export function showPreview(currentOperation: OperationType, content: string): void {
  showElement(document.getElementById('preview-panel'));
  const previewContent = document.getElementById('preview-content');
  if (previewContent) previewContent.textContent = content;

  const confirmBtn = document.getElementById('confirm-btn');
  if (confirmBtn) {
    const key = currentOperation === 'export' ? 'importExport.exportBtn' : 'importExport.importBtn';
    confirmBtn.dataset.i18n = key;
    confirmBtn.textContent = t(key);
  }
}

export function hidePreview(): void {
  hideElement(document.getElementById('preview-panel'));
}
