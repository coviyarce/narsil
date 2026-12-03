// Which build this is. The public build (`VITE_NARSIL_PUBLIC=1`, `npm run build:public`) loads only the sample
// packs whose licence is clear (`public: true` in samples/manifest.json) and hides the sounds that need the others.
// @ts-ignore import.meta.env is Vite's; the project's types do not declare it
export const PUBLIC_BUILD = import.meta.env?.VITE_NARSIL_PUBLIC === '1'
