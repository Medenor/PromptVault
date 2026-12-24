/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * The parts of a shown skill that arrive after its instructions: the raw
 * SKILL.md (when large) and the file list. Each is requested once; a failed or
 * cancelled request is forgotten, so asking again retries it.
 */

import {
  getSkillFiles,
  getSkillMd,
  type SkillFileEntry,
  type SkillInstructions,
} from './skill-api';

export interface SkillResources {
  /** The raw SKILL.md if it is here already, else null. */
  text: () => string | null;
  loadText: () => Promise<string>;
  /** The file list if it is here already, else null. */
  files: () => SkillFileEntry[] | null;
  loadFiles: () => Promise<SkillFileEntry[]>;
  /** Keep the text request running when the skill leaves the screen. */
  keepText: () => void;
  /** Drop requests nobody is waiting for. */
  cancel: () => void;
}

interface Deferred<T> {
  value: () => T | null;
  load: () => Promise<T>;
  cancel: () => void;
}

function deferred<T>(initial: T | null, request: (signal: AbortSignal) => Promise<T>): Deferred<T> {
  let value = initial;
  let pending: Promise<T> | null = null;
  let controller: AbortController | null = null;

  const load = (): Promise<T> => {
    if (value !== null) return Promise.resolve(value);
    if (pending) return pending;
    const current = new AbortController();
    controller = current;
    const started: Promise<T> = request(current.signal).then(
      (result) => {
        value = result;
        return result;
      },
      (error: unknown) => {
        if (pending === started) pending = null;
        throw error;
      }
    );
    pending = started;
    return started;
  };

  const cancel = (): void => {
    if (value !== null || !pending) return;
    pending = null;
    controller?.abort();
  };

  return { value: () => value, load, cancel };
}

export function createSkillResources(skill: SkillInstructions): SkillResources {
  const text = deferred<string>(skill.skill_md, (signal) => getSkillMd(skill.id, { signal }));
  const files = deferred<SkillFileEntry[]>(skill.files ?? null, (signal) =>
    getSkillFiles(skill.id, { signal })
  );
  let textWanted = false;
  return {
    text: text.value,
    loadText: text.load,
    files: files.value,
    loadFiles: files.load,
    keepText: () => {
      textWanted = true;
    },
    cancel: () => {
      files.cancel();
      if (!textWanted) text.cancel();
    },
  };
}
