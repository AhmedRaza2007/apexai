import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

const rootUrl = pathToFileURL(`${process.cwd()}/`).href;

const hookSource = `
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_URL = ${JSON.stringify(rootUrl)};

export async function resolve(specifier, context, nextResolve) {
  let target = specifier;
  if (target.startsWith('@/')) {
    target = ROOT_URL + target.slice(2);
  }
  if (target.startsWith('file://') || target.startsWith('./') || target.startsWith('../')) {
    const resolvedUrl = target.startsWith('file://')
      ? new URL(target)
      : new URL(target, context.parentURL);
    const fsPath = fileURLToPath(resolvedUrl);
    if (!fsPath.endsWith('.ts') && !fsPath.endsWith('.tsx') && !fsPath.endsWith('.js') && !fsPath.endsWith('.mjs')) {
      if (existsSync(fsPath + '.ts')) {
        return nextResolve(pathToFileURL(fsPath + '.ts').href, context);
      }
      if (existsSync(fsPath + '/index.ts')) {
        return nextResolve(pathToFileURL(fsPath + '/index.ts').href, context);
      }
    }
  }
  return nextResolve(target, context);
}
`;

register(`data:text/javascript;base64,${Buffer.from(hookSource).toString('base64')}`);
