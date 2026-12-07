/** Two nodes of one snapshot never share an id. */

export const moduleId = (path: string): string => `module:${path}`;
export const externalId = (name: string): string => `external:${name}`;
export const tableId = (name: string): string => `table:${name}`;
export const routeId = (urlPath: string): string => `route:${urlPath}`;
export const functionId = (modulePath: string, name: string): string =>
  `function:${modulePath}#${name}`;
