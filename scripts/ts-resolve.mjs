/**
 * Resolver hook so Node's type stripping can follow the extensionless imports
 * used inside the agent (`../../lib/model`).
 */
export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
    try {
      return await nextResolve(`${specifier}.ts`, context);
    } catch {
      /* fall through to the default resolver */
    }
  }
  return nextResolve(specifier, context);
}
