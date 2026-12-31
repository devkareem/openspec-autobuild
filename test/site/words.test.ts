import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkScenes } from '../../site/checks/scenes.ts';
import type { StepWords } from '../../site/src/scenes/format.ts';
import { requirementsOf, stepIsBuilt } from '../../site/src/scenes/requirements.ts';
import { words } from '../../site/src/scenes/words.ts';
import { newFolder, put, root } from '../helpers.js';

const scenes = Object.entries(words);

/** Counted in the text and not in the list, so that two sentences in one place are two. */
const sentences = (text: string) => text.split(/[.!?](?:\s+|$)/).filter(Boolean).length;

describe('The texts of all four scenes', () => {
  it('are there, with three to five steps in each short scene', () => {
    expect(scenes.map(([name]) => name)).toEqual(['main', 'stuck', 'waiting', 'outside']);
    for (const [name, { steps }] of scenes.slice(1)) {
      expect(steps.length, name).toBeGreaterThanOrEqual(3);
      expect(steps.length, name).toBeLessThanOrEqual(5);
    }
  });

  it.each(
    scenes.flatMap(([scene, { steps }]) => steps.map((step) => [scene, step.id, step] as const)),
  )('%s, %s: a title, at most three sentences, and what changed', (_, __, step: StepWords) => {
    expect(step.title).toMatch(/^\S.*[^.\s]$/);
    const text = step.text.join(' ');
    expect(sentences(text)).toBeGreaterThanOrEqual(1);
    expect(sentences(text)).toBeLessThanOrEqual(3);
    expect(sentences(step.changed)).toBeLessThanOrEqual(2);
    for (const one of [...step.text, step.changed]) expect(one).toMatch(/^\p{Lu}.*\.$/u);
  });

  it('name requirements that are there', () => {
    for (const [, { steps }] of scenes)
      for (const { title, shows } of steps) expect(shows.length, title).toBeGreaterThan(0);
    expect(checkScenes(root)).toEqual([]);
  });

  it('do not lose or win a number by chance', () => {
    let before = { finished: 0, reviews: 0, found: 0, repairs: 0 };
    for (const { id, numbers } of words.main.steps) {
      if (!numbers) throw new Error(`The step "${id}" has no numbers.`);
      for (const [name, value] of Object.entries(before))
        expect(numbers[name as keyof typeof before], `${name} at ${id}`).toBeGreaterThanOrEqual(
          value,
        );
      before = { ...numbers };
    }
  });
});

describe('Each step names what it shows', () => {
  const step = (...names: string[]): StepWords => ({
    id: 'one',
    title: 'One step',
    text: ['It shows something.'],
    changed: 'Something changed.',
    shows: names.map((requirement) => ({ capability: 'greeting', requirement })),
  });
  const folder = newFolder();
  const spec = (heading: string, ...names: string[]) =>
    `## ${heading}\n\n${names.map((name) => `### Requirement: ${name}\nIt SHALL work.\n`).join('\n')}`;
  put(
    join(folder, 'openspec/specs/greeting/spec.md'),
    spec('Requirements', 'Says hello', 'Is polite'),
  );
  put(
    join(folder, 'openspec/changes/add-song/specs/greeting/spec.md'),
    `${spec('ADDED Requirements', 'Can sing')}\n${spec('MODIFIED Requirements', 'Says hello')}\n${spec('REMOVED Requirements', 'Was never there')}`,
  );
  put(
    join(folder, 'openspec/changes/archive/2026-01-05-add-dance/specs/greeting/spec.md'),
    spec('ADDED Requirements', 'Can dance'),
  );

  it('knows what is built, what is planned and what is gone', () => {
    const find = requirementsOf(folder);
    const state = (requirement: string, capability = 'greeting') =>
      find({ capability, requirement });
    expect(state('Says hello')).toBe('built');
    expect(state('Is polite')).toBe('built');
    expect(state('Can sing')).toBe('planned');
    expect(state('Was never there')).toBeUndefined();
    // An archived change is history. What is left of it stands in the specs.
    expect(state('Can dance')).toBeUndefined();
    // The same name in another capability is something else.
    expect(state('Says hello', 'farewell')).toBeUndefined();
  });

  it('is built only when everything is built that it tells about', () => {
    const find = requirementsOf(folder);
    const isBuilt = (...names: string[]) => stepIsBuilt(step(...names), find);
    expect(isBuilt('Says hello', 'Is polite')).toBe(true);
    expect(isBuilt('Says hello', 'Can sing')).toBe(false);
    expect(isBuilt('Can sing', 'Says hello')).toBe(false);
  });

  it('A requirement is gone', () => {
    const scenes = {
      main: {
        title: 'A scene',
        steps: [step('Says hello', 'Can sing'), step('Is polite', 'Says goodbye')],
      },
    };
    expect(checkScenes(folder, scenes)).toEqual([
      'The step "One step" of the scene "A scene" shows the requirement "Says goodbye" of greeting, which is not in openspec/specs or a planned change. Give the step the new name, or change what it tells.',
    ]);
  });
});
