/** Where the code is. */
export const CODE = 'https://github.com/devkareem/openspec-autobuild';

/** The address of a page. Where the website is, stands only in astro.config.ts. */
export const to = (page: string) => import.meta.env.BASE_URL.replace(/\/?$/, '/') + page;
