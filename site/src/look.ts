// The look of the website: every color, in one place. To change the look, change this file.
//
// The scenes are paper models on a cutting mat, as somebody would build them on a desk. What a step is about
// has color, and everything else is plain paper.

export type Theme = 'light' | 'dark';

/** Three tones for each material: the top, the left and the right side. */
type Tones = readonly [string, string, string];

export interface Look {
  page: string;
  /** Text and outlines on the page. */
  ink: string;
  quiet: string;
  link: string;
  /** Behind something that is set apart. */
  card: string;
  edge: string;
  /** Around the mat of a picture. */
  desk: string;
  grid: string;
  outline: string;
  plainOutline: string;
  label: string;
  labelInk: string;
  yes: string;
  no: string;
  mark: string;
  mat: Tones;
  yours: Tones;
  builder: Tones;
  reviewer: Tones;
  paper: Tones;
  brick: Tones;
  metal: Tones;
  dark: Tones;
  plain: Tones;
}

export const look: Record<Theme, Look> = {
  light: {
    page: '#f7faf8',
    ink: '#10302a',
    quiet: '#3f5d55',
    link: '#0a5c74',
    card: '#e6f0ea',
    edge: '#b4ccc0',
    desk: '#e6f0ea',
    grid: '#8fbba8',
    outline: '#10302a',
    plainOutline: '#86a99a',
    label: '#10302a',
    labelInk: '#ffffff',
    yes: '#1d7f56',
    no: '#c02a3a',
    mark: '#ffffff',
    mat: ['#b5d6c6', '#7fb09b', '#6ba08a'],
    yours: ['#ffd15c', '#f2b01e', '#d18f0c'],
    builder: ['#7fb2f5', '#3f7fdc', '#2a62b8'],
    reviewer: ['#d79be6', '#a653bd', '#833a99'],
    paper: ['#ffffff', '#eef2f0', '#d3ddd8'],
    brick: ['#ee9a80', '#d86a4c', '#b64f35'],
    metal: ['#a9bcc4', '#708a95', '#546d78'],
    dark: ['#3c5059', '#24363d', '#18272d'],
    plain: ['#dcebe3', '#c6dcd1', '#b3cdc0'],
  },
  dark: {
    page: '#0c211c',
    ink: '#eaf5ef',
    quiet: '#a9c7ba',
    link: '#8fd3ec',
    card: '#14322a',
    edge: '#2f5a4c',
    desk: '#14322a',
    grid: '#2f6b57',
    outline: '#06130f',
    plainOutline: '#1b4437',
    label: '#eaf5ef',
    labelInk: '#0c211c',
    yes: '#1d7f56',
    no: '#c02a3a',
    mark: '#ffffff',
    mat: ['#1f4f40', '#153a2f', '#0f2e25'],
    yours: ['#ffd15c', '#f2b01e', '#c98a10'],
    builder: ['#8dbcf9', '#4d8be6', '#356fc4'],
    reviewer: ['#dda6ea', '#b265c8', '#8f46a4'],
    paper: ['#f7fbf9', '#dbe6e0', '#b9c9c1'],
    brick: ['#ea957b', '#d1674a', '#a94a32'],
    metal: ['#a5b9c1', '#728c97', '#566f7a'],
    dark: ['#42575f', '#26393f', '#1a292e'],
    plain: ['#30604f', '#285343', '#21483a'],
  },
};

const MATERIALS = ['yours', 'builder', 'reviewer', 'paper', 'brick', 'metal', 'dark'] as const;

const dashed = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

const variables = (theme: Look) =>
  Object.entries(theme)
    .flatMap(([name, value]: [string, string | Tones]) =>
      typeof value === 'string'
        ? [`--${dashed(name)}:${value}`]
        : value.map((tone, index) => `--${name}${index + 1}:${tone}`),
    )
    .join(';');

/** All colors as variables. The page follows the setting of the system, and stores nothing. */
export const colors = () =>
  `:root{color-scheme:light dark;${variables(look.light)}}` +
  `@media (prefers-color-scheme:dark){:root{${variables(look.dark)}}}`;

/** How the parts of a picture are painted. */
export const paint = () =>
  [
    ...[...MATERIALS, 'mat'].flatMap((name) =>
      [1, 2, 3].map((tone) => `.${name}${tone}{fill:var(--${name}${tone})}`),
    ),
    // What the step is not about: the same things, but in plain paper.
    `.plain{${MATERIALS.flatMap((name) => [1, 2, 3].map((tone) => `--${name}${tone}:var(--plain${tone})`)).join(';')};` +
      '--outline:var(--plain-outline);--yes:var(--plain2);--no:var(--plain2);--mark:var(--plain-outline)}',
    'svg path,svg circle{stroke:var(--outline);stroke-width:1.4;stroke-linejoin:round;stroke-linecap:round}',
    '.line,.grid,.joint,.need,.strip,.rail,.mark,.shine,.stripe,.handle{fill:none}',
    '.flat{stroke:none}',
    '.grid{stroke:var(--grid);stroke-width:1}',
    'svg .mat1,svg .mat2,svg .mat3{stroke:var(--grid)}',
    '.line{stroke-width:1.8}.line.bold{stroke-width:3}.line.dashed{stroke-dasharray:4 4}',
    '.line.good{stroke:var(--yes);stroke-width:3}',
    '.joint{stroke-width:1}',
    '.yes{fill:var(--yes)}.no{fill:var(--no)}.eye{fill:var(--paper1);stroke:none}',
    'svg .mark{stroke:var(--mark);stroke-width:3}svg .mark.thin{stroke-width:2}',
    'svg .stripe{stroke:var(--no);stroke-width:6;stroke-linecap:butt}',
    'svg .digit{fill:var(--outline);font-size:17px;font-weight:600;text-anchor:middle}',
    'svg .glass{fill:#bfe6ff;fill-opacity:.2;stroke:none}.plain .glass{fill:var(--plain1)}.plain .lens{fill:var(--plain1)}svg .plain .shine{stroke:none}svg .lens{fill:#dff3ff;fill-opacity:.8}svg .lens{stroke-width:3}',
    'svg .shine{stroke:#fff;stroke-opacity:.75;stroke-width:4}svg .shine.thin{stroke-width:1.6}svg .handle{stroke-width:5}',
    'svg .beam{fill:#ffe48a;fill-opacity:.55;stroke:none}',
    'svg .rail{stroke-width:9}svg .rail.inner{stroke:var(--yours2);stroke-width:6}',
    'svg .need{stroke:var(--outline);stroke-width:3;stroke-dasharray:1 7}',
    'svg .strip{stroke-width:11}svg .strip.inner{stroke:var(--yours1);stroke-width:7.5}svg .head{fill:var(--yours1)}',
    '.label rect{fill:var(--label)}.label text{fill:var(--label-ink);font-weight:600}',
  ].join('\n');
