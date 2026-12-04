/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { consumeNewActionParam, type NewActionHandlers } from '../app/new-action';

function makeHandlers(): NewActionHandlers & { prompt: Mock<() => void>; skill: Mock<() => void> } {
  return { prompt: vi.fn<() => void>(), skill: vi.fn<() => void>() };
}

describe('consumeNewActionParam', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('runs the prompt handler for ?new=prompt', () => {
    window.history.replaceState(null, '', '/?new=prompt');
    const handlers = makeHandlers();

    expect(consumeNewActionParam(handlers)).toBe('prompt');
    expect(handlers.prompt).toHaveBeenCalledTimes(1);
    expect(handlers.skill).not.toHaveBeenCalled();
  });

  it('runs the skill handler for ?new=skill', () => {
    window.history.replaceState(null, '', '/?new=skill');
    const handlers = makeHandlers();

    expect(consumeNewActionParam(handlers)).toBe('skill');
    expect(handlers.skill).toHaveBeenCalledTimes(1);
    expect(handlers.prompt).not.toHaveBeenCalled();
  });

  it('ignores an unknown value but still cleans the URL', () => {
    window.history.replaceState(null, '', '/?new=other');
    const handlers = makeHandlers();

    expect(consumeNewActionParam(handlers)).toBeNull();
    expect(handlers.prompt).not.toHaveBeenCalled();
    expect(handlers.skill).not.toHaveBeenCalled();
    expect(window.location.search).toBe('');
  });

  it('does nothing when the parameter is absent and leaves the URL alone', () => {
    window.history.replaceState(null, '', '/?q=abc');
    const handlers = makeHandlers();
    const replaceSpy = vi.spyOn(window.history, 'replaceState');

    expect(consumeNewActionParam(handlers)).toBeNull();
    expect(handlers.prompt).not.toHaveBeenCalled();
    expect(handlers.skill).not.toHaveBeenCalled();
    expect(replaceSpy).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?q=abc');
    replaceSpy.mockRestore();
  });

  it('removes the parameter with history.replaceState and keeps other parts of the URL', () => {
    window.history.replaceState({ keep: true }, '', '/?q=abc&new=prompt#section');
    const handlers = makeHandlers();
    const pushSpy = vi.spyOn(window.history, 'pushState');

    consumeNewActionParam(handlers);

    expect(window.location.pathname).toBe('/');
    expect(window.location.search).toBe('?q=abc');
    expect(window.location.hash).toBe('#section');
    expect(window.history.state).toEqual({ keep: true });
    expect(pushSpy).not.toHaveBeenCalled();
    pushSpy.mockRestore();
  });

  it('does not trigger again on a second load of the same page', () => {
    window.history.replaceState(null, '', '/?new=prompt');
    const handlers = makeHandlers();

    consumeNewActionParam(handlers);
    consumeNewActionParam(handlers);

    expect(handlers.prompt).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('');
  });
});
