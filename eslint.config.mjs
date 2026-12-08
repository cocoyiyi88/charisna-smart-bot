import js from '@eslint/js';
import tseslint from 'typescript-eslint';
export default [
  { ignores:['dist/**','release/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files:['server/**/*.{mjs,cjs}','desktop/**/*.cjs','test/**/*.mjs'],
    languageOptions:{globals:Object.fromEntries(['process','console','Buffer','require','module','fetch','URL','AbortSignal','setTimeout','setInterval','clearTimeout','clearInterval'].map(name=>[name,'readonly']))},
    rules:{'@typescript-eslint/no-require-imports':'off','no-empty':['error',{allowEmptyCatch:true}]}
  },
  {files:['client/**/*.tsx'],rules:{'no-undef':'off'}}
];
